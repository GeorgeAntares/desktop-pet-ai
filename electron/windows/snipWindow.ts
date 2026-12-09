import { BrowserWindow, desktopCapturer, nativeImage, screen } from 'electron'
import { join } from 'node:path'
import type { ImagePayload, SnipSessionPayload } from '../../shared/types'
import { createThumbnailFromDataUrl } from '../clipboard'
import { log } from '../logger'

const snipWindows = new Map<string, BrowserWindow>()
const snipPayloads = new Map<string, SnipSessionPayload>()
let petWindowGetter: (() => BrowserWindow | null) | null = null
let restorePetAfterSnip = false
let closingAll = false

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function getActiveSnipSource(displayId?: string): SnipSessionPayload | null {
  if (displayId && snipPayloads.has(displayId)) {
    return snipPayloads.get(displayId) ?? null
  }
  const first = snipPayloads.values().next()
  return first.done ? null : first.value
}

function closeAllSnipWindows(): void {
  if (closingAll) return
  closingAll = true
  try {
    for (const win of snipWindows.values()) {
      if (!win.isDestroyed()) {
        win.close()
      }
    }
    snipWindows.clear()
    snipPayloads.clear()
    if (restorePetAfterSnip && petWindowGetter) {
      const petWin = petWindowGetter()
      if (petWin && !petWin.isDestroyed() && !petWin.isVisible()) {
        petWin.showInactive()
      }
    }
    restorePetAfterSnip = false
  } finally {
    closingAll = false
  }
}

export async function startSnipSession(getPetWindow: () => BrowserWindow | null): Promise<void> {
  petWindowGetter = getPetWindow
  if (snipWindows.size > 0) {
    const first = snipWindows.values().next().value
    if (first && !first.isDestroyed()) first.focus()
    return
  }

  const petWin = getPetWindow()
  const displays = screen.getAllDisplays()
  if (displays.length === 0) return

  const cursor = screen.getCursorScreenPoint()
  const activeDisplay = screen.getDisplayNearestPoint(cursor)

  restorePetAfterSnip = Boolean(petWin && !petWin.isDestroyed() && petWin.isVisible())
  if (restorePetAfterSnip && petWin) {
    petWin.hide()
    await delay(80)
  }

  try {
    // 取所有显示器中的最大物理分辨率作为捕获上限，保证主屏与副屏均清晰无拉伸
    const maxPhysW = Math.max(...displays.map((d) => Math.max(1, Math.round(d.bounds.width * d.scaleFactor))))
    const maxPhysH = Math.max(...displays.map((d) => Math.max(1, Math.round(d.bounds.height * d.scaleFactor))))

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: maxPhysW, height: maxPhysH },
    })

    if (sources.length === 0) {
      throw new Error('未能捕获屏幕画面')
    }

    const usedSourceIds = new Set<string>()
    const rendererUrl = process.env.ELECTRON_RENDERER_URL

    for (const display of displays) {
      const displayKey = String(display.id)
      let matched = sources.find((s) => s.display_id === displayKey && !usedSourceIds.has(s.id))
      if (!matched) {
        matched = sources.find((s) => !usedSourceIds.has(s.id))
      }
      if (!matched || matched.thumbnail.isEmpty()) continue
      usedSourceIds.add(matched.id)

      snipPayloads.set(displayKey, {
        screenDataUrl: matched.thumbnail.toDataURL(),
        scaleFactor: display.scaleFactor,
        width: display.bounds.width,
        height: display.bounds.height,
      })

      const win = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        frame: false,
        transparent: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        fullscreenable: false,
        enableLargerThanScreen: true,
        hasShadow: false,
        show: false,
        backgroundColor: '#0f0c1c',
        webPreferences: {
          preload: join(__dirname, '../preload/index.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      })

      win.setAlwaysOnTop(true, 'screen-saver')

      win.once('ready-to-show', () => {
        if (win.isDestroyed()) return
        // 在 Windows 跨不同缩放比多屏时，show 之后再次对齐目标显示器边界以防 DPI 偏移
        win.setBounds(display.bounds)
        if (display.id === activeDisplay.id) {
          win.show()
          win.focus()
        } else {
          win.showInactive()
        }
        win.setBounds(display.bounds)
      })

      win.on('closed', () => {
        snipWindows.delete(displayKey)
        snipPayloads.delete(displayKey)
        if (!closingAll && snipWindows.size > 0) {
          closeAllSnipWindows()
        } else if (snipWindows.size === 0 && restorePetAfterSnip) {
          const currentPet = getPetWindow()
          if (currentPet && !currentPet.isDestroyed() && !currentPet.isVisible()) {
            currentPet.showInactive()
          }
          restorePetAfterSnip = false
        }
      })

      if (rendererUrl) {
        void win.loadURL(`${rendererUrl}?view=snip&displayId=${encodeURIComponent(displayKey)}`)
      } else {
        void win.loadFile(join(__dirname, '../renderer/index.html'), {
          query: { view: 'snip', displayId: displayKey },
        })
      }

      snipWindows.set(displayKey, win)
    }

    if (snipWindows.size === 0) {
      throw new Error('未能初始化任何屏幕的截屏蒙层')
    }
  } catch (err) {
    log('error', `截屏启动失败: ${err instanceof Error ? err.message : String(err)}`)
    closeAllSnipWindows()
  }
}

export function finishSnipSession(
  dataUrl: string,
  width: number,
  height: number,
  onCaptured: (payload: ImagePayload) => void,
): void {
  closeAllSnipWindows()

  if (!dataUrl.startsWith('data:image/')) return
  const thumbnailUrl = createThumbnailFromDataUrl(nativeImage, dataUrl) ?? dataUrl
  onCaptured({
    dataUrl,
    thumbnailUrl,
    width,
    height,
    source: 'snip',
  })
}

export function cancelSnipSession(): void {
  closeAllSnipWindows()
}
