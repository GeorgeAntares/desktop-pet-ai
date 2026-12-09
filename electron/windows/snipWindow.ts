import { BrowserWindow, desktopCapturer, nativeImage, screen } from 'electron'
import { join } from 'node:path'
import type { ImagePayload, SnipSessionPayload } from '../../shared/types'
import { createThumbnailFromDataUrl } from '../clipboard'
import { log } from '../logger'

let snipWin: BrowserWindow | null = null
let activeSnipPayload: SnipSessionPayload | null = null
let restorePetAfterSnip = false

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function getActiveSnipSource(): SnipSessionPayload | null {
  return activeSnipPayload
}

export async function startSnipSession(getPetWindow: () => BrowserWindow | null): Promise<void> {
  if (snipWin && !snipWin.isDestroyed()) {
    snipWin.focus()
    return
  }

  const petWin = getPetWindow()
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)

  restorePetAfterSnip = Boolean(petWin && !petWin.isDestroyed() && petWin.isVisible())
  if (restorePetAfterSnip && petWin) {
    petWin.hide()
    await delay(70)
  }

  try {
    const captureWidth = Math.max(1, Math.round(display.bounds.width * display.scaleFactor))
    const captureHeight = Math.max(1, Math.round(display.bounds.height * display.scaleFactor))

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: captureWidth, height: captureHeight },
    })

    const matched =
      sources.find((s) => s.display_id === String(display.id)) ?? sources[0]

    if (!matched || matched.thumbnail.isEmpty()) {
      throw new Error('未能捕获当前屏幕画面')
    }

    activeSnipPayload = {
      screenDataUrl: matched.thumbnail.toDataURL(),
      scaleFactor: display.scaleFactor,
      width: display.bounds.width,
      height: display.bounds.height,
    }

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
      win.setBounds(display.bounds)
      win.show()
      win.focus()
    })

    win.on('closed', () => {
      if (snipWin === win) {
        snipWin = null
        activeSnipPayload = null
      }
      if (restorePetAfterSnip) {
        const currentPet = getPetWindow()
        if (currentPet && !currentPet.isDestroyed() && !currentPet.isVisible()) {
          currentPet.showInactive()
        }
        restorePetAfterSnip = false
      }
    })

    const rendererUrl = process.env.ELECTRON_RENDERER_URL
    if (rendererUrl) {
      void win.loadURL(`${rendererUrl}?view=snip`)
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'), {
        query: { view: 'snip' },
      })
    }

    snipWin = win
  } catch (err) {
    log('error', `截屏启动失败: ${err instanceof Error ? err.message : String(err)}`)
    activeSnipPayload = null
    if (restorePetAfterSnip && petWin && !petWin.isDestroyed()) {
      petWin.showInactive()
    }
    restorePetAfterSnip = false
  }
}

export function finishSnipSession(
  dataUrl: string,
  width: number,
  height: number,
  onCaptured: (payload: ImagePayload) => void,
): void {
  const win = snipWin
  snipWin = null
  activeSnipPayload = null
  if (win && !win.isDestroyed()) {
    win.close()
  }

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
  const win = snipWin
  snipWin = null
  activeSnipPayload = null
  if (win && !win.isDestroyed()) {
    win.close()
  }
}
