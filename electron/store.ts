import { randomUUID } from 'node:crypto'
import Store from 'electron-store'
import type {
  ActionId,
  AppSettingsView,
  CloudPresetId,
  CloudProfileView,
  CustomAction,
  CustomActionInput,
  HistoryEntry,
  PetScale,
  PetSkinId,
  RouteMode,
  SettingsPatch,
  SummaryStyle,
} from '../shared/types'
import { decryptSecret, encryptSecret, maskApiKey } from './crypto'
import { resolveEnvApiKey } from './env'

export interface StoredCloudProfile {
  id: string
  preset: CloudPresetId
  name: string
  baseUrl: string
  model: string
  encryptedApiKey: string
}

export interface StoredPromptOverride {
  template?: string
  systemPrompt?: string
}

export interface StoredData {
  schemaVersion: number
  routeMode: RouteMode
  enableFallback: boolean
  shortTextLimit: number
  ollamaBaseUrl: string
  ollamaModel: string
  activeCloudId: string
  cloudProfiles: StoredCloudProfile[]
  visionChannel: string
  visionModel: string
  targetLang: string
  secondaryLang: string
  summaryStyle: SummaryStyle
  petSkin: PetSkinId
  petScale: PetScale
  clipboardEnabled: boolean
  imageClipboardEnabled: boolean
  minClipboardChars: number
  menuAutoHideSec: number
  launchAtLogin: boolean
  promptOverrides: Record<string, StoredPromptOverride>
  customActions: CustomAction[]
  windowPosition: { x: number; y: number } | null
  history: HistoryEntry[]
  setupDismissed: boolean
}

const ROUTE_MODES: RouteMode[] = ['auto', 'ollama', 'cloud']
const STYLES: SummaryStyle[] = ['简洁', '详细', '要点', '一句话']
const SKINS: PetSkinId[] = ['neko', 'mochi', 'shiba', 'sprite']
const SCALES: PetScale[] = ['sm', 'md', 'lg']
const MAX_HISTORY = 80

export function createDefaultCloudProfiles(): StoredCloudProfile[] {
  return [
    {
      id: 'deepseek',
      preset: 'deepseek',
      name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      encryptedApiKey: '',
    },
    {
      id: 'openai',
      preset: 'openai',
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      encryptedApiKey: '',
    },
    {
      id: 'xai',
      preset: 'xai',
      name: 'xAI Grok',
      baseUrl: 'https://api.x.ai/v1',
      model: 'grok-4.7',
      encryptedApiKey: '',
    },
    {
      id: 'moonshot',
      preset: 'moonshot',
      name: 'Kimi (Moonshot)',
      baseUrl: 'https://api.moonshot.cn/v1',
      model: 'moonshot-v1-8k',
      encryptedApiKey: '',
    },
    {
      id: 'siliconflow',
      preset: 'siliconflow',
      name: 'SiliconFlow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'Qwen/Qwen2.5-7B-Instruct',
      encryptedApiKey: '',
    },
    {
      id: 'custom',
      preset: 'custom',
      name: '自定义兼容服务',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      encryptedApiKey: '',
    },
  ]
}

export function createDefaultStoredData(): StoredData {
  return {
    schemaVersion: 3,
    routeMode: 'auto',
    enableFallback: true,
    shortTextLimit: 500,
    ollamaBaseUrl: 'http://127.0.0.1:11434/v1',
    ollamaModel: 'qwen2.5:7b',
    activeCloudId: 'deepseek',
    cloudProfiles: createDefaultCloudProfiles(),
    visionChannel: 'follow',
    visionModel: '',
    targetLang: '中文',
    secondaryLang: '英文',
    summaryStyle: '简洁',
    petSkin: 'neko',
    petScale: 'md',
    clipboardEnabled: true,
    imageClipboardEnabled: true,
    minClipboardChars: 2,
    menuAutoHideSec: 10,
    launchAtLogin: false,
    promptOverrides: {},
    customActions: [],
    windowPosition: null,
    history: [],
    setupDismissed: false,
  }
}

