import { globalShortcut } from 'electron'

export interface ShortcutHandlers {
  onClipboardMenu: () => void
  onQuickChat: () => void
}

export function registerHotkeys(handlers: ShortcutHandlers): {
  menuHotkeyOk: boolean
  chatHotkeyOk: boolean
} {
  const menuHotkeyOk = globalShortcut.register('CommandOrControl+Shift+Space', handlers.onClipboardMenu)
  const chatHotkeyOk = globalShortcut.register('CommandOrControl+Alt+Space', handlers.onQuickChat)
  return { menuHotkeyOk, chatHotkeyOk }
}

export function unregisterHotkeys(): void {
  globalShortcut.unregisterAll()
}
