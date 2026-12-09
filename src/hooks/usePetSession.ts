import { useCallback, useEffect, useRef, useState } from 'react'
import { formatJsonText } from '../../shared/language'
import type {
  ActionId,
  AppSettingsView,
  ChatMessage,
  ClipboardPayload,
  HistoryEntry,
  HubTab,
  ImagePayload,
  PetSkinId,
  PetState,
  PromptView,
  VisionActionId,
} from '../../shared/types'

export type { PetState }

export interface BubbleState {
  title: string
  text: string
  streaming: boolean
  error: boolean
  truncated: boolean
  pinned: boolean
  starred: boolean
  historyId?: string
  imageThumbnail?: string
  turns: number
  canRegenerate: boolean
  autoFocusInput?: boolean
  needsSetup?: boolean
  providerLabel?: string
  durationMs?: number
  firstTokenMs?: number
}

interface LastRequestContext {
  action: ActionId
  text: string
  title: string
  truncated: boolean
  imageDataUrl?: string
  imageThumbnail?: string
  conversation?: ChatMessage[]
}

const SKIN_CYCLE: PetSkinId[] = ['neko', 'mochi', 'shiba']

export function usePetSession(enabled = true) {
  const [petState, setPetState] = useState<PetState>('idle')
  const [settings, setSettings] = useState<AppSettingsView | null>(null)
  const [prompts, setPrompts] = useState<PromptView[]>([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [clip, setClip] = useState<ClipboardPayload | null>(null)
  const [imageClip, setImageClip] = useState<ImagePayload | null>(null)
  const [bubble, setBubble] = useState<BubbleState | null>(null)
  const [externalToast, setExternalToast] = useState<string | null>(null)

  const requestRef = useRef<string | null>(null)
  const bubbleRef = useRef<BubbleState | null>(null)
  const activeImageRef = useRef<ImagePayload | null>(null)
  const conversationRef = useRef<ChatMessage[]>([])
  const lastRequestRef = useRef<LastRequestContext | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  bubbleRef.current = bubble

  const showPetToast = useCallback((msg: string, durationMs = 3200) => {
    setExternalToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => {
      setExternalToast(null)
    }, durationMs)
  }, [])

  const refreshPrompts = useCallback(async () => {
    try {
      const list = await window.pet.getPrompts()
      setPrompts(list)
    } catch {
      // 忽略瞬态读取失败
    }
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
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
          starred: false,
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
            text: '当前剪贴板没有文本或图片，你也可以直接在下方输入框向我提问，或按 `Ctrl+Alt+S` 框选屏幕识图。',
            streaming: false,
            error: false,
            truncated: false,
            pinned: false,
            starred: false,
            turns: 0,
            canRegenerate: false,
            autoFocusInput: true,
          })
        }
        return
      }
      setImageClip(null)
      setClip(payload)
      void refreshPrompts()
      setMenuOpen(true)
      setPetState((state) => (state === 'thinking' ? state : 'notice'))
    }

    const showImage = (payload: ImagePayload) => {
      if (payload.source === 'clipboard' && (bubbleRef.current?.pinned || bubbleRef.current?.streaming)) {
        return
      }
      setClip(null)
      setImageClip(payload)
      activeImageRef.current = payload
      setMenuOpen(true)
      setPetState((state) => (state === 'thinking' ? state : 'notice'))
    }

    const offClip = window.pet.onClipboard((payload) => {
      if (bubbleRef.current?.pinned || bubbleRef.current?.streaming) return
      showClip(payload, false)
    })
    const offClipImg = window.pet.onClipboardImage(showImage)
    const offHotkey = window.pet.onHotkey((payload) => showClip(payload, true))
    const offChat = window.pet.onOpenChat(() => {
      setMenuOpen(false)
      activeImageRef.current = null
      conversationRef.current = []
      setBubble({
        title: '向桌宠提问',
        text: '',
        streaming: false,
        error: false,
        truncated: false,
        pinned: false,
        starred: false,
        turns: 0,
        canRegenerate: false,
        autoFocusInput: true,
      })
    })
    const offSettings = window.pet.onSettingsChanged((next) => {
      setSettings(next)
      void refreshPrompts()
    })
    const offHistoryChanged = window.pet.onHistoryChanged((items) => {
      const currentHid = bubbleRef.current?.historyId
      if (!currentHid) return
      const matched = items.find((i) => i.id === currentHid)
      if (matched) {
        setBubble((cur) => (cur ? { ...cur, starred: Boolean(matched.starred) } : cur))
      }
    })
    const offOpenHistory = window.pet.onOpenHistoryEntry((entry: HistoryEntry) => {
      setMenuOpen(false)
      activeImageRef.current = null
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
        starred: Boolean(entry.starred),
        historyId: entry.id,
        imageThumbnail: entry.imageThumbnail,
        turns: 1,
        canRegenerate: !entry.imageThumbnail,
        providerLabel: entry.providerLabel,
        durationMs: entry.durationMs,
        firstTokenMs: entry.firstTokenMs,
      })
    })

    const offToken = window.pet.onToken(({ requestId, delta }) => {
      if (requestId !== requestRef.current) return
      setBubble((current) => (current ? { ...current, text: current.text + delta } : current))
    })

    const offDone = window.pet.onDone(
      ({ requestId, aborted, providerLabel, durationMs, firstTokenMs, historyEntry }) => {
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
              firstTokenMs,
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
            firstTokenMs,
            historyId: historyEntry?.id ?? current.historyId,
            starred: Boolean(historyEntry?.starred),
          }
        })
        setPetState(aborted ? 'idle' : 'success')
      },
    )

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
        starred: false,
        imageThumbnail: current?.imageThumbnail,
        turns: current?.turns ?? 1,
        canRegenerate: Boolean(lastRequestRef.current),
        needsSetup: needsSetup ?? /控制台|设置|API Key|Ollama|没有可用的|识图专用通道/.test(message),
      }))
      setPetState('error')
    })

    return () => {
      offClip()
      offClipImg()
      offHotkey()
      offChat()
      offSettings()
      offHistoryChanged()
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

  const dispatchRequest = useCallback(
    async (ctx: LastRequestContext, turnsCount: number, keepPinned = false) => {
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
        starred: false,
        imageThumbnail: ctx.imageThumbnail,
        turns: turnsCount,
        canRegenerate: true,
      })

      try {
        await window.pet.runAction({
          requestId,
          action: ctx.action,
          text: ctx.text,
          imageDataUrl: ctx.imageDataUrl,
          imageThumbnail: ctx.imageThumbnail,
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
          starred: false,
          imageThumbnail: ctx.imageThumbnail,
          turns: turnsCount,
          canRegenerate: true,
          needsSetup: true,
        })
      }
    },
    [],
  )

  const run = useCallback(
    async (action: ActionId) => {
      if (!clip?.text.trim()) return
      const promptMeta = prompts.find((p) => p.id === action)
      const title =
        action === 'translate' ? `译为${clip.suggestedTargetLang}` : promptMeta?.name ?? '处理结果'

      activeImageRef.current = null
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

  const formatJson = useCallback(() => {
    if (!clip?.text) return
    const formatted = formatJsonText(clip.text)
    if (!formatted) return
    setMenuOpen(false)
    activeImageRef.current = null
    conversationRef.current = [
      { role: 'user', content: clip.text },
      { role: 'assistant', content: `\`\`\`json\n${formatted}\n\`\`\`` },
    ]
    setPetState('success')
    setBubble({
      title: 'JSON 格式化',
      text: `\`\`\`json\n${formatted}\n\`\`\``,
      streaming: false,
      error: false,
      truncated: clip.truncated,
      pinned: bubbleRef.current?.pinned ?? false,
      starred: false,
      turns: 1,
      canRegenerate: false,
      providerLabel: '本地瞬时工具 · 0 Token',
      durationMs: 1,
    })
  }, [clip])

  const runVision = useCallback(
    async (action: VisionActionId) => {
      const img = imageClip ?? activeImageRef.current
      if (!img) return
      activeImageRef.current = img
      const titles: Record<VisionActionId, string> = {
        vision_ocr: '提取图中文字',
        vision_translate: '翻译图中文字',
        vision_explain: '解析截图/报错',
      }
      conversationRef.current = [
        {
          role: 'user',
          content: [
            { type: 'text', text: `[${titles[action]}]` },
            { type: 'image_url', image_url: { url: img.dataUrl } },
          ],
        },
      ]
      await dispatchRequest(
        {
          action,
          text: '',
          title: titles[action],
          truncated: false,
          imageDataUrl: img.dataUrl,
          imageThumbnail: img.thumbnailUrl,
        },
        1,
        bubbleRef.current?.pinned ?? false,
      )
    },
    [imageClip, dispatchRequest],
  )

  const openVisionAsk = useCallback(() => {
    const img = imageClip ?? activeImageRef.current
    if (!img) return
    activeImageRef.current = img
    setMenuOpen(false)
    conversationRef.current = []
    setPetState('idle')
    setBubble({
      title: '看图提问',
      text: '',
      streaming: false,
      error: false,
      truncated: false,
      pinned: false,
      starred: false,
      imageThumbnail: img.thumbnailUrl,
      turns: 0,
      canRegenerate: false,
      autoFocusInput: true,
    })
  }, [imageClip])

  const sendChat = useCallback(
    async (question: string) => {
      const trimmed = question.trim()
      if (!trimmed) return

      const pendingImage =
        conversationRef.current.length === 0 && activeImageRef.current
          ? activeImageRef.current
          : null

      if (pendingImage) {
        const firstUserMsg: ChatMessage = {
          role: 'user',
          content: [
            { type: 'text', text: trimmed },
            { type: 'image_url', image_url: { url: pendingImage.dataUrl } },
          ],
        }
        conversationRef.current = [firstUserMsg]
        await dispatchRequest(
          {
            action: 'chat',
            text: trimmed,
            title: '看图提问',
            truncated: false,
            imageDataUrl: pendingImage.dataUrl,
            imageThumbnail: pendingImage.thumbnailUrl,
          },
          1,
          bubbleRef.current?.pinned ?? false,
        )
        return
      }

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
          imageThumbnail: bubbleRef.current?.imageThumbnail,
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

  const toggleStar = useCallback(async () => {
    const hid = bubbleRef.current?.historyId
    if (!hid) return
    await window.pet.toggleStarHistory(hid)
  }, [])

  const closeBubble = useCallback(() => {
    if (requestRef.current) void window.pet.abort(requestRef.current)
    setBubble(null)
    activeImageRef.current = null
    conversationRef.current = []
  }, [])

  const openChatBubble = useCallback(() => {
    setMenuOpen(false)
    if (bubbleRef.current && !bubbleRef.current.error) {
      setBubble((cur) => (cur ? { ...cur, autoFocusInput: true } : cur))
      return
    }
    activeImageRef.current = null
    conversationRef.current = []
    setBubble({
      title: '向桌宠提问',
      text: '',
      streaming: false,
      error: false,
      truncated: false,
      pinned: false,
      starred: false,
      turns: 0,
      canRegenerate: false,
      autoFocusInput: true,
    })
  }, [])

  const startSnip = useCallback(() => {
    setMenuOpen(false)
    void window.pet.startSnip()
  }, [])

  const cycleSkin = useCallback(async () => {
    const cur = settings?.petSkin ?? 'neko'
    const idx = SKIN_CYCLE.indexOf(cur)
    const nextSkin = SKIN_CYCLE[(idx + 1) % SKIN_CYCLE.length] ?? 'neko'
    const names: Record<PetSkinId, string> = {
      neko: '星灵猫',
      mochi: '糯米团',
      shiba: '豆眉柴柴',
      sprite: '原创序列帧',
    }
    const updated = await window.pet.saveSettings({ petSkin: nextSkin })
    setSettings(updated)
    showPetToast(`已切换为「${names[nextSkin]}」✦`, 1800)
  }, [settings, showPetToast])

  const toggleClipboard = useCallback(async () => {
    const nextEnabled = !(settings?.clipboardEnabled ?? true)
    const updated = await window.pet.saveSettings({ clipboardEnabled: nextEnabled })
    setSettings(updated)
    showPetToast(nextEnabled ? '已恢复剪贴板自动监听 🔔' : '已开启免打扰（暂停自动弹窗）🔕', 2000)
  }, [settings, showPetToast])

  const celebratePomodoro = useCallback(
    (finishedPhase: 'focus' | 'break') => {
      setPetState('success')
      showPetToast(
        finishedPhase === 'focus'
          ? '🍅 专注达成！站起来活动一下喝口水吧～'
          : '☕ 小憩结束，准备继续冲刺吧！',
        4200,
      )
    },
    [showPetToast],
  )

  const openHub = useCallback((tab: HubTab = 'models') => {
    void window.pet.openHub(tab)
  }, [])

  return {
    petState,
    settings,
    prompts,
    clip,
    imageClip,
    menuOpen,
    bubble,
    externalToast,
    run,
    formatJson,
    runVision,
    openVisionAsk,
    sendChat,
    regenerate,
    ignore,
    stop,
    copyResult,
    togglePin,
    toggleStar,
    closeBubble,
    openChatBubble,
    startSnip,
    cycleSkin,
    toggleClipboard,
    celebratePomodoro,
    openHub,
  }
}