export function inferPresetFromUrl(baseUrl: string): CloudPresetId {
  const lower = baseUrl.toLowerCase()
  if (lower.includes('deepseek.com')) return 'deepseek'
  if (lower.includes('api.openai.com')) return 'openai'
  if (lower.includes('api.x.ai') || lower.includes('//x.ai')) return 'xai'
  if (lower.includes('moonshot.cn')) return 'moonshot'
  if (lower.includes('siliconflow.cn')) return 'siliconflow'
  return 'custom'
}

export function migrateStoreData(rawInput: Record<string, unknown>): StoredData {
  const defaults = createDefaultStoredData()
  const raw = rawInput ?? {}

  const routeMode = ROUTE_MODES.includes(raw.routeMode as RouteMode)
    ? (raw.routeMode as RouteMode)
    : defaults.routeMode
  const summaryStyle = STYLES.includes(raw.summaryStyle as SummaryStyle)
    ? (raw.summaryStyle as SummaryStyle)
    : defaults.summaryStyle
  const petSkin = SKINS.includes(raw.petSkin as PetSkinId)
    ? (raw.petSkin as PetSkinId)
    : defaults.petSkin
  const petScale = SCALES.includes(raw.petScale as PetScale)
    ? (raw.petScale as PetScale)
    : defaults.petScale

  let profiles = createDefaultCloudProfiles()
  let activeCloudId = typeof raw.activeCloudId === 'string' ? raw.activeCloudId : ''

  if (Array.isArray(raw.cloudProfiles) && raw.cloudProfiles.length > 0) {
    const incoming = new Map<string, StoredCloudProfile>()
    for (const item of raw.cloudProfiles) {
      if (!item || typeof item !== 'object') continue
      const p = item as Partial<StoredCloudProfile>
      if (typeof p.id !== 'string' || !p.id) continue
      incoming.set(p.id, {
        id: p.id,
        preset: (p.preset as CloudPresetId) || inferPresetFromUrl(p.baseUrl ?? ''),
        name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : p.id,
        baseUrl: cleanUrl(p.baseUrl ?? '', 'https://api.openai.com/v1'),
        model: typeof p.model === 'string' && p.model.trim() ? p.model.trim() : 'gpt-4o-mini',
        encryptedApiKey: typeof p.encryptedApiKey === 'string' ? p.encryptedApiKey : '',
      })
    }
    profiles = profiles.map((presetProfile) => incoming.get(presetProfile.id) ?? presetProfile)
    for (const [id, customProfile] of incoming.entries()) {
      if (!profiles.some((p) => p.id === id)) profiles.push(customProfile)
    }
  } else if (
    typeof raw.cloudBaseUrl === 'string' ||
    typeof raw.cloudModel === 'string' ||
    typeof raw.cloudApiKey === 'string'
  ) {
    const legacyUrl = cleanUrl(String(raw.cloudBaseUrl ?? 'https://api.x.ai/v1'), 'https://api.x.ai/v1')
    const legacyModel =
      typeof raw.cloudModel === 'string' && raw.cloudModel.trim() ? raw.cloudModel.trim() : 'grok-4.7'
    const legacyKey = typeof raw.cloudApiKey === 'string' ? raw.cloudApiKey : ''
    const matchedPreset = inferPresetFromUrl(legacyUrl)
    activeCloudId = matchedPreset
    profiles = profiles.map((p) =>
      p.id === matchedPreset
        ? {
            ...p,
            baseUrl: legacyUrl,
            model: legacyModel,
            encryptedApiKey: legacyKey ? encryptSecret(legacyKey) : p.encryptedApiKey,
          }
        : p,
    )
  }

  if (!activeCloudId || !profiles.some((p) => p.id === activeCloudId)) {
    const envMatched = profiles.find((p) => resolveEnvApiKey(p.preset).key.length > 0)
    activeCloudId = envMatched?.id ?? defaults.activeCloudId
  }

  const validVisionChannels = new Set(['follow', 'ollama', ...profiles.map((p) => p.id)])
  const visionChannel =
    typeof raw.visionChannel === 'string' && validVisionChannels.has(raw.visionChannel)
      ? raw.visionChannel
      : defaults.visionChannel
  const visionModel =
    typeof raw.visionModel === 'string' ? raw.visionModel.trim().slice(0, 120) : defaults.visionModel

  const promptOverrides: Record<string, StoredPromptOverride> = {}
  if (raw.promptOverrides && typeof raw.promptOverrides === 'object') {
    for (const [key, val] of Object.entries(raw.promptOverrides as Record<string, unknown>)) {
      if (typeof val === 'string' && val.trim()) {
        promptOverrides[key] = { template: val.trim() }
      } else if (val && typeof val === 'object') {
        const obj = val as StoredPromptOverride
        if (obj.template || obj.systemPrompt) {
          promptOverrides[key] = {
            template: typeof obj.template === 'string' ? obj.template : undefined,
            systemPrompt: typeof obj.systemPrompt === 'string' ? obj.systemPrompt : undefined,
          }
        }
      }
    }
  }

  let history: HistoryEntry[] = []
  if (Array.isArray(raw.history)) {
    history = (raw.history as HistoryEntry[]).slice(0, MAX_HISTORY)
  } else if (Array.isArray(raw.recent)) {
    history = (raw.recent as Array<Record<string, unknown>>)
      .filter((r) => r && typeof r.preview === 'string')
      .map((r) => ({
        id: randomUUID(),
        actionId: String(r.action ?? 'summarize'),
        actionName: r.action === 'translate' ? '翻译' : '总结',
        sourceText: String(r.preview ?? ''),
        resultText: '（旧版记录未保存输出正文）',
        providerId: r.providerId === 'ollama' ? ('ollama' as const) : ('cloud' as const),
        providerLabel: r.providerId === 'ollama' ? '本地 Ollama' : '云端模型',
        durationMs: 0,
        createdAt: typeof r.at === 'number' ? r.at : Date.now(),
      }))
  }

  const customActions: CustomAction[] = Array.isArray(raw.customActions)
    ? (raw.customActions as CustomAction[]).filter(
        (a) => a && typeof a.id === 'string' && typeof a.name === 'string' && typeof a.template === 'string',
      )
    : []

  return {
    schemaVersion: 3,
    routeMode,
    enableFallback: typeof raw.enableFallback === 'boolean' ? raw.enableFallback : defaults.enableFallback,
    shortTextLimit: clampInt(raw.shortTextLimit, 100, 6000, defaults.shortTextLimit),
    ollamaBaseUrl: cleanUrl(String(raw.ollamaBaseUrl ?? defaults.ollamaBaseUrl), defaults.ollamaBaseUrl),
    ollamaModel:
      typeof raw.ollamaModel === 'string' && raw.ollamaModel.trim()
        ? raw.ollamaModel.trim().slice(0, 120)
        : defaults.ollamaModel,
    activeCloudId,
    cloudProfiles: profiles,
    visionChannel,
    visionModel,
    targetLang:
      typeof raw.targetLang === 'string' && raw.targetLang.trim()
        ? raw.targetLang.trim().slice(0, 32)
        : defaults.targetLang,
    secondaryLang:
      typeof raw.secondaryLang === 'string' && raw.secondaryLang.trim()
        ? raw.secondaryLang.trim().slice(0, 32)
        : defaults.secondaryLang,
    summaryStyle,
    petSkin,
    petScale,
    clipboardEnabled:
      typeof raw.clipboardEnabled === 'boolean' ? raw.clipboardEnabled : defaults.clipboardEnabled,
    imageClipboardEnabled:
      typeof raw.imageClipboardEnabled === 'boolean'
        ? raw.imageClipboardEnabled
        : defaults.imageClipboardEnabled,
    minClipboardChars: clampInt(raw.minClipboardChars, 1, 200, defaults.minClipboardChars),
    menuAutoHideSec: clampInt(raw.menuAutoHideSec, 0, 60, defaults.menuAutoHideSec),
    launchAtLogin: typeof raw.launchAtLogin === 'boolean' ? raw.launchAtLogin : defaults.launchAtLogin,
    promptOverrides,
    customActions,
    windowPosition: isValidPosition(raw.windowPosition) ? raw.windowPosition : null,
    history,
    setupDismissed: Boolean(raw.setupDismissed),
  }
}

