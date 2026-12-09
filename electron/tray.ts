import { Menu, Tray, nativeImage, type BrowserWindow, type NativeImage } from 'electron'
import type { HubTab } from '../shared/types'
import { getStoredData, updateSettings } from './store'

export interface TrayCallbacks {
  onTriggerClipboard: () => void
  onOpenChat: () => void
  onStartSnip: () => void
  onSettingsMutated: () => void
  onOpenHub: (tab: HubTab) => void
  onResetPosition: () => void
  onQuit: () => void
}

export interface TrayController {
  tray: Tray
  refresh: () => void
}

export function createTray(win: BrowserWindow, callbacks: TrayCallbacks): TrayController {
  const tray = new Tray(createPetIcon())

  const refresh = () => {
    if (tray.isDestroyed()) return
    const data = getStoredData()
    const visible = !win.isDestroyed() && win.isVisible()
    tray.setToolTip(`桌宠 AI · ${data.clipboardEnabled ? '剪贴板监听中' : '免打扰（已暂停监听）'}`)

    const menu = Menu.buildFromTemplate([
      {
        label: visible ? '隐藏桌宠' : '显示桌宠',
        click: () => {
          if (win.isDestroyed()) return
          if (win.isVisible()) win.hide()
          else win.showInactive()
          refresh()
        },
      },
      {
        label: '剪贴板快捷动作 (Ctrl+Shift+Space)',
        click: callbacks.onTriggerClipboard,
      },
      {
        label: '框选截屏识图 (Ctrl+Alt+S)',
        click: callbacks.onStartSnip,
      },
      {
        label: '向桌宠提问 (Ctrl+Alt+Space)',
        click: callbacks.onOpenChat,
      },
      { type: 'separator' },
      {
        label: '自动监听文本剪贴板',
        type: 'checkbox',
        checked: data.clipboardEnabled,
        click: (item) => {
          updateSettings({ clipboardEnabled: item.checked })
          callbacks.onSettingsMutated()
        },
      },
      {
        label: '自动响应截图剪贴板',
        type: 'checkbox',
        checked: data.imageClipboardEnabled,
        click: (item) => {
          updateSettings({ imageClipboardEnabled: item.checked })
          callbacks.onSettingsMutated()
        },
      },
      { type: 'separator' },
      {
        label: '切换形象',
        submenu: [
          {
            label: '星灵猫 (Neko)',
            type: 'radio',
            checked: data.petSkin === 'neko',
            click: () => {
              updateSettings({ petSkin: 'neko' })
              callbacks.onSettingsMutated()
            },
          },
          {
            label: '糯米团 (Mochi)',
            type: 'radio',
            checked: data.petSkin === 'mochi',
            click: () => {
              updateSettings({ petSkin: 'mochi' })
              callbacks.onSettingsMutated()
            },
          },
          {
            label: '豆眉柴柴 (Shiba)',
            type: 'radio',
            checked: data.petSkin === 'shiba',
            click: () => {
              updateSettings({ petSkin: 'shiba' })
              callbacks.onSettingsMutated()
            },
          },
          {
            label: '原创序列帧 (Sprite)',
            type: 'radio',
            checked: data.petSkin === 'sprite',
            click: () => {
              updateSettings({ petSkin: 'sprite' })
              callbacks.onSettingsMutated()
            },
          },
        ],
      },
      {
        label: '打开控制台与模型设置…',
        click: () => callbacks.onOpenHub('models'),
      },
      {
        label: '动作与 Prompt 工坊…',
        click: () => callbacks.onOpenHub('prompts'),
      },
      {
        label: '历史记录…',
        click: () => callbacks.onOpenHub('history'),
      },
      {
        label: '重置桌宠到右下角',
        click: callbacks.onResetPosition,
      },
      { type: 'separator' },
      { label: '退出', click: callbacks.onQuit },
    ])
    tray.setContextMenu(menu)
  }

  refresh()

  tray.on('double-click', () => {
    if (!win.isDestroyed()) {
      win.showInactive()
      refresh()
    }
  })

  return { tray, refresh }
}

function createPetIcon(): NativeImage {
  const size = 32
  const buf = Buffer.alloc(size * size * 4)

  const putPixel = (px: number, py: number, r: number, g: number, b: number, a = 255) => {
    if (px < 0 || px >= size || py < 0 || py >= size) return
    const i = (py * size + px) * 4
    buf[i] = b
    buf[i + 1] = g
    buf[i + 2] = r
    buf[i + 3] = a
  }

  const fillCircle = (cx: number, cy: number, radius: number, r: number, g: number, b: number) => {
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const dx = px - cx
        const dy = py - cy
        const distSq = dx * dx + dy * dy
        if (distSq <= radius * radius) {
          putPixel(px, py, r, g, b, 255)
        }
      }
    }
  }

  for (let y = 3; y <= 14; y++) {
    const half = Math.floor((y - 2) * 0.65)
    for (let x = 8 - half; x <= 8 + half; x++) putPixel(x, y, 108, 92, 248)
    for (let x = 23 - half; x <= 23 + half; x++) putPixel(x, y, 108, 92, 248)
  }

  fillCircle(15.5, 18.5, 11.2, 115, 99, 252)
  fillCircle(11, 17.5, 2.5, 255, 255, 255)
  fillCircle(20, 17.5, 2.5, 255, 255, 255)
  fillCircle(11.3, 17.8, 1.3, 35, 28, 72)
  fillCircle(20.3, 17.8, 1.3, 35, 28, 72)
  fillCircle(8, 21, 1.5, 255, 165, 195)
  fillCircle(23, 21, 1.5, 255, 165, 195)

  return nativeImage.createFromBitmap(buf, { width: size, height: size })
}
