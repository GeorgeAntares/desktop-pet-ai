import { streamChatCompletions } from './sse'
import type { AIProvider } from './types'

export function createOllamaProvider(config: { baseUrl: string; model: string }): AIProvider {
  return {
    id: 'ollama',
    name: '本地 Ollama',
    model: config.model,
    chat(messages, signal) {
      return streamChatCompletions({
        baseUrl: config.baseUrl,
        model: config.model,
        messages,
        signal,
        firstByteTimeoutMs: 25_000,
        idleTimeoutMs: 45_000,
      })
    },
  }
}

export async function checkOllama(baseUrl: string, timeoutMs = 1500): Promise<boolean> {
  const root = baseUrl.replace(/\/+$/, '')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${root}/models`, { signal: controller.signal })
    return response.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
