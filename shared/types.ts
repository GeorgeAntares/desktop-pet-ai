export type RouteMode = 'auto' | 'ollama' | 'cloud'
export type ProviderKind = 'ollama' | 'cloud'
export type CloudPresetId = 'deepseek' | 'openai' | 'xai' | 'moonshot' | 'siliconflow' | 'custom'
export type SummaryStyle = '简洁' | '详细' | '要点' | '一句话'
export type BuiltinActionId = 'translate' | 'summarize' | 'explain' | 'polish'
export type VisionActionId = 'vision_ocr' | 'vision_translate' | 'vision_explain'
export type ActionId = string
export type PetSkinId = 'neko' | 'mochi' | 'shiba' | 'sprite'
export type PetScale = 'sm' | 'md' | 'lg'
export type PetState = 'idle' | 'notice' | 'thinking' | 'success' | 'error'
export type HubTab = 'models' | 'prompts' | 'history' | 'preferences'
export type TextKind = 'code' | 'cjk' | 'latin' | 'mixed'

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | ChatContentPart[]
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
  firstTokenMs?: number
  createdAt: number
  pinned?: boolean
  starred?: boolean
  imageThumbnail?: string
}

export interface AppSettingsView {
  routeMode: RouteMode
  enableFallback: boolean
  shortTextLimit: number
  ollamaBaseUrl: string
  ollamaModel: string
  activeCloudId: string
  cloudProfiles: CloudProfileView[]
  /** 识图通道：'follow' 跟随当前主模型 | 'ollama' 本地视觉模型 | 云端预设 ID */
  visionChannel: string
  /** 识图专用模型名（留空则使用所选通道的默认模型） */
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
  visionChannel?: string
  visionModel?: string
  targetLang?: string
  secondaryLang?: string
  summaryStyle?: SummaryStyle
  petSkin?: PetSkinId
  petScale?: PetScale
  clipboardEnabled?: boolean
  imageClipboardEnabled?: boolean
  minClipboardChars?: number
  menuAutoHideSec?: number
  launchAtLogin?: boolean
}

export interface ClipboardPayload {
  text: string
  truncated: boolean
  charCount: number
  kind: TextKind
  isJson: boolean
  suggestedTargetLang: string
  recommendedAction: BuiltinActionId
}

export interface ImagePayload {
  dataUrl: string
  thumbnailUrl: string
  width: number
  height: number
  source: 'clipboard' | 'snip'
}

export interface SnipSessionPayload {
  screenDataUrl: string
  scaleFactor: number
  width: number
  height: number
}

export interface RunActionRequest {
  requestId: string
  /** 动作 ID、视觉动作 ID，或 'chat' 表示自由对话 / 追问 */
  action: ActionId
  /** 原始文本或提问文本 */
  text: string
  /** 可选图片 Data URL（多模态识图 / 框选截图提问） */
  imageDataUrl?: string
  /** 历史列表缩略图 Data URL */
  imageThumbnail?: string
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
  firstTokenMs?: number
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
  relX: number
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
