import { app, BrowserWindow, safeStorage } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { AIService } from './ai/service'
import {
  readClipboardImagePayload,
  readClipboardPayload,
  startClipboard,
  stopClipboard,
} from './clipboard'
import { setSecretCipher } from './crypto'
import { applyEnv, envCandidates } from './env'
import { registerIpc } from './ipc'
import { log } from './logger'
import { registerHotkeys, unregisterHotkeys } from './shortcut'
import { getSettingsView } from './store'
import { createTray, type TrayController } from './tray'
import { getHubWindow, openHubWindow } from './windows/hubWindow'
import { createPetWindow, placePetWindow } from './windows/petWindow'
import { startSnipSession } from './windows/snipWindow'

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

function triggerManualClipboard(): void {
  const textPayload = readClipboardPayload()
  if (textPayload) {
    sendToPet('hotkey:open', textPayload)
    return
  }
  const imgPayload = readClipboardImagePayload()
  if (imgPayload) {
    sendToPet('clipboard:image', imgPayload)
    return
  }
  sendToPet('hotkey:open', null)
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
      onImageCaptured: (payload) => sendToPet('clipboard:image', payload),
      broadcast,
    })

    const created = createPetWindow({ isQuitting: () => quitting })
    petWin = created.window
    disposePetWin = created.dispose

    trayCtrl = createTray(petWin, {
      onTriggerClipboard: triggerManualClipboard,
      onStartSnip: () => {
        void startSnipSession(() => petWin)
      },
      onOpenChat: () => {
        if (petWin && !petWin.isDestroyed()) {
          petWin.show()
          petWin.focus()
          petWin.webContents.send('chat:open')
        }
      },
      onSettingsMutated: () => {
        trayCtrl?.refresh()
        broadcast('settings:changed', getSettingsView())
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

    const { menuHotkeyOk, chatHotkeyOk, snipHotkeyOk } = registerHotkeys({
      onClipboardMenu: triggerManualClipboard,
      onQuickChat: () => {
        if (petWin && !petWin.isDestroyed()) {
          petWin.show()
          petWin.focus()
          petWin.webContents.send('chat:open')
        }
      },
      onScreenSnip: () => {
        void startSnipSession(() => petWin)
      },
    })
    if (!menuHotkeyOk) log('warn', '全局热键 Ctrl+Shift+Space 注册失败（可能被其他程序占用）')
    if (!chatHotkeyOk) log('warn', '全局热键 Ctrl+Alt+Space 注册失败（可能被其他程序占用）')
    if (!snipHotkeyOk) log('warn', '全局热键 Ctrl+Alt+S 注册失败（可能被其他程序占用）')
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