export function resolveProfileApiKey(
  profile: StoredCloudProfile,
  env: NodeJS.ProcessEnv = process.env,
): { apiKey: string; fromEnv: boolean; envVarName?: string } {
  const localKey = decryptSecret(profile.encryptedApiKey)
  if (localKey) {
    return { apiKey: localKey, fromEnv: false }
  }
  const envResolved = resolveEnvApiKey(profile.preset, env)
  if (envResolved.key) {
    return { apiKey: envResolved.key, fromEnv: true, envVarName: envResolved.envVarName }
  }
  return { apiKey: '', fromEnv: false }
}

export function toSettingsView(
  data: StoredData,
  env: NodeJS.ProcessEnv = process.env,
): AppSettingsView {
  const cloudProfiles: CloudProfileView[] = data.cloudProfiles.map((profile) => {
    const resolved = resolveProfileApiKey(profile, env)
    return {
      id: profile.id,
      preset: profile.preset,
      name: profile.name,
      baseUrl: profile.baseUrl,
      model: profile.model,
      hasApiKey: resolved.apiKey.length > 0,
      apiKeyMasked: resolved.fromEnv
        ? `环境变量 ${resolved.envVarName ?? ''}`.trim()
        : maskApiKey(resolved.apiKey),
      fromEnv: resolved.fromEnv,
      envVarName: resolved.envVarName,
    }
  })

  return {
    routeMode: data.routeMode,
    enableFallback: data.enableFallback,
    shortTextLimit: data.shortTextLimit,
    ollamaBaseUrl: data.ollamaBaseUrl,
    ollamaModel: data.ollamaModel,
    activeCloudId: data.activeCloudId,
    cloudProfiles,
    visionChannel: data.visionChannel,
    visionModel: data.visionModel,
    targetLang: data.targetLang,
    secondaryLang: data.secondaryLang,
    summaryStyle: data.summaryStyle,
    petSkin: data.petSkin,
    petScale: data.petScale,
    clipboardEnabled: data.clipboardEnabled,
    imageClipboardEnabled: data.imageClipboardEnabled,
    minClipboardChars: data.minClipboardChars,
    menuAutoHideSec: data.menuAutoHideSec,
    launchAtLogin: data.launchAtLogin,
    windowPosition: data.windowPosition,
    setupDismissed: data.setupDismissed,
  }
}

