import { globalShortcut } from 'electron'

export interface ShortcutHandlers {
  onClipboardMenu: () => void
  onQuickChat: () => void
  onScreenSnip: () => void
}

export function registerHotkeys(handlers: ShortcutHandlers): {
  menuHotkeyOk: boolean
  chatHotkeyOk: boolean
  snipHotkeyOk: boolean
} {
  const menuHotkeyOk = globalShortcut.register('CommandOrControl+Shift+Space', handlers.onClipboardMenu)
  const chatHotkeyOk = globalShortcut.register('CommandOrControl+Alt+Space', handlers.onQuickChat)
  const snipHotkeyOk = globalShortcut.register('CommandOrControl+Alt+S', handlers.onScreenSnip)
  return { menuHotkeyOk, chatHotkeyOk, snipHotkeyOk }
}

export function unregisterHotkeys(): void {
  globalShortcut.unregisterAll()
}
