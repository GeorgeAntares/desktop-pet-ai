import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { HubTab, PetSkinId, PetState, SpriteManifest } from '../../shared/types'

const STATE_LABELS: Record<PetState, string> = {
  idle: '待机',
  notice: '发现新文本',
  thinking: '思考中',
  success: '完成',
  error: '出错',
}

const PAT_LINES = [
  '喵呜～随时待命！',
  '复制任何文字都可以交给我～',
  '按 Ctrl+Alt+Space 可以直接找我聊天哦',
  '今天也是元气满满的一天 ✦',
  '写代码遇到报错？复制让我帮你看看！',
]

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return reduced
}

function useEyeGaze(reducedMotion: boolean): { x: number; y: number } {
  const [gaze, setGaze] = useState({ x: 0, y: 0 })

  useEffect(() => {
    if (reducedMotion) {
      setGaze({ x: 0, y: 0 })
      return
    }

    const computeOffset = (relX: number, relY: number, winW: number, winH: number) => {
      // 桌宠中心在窗口右下角附近
      const petCenterX = winW - 108
      const petCenterY = winH - 110
      const dx = relX - petCenterX
      const dy = relY - petCenterY
      const dist = Math.hypot(dx, dy)
      if (dist < 4) {
        setGaze({ x: 0, y: 0 })
        return
      }
      const factor = Math.min(dist / 220, 1)
      const nx = (dx / dist) * 4.5 * factor
      const ny = (dy / dist) * 3.4 * factor
      setGaze({ x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) })
    }

    const offCursor = window.pet.onCursor((sample) => {
      computeOffset(sample.relX, sample.relY, sample.winWidth, sample.winHeight)
    })

    const onLocalMove = (e: MouseEvent) => {
      computeOffset(e.clientX, e.clientY, window.innerWidth, window.innerHeight)
    }

    window.addEventListener('mousemove', onLocalMove, { passive: true })
    return () => {
      offCursor()
      window.removeEventListener('mousemove', onLocalMove)
    }
  }, [reducedMotion])

  return gaze
}

function useNaturalBlink(reducedMotion: boolean, active: boolean): boolean {
  const [blinking, setBlinking] = useState(false)

  useEffect(() => {
    if (reducedMotion || !active) {
      setBlinking(false)
      return
    }
    let blinkTimer: number | null = null
    let openTimer: number | null = null

    const scheduleNext = () => {
      const delay = 2600 + Math.random() * 3200
      blinkTimer = window.setTimeout(() => {
        setBlinking(true)
        openTimer = window.setTimeout(() => {
          setBlinking(false)
          scheduleNext()
        }, 145)
      }, delay)
    }

    scheduleNext()
    return () => {
      if (blinkTimer) clearTimeout(blinkTimer)
      if (openTimer) clearTimeout(openTimer)
    }
  }, [reducedMotion, active])

  return blinking
}

