import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { BubbleState } from '../hooks/usePetSession'
import { MarkdownView } from './MarkdownView'

function stripMarkdownForSpeech(md: string): string {
  return md
    .replace(/```[\w.+-]*\n([\s\S]*?)```/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*#{1,4}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^\s*[-*+•]\s+/gm, '')
    .trim()
}

export function ResultBubble({
  bubble,
  onStop,
  onCopy,
  onRegenerate,
  onTogglePin,
  onToggleStar,
  onSendChat,
  onClose,
  onConfigure,
}: {
  bubble: BubbleState
  onStop: () => void
  onCopy: () => Promise<void>
  onRegenerate: () => void
  onTogglePin: () => void
  onToggleStar: () => void
  onSendChat: (question: string) => void
  onClose: () => void
  onConfigure: () => void
}) {
  const [input, setInput] = useState('')
  const [copied, setCopied] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!bubble.streaming || !bodyRef.current) return
    bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [bubble.text, bubble.streaming])

  useEffect(() => {
    if (bubble.autoFocusInput && inputRef.current) {
      inputRef.current.focus()
    }
  }, [bubble.autoFocusInput])

  // 重新进入流式生成或卸载气泡时自动停止朗读
  useEffect(() => {
    if (bubble.streaming && typeof window.speechSynthesis !== 'undefined') {
      window.speechSynthesis.cancel()
      setSpeaking(false)
    }
  }, [bubble.streaming])

  useEffect(() => {
    return () => {
      if (typeof window.speechSynthesis !== 'undefined') {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  async function handleCopy() {
    await onCopy()
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  function handleToggleSpeak() {
    if (typeof window.speechSynthesis === 'undefined') return
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }
    const plain = stripMarkdownForSpeech(bubble.text)
    if (!plain) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(plain)
    const cjkCount = (plain.match(/[\u4e00-\u9fff]/g) ?? []).length
    utter.lang = cjkCount / Math.max(plain.length, 1) >= 0.15 ? 'zh-CN' : 'en-US'
    utter.rate = 1.05
    utter.onend = () => setSpeaking(false)
    utter.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(utter)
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
              {bubble.historyId && (
                <button
                  type="button"
                  className={`btn-sm${bubble.starred ? ' is-active' : ''}`}
                  title={bubble.starred ? '取消收藏' : '收藏这条结果'}
                  onClick={onToggleStar}
                >
                  {bubble.starred ? '★' : '☆'}
                </button>
              )}
              <button
                type="button"
                className={`btn-sm${bubble.pinned ? ' is-active' : ''}`}
                title={bubble.pinned ? '取消固定' : '固定气泡（复制新内容时不自动覆盖）'}
                onClick={onTogglePin}
              >
                {bubble.pinned ? '已钉' : '钉住'}
              </button>
              {bubble.text.trim().length > 0 && !bubble.error && typeof window.speechSynthesis !== 'undefined' && (
                <button
                  type="button"
                  className={`btn-sm${speaking ? ' is-active' : ''}`}
                  title={speaking ? '停止语音朗读' : '语音朗读结果'}
                  onClick={handleToggleSpeak}
                >
                  {speaking ? '停读' : '朗读'}
                </button>
              )}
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

      {bubble.imageThumbnail && (
        <div className="bubble-img-row">
          <img src={bubble.imageThumbnail} alt="关联截图" className="bubble-thumb" />
        </div>
      )}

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
          placeholder={
            bubble.imageThumbnail && !bubble.text
              ? '输入关于这张截图的问题，回车发送…'
              : bubble.text
                ? '继续追问，回车发送…'
                : '输入问题向桌宠提问，回车发送…'
          }
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="primary btn-sm" disabled={bubble.streaming || !input.trim()}>
          发送
        </button>
      </form>

      {(bubble.providerLabel || bubble.durationMs) && !bubble.streaming && (
        <footer className="bubble-foot">
          <span>{bubble.providerLabel}</span>
          <span>
            {bubble.firstTokenMs ? `首字 ${(bubble.firstTokenMs / 1000).toFixed(2)}s · ` : ''}
            {bubble.durationMs ? `总计 ${(bubble.durationMs / 1000).toFixed(1)}s` : ''}
          </span>
        </footer>
      )}
    </section>
  )
}
