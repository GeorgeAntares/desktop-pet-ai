import { useCallback, useEffect, useState } from 'react'

export type PomodoroPhase = 'focus' | 'break'

export interface PomodoroState {
  active: boolean
  phase: PomodoroPhase
  remainingSec: number
  totalSec: number
  paused: boolean
  formatted: string
}

function playGentleChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const notes = [523.25, 659.25, 783.99] // C5 - E5 - G5 清脆和弦提示音
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const start = ctx.currentTime + idx * 0.14
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.48)
    })
    window.setTimeout(() => {
      void ctx.close()
    }, 1200)
  } catch {
    // 静音或无音频设备时忽略
  }
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

export function usePomodoro(onCompleted?: (finishedPhase: PomodoroPhase) => void) {
  const [active, setActive] = useState(false)
  const [phase, setPhase] = useState<PomodoroPhase>('focus')
  const [totalSec, setTotalSec] = useState(25 * 60)
  const [remainingSec, setRemainingSec] = useState(25 * 60)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (!active || paused) return
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer)
          playGentleChime()
          setActive(false)
          setPaused(false)
          onCompleted?.(phase)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => window.clearInterval(timer)
  }, [active, paused, phase, onCompleted])

  const startFocus = useCallback((minutes = 25) => {
    const secs = Math.max(1, Math.round(minutes * 60))
    setPhase('focus')
    setTotalSec(secs)
    setRemainingSec(secs)
    setPaused(false)
    setActive(true)
  }, [])

  const startBreak = useCallback((minutes = 5) => {
    const secs = Math.max(1, Math.round(minutes * 60))
    setPhase('break')
    setTotalSec(secs)
    setRemainingSec(secs)
    setPaused(false)
    setActive(true)
  }, [])

  const togglePause = useCallback(() => {
    setPaused((p) => !p)
  }, [])

  const stop = useCallback(() => {
    setActive(false)
    setPaused(false)
  }, [])

  const state: PomodoroState = {
    active,
    phase,
    remainingSec,
    totalSec,
    paused,
    formatted: formatClock(remainingSec),
  }

  return {
    pomodoro: state,
    startFocus,
    startBreak,
    togglePause,
    stopPomodoro: stop,
  }
}
