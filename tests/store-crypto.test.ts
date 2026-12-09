import { afterEach, describe, expect, it } from 'vitest'
import {
  decryptSecret,
  encryptSecret,
  maskApiKey,
  setSecretCipher,
  type SecretCipher,
} from '../electron/crypto'
import { applySettingsPatch, migrateStoreData, toSettingsView } from '../electron/store'

const mockDpapi: SecretCipher = {
  isAvailable: () => true,
  encrypt: (plain) => Buffer.from(plain.split('').reverse().join(''), 'utf8'),
  decrypt: (buf) => buf.toString('utf8').split('').reverse().join(''),
}

afterEach(() => {
  setSecretCipher(null)
})

describe('crypto secret storage', () => {
  it('encrypts with DPAPI cipher when available and never stores plaintext', () => {
    setSecretCipher(mockDpapi)
    const encrypted = encryptSecret('Bearer "sk-live-987654321"')
    expect(encrypted.startsWith('dpapi:')).toBe(true)
    expect(encrypted).not.toContain('sk-live')
    expect(decryptSecret(encrypted)).toBe('sk-live-987654321')
  })

  it('transparently reads legacy v0.1 plaintext keys and masks output', () => {
    expect(decryptSecret('sk-legacy-plain-key')).toBe('sk-legacy-plain-key')
    expect(maskApiKey('sk-1234567890abcdef')).toBe('sk-1••••cdef')
  })
})

describe('store v0.1 -> v2 migration and multi-profile isolation', () => {
  it('migrates v0.1 single cloud config, string promptOverrides, and recent items', () => {
    setSecretCipher(mockDpapi)
    const migrated = migrateStoreData({
      routeMode: 'auto',
      cloudBaseUrl: 'https://api.deepseek.com/v1/',
      cloudModel: 'deepseek-chat',
      cloudApiKey: 'sk-deepseek-secret99',
      promptOverrides: {
        summarize: '一句话总结：{{text}}',
      },
      recent: [
        {
          action: 'translate',
          preview: 'Hello world',
          providerId: 'cloud',
          at: 1700000000000,
        },
      ],
    })

    expect(migrated.schemaVersion).toBe(3)
    expect(migrated.activeCloudId).toBe('deepseek')

    const dsProfile = migrated.cloudProfiles.find((p) => p.id === 'deepseek')!
    expect(dsProfile.encryptedApiKey.startsWith('dpapi:')).toBe(true)
    expect(decryptSecret(dsProfile.encryptedApiKey)).toBe('sk-deepseek-secret99')
    expect(migrated.promptOverrides.summarize?.template).toBe('一句话总结：{{text}}')
    expect(migrated.history).toHaveLength(1)
    expect(migrated.history[0]?.sourceText).toBe('Hello world')

    const view = toSettingsView(migrated, {})
    const dsView = view.cloudProfiles.find((p) => p.id === 'deepseek')!
    expect(dsView.hasApiKey).toBe(true)
    expect(dsView.apiKeyMasked).toBe('sk-d••••et99')
  })

  it('preserves other profiles when switching or patching one cloud preset', () => {
    setSecretCipher(mockDpapi)
    let state = migrateStoreData({})
    state = applySettingsPatch(state, {
      activeCloudId: 'openai',
      cloudProfile: { id: 'openai', apiKey: 'sk-openai-11112222' },
    })
    state = applySettingsPatch(state, {
      activeCloudId: 'xai',
      cloudProfile: { id: 'xai', apiKey: 'xai-key-33334444' },
    })
    // apiKey 为 undefined 时不覆盖已有加密密钥
    state = applySettingsPatch(state, {
      cloudProfile: { id: 'openai', model: 'gpt-4.1-mini' },
    })

    const openai = state.cloudProfiles.find((p) => p.id === 'openai')!
    const xai = state.cloudProfiles.find((p) => p.id === 'xai')!
    expect(openai.model).toBe('gpt-4.1-mini')
    expect(decryptSecret(openai.encryptedApiKey)).toBe('sk-openai-11112222')
    expect(decryptSecret(xai.encryptedApiKey)).toBe('xai-key-33334444')
  })

  it('supports vision channel, shiba skin, scale, and autostart patches', () => {
    let state = migrateStoreData({})
    state = applySettingsPatch(state, {
      visionChannel: 'siliconflow',
      visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
      petSkin: 'shiba',
      petScale: 'lg',
      launchAtLogin: true,
    })
    expect(state.visionChannel).toBe('siliconflow')
    expect(state.visionModel).toBe('Qwen/Qwen2.5-VL-72B-Instruct')
    expect(state.petSkin).toBe('shiba')
    expect(state.petScale).toBe('lg')
    expect(state.launchAtLogin).toBe(true)
  })
})
