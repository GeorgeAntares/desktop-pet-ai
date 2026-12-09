import { clipboard, type BrowserWindow, type NativeImage } from 'electron'
import { analyzeText } from '../shared/language'
import type { ClipboardPayload, ImagePayload } from '../shared/types'
import { getStoredData } from './store'

const POLL_MS = 450
export const CLIPBOARD_LIMIT = 8000
const MAX_VISION_EDGE = 1440
const THUMB_EDGE = 180

let lastSeenText = ''
let lastSeenImgSig = ''
let ownText = ''
let timer: NodeJS.Timeout | null = null

export function noteOwnClipboard(text: string): void {
  ownText = text
  lastSeenText = text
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
    isJson: analysis.isJson,
    suggestedTargetLang: analysis.suggestedTargetLang,
    recommendedAction: analysis.recommendedAction,
  }
}

function fastImageSignature(img: NativeImage): string {
  if (img.isEmpty()) return ''
  const size = img.getSize()
  if (size.width < 8 || size.height < 8) return ''
  const bmp = img.toBitmap()
  if (bmp.length === 0) return ''
  // 均匀采样 12 个字节构造微秒级指纹，避免每 450ms 做昂贵的 PNG 编码
  const samples: number[] = []
  const step = Math.max(1, Math.floor(bmp.length / 12))
  for (let i = 0; i < bmp.length && samples.length < 12; i += step) {
    samples.push(bmp[i] ?? 0)
  }
  return `${size.width}x${size.height}:${bmp.length}:${samples.join(',')}`
}

export function encodeNativeImagePayload(
  img: NativeImage,
  source: ImagePayload['source'],
): ImagePayload | null {
  if (img.isEmpty()) return null
  const orig = img.getSize()
  if (orig.width < 8 || orig.height < 8) return null

  let working = img
  const longest = Math.max(orig.width, orig.height)
  if (longest > MAX_VISION_EDGE) {
    working =
      orig.width >= orig.height
        ? img.resize({ width: MAX_VISION_EDGE, quality: 'good' })
        : img.resize({ height: MAX_VISION_EDGE, quality: 'good' })
  }
  const finalSize = working.getSize()
  const dataUrl = `data:image/jpeg;base64,${working.toJPEG(86).toString('base64')}`

  const thumb =
    orig.width >= orig.height
      ? img.resize({ width: Math.min(orig.width, THUMB_EDGE), quality: 'good' })
      : img.resize({ height: Math.min(orig.height, THUMB_EDGE), quality: 'good' })
  const thumbnailUrl = `data:image/jpeg;base64,${thumb.toJPEG(72).toString('base64')}`

  return {
    dataUrl,
    thumbnailUrl,
    width: finalSize.width,
    height: finalSize.height,
    source,
  }
}

export function createThumbnailFromDataUrl(
  imgHelper: { createFromDataURL(dataUrl: string): NativeImage },
  dataUrl: string,
): string | undefined {
  try {
    const img = imgHelper.createFromDataURL(dataUrl)
    if (img.isEmpty()) return undefined
    const size = img.getSize()
    const thumb =
      size.width >= size.height
        ? img.resize({ width: Math.min(size.width, THUMB_EDGE), quality: 'good' })
        : img.resize({ height: Math.min(size.height, THUMB_EDGE), quality: 'good' })
    return `data:image/jpeg;base64,${thumb.toJPEG(72).toString('base64')}`
  } catch {
    return undefined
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
  lastSeenText = text
  return buildClipboardPayload(text)
}

export function readClipboardImagePayload(): ImagePayload | null {
  try {
    const formats = clipboard.availableFormats()
    if (!formats.some((f) => f.startsWith('image/'))) return null
    const img = clipboard.readImage()
    const sig = fastImageSignature(img)
    if (!sig) return null
    lastSeenImgSig = sig
    return encodeNativeImagePayload(img, 'clipboard')
  } catch {
    return null
  }
}

export function startClipboard(getWindow: () => BrowserWindow | null): void {
  try {
    lastSeenText = clipboard.readText()
    const formats = clipboard.availableFormats()
    if (formats.some((f) => f.startsWith('image/'))) {
      lastSeenImgSig = fastImageSignature(clipboard.readImage())
    }
  } catch {
    lastSeenText = ''
    lastSeenImgSig = ''
  }

  timer = setInterval(() => {
    const data = getStoredData()
    let text = ''
    try {
      text = clipboard.readText()
    } catch {
      return
    }

    const trimmed = text.trim()
    if (trimmed) {
      if (text === lastSeenText) return
      lastSeenText = text
      if (text === ownText) return
      if (!data.clipboardEnabled || trimmed.length < data.minClipboardChars) return

      const win = getWindow()
      if (!win || win.isDestroyed() || !win.isVisible()) return
      const payload = buildClipboardPayload(text)
      if (payload) win.webContents.send('clipboard:text', payload)
      return
    }

    // 剪贴板当前非文本时，按需轻量检查是否为新复制的图片/截图
    try {
      const formats = clipboard.availableFormats()
      if (!formats.some((f) => f.startsWith('image/'))) return
      const img = clipboard.readImage()
      const sig = fastImageSignature(img)
      if (!sig || sig === lastSeenImgSig) return
      lastSeenImgSig = sig
      if (!data.clipboardEnabled || !data.imageClipboardEnabled) return

      const win = getWindow()
      if (!win || win.isDestroyed() || !win.isVisible()) return
      const payload = encodeNativeImagePayload(img, 'clipboard')
      if (payload) win.webContents.send('clipboard:image', payload)
    } catch {
      // 忽略瞬态剪贴板占用异常
    }
  }, POLL_MS)
}

export function stopClipboard(): void {
  if (timer) clearInterval(timer)
  timer = null
}
