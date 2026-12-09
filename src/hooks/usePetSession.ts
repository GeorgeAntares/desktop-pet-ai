import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ActionId,
  AppSettingsView,
  ChatMessage,
  ClipboardPayload,
  HistoryEntry,
  HubTab,
  PetState,
  PromptView,
} from '../../shared/types'

export type { PetState }

export interface BubbleState {
  title: string
  text: string
  streaming: boolean
  error: boolean
  truncated: boolean
  pinned: boolean
  turns: number
  canRegenerate: boolean
  autoFocusInput?: boolean
  needsSetup?: boolean
  providerLabel?: string
  durationMs?: number
}

interface LastRequestContext {
  action: ActionId
  text: string
  title: string
  truncated: boolean
  conversation?: ChatMessage[]
}

export function usePetSession(enabled = true) {
  const [petState, setPetState] = useState<PetState>('idle')
  const [settings, setSettings] = useState<AppSettingsView | null>(null)
  const [prompts, setPrompts] = useState<PromptView[]>([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [clip, setClip] = useState<ClipboardPayload | null>(null)
  const [bubble, setBubble] = useState<BubbleState | null>(null)

  const requestRef = useRef<string | null>(null)
  const bubbleRef = useRef<BubbleState | null>(null)
  const conversationRef = useRef<ChatMessage[]>([])
  const lastRequestRef = useRef<LastRequestContext | null>(null)

  bubbleRef.current = bubble

  const refreshPrompts = useCallback(async () => {
    try {
      const list = await window.pet.getPrompts()
      setPrompts(list)
    } catch {
      // 忽略瞬态读取失败
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    let alive = true

    void (async () => {
      const [initSettings, initPrompts, status] = await Promise.all([
        window.pet.getSettings(),
        window.pet.getPrompts(),
        window.pet.checkProviders(),
      ])
      if (!alive) return
      setSettings(initSettings)
      setPrompts(initPrompts)

      if (!initSettings.setupDismissed && !status.ollama && !status.cloud) {
        setBubble({
          title: '欢迎使用桌宠 AI',
          text: '还没有检测到本地 Ollama 或云端 API Key。\n\n点击右上角 **去配置** 即可在控制台接入 DeepSeek、OpenAI、xAI 或本地模型。',
          streaming: false,
          error: false,
          truncated: false,
          pinned: false,
          turns: 1,
          canRegenerate: false,
          needsSetup: true,
        })
      }
    })()

    return () => {
      alive = false
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return

    const showClip = (payload: ClipboardPayload | null, fromManualHotkey: boolean) => {
      if (!payload?.text.trim()) {
        if (fromManualHotkey) {
          setMenuOpen(false)
          setBubble({
            title: '剪贴板为空',
            text: '当前剪贴板没有文本内容，你也可以直接在下方输入框向我提问。',
            streaming: false,
            error: false,
            truncated: false,
            pinned: false,
            turns: 0,
            canRegenerate: false,
            autoFocusInput: true,
          })
        }
        return
      }
      setClip(payload)
      void refreshPrompts()
      setMenuOpen(true)
      setPetState((state) => (state === 'thinking' ? state : 'notice'))
    }

    const offClip = window.pet.onClipboard((payload) => {
      // 若当前气泡被用户钉住或正在流式输出，则不打断阅读（除非手动按快捷键）
      if (bubbleRef.current?.pinned || bubbleRef.current?.streaming) return
      showClip(payload, false)
    })
    const offHotkey = window.pet.onHotkey((payload) => showClip(payload, true))
    const offChat = window.pet.onOpenChat(() => {
      setMenuOpen(false)
      conversationRef.current = []
      setBubble({
        title: '向桌宠提问',
        text: '',
        streaming: false,
        error: false,
        truncated: false,
        pinned: false,
        turns: 0,
        canRegenerate: false,
        autoFocusInput: true,
      })
    })
    const offSettings = window.pet.onSettingsChanged((next) => {
      setSettings(next)
      void refreshPrompts()
    })
    const offOpenHistory = window.pet.onOpenHistoryEntry((entry: HistoryEntry) => {
      setMenuOpen(false)
      conversationRef.current = [
        { role: 'user', content: entry.sourceText },
        { role: 'assistant', content: entry.resultText },
      ]
      lastRequestRef.current = {
        action: entry.actionId,
        text: entry.sourceText,
        title: entry.actionName,
        truncated: false,
      }
      setBubble({
        title: entry.actionName,
        text: entry.resultText,
        streaming: false,
        error: false,
        truncated: false,
        pinned: false,
        turns: 1,
        canRegenerate: true,
        providerLabel: entry.providerLabel,
        durationMs: entry.durationMs,
      })
    })

    const offToken = window.pet.onToken(({ requestId, delta }) => {
      if (requestId !== requestRef.current) return
      setBubble((current) => (current ? { ...current, text: current.text + delta } : current))
    })

    const offDone = window.pet.onDone(({ requestId, aborted, providerLabel, durationMs }) => {
      if (requestId !== requestRef.current) return
      requestRef.current = null
      setBubble((current) => {
        if (!current) return current
        const finalContent = aborted
          ? current.text
            ? `${current.text}\n\n*（已停止生成）*`
            : '*（已停止生成）*'
          : current.text
        if (!aborted && !finalContent.trim()) {
          return {
            ...current,
            text: '模型没有返回有效文本。',
            streaming: false,
            error: true,
            providerLabel,
            durationMs,
          }
        }
        if (!aborted && finalContent.trim()) {
          conversationRef.current = [
            ...conversationRef.current,
            { role: 'assistant', content: finalContent },
          ]
        }
        return {
          ...current,
          text: finalContent,
          streaming: false,
          providerLabel,
          durationMs,
        }
      })
      setPetState(aborted ? 'idle' : 'success')
    })

    const offError = window.pet.onError(({ requestId, message, needsSetup }) => {
      if (requestId !== requestRef.current) return
      requestRef.current = null
      setBubble((current) => ({
        title: current?.title ?? '出错了',
        text: message,
        streaming: false,
        error: true,
        truncated: current?.truncated ?? false,
        pinned: current?.pinned ?? false,
        turns: current?.turns ?? 1,
        canRegenerate: Boolean(lastRequestRef.current),
        needsSetup: needsSetup ?? /控制台|设置|API Key|Ollama|没有可用的模型/.test(message),
      }))
      setPetState('error')
    })

    return () => {
      offClip()
      offHotkey()
      offChat()
      offSettings()
      offOpenHistory()
      offToken()
      offDone()
      offError()
    }
  }, [enabled, refreshPrompts])

  useEffect(() => {
    if (!enabled) return
    if (petState !== 'success' && petState !== 'error') return
    const timer = window.setTimeout(() => {
      setPetState((state) => (state === 'success' || state === 'error' ? 'idle' : state))
    }, 2600)
    return () => window.clearTimeout(timer)
  }, [enabled, petState])

  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (menuOpen) {
        setMenuOpen(false)
        setPetState((s) => (s === 'notice' ? 'idle' : s))
      } else if (bubble && !bubble.pinned && !bubble.streaming) {
        setBubble(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled, menuOpen, bubble])

  const dispatchRequest = useCallback(async (ctx: LastRequestContext, turnsCount: number, keepPinned = false) => {
    if (requestRef.current) void window.pet.abort(requestRef.current)
    const requestId = crypto.randomUUID()
    requestRef.current = requestId
    lastRequestRef.current = ctx

    setMenuOpen(false)
    setPetState('thinking')
    setBubble({
      title: ctx.title,
      text: '',
      streaming: true,
      error: false,
      truncated: ctx.truncated,
      pinned: keepPinned,
      turns: turnsCount,
      canRegenerate: true,
    })

    try {
      await window.pet.runAction({
        requestId,
        action: ctx.action,
        text: ctx.text,
        conversation: ctx.conversation,
      })
    } catch (err) {
      requestRef.current = null
      setPetState('error')
      setBubble({
        title: ctx.title,
        text: err instanceof Error ? err.message : '请求未能发出',
        streaming: false,
        error: true,
        truncated: ctx.truncated,
        pinned: keepPinned,
        turns: turnsCount,
        canRegenerate: true,
        needsSetup: true,
      })
    }
  }, [])

  const run = useCallback(
    async (action: ActionId) => {
      if (!clip?.text.trim()) return
      const promptMeta = prompts.find((p) => p.id === action)
      const title =
        action === 'translate'
          ? `译为${clip.suggestedTargetLang}`
          : promptMeta?.name ?? '处理结果'

      conversationRef.current = [{ role: 'user', content: `[${title}]\n${clip.text}` }]
      await dispatchRequest(
        {
          action,
          text: clip.text,
          title,
          truncated: clip.truncated,
        },
        1,
        bubbleRef.current?.pinned ?? false,
      )
    },
    [clip, prompts, dispatchRequest],
  )

  const sendChat = useCallback(
    async (question: string) => {
      const trimmed = question.trim()
      if (!trimmed) return
      const nextHistory: ChatMessage[] = [...conversationRef.current, { role: 'user', content: trimmed }]
      conversationRef.current = nextHistory
      const userTurnCount = nextHistory.filter((m) => m.role === 'user').length
      const title = userTurnCount > 1 ? '连续追问' : '桌宠问答'

      await dispatchRequest(
        {
          action: 'chat',
          text: trimmed,
          title,
          truncated: false,
          conversation: nextHistory,
        },
        userTurnCount,
        bubbleRef.current?.pinned ?? false,
      )
    },
    [dispatchRequest],
  )

  const regenerate = useCallback(async () => {
    const last = lastRequestRef.current
    if (!last) return
    // 若最后一条会话是上一次的 assistant 回复，移除后再重试
    if (
      conversationRef.current.length > 0 &&
      conversationRef.current[conversationRef.current.length - 1]?.role === 'assistant'
    ) {
      conversationRef.current = conversationRef.current.slice(0, -1)
    }
    const turns = Math.max(1, conversationRef.current.filter((m) => m.role === 'user').length)
    await dispatchRequest(last, turns, bubbleRef.current?.pinned ?? false)
  }, [dispatchRequest])

  const ignore = useCallback(() => {
    setMenuOpen(false)
    setPetState((state) => (state === 'thinking' ? state : 'idle'))
  }, [])

  const stop = useCallback(() => {
    if (requestRef.current) void window.pet.abort(requestRef.current)
  }, [])

  const copyResult = useCallback(async () => {
    if (!bubbleRef.current?.text.trim()) return
    await window.pet.copyText(bubbleRef.current.text)
  }, [])

  const togglePin = useCallback(() => {
    setBubble((cur) => (cur ? { ...cur, pinned: !cur.pinned } : cur))
  }, [])

  const closeBubble = useCallback(() => {
    if (requestRef.current) void window.pet.abort(requestRef.current)
    setBubble(null)
    conversationRef.current = []
  }, [])

  const openChatBubble = useCallback(() => {
    setMenuOpen(false)
    if (bubbleRef.current && !bubbleRef.current.error) {
      setBubble((cur) => (cur ? { ...cur, autoFocusInput: true } : cur))
      return
    }
    conversationRef.current = []
    setBubble({
      title: '向桌宠提问',
      text: '',
      streaming: false,
      error: false,
      truncated: false,
      pinned: false,
      turns: 0,
      canRegenerate: false,
      autoFocusInput: true,
    })
  }, [])

  const toggleClipboard = useCallback(async () => {
    const nextEnabled = !(settings?.clipboardEnabled ?? true)
    const updated = await window.pet.saveSettings({ clipboardEnabled: nextEnabled })
    setSettings(updated)
  }, [settings])

  const openHub = useCallback((tab: HubTab = 'models') => {
    void window.pet.openHub(tab)
  }, [])

  return {
    petState,
    settings,
    prompts,
    clip,
    menuOpen,
    bubble,
    run,
    sendChat,
    regenerate,
    ignore,
    stop,
    copyResult,
    togglePin,
    closeBubble,
    openChatBubble,
    toggleClipboard,
    openHub,
  }
}
