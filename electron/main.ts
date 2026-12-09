import { app, BrowserWindow, safeStorage } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { AIService } from './ai/service'
import { readClipboardPayload, startClipboard, stopClipboard } from './clipboard'
import { setSecretCipher } from './crypto'
import { applyEnv, envCandidates } from './env'
import { registerIpc } from './ipc'
import { log } from './logger'
import { registerHotkeys, unregisterHotkeys } from './shortcut'
import { updateSettings } from './store'
import { createTray, type TrayController } from './tray'
import { getHubWindow, openHubWindow } from './windows/hubWindow'
import { createPetWindow, placePetWindow } from './windows/petWindow'

let petWin: BrowserWindow | null = null
let disposePetWin: (() => void) | null = null
let trayCtrl: TrayController | null = null
let quitting = false

function loadDotEnv(): void {
  const files = envCandidates({
    cwd: process.cwd(),
    appPath: app.getAppPath(),
    exeDir: dirname(process.execPath),
    userData: app.getPath('userData'),
  })
  for (const file of files) {
    if (!existsSync(file)) continue
    try {
      const applied = applyEnv(readFileSync(file, 'utf8'))
      const keyVars = applied.filter((k) => k.endsWith('_API_KEY'))
      if (keyVars.length > 0) {
        log('info', `已从 .env 载入环境变量: ${keyVars.join(', ')}`)
      }
    } catch {
      // 忽略无法读取的 .env
    }
  }
}

function broadcast(channel: string, payload: unknown): void {
  for (const win of [petWin, getHubWindow()]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload)
    }
  }
}

function sendToPet(channel: string, payload?: unknown): void {
  if (!petWin || petWin.isDestroyed()) return
  if (!petWin.isVisible()) petWin.showInactive()
  petWin.webContents.send(channel, payload)
}

const aiService = new AIService({
  onToken: (event) => sendToPet('ai:token', event),
  onDone: (event) => sendToPet('ai:done', event),
  onError: (event) => sendToPet('ai:error', event),
  onHistoryChanged: (items) => broadcast('history:changed', items),
})

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (petWin && !petWin.isDestroyed()) {
      petWin.showInactive()
      trayCtrl?.refresh()
    }
  })

  app.whenReady().then(() => {
    setSecretCipher({
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (plain) => safeStorage.encryptString(plain),
      decrypt: (buf) => safeStorage.decryptString(buf),
    })

    loadDotEnv()

    registerIpc({
      getPetWindow: () => petWin,
      aiService,
      onSettingsUpdated: () => trayCtrl?.refresh(),
      broadcast,
    })

    const created = createPetWindow({ isQuitting: () => quitting })
    petWin = created.window
    disposePetWin = created.dispose

    trayCtrl = createTray(petWin, {
      onTriggerClipboard: () => sendToPet('hotkey:open', readClipboardPayload()),
      onOpenChat: () => {
        if (petWin && !petWin.isDestroyed()) {
          petWin.show()
          petWin.focus()
          petWin.webContents.send('chat:open')
        }
      },
      onToggleClipboard: (enabled) => {
        const view = updateSettings({ clipboardEnabled: enabled })
        trayCtrl?.refresh()
        broadcast('settings:changed', view)
      },
      onOpenHub: (tab) => {
        openHubWindow(tab)
      },
      onResetPosition: () => {
        if (petWin && !petWin.isDestroyed()) {
          placePetWindow(petWin, true)
          petWin.showInactive()
        }
      },
      onQuit: () => {
        quitting = true
        app.quit()
      },
    })

    startClipboard(() => petWin)

    const { menuHotkeyOk, chatHotkeyOk } = registerHotkeys({
      onClipboardMenu: () => sendToPet('hotkey:open', readClipboardPayload()),
      onQuickChat: () => {
        if (petWin && !petWin.isDestroyed()) {
          petWin.show()
          petWin.focus()
          petWin.webContents.send('chat:open')
        }
      },
    })
    if (!menuHotkeyOk) log('warn', '全局热键 Ctrl+Shift+Space 注册失败（可能被其他程序占用）')
    if (!chatHotkeyOk) log('warn', '全局热键 Ctrl+Alt+Space 注册失败（可能被其他程序占用）')
  })

  app.on('will-quit', () => {
    unregisterHotkeys()
    stopClipboard()
    disposePetWin?.()
    aiService.abortAll()
  })

  app.on('window-all-closed', () => {
    // 桌宠与控制台隐藏后仍保持后台托盘常驻
  })
}
