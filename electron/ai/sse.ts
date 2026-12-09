import type { StreamChatOptions } from './types'

interface ChatDelta {
  content?: string | null
  reasoning_content?: string | null
}

interface ChatChunk {
  choices?: Array<{
    delta?: ChatDelta
    message?: { content?: string | null }
  }>
  error?: { message?: string } | string
}

export class StreamTimeoutError extends Error {
  readonly phase: 'first-byte' | 'idle'

  constructor(phase: 'first-byte' | 'idle', timeoutMs: number) {
    super(
      phase === 'first-byte'
        ? `等待模型响应超时（${Math.round(timeoutMs / 1000)}s）`
        : `模型流式输出中断超时（${Math.round(timeoutMs / 1000)}s）`,
    )
    this.name = 'StreamTimeoutError'
    this.phase = phase
  }
}

const DEFAULT_FIRST_BYTE_TIMEOUT_MS = 20_000
const DEFAULT_IDLE_TIMEOUT_MS = 30_000

export function chatCompletionBody(options: StreamChatOptions): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: options.model,
    messages: options.messages,
    stream: true,
  }
  // DeepSeek 省略 thinking 时部分渠道默认高思考，会导致正文延迟或仅输出在 reasoning 字段
  if (isDeepSeek(options.baseUrl)) body.thinking = { type: 'disabled' }
  return body
}

function isDeepSeek(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase()
    return host === 'api.deepseek.com' || host.endsWith('.deepseek.com')
  } catch {
    return false
  }
}

export function parseSseLine(
  line: string,
): { kind: 'content' | 'reasoning'; text: string } | { kind: 'done' } | null {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith(':')) return null
  if (!trimmed.startsWith('data:')) return null
  const data = trimmed.slice(5).trim()
  if (!data) return null
  if (data === '[DONE]') return { kind: 'done' }

  let json: ChatChunk
  try {
    json = JSON.parse(data) as ChatChunk
  } catch {
    return null
  }

  if (json.error) {
    const errMsg = typeof json.error === 'string' ? json.error : json.error.message
    if (errMsg) throw new Error(`模型流返回错误：${errMsg}`)
  }

  const delta = json.choices?.[0]?.delta
  if (delta) {
    if (typeof delta.content === 'string' && delta.content.length > 0) {
      return { kind: 'content', text: delta.content }
    }
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
      return { kind: 'reasoning', text: delta.reasoning_content }
    }
  }

  // 兼容部分非标准网关在 SSE data 行中直接携带 message.content
  const msgContent = json.choices?.[0]?.message?.content
  if (typeof msgContent === 'string' && msgContent.length > 0) {
    return { kind: 'content', text: msgContent }
  }

  return null
}

export async function* streamChatCompletions(options: StreamChatOptions): AsyncGenerator<string> {
  const fetchFn = options.fetchImpl ?? fetch
  const firstByteTimeoutMs = options.firstByteTimeoutMs ?? DEFAULT_FIRST_BYTE_TIMEOUT_MS
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS

  const root = options.baseUrl.replace(/\/+$/, '')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (options.apiKey) headers.Authorization = `Bearer ${options.apiKey}`

  const internalController = new AbortController()
  let timeoutReason: StreamTimeoutError | null = null
  let timer: NodeJS.Timeout | null = null

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  const armTimer = (phase: 'first-byte' | 'idle', ms: number) => {
    clearTimer()
    if (ms <= 0) return
    timer = setTimeout(() => {
      timeoutReason = new StreamTimeoutError(phase, ms)
      internalController.abort()
    }, ms)
  }

  const onCallerAbort = () => internalController.abort()
  if (options.signal) {
    if (options.signal.aborted) {
      const abortErr = new Error('Aborted')
      abortErr.name = 'AbortError'
      throw abortErr
    }
    options.signal.addEventListener('abort', onCallerAbort, { once: true })
  }

  try {
    armTimer('first-byte', firstByteTimeoutMs)

    let response: Response
    try {
      response = await fetchFn(`${root}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(chatCompletionBody(options)),
        signal: internalController.signal,
      })
    } catch (err) {
      if (timeoutReason) throw timeoutReason
      throw err
    }

    if (!response.ok) {
      clearTimer()
      const body = await response.text()
      const detail = extractHttpErrorMessage(body)
      throw new Error(`模型请求失败 (${response.status}) ${detail}`.trim())
    }

    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('text/event-stream')) {
      armTimer('idle', idleTimeoutMs)
      const json = (await response.json()) as ChatChunk
      clearTimer()
      const text = json.choices?.[0]?.message?.content
      if (typeof text === 'string' && text.length > 0) {
        yield text
        return
      }
      throw new Error('模型没有返回文本')
    }

    if (!response.body) {
      clearTimer()
      throw new Error('模型没有返回流')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let content = ''
    let reasoning = ''
    let receivedAnyChunk = false

    const consumeLines = function* (lines: string[]): Generator<string, boolean> {
      for (const line of lines) {
        const piece = parseSseLine(line)
        if (!piece) continue
        if (piece.kind === 'done') return true
        if (piece.kind === 'content') {
          content += piece.text
          yield piece.text
        } else {
          reasoning += piece.text
        }
      }
      return false
    }

    try {
      while (true) {
        armTimer(receivedAnyChunk ? 'idle' : 'first-byte', receivedAnyChunk ? idleTimeoutMs : firstByteTimeoutMs)
        let readResult: ReadableStreamReadResult<Uint8Array>
        try {
          readResult = await reader.read()
        } catch (err) {
          if (timeoutReason) throw timeoutReason
          throw err
        }

        const { done, value } = readResult
        if (done) {
          // 冲洗解码器与尾部残留未换行的 buffer（修复旧版丢弃最后一行 SSE 数据的 bug）
          buffer += decoder.decode().replace(/\r\n/g, '\n')
          if (buffer.trim()) {
            yield* consumeLines(buffer.split('\n'))
          }
          break
        }

        receivedAnyChunk = true
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        const reachedDone = yield* consumeLines(lines)
        if (reachedDone) break
      }
    } finally {
      clearTimer()
      reader.releaseLock()
    }

    if (!content && reasoning) yield reasoning
    if (!content && !reasoning) throw new Error('模型返回了空内容')
  } finally {
    clearTimer()
    if (options.signal) {
      options.signal.removeEventListener('abort', onCallerAbort)
    }
  }
}

function extractHttpErrorMessage(body: string): string {
  const trimmed = body.trim()
  if (!trimmed) return ''
  try {
    const parsed = JSON.parse(trimmed) as { error?: { message?: string } | string; message?: string }
    const msg = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message || parsed.message
    if (typeof msg === 'string' && msg.trim()) {
      return msg.trim().replace(/\s+/g, ' ').slice(0, 200)
    }
  } catch {
    // 非 JSON 响应则压缩空白后截断
  }
  return trimmed.replace(/\s+/g, ' ').slice(0, 200)
}
