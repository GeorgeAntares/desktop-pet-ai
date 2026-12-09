import { app, BrowserWindow, clipboard, dialog, ipcMain, screen } from 'electron'
import { writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type {
  ChatMessage,
  CustomActionInput,
  HubTab,
  ImagePayload,
  ProviderProbe,
  RunActionRequest,
  SettingsPatch,
} from '../shared/types'
import { defaultPrompts, isBuiltinAction, isVisionAction, listPromptViews } from './ai/prompt'
import type { AIService } from './ai/service'
import { noteOwnClipboard } from './clipboard'
import { getRecentLogs } from './logger'
import { loadSpriteManifest } from './sprite'
import {
  clearHistoryItems,
  deleteHistoryItem,
  dismissSetup,
  getHistory,
  getSettingsView,
  getStoredData,
  removeCustomAction,
  setPromptOverride,
  setWindowPosition,
  toggleHistoryStar,
  updateSettings,
  upsertCustomAction,
} from './store'
import { getHubWindow, openHubWindow } from './windows/hubWindow'
import { PET_WINDOW_HEIGHT, PET_WINDOW_WIDTH, placePetWindow } from './windows/petWindow'
import {
  cancelSnipSession,
  finishSnipSession,
  getActiveSnipSource,
  startSnipSession,
} from './windows/snipWindow'

const MAX_TEXT = 12_000
const MAX_IMAGE_DATA_LEN = 10_000_000
const MAX_TEMPLATE = 4_000
const HUB_TABS: HubTab[] = ['models', 'prompts', 'history', 'preferences']

export interface IpcContext {
  getPetWindow: () => BrowserWindow | null
  aiService: AIService
  onSettingsUpdated: () => void
  onImageCaptured: (payload: ImagePayload) => void
  broadcast: (channel: string, payload: unknown) => void
}

function readProbe(raw: unknown): ProviderProbe {
  if (!raw || typeof raw !== 'object') return {}
  const body = raw as ProviderProbe
  return {
    ollamaBaseUrl: typeof body.ollamaBaseUrl === 'string' ? body.ollamaBaseUrl : undefined,
    ollamaModel: typeof body.ollamaModel === 'string' ? body.ollamaModel : undefined,
    cloudProfileId: typeof body.cloudProfileId === 'string' ? body.cloudProfileId : undefined,
    cloudBaseUrl: typeof body.cloudBaseUrl === 'string' ? body.cloudBaseUrl : undefined,
    cloudModel: typeof body.cloudModel === 'string' ? body.cloudModel : undefined,
    cloudApiKey: typeof body.cloudApiKey === 'string' ? body.cloudApiKey : undefined,
    deep: body.deep === true,
  }
}

function parseRunRequest(raw: unknown): RunActionRequest {
  if (!raw || typeof raw !== 'object') throw new Error('无效请求')
  const body = raw as Partial<RunActionRequest>
  if (typeof body.requestId !== 'string' || body.requestId.trim().length === 0) {
    throw new Error('无效请求 ID')
  }
  if (typeof body.action !== 'string' || body.action.trim().length === 0) {
    throw new Error('缺少动作类型')
  }

  const action = body.action.trim()
  const hasImage = typeof body.imageDataUrl === 'string' && body.imageDataUrl.startsWith('data:image/')
  const text = typeof body.text === 'string' ? body.text : ''

  if (!hasImage && !isVisionAction(action) && text.trim().length === 0) {
    throw new Error('输入内容不能为空')
  }
  if (text.length > MAX_TEXT) {
    throw new Error(`文本超过 ${MAX_TEXT} 字上限`)
  }
  if (hasImage && body.imageDataUrl!.length > MAX_IMAGE_DATA_LEN) {
    throw new Error('截图体积过大，请缩小框选范围')
  }

  let conversation: ChatMessage[] | undefined
  if (Array.isArray(body.conversation)) {
    conversation = body.conversation
      .filter(
        (m): m is ChatMessage =>
          Boolean(m) &&
          (m.role === 'user' || m.role === 'assistant' || m.role === 'system') &&
          (typeof m.content === 'string' || Array.isArray(m.content)),
      )
      .slice(-16)
  }

  return {
    requestId: body.requestId,
    action,
    text,
    imageDataUrl: hasImage ? body.imageDataUrl : undefined,
    imageThumbnail:
      typeof body.imageThumbnail === 'string' && body.imageThumbnail.startsWith('data:image/')
        ? body.imageThumbnail.slice(0, 120_000)
        : undefined,
    conversation,
  }
}

function syncLoginItem(launchAtLogin: boolean): void {
  if (!app.isPackaged) return
  try {
    app.setLoginItemSettings({ openAtLogin: launchAtLogin })
  } catch {
    // 某些受限系统策略环境忽略开机启动注册错误
  }
}

export function registerIpc(ctx: IpcContext): void {
  ipcMain.handle('ai:run', (_event, raw: unknown) => {
    const req = parseRunRequest(raw)
    void ctx.aiService.execute(req)
    return { requestId: req.requestId }
  })

  ipcMain.handle('ai:abort', (_event, requestId: unknown) => {
    if (typeof requestId !== 'string') return
    ctx.aiService.abort(requestId)
  })

  ipcMain.handle('snip:start', async () => {
    await startSnipSession(ctx.getPetWindow)
  })

  ipcMain.handle('snip:source', (_event, displayId: unknown) =>
    getActiveSnipSource(typeof displayId === 'string' ? displayId : undefined),
  )

  ipcMain.handle('snip:complete', (_event, dataUrl: unknown, width: unknown, height: unknown) => {
    if (typeof dataUrl !== 'string') return
    const w = typeof width === 'number' && Number.isFinite(width) ? Math.round(width) : 0
    const h = typeof height === 'number' && Number.isFinite(height) ? Math.round(height) : 0
    finishSnipSession(dataUrl, w, h, ctx.onImageCaptured)
  })

  ipcMain.handle('snip:cancel', () => {
    cancelSnipSession()
  })

  ipcMain.handle('settings:get', () => getSettingsView())

  ipcMain.handle('settings:dismiss-setup', () => {
    const view = dismissSetup()
    ctx.broadcast('settings:changed', view)
    return view
  })

  ipcMain.handle('settings:save', (_event, patch: unknown) => {
    if (!patch || typeof patch !== 'object') throw new Error('无效设置参数')
    ctx.aiService.invalidateCache()
    const typedPatch = patch as SettingsPatch
    const view = updateSettings(typedPatch)
    if (typeof typedPatch.launchAtLogin === 'boolean') {
      syncLoginItem(view.launchAtLogin)
    }
    ctx.onSettingsUpdated()
    ctx.broadcast('settings:changed', view)
    return view
  })

  ipcMain.handle('providers:check', async (_event, raw: unknown) => {
    ctx.aiService.invalidateCache()
    return ctx.aiService.inspectProviders(readProbe(raw))
  })

  ipcMain.handle('prompts:get', () => listPromptViews(getStoredData()))

  ipcMain.handle('prompts:save', (_event, id: unknown, template: unknown, systemPrompt: unknown) => {
    if (typeof id !== 'string' || !id.trim()) throw new Error('未知 Prompt')
    if (typeof template !== 'string' || template.trim().length === 0) throw new Error('Prompt 不能为空')
    if (template.length > MAX_TEMPLATE) throw new Error('Prompt 模板过长')

    const normTpl = template.trim()
    const normSys = typeof systemPrompt === 'string' ? systemPrompt.trim().slice(0, 1200) : undefined

    if (isBuiltinAction(id)) {
      const base = defaultPrompts[id]
      const tplChanged = normTpl !== base.template.trim()
      const sysChanged = Boolean(normSys && normSys !== base.systemPrompt.trim())
      setPromptOverride(
        id,
        tplChanged || sysChanged
          ? {
              template: tplChanged ? normTpl : undefined,
              systemPrompt: sysChanged ? normSys : undefined,
            }
          : null,
      )
    } else {
      const existing = getStoredData().customActions.find((a) => a.id === id)
      if (!existing) throw new Error('未找到该自定义动作')
      upsertCustomAction({
        id: existing.id,
        name: existing.name,
        icon: existing.icon,
        enabled: existing.enabled,
        template: normTpl,
        systemPrompt: normSys ?? existing.systemPrompt,
      })
    }

    return listPromptViews(getStoredData())
  })

  ipcMain.handle('prompts:reset', (_event, id: unknown) => {
    if (typeof id !== 'string' || !isBuiltinAction(id)) throw new Error('仅内置动作支持恢复默认')
    setPromptOverride(id, null)
    return listPromptViews(getStoredData())
  })

  ipcMain.handle('actions:save', (_event, raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new Error('无效动作配置')
    upsertCustomAction(raw as CustomActionInput)
    return listPromptViews(getStoredData())
  })

  ipcMain.handle('actions:delete', (_event, id: unknown) => {
    if (typeof id !== 'string' || !id.trim()) throw new Error('无效动作 ID')
    removeCustomAction(id)
    return listPromptViews(getStoredData())
  })

  ipcMain.handle('history:get', () => getHistory())

  ipcMain.handle('history:star', (_event, id: unknown) => {
    if (typeof id !== 'string') return getHistory()
    const next = toggleHistoryStar(id)
    ctx.broadcast('history:changed', next)
    return next
  })

  ipcMain.handle('history:delete', (_event, id: unknown) => {
    if (typeof id !== 'string') return getHistory()
    const next = deleteHistoryItem(id)
    ctx.broadcast('history:changed', next)
    return next
  })

  ipcMain.handle('history:clear', (_event, keepStarred: unknown) => {
    const next = clearHistoryItems(keepStarred === true)
    ctx.broadcast('history:changed', next)
    return next
  })

  ipcMain.handle('history:export-md', async (_event, markdown: unknown, suggestedName: unknown) => {
    if (typeof markdown !== 'string' || !markdown.trim()) return false
    const defaultPath =
      typeof suggestedName === 'string' && suggestedName.trim()
        ? suggestedName.trim()
        : `桌宠AI导出-${new Date().toISOString().slice(0, 10)}.md`
    const parent = getHubWindow() ?? ctx.getPetWindow() ?? undefined
    const res = parent
      ? await dialog.showSaveDialog(parent, {
          title: '导出为 Markdown 文件',
          defaultPath,
          filters: [{ name: 'Markdown 文档', extensions: ['md'] }],
        })
      : await dialog.showSaveDialog({
          title: '导出为 Markdown 文件',
          defaultPath,
          filters: [{ name: 'Markdown 文档', extensions: ['md'] }],
        })
    if (res.canceled || !res.filePath) return false
    writeFileSync(res.filePath, markdown, 'utf8')
    return true
  })

  ipcMain.handle('history:show-in-bubble', (_event, id: unknown) => {
    if (typeof id !== 'string') return
    const entry = getHistory().find((item) => item.id === id)
    if (!entry) return
    const petWin = ctx.getPetWindow()
    if (!petWin || petWin.isDestroyed()) return
    petWin.showInactive()
    petWin.webContents.send('history:open-entry', entry)
  })

  ipcMain.handle('hub:open', (_event, rawTab: unknown) => {
    const tab = HUB_TABS.includes(rawTab as HubTab) ? (rawTab as HubTab) : 'models'
    openHubWindow(tab)
  })

  ipcMain.handle('pet:reset-position', () => {
    const petWin = ctx.getPetWindow()
    if (!petWin || petWin.isDestroyed()) return
    placePetWindow(petWin, true)
    petWin.showInactive()
  })

  ipcMain.handle('clipboard:write', (_event, text: unknown) => {
    if (typeof text !== 'string' || text.length === 0) throw new Error('没有可复制的内容')
    noteOwnClipboard(text)
    clipboard.writeText(text)
  })

  ipcMain.handle('pet:sprite-manifest', () => {
    const roots = [
      process.cwd(),
      app.getAppPath(),
      process.resourcesPath,
      dirname(process.execPath),
      app.getPath('userData'),
    ]
    return loadSpriteManifest([...new Set(roots)])
  })

  ipcMain.handle('logs:get', () => getRecentLogs())

  let dragAnchor: {
    cursorX: number
    cursorY: number
    winX: number
    winY: number
  } | null = null

  ipcMain.on('window:click-through', (event, ignore: unknown) => {
    const petWin = ctx.getPetWindow()
    if (!petWin || petWin.isDestroyed() || typeof ignore !== 'boolean') return
    if (event.sender !== petWin.webContents) return
    if (dragAnchor && ignore) return
    if (ignore) petWin.setIgnoreMouseEvents(true, { forward: true })
    else petWin.setIgnoreMouseEvents(false)
  })

  ipcMain.on('window:drag-start', (event) => {
    const petWin = ctx.getPetWindow()
    if (!petWin || petWin.isDestroyed() || event.sender !== petWin.webContents) return
    petWin.setIgnoreMouseEvents(false)
    const cursor = screen.getCursorScreenPoint()
    const [winX, winY] = petWin.getPosition()
    dragAnchor = {
      cursorX: cursor.x,
      cursorY: cursor.y,
      winX,
      winY,
    }
  })

  ipcMain.on('window:drag-move', (event) => {
    if (!dragAnchor) return
    const petWin = ctx.getPetWindow()
    if (!petWin || petWin.isDestroyed() || event.sender !== petWin.webContents) return
    const cursor = screen.getCursorScreenPoint()
    const nextX = Math.round(dragAnchor.winX + (cursor.x - dragAnchor.cursorX))
    const nextY = Math.round(dragAnchor.winY + (cursor.y - dragAnchor.cursorY))
    petWin.setBounds({
      x: nextX,
      y: nextY,
      width: PET_WINDOW_WIDTH,
      height: PET_WINDOW_HEIGHT,
    })
  })

  ipcMain.on('window:drag-end', (event) => {
    const petWin = ctx.getPetWindow()
    if (!dragAnchor) return
    dragAnchor = null
    if (!petWin || petWin.isDestroyed() || event.sender !== petWin.webContents) return
    const [x, y] = petWin.getPosition()
    setWindowPosition({ x, y })
  })
}
