import type {
  ActionId,
  AppSettingsView,
  ClipboardPayload,
  CursorSample,
  CustomActionInput,
  DoneEvent,
  ErrorEvent,
  HistoryEntry,
  HubTab,
  LogEntry,
  PromptView,
  ProviderProbe,
  ProviderStatus,
  RunActionRequest,
  SettingsPatch,
  SpriteManifest,
  TokenEvent,
} from './types'

export interface PetApi {
  // 剪贴板、热键与主进程事件推送
  onClipboard(cb: (payload: ClipboardPayload) => void): () => void
  onHotkey(cb: (payload: ClipboardPayload | null) => void): () => void
  onOpenChat(cb: () => void): () => void
  onSettingsChanged(cb: (settings: AppSettingsView) => void): () => void
  onHistoryChanged(cb: (items: HistoryEntry[]) => void): () => void
  onOpenHistoryEntry(cb: (entry: HistoryEntry) => void): () => void
  onHubTab(cb: (tab: HubTab) => void): () => void
  onCursor(cb: (sample: CursorSample) => void): () => void

  // AI 执行与流式响应
  runAction(req: RunActionRequest): Promise<{ requestId: string }>
  abort(requestId: string): Promise<void>
  onToken(cb: (event: TokenEvent) => void): () => void
  onDone(cb: (event: DoneEvent) => void): () => void
  onError(cb: (event: ErrorEvent) => void): () => void

  // 配置与模型探活
  getSettings(): Promise<AppSettingsView>
  saveSettings(patch: SettingsPatch): Promise<AppSettingsView>
  dismissSetup(): Promise<AppSettingsView>
  checkProviders(probe?: ProviderProbe): Promise<ProviderStatus>

  // 动作与 Prompt 工坊
  getPrompts(): Promise<PromptView[]>
  savePrompt(id: ActionId, template: string, systemPrompt?: string): Promise<PromptView[]>
  resetPrompt(id: ActionId): Promise<PromptView[]>
  saveCustomAction(input: CustomActionInput): Promise<PromptView[]>
  deleteCustomAction(id: string): Promise<PromptView[]>

  // 历史记录
  getHistory(): Promise<HistoryEntry[]>
  deleteHistory(id: string): Promise<HistoryEntry[]>
  clearHistory(): Promise<HistoryEntry[]>
  showHistoryInBubble(id: string): Promise<void>

  // 窗口、托盘联动与桌宠外观资源
  openHub(tab?: HubTab): Promise<void>
  resetPetPosition(): Promise<void>
  copyText(text: string): Promise<void>
  setClickThrough(ignore: boolean): void
  startDrag(): void
  moveDrag(): void
  endDrag(): void
  getSpriteManifest(): Promise<SpriteManifest>
  getLogs(): Promise<LogEntry[]>
}
