import { useEffect, useMemo, useState } from 'react'
import type { ActionId, ClipboardPayload, PromptView } from '../../shared/types'

const KIND_BADGES: Record<ClipboardPayload['kind'], string> = {
  code: '代码片段',
  cjk: '中文文本',
  latin: '外文文本',
  mixed: '混合文本',
}

export function ActionMenu({
  clip,
  prompts,
  autoHideSec,
  onRun,
  onIgnore,
}: {
  clip: ClipboardPayload
  prompts: PromptView[]
  autoHideSec: number
  onRun: (actionId: ActionId) => void
  onIgnore: () => void
}) {
  const [hovered, setHovered] = useState(false)
  const [progress, setProgress] = useState(100)

  // 自动收起倒计时（鼠标移入悬停时自动暂停计时）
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

  // 当复制了新文本时重置倒计时进度条
  useEffect(() => {
    setProgress(100)
  }, [clip.text])

  const orderedActions = useMemo(() => {
    const enabled = prompts.filter((p) => p.enabled)
    return [...enabled].sort((a, b) => {
      if (a.id === clip.recommendedAction) return -1
      if (b.id === clip.recommendedAction) return 1
      return 0
    })
  }, [prompts, clip.recommendedAction])

  const previewLine = useMemo(() => {
    const flat = clip.text.replace(/\s+/g, ' ').trim()
    return flat.length > 34 ? `${flat.slice(0, 34)}…` : flat
  }, [clip.text])

  return (
    <div
      className="menu-card hit"
      role="menu"
      aria-label="剪贴板快捷动作"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="menu-meta">
        <span className="menu-badge">{KIND_BADGES[clip.kind]}</span>
        <span className="menu-chars">{clip.charCount} 字</span>
        <button type="button" className="menu-close" title="忽略 (Esc)" onClick={onIgnore}>
          ✕
        </button>
      </div>
      <div className="menu-preview" title={previewLine}>
        {previewLine}
      </div>
      <div className="menu-actions">
        {orderedActions.map((item) => {
          const isRecommended = item.id === clip.recommendedAction
          const label =
            item.id === 'translate' ? `译为${clip.suggestedTargetLang}` : item.name
          return (
            <button
              key={item.id}
              type="button"
              className={`menu-btn${isRecommended ? ' is-recommended' : ''}`}
              onClick={() => onRun(item.id)}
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
