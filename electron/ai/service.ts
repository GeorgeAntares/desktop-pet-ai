import { randomUUID } from 'node:crypto'
import type {
  DoneEvent,
  ErrorEvent,
  HistoryEntry,
  ProviderProbe,
  ProviderStatus,
  RunActionRequest,
  TokenEvent,
} from '../../shared/types'
import { normalizeApiKey } from '../key'
import { log } from '../logger'
import {
  effectiveCloudCredentials,
  getStoredData,
  pushHistory,
  resolveProfileApiKey,
} from '../store'
import { createProvider } from './index'
import { checkOllama } from './ollama'
import { probeCloud, probeModels } from './probe'
import { resolveExecutionMessages } from './prompt'
import { NoProviderError, planProviderChain } from './router'
import { StreamTimeoutError } from './sse'

export interface AIServiceBroadcaster {
  onToken(event: TokenEvent): void
  onDone(event: DoneEvent): void
  onError(event: ErrorEvent): void
  onHistoryChanged(items: HistoryEntry[]): void
}

export function toUserMessage(err: unknown): string {
  if (err instanceof NoProviderError) {
    return '没有可用的模型。请在控制台填写云端 API Key，或启动本地 Ollama。'
  }
  if (err instanceof StreamTimeoutError) {
    return `${err.message}。请检查网络连接或更换响应更快的模型。`
  }
  const msg = err instanceof Error ? err.message : '未知错误'
  if (/\(401\)/.test(msg)) return '云端 API Key 无效或未授权，请检查密钥设置。'
  if (/\(402\)/.test(msg)) return '云端账户余额不足，请检查服务商额度。'
  if (/\(403\)/.test(msg)) return '云端服务拒绝了本次请求（权限不足或地区受限）。'
  if (/\(404\)/.test(msg)) return '请求的模型不存在，或 Base URL 不正确（如本地 Ollama 尚未 pull 该模型）。'
  if (/\(429\)/.test(msg)) return '请求过于频繁或触发速率限制，请稍后再试。'
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|network/i.test(msg)) {
    return '连不上模型服务。请检查网络、Base URL，或确认 Ollama 已启动。'
  }
  return msg.length > 200 ? `${msg.slice(0, 200)}…` : msg
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError'
}

export class AIService {
  private readonly inflight = new Map<string, AbortController>()
  private ollamaCache: { url: string; ok: boolean; at: number } | null = null
  private readonly broadcast: AIServiceBroadcaster

  constructor(broadcast: AIServiceBroadcaster) {
    this.broadcast = broadcast
  }

  invalidateCache(): void {
    this.ollamaCache = null
  }

  abort(requestId: string): void {
    this.inflight.get(requestId)?.abort()
  }

  abortAll(): void {
    for (const controller of this.inflight.values()) {
      controller.abort()
    }
    this.inflight.clear()
  }

  private async ollamaHealthy(url: string): Promise<boolean> {
    const clean = url.replace(/\/+$/, '')
    const now = Date.now()
    if (this.ollamaCache && this.ollamaCache.url === clean && now - this.ollamaCache.at < 10_000) {
      return this.ollamaCache.ok
    }
    const ok = await checkOllama(clean)
    this.ollamaCache = { url: clean, ok, at: now }
    return ok
  }

  async inspectProviders(probe: ProviderProbe = {}): Promise<ProviderStatus> {
    const data = getStoredData()
    const ollamaBaseUrl = probe.ollamaBaseUrl?.trim() || data.ollamaBaseUrl
    const ollamaModel = probe.ollamaModel?.trim() || data.ollamaModel

    const targetProfile =
      (probe.cloudProfileId ? data.cloudProfiles.find((p) => p.id === probe.cloudProfileId) : undefined) ??
      data.cloudProfiles.find((p) => p.id === data.activeCloudId) ??
      data.cloudProfiles[0]!

    const cloudBaseUrl = probe.cloudBaseUrl?.trim() || targetProfile.baseUrl
    const cloudModel = probe.cloudModel?.trim() || targetProfile.model

    const storedResolved = resolveProfileApiKey(targetProfile)
    let apiKey = ''
    let cloudFromEnv = false
    if (typeof probe.cloudApiKey === 'string' && probe.cloudApiKey.trim().length > 0) {
      apiKey = normalizeApiKey(probe.cloudApiKey)
      cloudFromEnv = false
    } else {
      apiKey = storedResolved.apiKey
      cloudFromEnv = storedResolved.fromEnv
    }

    const ollamaProbe = await probeModels(ollamaBaseUrl, undefined, 1500)
    this.ollamaCache = { url: ollamaBaseUrl.replace(/\/+$/, ''), ok: ollamaProbe.ok, at: Date.now() }

    let ollamaMessage = ollamaProbe.ok
      ? `可达${ollamaProbe.latencyMs ? ` (${ollamaProbe.latencyMs}ms)` : ''}`
      : '未启动或不可达'
    if (ollamaProbe.ok && ollamaProbe.models.length > 0 && !ollamaProbe.models.includes(ollamaModel)) {
      ollamaMessage = `服务可达，但尚未拉取 ${ollamaModel}`
    }

    let cloudReachable = false
    let cloudMessage = '未配置密钥'
    let cloudModels: string[] = []
    let cloudLatencyMs: number | undefined

    if (apiKey) {
      const cloudProbe = await probeCloud(cloudBaseUrl, apiKey, cloudModel, {
        chatFallback: probe.deep === true,
        timeoutMs: probe.deep ? 12_000 : 8_000,
      })
      cloudReachable = cloudProbe.ok
      cloudModels = cloudProbe.models
      cloudLatencyMs = cloudProbe.latencyMs

      if (cloudProbe.ok) {
        const latencyTag = cloudProbe.latencyMs ? ` · ${cloudProbe.latencyMs}ms` : ''
        cloudMessage = `${cloudFromEnv ? '已连通（环境变量）' : '已连通'}${latencyTag}`
      } else if (cloudProbe.message === '密钥无效或未授权') {
        cloudMessage = '密钥无效或未授权'
      } else if (cloudProbe.message === '连不上') {
        cloudMessage = '网络未连通'
      } else {
        cloudMessage = cloudProbe.message
      }
      log('info', `探活 [${targetProfile.name}] -> ${cloudMessage}`)
    }

    return {
      ollama: ollamaProbe.ok,
      ollamaMessage,
      ollamaModels: ollamaProbe.models,
      ollamaLatencyMs: ollamaProbe.latencyMs,
      cloud: apiKey.length > 0,
      cloudFromEnv,
      cloudReachable,
      cloudMessage,
      cloudModels,
      cloudLatencyMs,
      activeCloudName: targetProfile.name,
    }
  }

