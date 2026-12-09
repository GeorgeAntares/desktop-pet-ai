import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { HubTab, PetScale, PetSkinId, PetState, SpriteManifest } from '../../shared/types'
import type { PomodoroState } from '../hooks/usePomodoro'

const STATE_LABELS: Record<PetState, string> = {
  idle: '待机',
  notice: '发现新内容',
  thinking: '思考中',
  success: '完成',
  error: '出错',
}

const PAT_LINES = [
  '喵呜～随时待命！',
  '复制文字或截图都可以交给我～',
  '按 Ctrl+Alt+S 可以框选屏幕识图哦',
  '右键点我可以开启番茄专注计时 🍅',
  '今天也是元气满满的一天 ✦',
]

const SCALE_MAP: Record<PetScale, number> = {
  sm: 0.84,
  md: 1,
  lg: 1.12,
}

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

      <ellipse cx="100" cy="180" rx="52" ry="9" fill="rgba(46, 31, 94, 0.22)" />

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

      <g className={`neko-ear neko-ear-left${state === 'notice' || patted ? ' is-perked' : ''}`}>
        <path d="M46 84 L34 34 Q33 26 41 30 L82 58 Z" fill="url(#nekoBodyGrad)" />
        <path d="M50 76 L41 41 L73 60 Z" fill="url(#nekoEarInner)" opacity="0.88" />
      </g>
      <g className={`neko-ear neko-ear-right${state === 'notice' || patted ? ' is-perked' : ''}`}>
        <path d="M154 84 L166 34 Q167 26 159 30 L118 58 Z" fill="url(#nekoBodyGrad)" />
        <path d="M150 76 L159 41 L127 60 Z" fill="url(#nekoEarInner)" opacity="0.88" />
      </g>

      <rect x="38" y="54" width="124" height="116" rx="58" fill="url(#nekoBodyGrad)" />
      <ellipse cx="100" cy="147" rx="33" ry="20" fill="url(#nekoBelly)" />

      <path
        d="M100 68 L103 75 L110 78 L103 81 L100 88 L97 81 L90 78 L97 75 Z"
        fill="#ffe89c"
        opacity="0.92"
      />

      {happyEyes ? (
        <g stroke="#261d42" strokeWidth="4.2" strokeLinecap="round" fill="none">
          <path d="M62 108 Q74 95 86 108" />
          <path d="M114 108 Q126 95 138 108" />
        </g>
      ) : errorEyes ? (
        <g stroke="#2c1d24" strokeWidth="3.6" strokeLinecap="round" fill="none">
          <path d="M65 98 L83 114 M83 98 L65 114" />
          <path d="M117 98 L135 114 M135 98 L117 114" />
          <path d="M148 80 Q154 90 148 96 Q142 90 148 80 Z" fill="#89d8ff" stroke="none" />
        </g>
      ) : showClosedBlink ? (
        <g stroke="#261d42" strokeWidth="4" strokeLinecap="round">
          <line x1="62" y1="107" x2="86" y2="107" />
          <line x1="114" y1="107" x2="138" y2="107" />
        </g>
      ) : (
        <g>
          <ellipse cx="74" cy="106" rx="14.5" ry="16" fill="#ffffff" />
          <ellipse cx="126" cy="106" rx="14.5" ry="16" fill="#ffffff" />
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

      <ellipse cx="54" cy="121" rx="9" ry="5" fill="#ff9ebb" opacity={patted ? 0.95 : 0.72} />
      <ellipse cx="146" cy="121" rx="9" ry="5" fill="#ff9ebb" opacity={patted ? 0.95 : 0.72} />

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

      <g stroke="rgba(255,255,255,0.55)" strokeWidth="2" strokeLinecap="round">
        <line x1="34" y1="114" x2="47" y2="116" />
        <line x1="33" y1="123" x2="46" y2="122" />
        <line x1="166" y1="114" x2="153" y2="116" />
        <line x1="167" y1="123" x2="154" y2="122" />
      </g>

      <ellipse cx="73" cy="167" rx="13" ry="8.5" fill="#ffffff" />
      <ellipse cx="127" cy="167" rx="13" ry="8.5" fill="#ffffff" />
      <circle cx="100" cy="134" r="5" fill="#ffd971" />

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

      <ellipse
        cx="100"
        cy="46"
        rx="24"
        ry="6"
        stroke={state === 'thinking' ? '#ffd54f' : '#fff1a8'}
        strokeWidth="4"
        opacity="0.92"
      />

      <path
        d="M36 132 C36 80, 62 58, 100 58 C138 58, 164 80, 164 132 C164 162, 142 174, 100 174 C58 174, 36 162, 36 132 Z"
        fill="url(#mochiGrad)"
      />
      <ellipse cx="76" cy="80" rx="18" ry="8" transform="rotate(-18 76 80)" fill="rgba(255,255,255,0.48)" />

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

function CyberShibaSvg({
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
        <radialGradient id="shibaCoat" cx="45%" cy="28%" r="72%">
          <stop offset="0%" stopColor={isError ? '#ffb8a8' : '#ffd88a'} />
          <stop offset="58%" stopColor={isError ? '#ea6452' : '#f29e38'} />
          <stop offset="100%" stopColor={isError ? '#c84335' : '#d17519'} />
        </radialGradient>
      </defs>

      <ellipse cx="100" cy="180" rx="52" ry="9" fill="rgba(90, 52, 16, 0.22)" />

      {/* 柴犬卷尾 */}
      <g className={`neko-tail${happy ? ' is-wagging' : ''}`}>
        <path
          d="M145 148 C176 142, 180 108, 158 104 C144 102, 144 120, 158 122"
          stroke={isError ? '#d95344' : '#e48d28'}
          strokeWidth="15"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="159" cy="112" r="7" fill="#fff6e5" />
      </g>

      {state === 'thinking' && (
        <g className="neko-magic-ring">
          <ellipse
            cx="100"
            cy="114"
            rx="75"
            ry="66"
            stroke="#5ce1e6"
            strokeWidth="3"
            strokeDasharray="16 12 5 12"
          />
        </g>
      )}

      {/* 柴柴三角立耳 */}
      <g className={`neko-ear neko-ear-left${state === 'notice' || patted ? ' is-perked' : ''}`}>
        <path d="M46 82 L38 33 Q38 26 45 30 L80 56 Z" fill="url(#shibaCoat)" />
        <path d="M51 74 L45 42 L72 60 Z" fill="#fff4df" />
      </g>
      <g className={`neko-ear neko-ear-right${state === 'notice' || patted ? ' is-perked' : ''}`}>
        <path d="M154 82 L162 33 Q162 26 155 30 L120 56 Z" fill="url(#shibaCoat)" />
        <path d="M149 74 L155 42 L128 60 Z" fill="#fff4df" />
      </g>

      {/* 圆润头部与身体 */}
      <rect x="38" y="54" width="124" height="116" rx="56" fill="url(#shibaCoat)" />

      {/* 柴犬标志性奶油白脸颊与胸毛 */}
      <path
        d="M44 126 C44 104, 68 106, 100 116 C132 106, 156 104, 156 126 C156 154, 134 170, 100 170 C66 170, 44 154, 44 126 Z"
        fill="#fff7e8"
      />

      {/* 标志性白豆眉 */}
      <ellipse cx="76" cy="84" rx="7.5" ry="4.5" transform="rotate(-8 76 84)" fill="#fff7e8" />
      <ellipse cx="124" cy="84" rx="7.5" ry="4.5" transform="rotate(8 124 84)" fill="#fff7e8" />

      {/* 眼睛 */}
      {happy ? (
        <g stroke="#362214" strokeWidth="4.2" strokeLinecap="round" fill="none">
          <path d="M64 104 Q75 93 86 104" />
          <path d="M114 104 Q125 93 136 104" />
        </g>
      ) : isError ? (
        <g stroke="#362214" strokeWidth="3.8" strokeLinecap="round">
          <line x1="66" y1="96" x2="84" y2="110" />
          <line x1="84" y1="96" x2="66" y2="110" />
          <line x1="116" y1="96" x2="134" y2="110" />
          <line x1="134" y1="96" x2="116" y2="110" />
        </g>
      ) : blinking ? (
        <g stroke="#362214" strokeWidth="4" strokeLinecap="round">
          <line x1="64" y1="103" x2="86" y2="103" />
          <line x1="114" y1="103" x2="136" y2="103" />
        </g>
      ) : (
        <g transform={`translate(${gaze.x}, ${gaze.y})`}>
          <circle cx="75" cy="103" r="9.5" fill="#2f1d12" />
          <circle cx="125" cy="103" r="9.5" fill="#2f1d12" />
          <circle cx="72" cy="99.5" r="3.2" fill="#ffffff" />
          <circle cx="122" cy="99.5" r="3.2" fill="#ffffff" />
        </g>
      )}

      {/* 腮红 */}
      <ellipse cx="56" cy="120" rx="8.5" ry="4.8" fill="#ff9898" opacity="0.76" />
      <ellipse cx="144" cy="120" rx="8.5" ry="4.8" fill="#ff9898" opacity="0.76" />

      {/* 黑鼻头与开心吐舌头 */}
      <ellipse cx="100" cy="115" rx="5.5" ry="4" fill="#2f1d12" />
      {happy && (
        <path d="M95 125 Q100 137 105 125 Z" fill="#ff7c8f" />
      )}
      <path
        d={isError ? 'M92 128 Q100 122 108 128' : 'M90 122 Q95 128 100 122 Q105 128 110 122'}
        stroke="#2f1d12"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />

      {/* 项圈与铃铛 */}
      <rect x="74" y="144" width="52" height="7" rx="3.5" fill="#3b82f6" />
      <circle cx="100" cy="149" r="5.5" fill="#ffd447" />
      <ellipse cx="73" cy="167" rx="13" ry="8.5" fill="#fff7e8" />
      <ellipse cx="127" cy="167" rx="13" ry="8.5" fill="#fff7e8" />

      {state === 'notice' && (
        <g className="pet-float-badge">
          <circle cx="158" cy="48" r="14" fill="#3b82f6" />
          <text x="158" y="54" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="bold">
            !
          </text>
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
          <circle cx="158" cy="52" r="12" fill="rgba(54, 34, 20, 0.8)" />
          <text x="158" y="56" textAnchor="middle" fill="#ffe699" fontSize="11" fontWeight="bold">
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
  scale = 'md',
  clipboardEnabled,
  pomodoro,
  externalToast,
  onOpenChat,
  onStartSnip,
  onCycleSkin,
  onToggleClipboard,
  onStartFocus,
  onStartBreak,
  onTogglePausePomodoro,
  onStopPomodoro,
  onOpenHub,
}: {
  state: PetState
  skin: PetSkinId
  scale?: PetScale
  clipboardEnabled: boolean
  pomodoro: PomodoroState
  externalToast?: string | null
  onOpenChat: () => void
  onStartSnip: () => void
  onCycleSkin: () => void
  onToggleClipboard: () => void
  onStartFocus: (minutes?: number) => void
  onStartBreak: (minutes?: number) => void
  onTogglePausePomodoro: () => void
  onStopPomodoro: () => void
  onOpenHub: (tab: HubTab) => void
}) {
  const reducedMotion = usePrefersReducedMotion()
  const gaze = useEyeGaze(reducedMotion)
  const blinking = useNaturalBlink(reducedMotion, state === 'idle' || state === 'notice')

  const [patted, setPatted] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [ctxMenuOpen, setCtxMenuOpen] = useState(false)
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
    if (!ctxMenuOpen) return
    const close = () => setCtxMenuOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenuOpen(false)
    }
    window.addEventListener('blur', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('blur', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [ctxMenuOpen])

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
    setCtxMenuOpen(false)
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
    setCtxMenuOpen(false)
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

  function handleContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
    event.preventDefault()
    setCtxMenuOpen((open) => !open)
  }

  const useSprite = skin === 'sprite' && Boolean(spriteManifest?.available)
  const activeToast = externalToast || toast
  const scaleRatio = SCALE_MAP[scale] ?? 1

  return (
    <div
      className={`pet hit is-${state}${patted ? ' is-patted' : ''}${dragging ? ' is-dragging' : ''}`}
      role="img"
      aria-label={`桌宠，${STATE_LABELS[state]}`}
      style={{ transform: `scale(${scaleRatio})`, transformOrigin: 'bottom right' }}
    >
      {activeToast && <div className="pet-toast">{activeToast}</div>}

      {/* 番茄专注伴侣胶囊条 */}
      {pomodoro.active && (
        <div className={`pomo-pill${pomodoro.phase === 'break' ? ' is-break' : ''}`}>
          <span>
            {pomodoro.phase === 'focus' ? '🍅 专注' : '☕ 休息'} {pomodoro.formatted}
          </span>
          <button type="button" className="pomo-mini-btn" onClick={onTogglePausePomodoro}>
            {pomodoro.paused ? '继续' : '暂停'}
          </button>
          <button type="button" className="pomo-mini-btn" title="结束计时" onClick={onStopPomodoro}>
            ✕
          </button>
        </div>
      )}

      {/* 右键弹出菜单 */}
      {ctxMenuOpen && (
        <div className="pet-ctx-menu" role="menu" onClick={() => setCtxMenuOpen(false)}>
          <button type="button" onClick={onOpenChat}>
            💬 向桌宠提问
          </button>
          <button type="button" onClick={onStartSnip}>
            📸 框选截屏识图
          </button>
          {!pomodoro.active ? (
            <>
              <button type="button" onClick={() => onStartFocus(25)}>
                🍅 开启 25 分钟番茄专注
              </button>
              <button type="button" onClick={() => onStartBreak(5)}>
                ☕ 开启 5 分钟小憩倒计时
              </button>
            </>
          ) : (
            <button type="button" onClick={onStopPomodoro}>
              ⏹ 结束当前番茄计时
            </button>
          )}
          <button type="button" onClick={onCycleSkin}>
            🎨 切换桌宠形象
          </button>
          <button type="button" onClick={onToggleClipboard}>
            {clipboardEnabled ? '🔕 开启剪贴板免打扰' : '🔔 恢复剪贴板监听'}
          </button>
          <button type="button" onClick={() => onOpenHub('history')}>
            🕘 历史记录与收藏
          </button>
          <button type="button" onClick={() => onOpenHub('models')}>
            ⚙️ 打开控制台
          </button>
        </div>
      )}

      {/* 悬停快捷工具胶囊栏 */}
      <div className="pet-dock" role="toolbar" aria-label="桌宠快捷栏">
        <button type="button" className="dock-btn" title="向桌宠提问 (Ctrl+Alt+Space)" onClick={onOpenChat}>
          提问
        </button>
        <button type="button" className="dock-btn" title="框选截屏识图 (Ctrl+Alt+S)" onClick={onStartSnip}>
          截屏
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

      {/* Pointer Capture + 主进程坐标直控拖拽区（轻点摸摸，按住拖动，右键菜单） */}
      <div
        className="pet-drag"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, true)}
        onPointerCancel={(e) => finishDrag(e, false)}
        onContextMenu={handleContextMenu}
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
        ) : skin === 'shiba' ? (
          <CyberShibaSvg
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