export function applySettingsPatch(current: StoredData, patch: SettingsPatch): StoredData {
  const next: StoredData = {
    ...current,
    cloudProfiles: current.cloudProfiles.map((p) => ({ ...p })),
  }

  if (patch.routeMode && ROUTE_MODES.includes(patch.routeMode)) next.routeMode = patch.routeMode
  if (typeof patch.enableFallback === 'boolean') next.enableFallback = patch.enableFallback
  if (patch.shortTextLimit !== undefined) {
    next.shortTextLimit = clampInt(patch.shortTextLimit, 100, 6000, current.shortTextLimit)
  }
  if (typeof patch.ollamaBaseUrl === 'string') {
    next.ollamaBaseUrl = cleanUrl(patch.ollamaBaseUrl, current.ollamaBaseUrl)
  }
  if (typeof patch.ollamaModel === 'string' && patch.ollamaModel.trim()) {
    next.ollamaModel = patch.ollamaModel.trim().slice(0, 120)
  }
  if (patch.cloudProfile && typeof patch.cloudProfile.id === 'string') {
    const patchProf = patch.cloudProfile
    const idx = next.cloudProfiles.findIndex((p) => p.id === patchProf.id)
    if (idx >= 0) {
      const target = { ...next.cloudProfiles[idx]! }
      if (typeof patchProf.name === 'string' && patchProf.name.trim()) {
        target.name = patchProf.name.trim().slice(0, 48)
      }
      if (typeof patchProf.baseUrl === 'string') {
        target.baseUrl = cleanUrl(patchProf.baseUrl, target.baseUrl)
      }
      if (typeof patchProf.model === 'string' && patchProf.model.trim()) {
        target.model = patchProf.model.trim().slice(0, 120)
      }
      if (typeof patchProf.apiKey === 'string') {
        target.encryptedApiKey = patchProf.apiKey.trim() ? encryptSecret(patchProf.apiKey) : ''
      }
      next.cloudProfiles[idx] = target
    }
  }
  if (typeof patch.activeCloudId === 'string' && next.cloudProfiles.some((p) => p.id === patch.activeCloudId)) {
    next.activeCloudId = patch.activeCloudId
  }
  if (typeof patch.visionChannel === 'string') {
    const allowed = new Set(['follow', 'ollama', ...next.cloudProfiles.map((p) => p.id)])
    if (allowed.has(patch.visionChannel)) next.visionChannel = patch.visionChannel
  }
  if (typeof patch.visionModel === 'string') {
    next.visionModel = patch.visionModel.trim().slice(0, 120)
  }
  if (typeof patch.targetLang === 'string' && patch.targetLang.trim()) {
    next.targetLang = patch.targetLang.trim().slice(0, 32)
  }
  if (typeof patch.secondaryLang === 'string' && patch.secondaryLang.trim()) {
    next.secondaryLang = patch.secondaryLang.trim().slice(0, 32)
  }
  if (patch.summaryStyle && STYLES.includes(patch.summaryStyle)) next.summaryStyle = patch.summaryStyle
  if (patch.petSkin && SKINS.includes(patch.petSkin)) next.petSkin = patch.petSkin
  if (patch.petScale && SCALES.includes(patch.petScale)) next.petScale = patch.petScale
  if (typeof patch.clipboardEnabled === 'boolean') next.clipboardEnabled = patch.clipboardEnabled
  if (typeof patch.imageClipboardEnabled === 'boolean') next.imageClipboardEnabled = patch.imageClipboardEnabled
  if (patch.minClipboardChars !== undefined) {
    next.minClipboardChars = clampInt(patch.minClipboardChars, 1, 200, current.minClipboardChars)
  }
  if (patch.menuAutoHideSec !== undefined) {
    next.menuAutoHideSec = clampInt(patch.menuAutoHideSec, 0, 60, current.menuAutoHideSec)
  }
  if (typeof patch.launchAtLogin === 'boolean') {
    next.launchAtLogin = patch.launchAtLogin
  }

  return next
}

