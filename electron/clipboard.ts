import { clipboard, type BrowserWindow } from 'electron'
import { analyzeText } from '../shared/language'
import type { ClipboardPayload } from '../shared/types'
import { getStoredData } from './store'

const POLL_MS = 400
export const CLIPBOARD_LIMIT = 8000

let lastSeen = ''
let own = ''
let timer: NodeJS.Timeout | null = null

export function noteOwnClipboard(text: string): void {
  own = text
  lastSeen = text
}

export function buildClipboardPayload(rawText: string): ClipboardPayload | null {
  const trimmed = rawText.trim()
  if (!trimmed) return null

  const data = getStoredData()
  const truncated = rawText.length > CLIPBOARD_LIMIT
  const text = truncated ? rawText.slice(0, CLIPBOARD_LIMIT) : rawText
  const analysis = analyzeText(text, data.targetLang, data.secondaryLang)

  return {
    text,
    truncated,
    charCount: rawText.length,
    kind: analysis.kind,
    suggestedTargetLang: analysis.suggestedTargetLang,
    recommendedAction: analysis.recommendedAction,
  }
}

export function readClipboardPayload(): ClipboardPayload | null {
  let text = ''
  try {
    text = clipboard.readText()
  } catch {
    return null
  }
  if (!text.trim()) return null
  lastSeen = text
  return buildClipboardPayload(text)
}

export function startClipboard(getWindow: () => BrowserWindow | null): void {
  try {
    lastSeen = clipboard.readText()
  } catch {
    lastSeen = ''
  }

  timer = setInterval(() => {
    let text = ''
    try {
      text = clipboard.readText()
    } catch {
      return
    }

    const trimmed = text.trim()
    if (!trimmed || text === lastSeen) return

    // 先推进 lastSeen，确保免打扰期间或自身写入的内容在恢复监听后不会突兀补弹
    lastSeen = text
    if (text === own) return

    const data = getStoredData()
    if (!data.clipboardEnabled) return
    if (trimmed.length < data.minClipboardChars) return

    const win = getWindow()
    if (!win || win.isDestroyed() || !win.isVisible()) return

    const payload = buildClipboardPayload(text)
    if (payload) {
      win.webContents.send('clipboard:text', payload)
    }
  }, POLL_MS)
}

export function stopClipboard(): void {
  if (timer) clearInterval(timer)
  timer = null
}
