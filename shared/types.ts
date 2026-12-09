export type RouteMode = 'auto' | 'ollama' | 'cloud'
export type ProviderKind = 'ollama' | 'cloud'
export type CloudPresetId = 'deepseek' | 'openai' | 'xai' | 'moonshot' | 'siliconflow' | 'custom'
export type SummaryStyle = '简洁' | '详细' | '要点' | '一句话'
export type BuiltinActionId = 'translate' | 'summarize' | 'explain' | 'polish'
export type ActionId = string
export type PetSkinId = 'neko' | 'mochi' | 'sprite'
export type PetState = 'idle' | 'notice' | 'thinking' | 'success' | 'error'
export type HubTab = 'models' | 'prompts' | 'history' | 'preferences'
export type TextKind = 'code' | 'cjk' | 'latin' | 'mixed'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface CloudProfileView {
  id: string
  preset: CloudPresetId
  name: string
  baseUrl: string
  model: string
  hasApiKey: boolean
  apiKeyMasked: string
  fromEnv: boolean
  envVarName?: string
}

export interface CloudProfilePatch {
  id: string
  preset?: CloudPresetId
  name?: string
  baseUrl?: string
  model?: string
  /**
   * undefined: 保持现有密钥不变
   * "": 清除已保存的本地密钥
   * 非空字符串: 更新并加密存储新密钥
   */
  apiKey?: string
}

export interface CustomAction {
  id: string
  name: string
  icon: string
  systemPrompt: string
  template: string
  enabled: boolean
}

export interface CustomActionInput {
  id?: string
  name: string
  icon?: string
  systemPrompt?: string
  template: string
  enabled?: boolean
}

export interface PromptView {
  id: ActionId
  name: string
  icon: string
  builtin: boolean
  enabled: boolean
  version: number
  systemPrompt: string
  template: string
  defaultTemplate: string
  customized: boolean
}

export interface HistoryEntry {
  id: string
  actionId: ActionId
  actionName: string
  sourceText: string
  resultText: string
  providerId: ProviderKind
  providerLabel: string
  durationMs: number
  createdAt: number
  pinned?: boolean
}

export interface AppSettingsView {
  routeMode: RouteMode
  enableFallback: boolean
  shortTextLimit: number
  ollamaBaseUrl: string
  ollamaModel: string
  activeCloudId: string
  cloudProfiles: CloudProfileView[]
  targetLang: string
  secondaryLang: string
  summaryStyle: SummaryStyle
  petSkin: PetSkinId
  clipboardEnabled: boolean
  minClipboardChars: number
  menuAutoHideSec: number
  windowPosition: { x: number; y: number } | null
  setupDismissed: boolean
}

export interface SettingsPatch {
  routeMode?: RouteMode
  enableFallback?: boolean
  shortTextLimit?: number
  ollamaBaseUrl?: string
  ollamaModel?: string
  activeCloudId?: string
  cloudProfile?: CloudProfilePatch
  targetLang?: string
  secondaryLang?: string
  summaryStyle?: SummaryStyle
  petSkin?: PetSkinId
  clipboardEnabled?: boolean
  minClipboardChars?: number
  menuAutoHideSec?: number
}

export interface ClipboardPayload {
  text: string
  truncated: boolean
  charCount: number
  kind: TextKind
  suggestedTargetLang: string
  recommendedAction: BuiltinActionId
}

export interface RunActionRequest {
  requestId: string
  /** 剪贴板动作 ID，或 'chat' 表示自由对话 / 追问 */
  action: ActionId
  /** 原始文本（首轮动作或提问文本） */
  text: string
  /** 多轮追问上下文（包含历史 user/assistant 消息） */
  conversation?: ChatMessage[]
}

export interface TokenEvent {
  requestId: string
  delta: string
  kind?: 'content' | 'reasoning'
}

export interface DoneEvent {
  requestId: string
  aborted: boolean
  providerLabel?: string
  fallbackUsed?: boolean
  durationMs?: number
  historyEntry?: HistoryEntry
}

export interface ErrorEvent {
  requestId: string
  message: string
  needsSetup?: boolean
}

export interface ProviderProbe {
  ollamaBaseUrl?: string
  ollamaModel?: string
  cloudProfileId?: string
  cloudBaseUrl?: string
  cloudModel?: string
  cloudApiKey?: string
  deep?: boolean
}

export interface ProviderStatus {
  ollama: boolean
  ollamaMessage: string
  ollamaModels: string[]
  ollamaLatencyMs?: number
  cloud: boolean
  cloudFromEnv: boolean
  cloudReachable: boolean
  cloudMessage: string
  cloudModels: string[]
  cloudLatencyMs?: number
  activeCloudName: string
}

export interface CursorSample {
  /** 光标相对于桌宠窗口左上角的 X 像素偏移 */
  relX: number
  /** 光标相对于桌宠窗口左上角的 Y 像素偏移 */
  relY: number
  winWidth: number
  winHeight: number
}

export interface SpriteManifest {
  available: boolean
  name: string
  fps: number
  canvas: { width: number; height: number }
  anchor: { x: number; y: number }
  frames: {
    idle: string[]
    notice: string[]
    thinkingStart: string[]
    thinkingLoop: string[]
    thinkingEnd: string[]
    success: string[]
    error: string[]
  }
}

export interface LogEntry {
  at: string
  level: 'info' | 'warn' | 'error'
  message: string
}
