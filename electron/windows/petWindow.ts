import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import type { CursorSample } from '../../shared/types'
import { log } from '../logger'
import { getStoredData, setWindowPosition } from '../store'

export const PET_WINDOW_WIDTH = 420
export const PET_WINDOW_HEIGHT = 640

export function clampPositionToDisplay(
  saved: { x: number; y: number } | null,
  size: { width: number; height: number },
): { x: number; y: number } {
  const primaryArea = screen.getPrimaryDisplay().workArea

  if (!saved) {
    return {
      x: Math.round(primaryArea.x + primaryArea.width - size.width - 24),
      y: Math.round(primaryArea.y + primaryArea.height - size.height - 24),
    }
  }

  // 多显示器感知：根据上次保存的坐标匹配所属屏幕，避免副屏重启后被强拉回主屏
  const matchedDisplay = screen.getDisplayMatching({
    x: saved.x,
    y: saved.y,
    width: size.width,
    height: size.height,
  })
  const area = matchedDisplay?.workArea ?? primaryArea

  const x = Math.min(Math.max(saved.x, area.x), area.x + area.width - size.width)
  const y = Math.min(Math.max(saved.y, area.y), area.y + area.height - size.height)
  return { x: Math.round(x), y: Math.round(y) }
}

export function placePetWindow(window: BrowserWindow, resetToPrimary = false): void {
  const saved = resetToPrimary ? null : getStoredData().windowPosition
  const bounds = window.getBounds()
  const pos = clampPositionToDisplay(saved, { width: bounds.width, height: bounds.height })
  window.setPosition(pos.x, pos.y)
  if (resetToPrimary) {
    setWindowPosition(pos)
  }
}

export function createPetWindow(options: { isQuitting: () => boolean }): {
  window: BrowserWindow
  dispose: () => void
} {
  let moveTimer: NodeJS.Timeout | null = null
  let cursorTimer: NodeJS.Timeout | null = null
  let lastCursorX = Number.NaN
  let lastCursorY = Number.NaN

  const window = new BrowserWindow({
    width: PET_WINDOW_WIDTH,
    height: PET_WINDOW_HEIGHT,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.setAlwaysOnTop(true, 'floating')

  window.webContents.on('did-fail-load', (_event, code, description, url) => {
    log('error', `桌宠窗口加载失败 ${code} ${description} ${url}`)
  })

  window.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level < 3) return
    log('error', `renderer ${sourceId}:${line} ${message}`)
  })

  window.once('ready-to-show', () => {
    placePetWindow(window)
    window.showInactive()
    window.setIgnoreMouseEvents(true, { forward: true })
    const bounds = window.getBounds()
    log('info', `桌宠已就绪 (${bounds.x},${bounds.y}) ${bounds.width}x${bounds.height}`)
  })

  window.on('moved', () => {
    if (moveTimer) clearTimeout(moveTimer)
    moveTimer = setTimeout(() => {
      if (window.isDestroyed()) return
      const [x, y] = window.getPosition()
      setWindowPosition({ x, y })
    }, 280)
  })

  window.on('close', (event) => {
    if (!options.isQuitting()) {
      event.preventDefault()
      window.hide()
    }
  })

  // 轻量级全局鼠标视线采样：仅在光标发生位移且桌宠可见时推送，空闲时零 IPC 开销
  cursorTimer = setInterval(() => {
    if (window.isDestroyed() || !window.isVisible()) return
    try {
      const pt = screen.getCursorScreenPoint()
      if (Math.abs(pt.x - lastCursorX) < 3 && Math.abs(pt.y - lastCursorY) < 3) return
      lastCursorX = pt.x
      lastCursorY = pt.y
      const bounds = window.getBounds()
      const sample: CursorSample = {
        relX: pt.x - bounds.x,
        relY: pt.y - bounds.y,
        winWidth: bounds.width,
        winHeight: bounds.height,
      }
      window.webContents.send('pet:cursor', sample)
    } catch {
      // 锁屏或显示设备切换瞬间忽略光标采样异常
    }
  }, 65)

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (rendererUrl) {
    void window.loadURL(`${rendererUrl}?view=pet`)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { view: 'pet' },
    })
  }

  const dispose = () => {
    if (moveTimer) clearTimeout(moveTimer)
    if (cursorTimer) clearInterval(cursorTimer)
    moveTimer = null
    cursorTimer = null
  }

  return { window, dispose }
}