  async execute(req: RunActionRequest): Promise<void> {
    this.inflight.get(req.requestId)?.abort()
    const controller = new AbortController()
    this.inflight.set(req.requestId, controller)
    const startedAt = performance.now()

    try {
      const data = getStoredData()
      const cloudCreds = effectiveCloudCredentials(data)
      const healthy = await this.ollamaHealthy(data.ollamaBaseUrl)

      const plan = planProviderChain({
        mode: data.routeMode,
        textLength: req.text.length,
        ollamaHealthy: healthy,
        cloudConfigured: cloudCreds.apiKey.length > 0,
        shortTextLimit: data.shortTextLimit,
        enableFallback: data.enableFallback,
      })

      const { actionName, messages } = resolveExecutionMessages({
        action: req.action,
        text: req.text,
        conversation: req.conversation,
        data,
      })

      const candidates = plan.fallback ? [plan.primary, plan.fallback] : [plan.primary]
      let finalOutput = ''
      let usedProvider = createProvider(candidates[0]!, data, cloudCreds)
      let fallbackUsed = false
      let lastErr: unknown = null

      for (let attempt = 0; attempt < candidates.length; attempt++) {
        const providerId = candidates[attempt]!
        const provider = createProvider(providerId, data, cloudCreds)
        usedProvider = provider
        fallbackUsed = attempt > 0
        let emittedTokens = 0

        log(
          'info',
          `执行 ${req.action}(${actionName}) -> ${provider.id}/${provider.model}${fallbackUsed ? ' [自动故障回退]' : ''} len=${req.text.length}`,
        )

        try {
          for await (const delta of provider.chat(messages, controller.signal)) {
            if (controller.signal.aborted) break
            emittedTokens++
            finalOutput += delta
            this.broadcast.onToken({ requestId: req.requestId, delta, kind: 'content' })
          }
          lastErr = null
          break
        } catch (err) {
          lastErr = err
          if (controller.signal.aborted || isAbortError(err)) {
            throw err
          }
          // 仅在尚未向气泡输出任何正文且存在备用通道时，执行无感自动回退
          const canRetryOnFallback = emittedTokens === 0 && attempt + 1 < candidates.length
          if (canRetryOnFallback) {
            log(
              'warn',
              `主通道 ${provider.id}/${provider.model} 请求失败 (${err instanceof Error ? err.message : String(err)})，自动切换至备用通道`,
            )
            if (provider.id === 'ollama') {
              this.ollamaCache = { url: data.ollamaBaseUrl.replace(/\/+$/, ''), ok: false, at: Date.now() }
            }
            continue
          }
          throw err
        }
      }

      if (lastErr) throw lastErr

      if (controller.signal.aborted) {
        this.broadcast.onDone({ requestId: req.requestId, aborted: true })
        return
      }

      const durationMs = Math.max(1, Math.round(performance.now() - startedAt))
      const providerLabel = `${usedProvider.name} · ${usedProvider.model}${fallbackUsed ? ' (回退)' : ''}`

      const entry: HistoryEntry = {
        id: randomUUID(),
        actionId: req.action,
        actionName,
        sourceText: req.text.slice(0, 2000),
        resultText: finalOutput,
        providerId: usedProvider.id,
        providerLabel,
        durationMs,
        createdAt: Date.now(),
      }
      const history = pushHistory(entry)
      this.broadcast.onHistoryChanged(history)

      this.broadcast.onDone({
        requestId: req.requestId,
        aborted: false,
        providerLabel,
        fallbackUsed,
        durationMs,
        historyEntry: entry,
      })
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) {
        this.broadcast.onDone({ requestId: req.requestId, aborted: true })
        return
      }
      const rawMsg = err instanceof Error ? err.message : String(err)
      log('error', `AI 执行失败: ${rawMsg}`)
      const message = toUserMessage(err)
      this.broadcast.onError({
        requestId: req.requestId,
        message,
        needsSetup: /控制台|密钥|API Key|Ollama|没有可用的模型/.test(message),
      })
    } finally {
      if (this.inflight.get(req.requestId) === controller) {
        this.inflight.delete(req.requestId)
      }
    }
  }
}
