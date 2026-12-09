import { streamChatCompletions } from './sse'
import type { AIProvider } from './types'

export function createCloudProvider(config: {
  name?: string
  baseUrl: string
  model: string
  apiKey: string
}): AIProvider {
  return {
    id: 'cloud',
    name: config.name?.trim() ? `云端 ${config.name.trim()}` : '云端',
    model: config.model,
    chat(messages, signal) {
      return streamChatCompletions({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.model,
        messages,
        signal,
        firstByteTimeoutMs: 20_000,
        idleTimeoutMs: 35_000,
      })
    },
  }
}
