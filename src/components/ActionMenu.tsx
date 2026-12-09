import { useEffect, useMemo, useState } from 'react'
import type {
  ActionId,
  ClipboardPayload,
  ImagePayload,
  PromptView,
  VisionActionId,
} from '../../shared/types'

const KIND_BADGES: Record<ClipboardPayload['kind'], string> = {
  code: '代码片段',
  cjk: '中文文本',
  latin: '外文文本',
  mixed: '混合文本',
}

export function ActionMenu({
  clip,
  imageClip,
  prompts,
  autoHideSec,
  onRunText,
  onFormatJson,
  onRunVision,
  onAskImage,
  onIgnore,
}: {
  clip: ClipboardPayload | null
  imageClip: ImagePayload | null
  prompts: PromptView[]
  autoHideSec: number
  onRunText: (actionId: ActionId) => void
  onFormatJson: () => void
  onRunVision: (actionId: VisionActionId) => void
  onAskImage: () => void
  onIgnore: () => void
}) {
  const [hovered, setHovered] = useState(false)
  const [progress, setProgress] = useState(100)

  const contentKey = imageClip ? imageClip.thumbnailUrl : clip?.text ?? ''

  useEffect(() => {
    if (autoHideSec <= 0) {
      setProgress(100)
      return
    }
    if (hovered) return

    const stepMs = 80
    const decrement = (stepMs / (autoHideSec * 1000)) * 100
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev - decrement
        if (next <= 0) {
          window.clearInterval(timer)
          onIgnore()
          return 0
        }
        return next
      })
    }, stepMs)

    return () => window.clearInterval(timer)
  }, [autoHideSec, hovered, onIgnore])

  useEffect(() => {
    setProgress(100)
  }, [contentKey])

  const orderedActions = useMemo(() => {
    const enabled = prompts.filter((p) => p.enabled)
    if (!clip) return enabled
    return [...enabled].sort((a, b) => {
      if (a.id === clip.recommendedAction) return -1
      if (b.id === clip.recommendedAction) return 1
      return 0
    })
  }, [prompts, clip])

  const previewLine = useMemo(() => {
    if (!clip) return ''
    const flat = clip.text.replace(/\s+/g, ' ').trim()
    return flat.length > 34 ? `${flat.slice(0, 34)}…` : flat
  }, [clip])

  if (imageClip) {
    return (
      <div
        className="menu-card hit"
        role="menu"
        aria-label="截图识图快捷动作"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div className="menu-meta">
          <span className="menu-badge">
            {imageClip.source === 'snip' ? '框选截图' : '剪贴板图片'}
          </span>
          <span className="menu-chars">
            {imageClip.width} × {imageClip.height}
          </span>
          <button type="button" className="menu-close" title="忽略 (Esc)" onClick={onIgnore}>
            ✕
          </button>
        </div>

        <div className="menu-img-wrap">
          <img src={imageClip.thumbnailUrl} alt="待识别截图预览" className="menu-img-thumb" />
        </div>

        <div className="menu-actions">
          <button
            type="button"
            className="menu-btn is-recommended"
            onClick={() => onRunVision('vision_explain')}
          >
            <span>解析画面/报错</span>
          </button>
          <button type="button" className="menu-btn" onClick={() => onRunVision('vision_ocr')}>
            <span>提取文字</span>
          </button>
          <button type="button" className="menu-btn" onClick={() => onRunVision('vision_translate')}>
            <span>翻译图中文字</span>
          </button>
          <button type="button" className="menu-btn" onClick={onAskImage}>
            <span>看图提问…</span>
          </button>
        </div>

        {autoHideSec > 0 && (
          <div className="menu-timer-track" aria-hidden="true">
            <div className="menu-timer-bar" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
          </div>
        )}
      </div>
    )
  }

  if (!clip) return null

  return (
    <div
      className="menu-card hit"
      role="menu"
      aria-label="剪贴板快捷动作"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="menu-meta">
        <span className="menu-badge">{clip.isJson ? 'JSON 数据' : KIND_BADGES[clip.kind]}</span>
        <span className="menu-chars">{clip.charCount} 字</span>
        <button type="button" className="menu-close" title="忽略 (Esc)" onClick={onIgnore}>
          ✕
        </button>
      </div>
      <div className="menu-preview" title={previewLine}>
        {previewLine}
      </div>
      <div className="menu-actions">
        {clip.isJson && (
          <button
            type="button"
            className="menu-btn is-instant"
            title="零延迟本地美化格式化 JSON"
            onClick={onFormatJson}
          >
            <span className="menu-icon">⚡</span>
            <span>格式化 JSON</span>
          </button>
        )}
        {orderedActions.map((item) => {
          const isRecommended = !clip.isJson && item.id === clip.recommendedAction
          const label = item.id === 'translate' ? `译为${clip.suggestedTargetLang}` : item.name
          return (
            <button
              key={item.id}
              type="button"
              className={`menu-btn${isRecommended ? ' is-recommended' : ''}`}
              onClick={() => onRunText(item.id)}
            >
              <span className="menu-icon">{item.icon}</span>
              <span>{label}</span>
            </button>
          )
        })}
      </div>
      {autoHideSec > 0 && (
        <div className="menu-timer-track" aria-hidden="true">
          <div className="menu-timer-bar" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
        </div>
      )}
    </div>
  )
}
