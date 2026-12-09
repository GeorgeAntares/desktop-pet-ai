import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { PetApi } from '../shared/api'
import type {
  AppSettingsView,
  ClipboardPayload,
  CursorSample,
  DoneEvent,
  ErrorEvent,
  HistoryEntry,
  HubTab,
  ImagePayload,
  TokenEvent,
} from '../shared/types'

function listen<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

let clickThrough: boolean | null = null

const api: PetApi = {
  onClipboard: (cb) => listen<ClipboardPayload>('clipboard:text', cb),
  onClipboardImage: (cb) => listen<ImagePayload>('clipboard:image', cb),
  onHotkey: (cb) => listen<ClipboardPayload | null>('hotkey:open', cb),
  onOpenChat: (cb) => listen<void>('chat:open', () => cb()),
  onSettingsChanged: (cb) => listen<AppSettingsView>('settings:changed', cb),
  onHistoryChanged: (cb) => listen<HistoryEntry[]>('history:changed', cb),
  onOpenHistoryEntry: (cb) => listen<HistoryEntry>('history:open-entry', cb),
  onHubTab: (cb) => listen<HubTab>('hub:tab', cb),
  onCursor: (cb) => listen<CursorSample>('pet:cursor', cb),

  startSnip: () => ipcRenderer.invoke('snip:start'),
  getSnipSource: (displayId) => ipcRenderer.invoke('snip:source', displayId ?? null),
  completeSnip: (dataUrl, width, height) => ipcRenderer.invoke('snip:complete', dataUrl, width, height),
  cancelSnip: () => ipcRenderer.invoke('snip:cancel'),

  runAction: (req) => ipcRenderer.invoke('ai:run', req),
  abort: (requestId) => ipcRenderer.invoke('ai:abort', requestId),
  onToken: (cb) => listen<TokenEvent>('ai:token', cb),
  onDone: (cb) => listen<DoneEvent>('ai:done', cb),
  onError: (cb) => listen<ErrorEvent>('ai:error', cb),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  dismissSetup: () => ipcRenderer.invoke('settings:dismiss-setup'),
  checkProviders: (probe) => ipcRenderer.invoke('providers:check', probe ?? null),

  getPrompts: () => ipcRenderer.invoke('prompts:get'),
  savePrompt: (id, template, systemPrompt) => ipcRenderer.invoke('prompts:save', id, template, systemPrompt),
  resetPrompt: (id) => ipcRenderer.invoke('prompts:reset', id),
  saveCustomAction: (input) => ipcRenderer.invoke('actions:save', input),
  deleteCustomAction: (id) => ipcRenderer.invoke('actions:delete', id),

  getHistory: () => ipcRenderer.invoke('history:get'),
  toggleStarHistory: (id) => ipcRenderer.invoke('history:star', id),
  deleteHistory: (id) => ipcRenderer.invoke('history:delete', id),
  clearHistory: (keepStarred) => ipcRenderer.invoke('history:clear', keepStarred === true),
  exportMarkdown: (markdown, suggestedName) => ipcRenderer.invoke('history:export-md', markdown, suggestedName),
  showHistoryInBubble: (id) => ipcRenderer.invoke('history:show-in-bubble', id),

  openHub: (tab) => ipcRenderer.invoke('hub:open', tab ?? 'models'),
  resetPetPosition: () => ipcRenderer.invoke('pet:reset-position'),
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  setClickThrough: (ignore) => {
    if (ignore === clickThrough) return
    clickThrough = ignore
    ipcRenderer.send('window:click-through', ignore)
  },
  startDrag: () => {
    clickThrough = false
    ipcRenderer.send('window:drag-start')
  },
  moveDrag: () => ipcRenderer.send('window:drag-move'),
  endDrag: () => ipcRenderer.send('window:drag-end'),
  getSpriteManifest: () => ipcRenderer.invoke('pet:sprite-manifest'),
  getLogs: () => ipcRenderer.invoke('logs:get'),
}

contextBridge.exposeInMainWorld('pet', api)
