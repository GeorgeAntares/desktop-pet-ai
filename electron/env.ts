import { basename, resolve } from 'node:path'
import type { CloudPresetId } from '../shared/types'
import { normalizeApiKey } from './key'

export const PRESET_ENV_KEYS: Record<CloudPresetId, string[]> = {
  deepseek: ['DEEPSEEK_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  xai: ['XAI_API_KEY'],
  moonshot: ['MOONSHOT_API_KEY', 'KIMI_API_KEY'],
  siliconflow: ['SILICONFLOW_API_KEY'],
  custom: ['CLOUD_API_KEY', 'OPENAI_API_KEY', 'XAI_API_KEY'],
}

export function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed
    const eq = normalized.indexOf('=')
    if (eq < 1) continue
    const key = normalized.slice(0, eq).trim()
    let value = normalized.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

export function applyEnv(text: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const applied: string[] = []
  for (const [key, value] of Object.entries(parseEnv(text))) {
    if (env[key] !== undefined) continue
    env[key] = value
    applied.push(key)
  }
  return applied
}

export function resolveEnvApiKey(
  preset: CloudPresetId,
  env: NodeJS.ProcessEnv = process.env,
): { key: string; envVarName?: string } {
  const candidates = PRESET_ENV_KEYS[preset] ?? []
  for (const varName of candidates) {
    const val = normalizeApiKey(env[varName] ?? '')
    if (val) return { key: val, envVarName: varName }
  }
  return { key: '' }
}

export function envCandidates(input: {
  cwd: string
  appPath: string
  exeDir: string
  userData: string
}): string[] {
  const files = [
    resolve(input.cwd, '.env'),
    resolve(input.appPath, '.env'),
    resolve(input.exeDir, '.env'),
    resolve(input.userData, '.env'),
  ]
  if (basename(input.exeDir).toLowerCase() === 'win-unpacked') {
    files.push(resolve(input.exeDir, '..', '..', '.env'))
  }
  return [...new Set(files)]
}
