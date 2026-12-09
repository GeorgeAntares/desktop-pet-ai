import type { ProviderKind } from '../../shared/types'
import type { StoredCloudProfile, StoredData } from '../store'
import { createOllamaProvider } from './ollama'
import { createCloudProvider } from './openai-compat'
import type { AIProvider } from './types'

export function createProvider(
  id: ProviderKind,
  data: StoredData,
  cloud: { profile: StoredCloudProfile; apiKey: string },
): AIProvider {
  if (id === 'ollama') {
    return createOllamaProvider({
      baseUrl: data.ollamaBaseUrl,
      model: data.ollamaModel,
    })
  }
  return createCloudProvider({
    name: cloud.profile.name,
    baseUrl: cloud.profile.baseUrl,
    model: cloud.profile.model,
    apiKey: cloud.apiKey,
  })
}
