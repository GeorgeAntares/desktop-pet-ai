import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { BubbleState } from '../hooks/usePetSession'
import { MarkdownView } from './MarkdownView'

export function ResultBubble({
  bubble,
  onStop,
  onCopy,
  onRegenerate,
  onTogglePin,
  onSendChat,
  onClose,
  onConfigure,
}: {
  bubble: BubbleState
  onStop: () => void
  onCopy: () => Promise<void>
  onRegenerate: () => void
  onTogglePin: () => void
  onSendChat: (question: string) => void
  onClose: () => void
  onConfigure: () => void
}) {
  const [input, setInput] = useState('')
  const [copied, setCopied] = useState(false)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // 流式输出时平滑跟随到底部
  useEffect(() => {
    if (!bubble.streaming || !bodyRef.current) return
    bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [bubble.text, bubble.streaming])

  // 当作为“向桌宠提问”直接唤起时自动聚焦输入框
  useEffect(() => {
    if (bubble.autoFocusInput && inputRef.current) {
      inputRef.current.focus()
    }
  }, [bubble.autoFocusInput])

  async function handleCopy() {
    await onCopy()
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmed = input.trim()
    if (!trimmed || bubble.streaming) return
    setInput('')
    onSendChat(trimmed)
  }

  return (
    <section
      className={`bubble hit${bubble.error ? ' is-error' : ''}${bubble.pinned ? ' is-pinned' : ''}`}
      aria-live="polite"
    >
      <header className="bubble-head">
        <div className="bubble-title-group">
          <strong className="bubble-title">{bubble.title}</strong>
          {bubble.turns > 1 && <span className="bubble-turn-pill">{bubble.turns} 轮</span>}
        </div>
        <span className="bubble-actions">
          {bubble.streaming ? (
            <button type="button" className="btn-sm btn-danger" onClick={onStop}>
              停止
            </button>
          ) : (
            <>
              <button
                type="button"
                className={`btn-sm${bubble.pinned ? ' is-active' : ''}`}
                title={bubble.pinned ? '取消固定' : '固定气泡（复制新内容时不自动覆盖）'}
                onClick={onTogglePin}
              >
                {bubble.pinned ? '已钉住' : '钉住'}
              </button>
              {bubble.canRegenerate && (
                <button type="button" className="btn-sm" title="重新生成" onClick={onRegenerate}>
                  重试
                </button>
              )}
              {bubble.text.trim().length > 0 && (
                <button type="button" className="btn-sm" onClick={() => void handleCopy()}>
                  {copied ? '已复制 ✓' : '复制'}
                </button>
              )}
              {bubble.needsSetup && (
                <button type="button" className="btn-sm primary" onClick={onConfigure}>
                  去配置
                </button>
              )}
              <button type="button" className="btn-sm btn-ghost" title="关闭" onClick={onClose}>
                ✕
              </button>
            </>
          )}
        </span>
      </header>

      {bubble.truncated && <p className="hint">原文较长，已自动截取前 8000 字处理。</p>}

      {(bubble.text || bubble.streaming) && (
        <div className="bubble-body" ref={bodyRef}>
          <MarkdownView text={bubble.text} streaming={bubble.streaming} />
        </div>
      )}

      <form className="bubble-ask" onSubmit={handleSubmit}>
        <input
          ref={inputRef}
          value={input}
          disabled={bubble.streaming}
          placeholder={bubble.text ? '继续追问，回车发送…' : '输入问题向桌宠提问，回车发送…'}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="primary btn-sm" disabled={bubble.streaming || !input.trim()}>
          发送
        </button>
      </form>

      {(bubble.providerLabel || bubble.durationMs) && !bubble.streaming && (
        <footer className="bubble-foot">
          <span>{bubble.providerLabel}</span>
          {bubble.durationMs ? <span>{(bubble.durationMs / 1000).toFixed(1)}s</span> : null}
        </footer>
      )}
    </section>
  )
}
