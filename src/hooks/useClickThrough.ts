import { useEffect, useRef } from 'react'

/**
 * 透明桌宠窗口动态鼠标穿透控制器：
 * 1. 使用 requestAnimationFrame 节流 mousemove 命中检测，消除逐像素同步重排开销；
 * 2. 监听 DOM 结构变更（如气泡/菜单关闭瞬间光标未移动），立即重算命中区域，彻底修复“面板关闭后挡住桌面底层点击”的死锁缺陷。
 */
export function useClickThrough(enabled = true): void {
  const pointRef = useRef<{ x: number; y: number; known: boolean }>({
    x: -1,
    y: -1,
    known: false,
  })

  useEffect(() => {
    if (!enabled) {
      window.pet.setClickThrough(false)
      return
    }

    let rafId: number | null = null

    const evaluate = () => {
      rafId = null
      if (document.body.dataset.dragging === '1') {
        window.pet.setClickThrough(false)
        return
      }
      const pt = pointRef.current
      if (!pt.known) {
        window.pet.setClickThrough(true)
        return
      }
      const el = document.elementFromPoint(pt.x, pt.y)
      const hit = Boolean(el && el instanceof Element && el.closest('.hit'))
      window.pet.setClickThrough(!hit)
    }

    const scheduleEvaluate = () => {
      if (rafId !== null) return
      rafId = window.requestAnimationFrame(evaluate)
    }

    const onMove = (event: MouseEvent) => {
      pointRef.current = { x: event.clientX, y: event.clientY, known: true }
      scheduleEvaluate()
    }

    const onLeave = () => {
      if (document.body.dataset.dragging === '1') return
      pointRef.current.known = false
      window.pet.setClickThrough(true)
    }

    const observer = new MutationObserver(() => {
      if (pointRef.current.known) {
        scheduleEvaluate()
      }
    })

    window.addEventListener('mousemove', onMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', onLeave)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    })

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      window.removeEventListener('mousemove', onMove)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      observer.disconnect()
    }
  }, [enabled])
}
