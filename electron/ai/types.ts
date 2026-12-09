import type { ChatMessage, ProviderKind } from '../../shared/types'

export interface AIProvider {
  id: ProviderKind
  name: string
  model: string
  chat(messages: ChatMessage[], signal?: AbortSignal): AsyncIterable<string>
}

export interface StreamChatOptions {
  baseUrl: string
  apiKey?: string
  model: string
  messages: ChatMessage[]
  signal?: AbortSignal
  firstByteTimeoutMs?: number
  idleTimeoutMs?: number
  fetchImpl?: typeof fetch
}
