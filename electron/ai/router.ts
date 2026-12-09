import type { ProviderKind, RouteMode } from '../../shared/types'

export const SHORT_TEXT_LIMIT = 500

export class NoProviderError extends Error {
  constructor() {
    super('没有可用的模型')
    this.name = 'NoProviderError'
  }
}

export interface RouteInput {
  mode: RouteMode
  textLength: number
  ollamaHealthy: boolean
  cloudConfigured: boolean
  shortTextLimit?: number
  enableFallback?: boolean
}

export interface RoutePlan {
  primary: ProviderKind
  fallback: ProviderKind | null
}

export function planProviderChain(input: RouteInput): RoutePlan {
  const limit = input.shortTextLimit ?? SHORT_TEXT_LIMIT
  const allowFallback = input.enableFallback ?? true
  const available: Record<ProviderKind, boolean> = {
    ollama: input.ollamaHealthy,
    cloud: input.cloudConfigured,
  }

  let preferred: ProviderKind
  if (input.mode === 'ollama') preferred = 'ollama'
  else if (input.mode === 'cloud') preferred = 'cloud'
  else preferred = input.textLength <= limit ? 'ollama' : 'cloud'

  const other: ProviderKind = preferred === 'ollama' ? 'cloud' : 'ollama'

  if (available[preferred]) {
    const canFallback = allowFallback && available[other]
    return {
      primary: preferred,
      fallback: canFallback ? other : null,
    }
  }

  if (available[other]) {
    // 若用户显式锁定单侧且关闭了自动回退，则严格尊重锁定设置直接抛错；否则优雅降级到可用侧
    if (input.mode !== 'auto' && input.enableFallback === false) {
      throw new NoProviderError()
    }
    return {
      primary: other,
      fallback: null,
    }
  }

  throw new NoProviderError()
}

export function chooseProvider(input: RouteInput): ProviderKind {
  return planProviderChain(input).primary
}