function StarlightNekoSvg({
  state,
  gaze,
  blinking,
  patted,
  dnd,
}: {
  state: PetState
  gaze: { x: number; y: number }
  blinking: boolean
  patted: boolean
  dnd: boolean
}) {
  const happyEyes = patted || state === 'success'
  const errorEyes = state === 'error'
  const showClosedBlink = blinking && !happyEyes && !errorEyes

  return (
    <svg className="pet-svg" viewBox="0 0 200 200" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="nekoBodyGrad" cx="45%" cy="28%" r="72%">
          <stop offset="0%" stopColor={errorEyes ? '#ffb8ad' : '#c7beff'} />
          <stop offset="56%" stopColor={errorEyes ? '#f06b5b' : '#7b68fc'} />
          <stop offset="100%" stopColor={errorEyes ? '#cf4b3d' : '#533fe0'} />
        </radialGradient>
        <linearGradient id="nekoEarInner" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffc4dc" />
          <stop offset="100%" stopColor="#ff94be" />
        </linearGradient>
        <radialGradient id="nekoBelly" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#eae4ff" stopOpacity="0.88" />
        </radialGradient>
      </defs>

      {/* 底部投影 */}
      <ellipse cx="100" cy="180" rx="52" ry="9" fill="rgba(46, 31, 94, 0.22)" />

      {/* 灵动尾巴 */}
      <g className={`neko-tail${patted || state === 'success' ? ' is-wagging' : ''}`}>
        <path
          d="M144 152 C174 148, 184 118, 166 104 C154 95, 145 108, 154 118"
          stroke={errorEyes ? '#d95344' : '#6551f0'}
          strokeWidth="14"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="163" cy="108" r="6" fill="#ffe49e" opacity="0.9" />
      </g>

      {/* 思考魔法光环 */}
      {state === 'thinking' && (
        <g className="neko-magic-ring">
          <ellipse
            cx="100"
            cy="112"
            rx="76"
            ry="68"
            stroke="#ffe082"
            strokeWidth="3"
            strokeDasharray="18 14 6 14"
            opacity="0.92"
          />
          <circle cx="174" cy="112" r="4.5" fill="#fff3c4" />
          <circle cx="26" cy="112" r="3.5" fill="#c3b8ff" />
        </g>
      )}

      {/* 左耳与右耳 */}
      <g className={`neko-ear neko-ear-left${state === 'notice' || patted ? ' is-perked' : ''}`}>
        <path d="M46 84 L34 34 Q33 26 41 30 L82 58 Z" fill="url(#nekoBodyGrad)" />
        <path d="M50 76 L41 41 L73 60 Z" fill="url(#nekoEarInner)" opacity="0.88" />
      </g>
      <g className={`neko-ear neko-ear-right${state === 'notice' || patted ? ' is-perked' : ''}`}>
        <path d="M154 84 L166 34 Q167 26 159 30 L118 58 Z" fill="url(#nekoBodyGrad)" />
        <path d="M150 76 L159 41 L127 60 Z" fill="url(#nekoEarInner)" opacity="0.88" />
      </g>

      {/* 圆润身体与头部一体造型 */}
      <rect x="38" y="54" width="124" height="116" rx="58" fill="url(#nekoBodyGrad)" />
      {/* 胸前软毛 */}
      <ellipse cx="100" cy="147" rx="33" ry="20" fill="url(#nekoBelly)" />

      {/* 额头星芒印记 */}
      <path
        d="M100 68 L103 75 L110 78 L103 81 L100 88 L97 81 L90 78 L97 75 Z"
        fill="#ffe89c"
        opacity="0.92"
      />

      {/* 眼部表情系统 */}
      {happyEyes ? (
        <g stroke="#261d42" strokeWidth="4.2" strokeLinecap="round" fill="none">
          <path d="M62 108 Q74 95 86 108" />
          <path d="M114 108 Q126 95 138 108" />
        </g>
      ) : errorEyes ? (
        <g stroke="#2c1d24" strokeWidth="3.6" strokeLinecap="round" fill="none">
          <path d="M65 98 L83 114 M83 98 L65 114" />
          <path d="M117 98 L135 114 M135 98 L117 114" />
          {/* 汗滴 */}
          <path d="M148 80 Q154 90 148 96 Q142 90 148 80 Z" fill="#89d8ff" stroke="none" />
        </g>
      ) : showClosedBlink ? (
        <g stroke="#261d42" strokeWidth="4" strokeLinecap="round">
          <line x1="62" y1="107" x2="86" y2="107" />
          <line x1="114" y1="107" x2="138" y2="107" />
        </g>
      ) : (
        <g>
          {/* 眼白 */}
          <ellipse cx="74" cy="106" rx="14.5" ry="16" fill="#ffffff" />
          <ellipse cx="126" cy="106" rx="14.5" ry="16" fill="#ffffff" />
          {/* 跟随鼠标的虹膜与高光 */}
          <g transform={`translate(${gaze.x}, ${gaze.y})`}>
            <ellipse cx="75" cy="107" rx="8.5" ry="10" fill="#291f4a" />
            <ellipse cx="125" cy="107" rx="8.5" ry="10" fill="#291f4a" />
            <circle cx="72" cy="102.5" r="3.2" fill="#ffffff" />
            <circle cx="122" cy="102.5" r="3.2" fill="#ffffff" />
            <circle cx="78" cy="111" r="1.6" fill="#a99cff" />
            <circle cx="128" cy="111" r="1.6" fill="#a99cff" />
          </g>
        </g>
      )}

      {/* 腮红 */}
      <ellipse cx="54" cy="121" rx="9" ry="5" fill="#ff9ebb" opacity={patted ? 0.95 : 0.72} />
      <ellipse cx="146" cy="121" rx="9" ry="5" fill="#ff9ebb" opacity={patted ? 0.95 : 0.72} />

      {/* 猫咪小鼻头与 w 嘴巴 */}
      <polygon points="97,116 103,116 100,120" fill="#ff9eb8" />
      {errorEyes ? (
        <path d="M92 128 Q100 121 108 128" stroke="#2c1d24" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <path
          d="M90 123 Q95 129 100 123 Q105 129 110 123"
          stroke="#2a2048"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
      )}

      {/* 胡须 */}
      <g stroke="rgba(255,255,255,0.55)" strokeWidth="2" strokeLinecap="round">
        <line x1="34" y1="114" x2="47" y2="116" />
        <line x1="33" y1="123" x2="46" y2="122" />
        <line x1="166" y1="114" x2="153" y2="116" />
        <line x1="167" y1="123" x2="154" y2="122" />
      </g>

      {/* 小爪子 */}
      <ellipse cx="73" cy="167" rx="13" ry="8.5" fill="#ffffff" />
      <ellipse cx="127" cy="167" rx="13" ry="8.5" fill="#ffffff" />
      <circle cx="100" cy="134" r="5" fill="#ffd971" />

      {/* 状态特效徽章 */}
      {state === 'notice' && (
        <g className="pet-float-badge">
          <circle cx="158" cy="48" r="14" fill="#ffb830" />
          <text x="158" y="54" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="bold">
            !
          </text>
        </g>
      )}
      {state === 'success' && (
        <g className="pet-sparkles">
          <path d="M32 58 L35 65 L42 68 L35 71 L32 78 L29 71 L22 68 L29 65 Z" fill="#ffd54f" />
          <path d="M168 54 L170 59 L175 61 L170 63 L168 68 L166 63 L161 61 L166 59 Z" fill="#7ef4cc" />
        </g>
      )}
      {patted && (
        <g className="pet-heart">
          <path
            d="M100 36 C96 29, 85 30, 85 39 C85 47, 100 54, 100 54 C100 54, 115 47, 115 39 C115 30, 104 29, 100 36 Z"
            fill="#ff6b9d"
          />
        </g>
      )}
      {dnd && state === 'idle' && !patted && (
        <g opacity="0.9">
          <circle cx="158" cy="52" r="12" fill="rgba(41, 32, 74, 0.78)" />
          <text x="158" y="56" textAnchor="middle" fill="#ffe699" fontSize="11" fontWeight="bold">
            Zzz
          </text>
        </g>
      )}
    </svg>
  )
}

