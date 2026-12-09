import { describe, expect, it } from 'vitest'
import { chatCompletionBody, StreamTimeoutError, streamChatCompletions } from '../electron/ai/sse'
import type { StreamChatOptions } from '../electron/ai/types'

const baseOptions = (baseUrl: string): StreamChatOptions => ({
  baseUrl,
  model: 'deepseek-chat',
  messages: [{ role: 'user', content: 'hi' }],
})

function makeSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  })
}

async function collect(gen: AsyncIterable<string>): Promise<string[]> {
  const out: string[] = []
  for await (const item of gen) out.push(item)
  return out
}

describe('chatCompletionBody', () => {
  it('turns off DeepSeek thinking so the bubble receives the answer', () => {
    expect(chatCompletionBody(baseOptions('https://api.deepseek.com')).thinking).toEqual({ type: 'disabled' })
    expect(chatCompletionBody(baseOptions('https://api.deepseek.com/v1')).thinking).toEqual({ type: 'disabled' })
  })

  it('leaves other providers unchanged', () => {
    expect(chatCompletionBody(baseOptions('https://api.x.ai/v1')).thinking).toBeUndefined()
    expect(chatCompletionBody(baseOptions('https://api.openai.com/v1')).thinking).toBeUndefined()
  })
})

describe('streamChatCompletions', () => {
  it('reassembles split SSE lines and flushes trailing buffer without newline', async () => {
    const mockFetch: typeof fetch = async () =>
      makeSseResponse([
        'data: {"choices":[{"delta":{"content":"你好"}}]}\n\n',
        'data: {"choices":[{"del',
        'ta":{"content":"，桌宠"}}]}', // 注意末尾故意不带 \n，验证尾部缓冲冲洗修复
      ])

    const tokens = await collect(
      streamChatCompletions({
        ...baseOptions('https://api.openai.com/v1'),
        fetchImpl: mockFetch,
      }),
    )
    expect(tokens).toEqual(['你好', '，桌宠'])
  })

  it('falls back to reasoning_content only when content is completely absent', async () => {
    const onlyReasoning: typeof fetch = async () =>
      makeSseResponse([
        'data: {"choices":[{"delta":{"reasoning_content":"思考结论"}}]}\n',
        'data: [DONE]\n',
      ])

    expect(
      await collect(streamChatCompletions({ ...baseOptions('https://api.x.ai/v1'), fetchImpl: onlyReasoning })),
    ).toEqual(['思考结论'])

    const withContent: typeof fetch = async () =>
      makeSseResponse([
        'data: {"choices":[{"delta":{"reasoning_content":"内部推理"}}]}\n',
        'data: {"choices":[{"delta":{"content":"最终回答"}}]}\n',
        'data: [DONE]\n',
      ])

    expect(
      await collect(streamChatCompletions({ ...baseOptions('https://api.x.ai/v1'), fetchImpl: withContent })),
    ).toEqual(['最终回答'])
  })

  it('handles non-streaming JSON response gracefully', async () => {
    const jsonFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '整段回复' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })

    const tokens = await collect(
      streamChatCompletions({ ...baseOptions('https://api.openai.com/v1'), fetchImpl: jsonFetch }),
    )
    expect(tokens).toEqual(['整段回复'])
  })

  it('throws StreamTimeoutError when upstream hangs before first byte', async () => {
    const hangingFetch: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted')
          err.name = 'AbortError'
          reject(err)
        })
      })

    await expect(
      collect(
        streamChatCompletions({
          ...baseOptions('https://api.openai.com/v1'),
          firstByteTimeoutMs: 40,
          fetchImpl: hangingFetch,
        }),
      ),
    ).rejects.toBeInstanceOf(StreamTimeoutError)
  })
})
