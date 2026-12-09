import { normalizeApiKey } from './key'

export interface SecretCipher {
  isAvailable(): boolean
  encrypt(plainText: string): Buffer
  decrypt(encrypted: Buffer): string
}

const DPAPI_PREFIX = 'dpapi:'
const B64_PREFIX = 'b64:'

let activeCipher: SecretCipher | null = null

export function setSecretCipher(cipher: SecretCipher | null): void {
  activeCipher = cipher
}

export function encryptSecret(rawValue: string, cipher: SecretCipher | null = activeCipher): string {
  const clean = normalizeApiKey(rawValue)
  if (!clean) return ''
  if (cipher && cipher.isAvailable()) {
    try {
      return `${DPAPI_PREFIX}${cipher.encrypt(clean).toString('base64')}`
    } catch {
      // 回退到编码封装，防止极端桌面环境密钥服务异常导致崩溃
    }
  }
  return `${B64_PREFIX}${Buffer.from(clean, 'utf8').toString('base64')}`
}

export function decryptSecret(storedValue: string, cipher: SecretCipher | null = activeCipher): string {
  if (!storedValue || typeof storedValue !== 'string') return ''
  const trimmed = storedValue.trim()
  if (!trimmed) return ''

  if (trimmed.startsWith(DPAPI_PREFIX)) {
    if (!cipher || !cipher.isAvailable()) return ''
    try {
      const buf = Buffer.from(trimmed.slice(DPAPI_PREFIX.length), 'base64')
      return normalizeApiKey(cipher.decrypt(buf))
    } catch {
      return ''
    }
  }

  if (trimmed.startsWith(B64_PREFIX)) {
    try {
      const decoded = Buffer.from(trimmed.slice(B64_PREFIX.length), 'base64').toString('utf8')
      return normalizeApiKey(decoded)
    } catch {
      return ''
    }
  }

  // 兼容 v0.1 旧版未加密明文存储的 API Key
  return normalizeApiKey(trimmed)
}

export function maskApiKey(rawKey: string): string {
  const clean = normalizeApiKey(rawKey)
  if (!clean) return ''
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••`
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`
}