function MochiSpiritSvg({
  state,
  gaze,
  blinking,
  patted,
  dnd,
}: {
  state: PetState
  gaze: { x: number; y: number }
  blinking: boolean
  patted: boolean
  dnd: boolean
}) {
  const happy = patted || state === 'success'
  const isError = state === 'error'

  return (
    <svg className="pet-svg" viewBox="0 0 200 200" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="mochiGrad" cx="42%" cy="30%" r="70%">
          <stop offset="0%" stopColor={isError ? '#ffd2c9' : '#d8fff5'} />
          <stop offset="60%" stopColor={isError ? '#ff7b6b' : '#58d5c9'} />
          <stop offset="100%" stopColor={isError ? '#d94f43' : '#31a6ab'} />
        </radialGradient>
      </defs>

      <ellipse cx="100" cy="179" rx="54" ry="9" fill="rgba(26, 78, 86, 0.2)" />

      {/* 悬浮天使小光圈 */}
      <ellipse
        cx="100"
        cy="46"
        rx="24"
        ry="6"
        stroke={state === 'thinking' ? '#ffd54f' : '#fff1a8'}
        strokeWidth="4"
        opacity="0.92"
      />

      {/* Q弹糯米团子主体 */}
      <path
        d="M36 132 C36 80, 62 58, 100 58 C138 58, 164 80, 164 132 C164 162, 142 174, 100 174 C58 174, 36 162, 36 132 Z"
        fill="url(#mochiGrad)"
      />
      {/* 顶部高光 */}
      <ellipse cx="76" cy="80" rx="18" ry="8" transform="rotate(-18 76 80)" fill="rgba(255,255,255,0.48)" />

      {/* 表情 */}
      {happy ? (
        <g stroke="#184249" strokeWidth="4" strokeLinecap="round" fill="none">
          <path d="M66 116 Q76 105 86 116" />
          <path d="M114 116 Q124 105 134 116" />
        </g>
      ) : isError ? (
        <g stroke="#3d1c1a" strokeWidth="3.8" strokeLinecap="round">
          <line x1="68" y1="108" x2="84" y2="122" />
          <line x1="84" y1="108" x2="68" y2="122" />
          <line x1="116" y1="108" x2="132" y2="122" />
          <line x1="132" y1="108" x2="116" y2="122" />
        </g>
      ) : blinking ? (
        <g stroke="#184249" strokeWidth="3.8" strokeLinecap="round">
          <line x1="66" y1="116" x2="86" y2="116" />
          <line x1="114" y1="116" x2="134" y2="116" />
        </g>
      ) : (
        <g transform={`translate(${gaze.x}, ${gaze.y})`}>
          <circle cx="76" cy="115" r="9" fill="#183b42" />
          <circle cx="124" cy="115" r="9" fill="#183b42" />
          <circle cx="73" cy="112" r="3" fill="#ffffff" />
          <circle cx="121" cy="112" r="3" fill="#ffffff" />
        </g>
      )}

      <ellipse cx="56" cy="127" rx="9" ry="5" fill="#ff9db5" opacity="0.72" />
      <ellipse cx="144" cy="127" rx="9" ry="5" fill="#ff9db5" opacity="0.72" />

      <path
        d={isError ? 'M93 133 Q100 127 107 133' : 'M93 128 Q100 135 107 128'}
        stroke="#183b42"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />

      {patted && (
        <path
          d="M100 32 C96 25, 85 26, 85 35 C85 43, 100 50, 100 50 C100 50, 115 43, 115 35 C115 26, 104 25, 100 32 Z"
          fill="#ff6b9d"
        />
      )}
      {dnd && state === 'idle' && !patted && (
        <g opacity="0.88">
          <circle cx="154" cy="64" r="12" fill="rgba(24, 59, 66, 0.78)" />
          <text x="154" y="68" textAnchor="middle" fill="#fff5b8" fontSize="11" fontWeight="bold">
            Zzz
          </text>
        </g>
      )}
    </svg>
  )
}