// ─── 惰性单例磁盘存储 ───────────────────────────────────────────

let storeInstance: Store<StoredData> | null = null
let cachedData: StoredData | null = null

function ensureStore(): { store: Store<StoredData>; data: StoredData } {
  if (!storeInstance) {
    storeInstance = new Store<StoredData>({
      name: 'desktop-pet-ai',
      defaults: createDefaultStoredData(),
    })
  }
  if (!cachedData) {
    const raw = storeInstance.store as unknown as Record<string, unknown>
    const migrated = migrateStoreData(raw)
    cachedData = migrated
    storeInstance.clear()
    storeInstance.set(migrated)
  }
  return { store: storeInstance, data: cachedData }
}

function commitData(next: StoredData): StoredData {
  const { store } = ensureStore()
  cachedData = next
  store.set(next)
  return next
}

export function getStoredData(): StoredData {
  return ensureStore().data
}

export function getSettingsView(): AppSettingsView {
  return toSettingsView(getStoredData())
}

export function getActiveCloudProfile(data = getStoredData()): StoredCloudProfile {
  return data.cloudProfiles.find((p) => p.id === data.activeCloudId) ?? data.cloudProfiles[0]!
}

export function effectiveCloudCredentials(
  data = getStoredData(),
  profileId?: string,
): { profile: StoredCloudProfile; apiKey: string; fromEnv: boolean } {
  const profile =
    (profileId ? data.cloudProfiles.find((p) => p.id === profileId) : undefined) ??
    getActiveCloudProfile(data)
  const resolved = resolveProfileApiKey(profile)
  return { profile, apiKey: resolved.apiKey, fromEnv: resolved.fromEnv }
}

export function updateSettings(patch: SettingsPatch): AppSettingsView {
  const next = applySettingsPatch(getStoredData(), patch)
  commitData(next)
  return toSettingsView(next)
}

export function dismissSetup(): AppSettingsView {
  const next = { ...getStoredData(), setupDismissed: true }
  commitData(next)
  return toSettingsView(next)
}

