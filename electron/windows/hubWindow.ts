import { BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { HubTab } from '../../shared/types'
import { log } from '../logger'

let hubWindow: BrowserWindow | null = null

export function getHubWindow(): BrowserWindow | null {
  return hubWindow && !hubWindow.isDestroyed() ? hubWindow : null
}

export function openHubWindow(tab: HubTab = 'models'): BrowserWindow {
  const existing = getHubWindow()
  if (existing) {
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
    existing.webContents.send('hub:tab', tab)
    return existing
  }

  const win = new BrowserWindow({
    width: 920,
    height: 660,
    minWidth: 760,
    minHeight: 540,
    title: '桌宠 AI 控制台',
    autoHideMenuBar: true,
    show: false,
    backgroundColor: '#f6f5fb',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  win.setMenuBarVisibility(false)

  win.once('ready-to-show', () => {
    win.show()
    win.focus()
  })

  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    log('error', `控制台窗口加载失败 ${code} ${description} ${url}`)
  })

  win.on('closed', () => {
    if (hubWindow === win) hubWindow = null
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (rendererUrl) {
    void win.loadURL(`${rendererUrl}?view=hub&tab=${encodeURIComponent(tab)}`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { view: 'hub', tab },
    })
  }

  hubWindow = win
  return win
}