function SpriteSequencePlayer({
  manifest,
  state,
  reducedMotion,
}: {
  manifest: SpriteManifest
  state: PetState
  reducedMotion: boolean
}) {
  const [frameSrc, setFrameSrc] = useState<string>(() => manifest.frames.idle[0] ?? '')

  const plan = useMemo(() => {
    const fallback = manifest.frames.idle[0] ? [manifest.frames.idle[0]] : []
    if (state === 'idle') {
      return { intro: [] as string[], main: manifest.frames.idle, loop: true }
    }
    if (state === 'notice') {
      const seq = manifest.frames.notice.length > 0 ? manifest.frames.notice : fallback
      return { intro: [] as string[], main: seq, loop: false }
    }
    if (state === 'thinking') {
      const loopSeq = manifest.frames.thinkingLoop.length > 0 ? manifest.frames.thinkingLoop : fallback
      return { intro: manifest.frames.thinkingStart, main: loopSeq, loop: true }
    }
    if (state === 'success') {
      const seq = manifest.frames.success.length > 0 ? manifest.frames.success : fallback
      return { intro: [] as string[], main: seq, loop: false }
    }
    const seq = manifest.frames.error.length > 0 ? manifest.frames.error : fallback
    return { intro: [] as string[], main: seq, loop: false }
  }, [manifest, state])

  useEffect(() => {
    const firstFrame = plan.intro[0] ?? plan.main[0] ?? manifest.frames.idle[0] ?? ''
    setFrameSrc(firstFrame)

    if (reducedMotion) return

    const intervalMs = Math.max(20, Math.round(1000 / (manifest.fps || 8)))
    let inIntro = plan.intro.length > 0
    let idx = 0

    const timer = window.setInterval(() => {
      if (inIntro) {
        idx++
        if (idx < plan.intro.length) {
          setFrameSrc(plan.intro[idx]!)
          return
        }
        inIntro = false
        idx = 0
        if (plan.main[0]) setFrameSrc(plan.main[0])
        return
      }

      if (plan.main.length <= 1) return
      if (idx + 1 < plan.main.length) {
        idx++
        setFrameSrc(plan.main[idx]!)
      } else if (plan.loop) {
        idx = 0
        setFrameSrc(plan.main[0]!)
      }
    }, intervalMs)

    return () => window.clearInterval(timer)
  }, [plan, manifest, reducedMotion])

  return <img className="pet-sprite-img" src={frameSrc} alt={manifest.name} draggable={false} />
}