export function setWindowPosition(position: { x: number; y: number } | null): void {
  if (position !== null && (!Number.isFinite(position.x) || !Number.isFinite(position.y))) return
  const normalized = position ? { x: Math.round(position.x), y: Math.round(position.y) } : null
  commitData({ ...getStoredData(), windowPosition: normalized })
}

export function setPromptOverride(
  id: ActionId,
  override: { template?: string; systemPrompt?: string } | null,
): void {
  const current = getStoredData()
  const promptOverrides = { ...current.promptOverrides }
  if (!override || (!override.template && !override.systemPrompt)) {
    delete promptOverrides[id]
  } else {
    promptOverrides[id] = override
  }
  commitData({ ...current, promptOverrides })
}

export function upsertCustomAction(input: CustomActionInput): CustomAction[] {
  const current = getStoredData()
  const name = input.name.trim().slice(0, 24)
  const template = input.template.trim().slice(0, 4000)
  if (!name) throw new Error('动作名称不能为空')
  if (!template) throw new Error('Prompt 模板不能为空')

  const icon = (input.icon?.trim() || name.slice(0, 1) || '⚡').slice(0, 4)
  const systemPrompt = (
    input.systemPrompt?.trim() || '你是桌面上的高效 AI 助手。请直接输出用户要求的结果，不要添加多余寒暄。'
  ).slice(0, 1000)
  const enabled = input.enabled ?? true

  const list = [...current.customActions]
  if (input.id) {
    const idx = list.findIndex((item) => item.id === input.id)
    if (idx >= 0) {
      list[idx] = { id: input.id, name, icon, systemPrompt, template, enabled }
      commitData({ ...current, customActions: list })
      return list
    }
  }

  const created: CustomAction = {
    id: `custom_${randomUUID().slice(0, 8)}`,
    name,
    icon,
    systemPrompt,
    template,
    enabled,
  }
  const nextList = [...list, created]
  commitData({ ...current, customActions: nextList })
  return nextList
}

export function removeCustomAction(id: string): CustomAction[] {
  const current = getStoredData()
  const nextList = current.customActions.filter((item) => item.id !== id)
  commitData({ ...current, customActions: nextList })
  return nextList
}

export function pushHistory(entry: HistoryEntry): HistoryEntry[] {
  const current = getStoredData()
  // 优先保留已收藏项不被挤出容量上限
  const others = current.history.filter((item) => item.id !== entry.id)
  const merged = [entry, ...others]
  let history = merged
  if (merged.length > MAX_HISTORY) {
    const starred = merged.filter((item) => item.starred)
    const unstarred = merged.filter((item) => !item.starred)
    history = [...starred, ...unstarred].slice(0, MAX_HISTORY).sort((a, b) => b.createdAt - a.createdAt)
  }
  commitData({ ...current, history })
  return history
}

export function getHistory(): HistoryEntry[] {
  return getStoredData().history
}

export function toggleHistoryStar(id: string): HistoryEntry[] {
  const current = getStoredData()
  const history = current.history.map((item) =>
    item.id === id ? { ...item, starred: !item.starred } : item,
  )
  commitData({ ...current, history })
  return history
}

export function deleteHistoryItem(id: string): HistoryEntry[] {
  const current = getStoredData()
  const history = current.history.filter((item) => item.id !== id)
  commitData({ ...current, history })
  return history
}

export function clearHistoryItems(keepStarred = false): HistoryEntry[] {
  const current = getStoredData()
  const history = keepStarred ? current.history.filter((item) => item.starred) : []
  commitData({ ...current, history })
  return history
}

function cleanUrl(url: string, fallback: string): string {
  const trimmed = url.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(trimmed)) return fallback
  return trimmed.slice(0, 300)
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(num)) return fallback
  return Math.min(Math.max(Math.round(num), min), max)
}

function isValidPosition(val: unknown): val is { x: number; y: number } {
  if (!val || typeof val !== 'object') return false
  const pos = val as { x?: unknown; y?: unknown }
  return typeof pos.x === 'number' && Number.isFinite(pos.x) && typeof pos.y === 'number' && Number.isFinite(pos.y)
}