export function Pet({
  state,
  skin,
  clipboardEnabled,
  onOpenChat,
  onToggleClipboard,
  onOpenHub,
}: {
  state: PetState
  skin: PetSkinId
  clipboardEnabled: boolean
  onOpenChat: () => void
  onToggleClipboard: () => void
  onOpenHub: (tab: HubTab) => void
}) {
  const reducedMotion = usePrefersReducedMotion()
  const gaze = useEyeGaze(reducedMotion)
  const blinking = useNaturalBlink(reducedMotion, state === 'idle' || state === 'notice')

  const [patted, setPatted] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [spriteManifest, setSpriteManifest] = useState<SpriteManifest | null>(null)
  const patTimerRef = useRef<number | null>(null)
  const dragSessionRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)

  useEffect(() => {
    if (skin !== 'sprite') return
    let alive = true
    void window.pet.getSpriteManifest().then((res) => {
      if (alive) setSpriteManifest(res)
    })
    return () => {
      alive = false
    }
  }, [skin])

  useEffect(() => {
    return () => {
      if (patTimerRef.current) clearTimeout(patTimerRef.current)
      if (dragSessionRef.current) {
        delete document.body.dataset.dragging
        window.pet.endDrag()
      }
    }
  }, [])

  function triggerPat() {
    setPatted(true)
    const line = PAT_LINES[Math.floor(Math.random() * PAT_LINES.length)] ?? PAT_LINES[0]!
    setToast(line)
    if (patTimerRef.current) clearTimeout(patTimerRef.current)
    patTimerRef.current = window.setTimeout(() => {
      setPatted(false)
      setToast(null)
    }, 2200)
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragSessionRef.current = {
      pointerId: event.pointerId,
      startX: event.screenX,
      startY: event.screenY,
      moved: false,
    }
    document.body.dataset.dragging = '1'
    setDragging(true)
    window.pet.startDrag()
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const session = dragSessionRef.current
    if (!session || session.pointerId !== event.pointerId) return
    if (!session.moved) {
      const dist = Math.hypot(event.screenX - session.startX, event.screenY - session.startY)
      if (dist >= 4) session.moved = true
    }
    if (session.moved) {
      window.pet.moveDrag()
    }
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>, allowTap: boolean) {
    const session = dragSessionRef.current
    if (!session || session.pointerId !== event.pointerId) return
    dragSessionRef.current = null
    delete document.body.dataset.dragging
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    window.pet.endDrag()
    if (allowTap && !session.moved) {
      triggerPat()
    }
  }

  const useSprite = skin === 'sprite' && Boolean(spriteManifest?.available)

  return (
    <div
      className={`pet hit is-${state}${patted ? ' is-patted' : ''}${dragging ? ' is-dragging' : ''}`}
      role="img"
      aria-label={`桌宠，${STATE_LABELS[state]}`}
    >
      {toast && <div className="pet-toast">{toast}</div>}

      {/* 悬停快捷工具胶囊栏 */}
      <div className="pet-dock" role="toolbar" aria-label="桌宠快捷栏">
        <button type="button" className="dock-btn" title="向桌宠提问 (Ctrl+Alt+Space)" onClick={onOpenChat}>
          提问
        </button>
        <button type="button" className="dock-btn" title="摸摸头" onClick={triggerPat}>
          摸摸
        </button>
        <button
          type="button"
          className={`dock-btn${clipboardEnabled ? '' : ' is-muted'}`}
          title={clipboardEnabled ? '点击暂停剪贴板自动弹窗（免打扰）' : '点击恢复剪贴板自动监听'}
          onClick={onToggleClipboard}
        >
          {clipboardEnabled ? '监听中' : '免打扰'}
        </button>
        <button type="button" className="dock-btn" title="查看历史记录" onClick={() => onOpenHub('history')}>
          历史
        </button>
        <button type="button" className="dock-btn" title="打开控制台与设置" onClick={() => onOpenHub('models')}>
          设置
        </button>
      </div>

      {/* Pointer Capture + 主进程坐标直控拖拽区（轻点摸摸，按住拖动） */}
      <div
        className="pet-drag"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, true)}
        onPointerCancel={(e) => finishDrag(e, false)}
      >
        {useSprite && spriteManifest ? (
          <SpriteSequencePlayer manifest={spriteManifest} state={state} reducedMotion={reducedMotion} />
        ) : skin === 'mochi' ? (
          <MochiSpiritSvg
            state={state}
            gaze={gaze}
            blinking={blinking}
            patted={patted}
            dnd={!clipboardEnabled}
          />
        ) : (
          <StarlightNekoSvg
            state={state}
            gaze={gaze}
            blinking={blinking}
            patted={patted}
            dnd={!clipboardEnabled}
          />
        )}
      </div>
    </div>
  )
}
