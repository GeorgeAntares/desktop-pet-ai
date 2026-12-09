import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import type { SnipSessionPayload } from '../../shared/types'

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const MAX_OUT_EDGE = 1440

export function SnipOverlay() {
  const displayId = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('displayId') ?? undefined
  }, [])

  const [source, setSource] = useState<SnipSessionPayload | null>(null)
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    void window.pet.getSnipSource(displayId).then((res) => {
      if (!res) {
        void window.pet.cancelSnip()
        return
      }
      setSource(res)
    })

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void window.pet.cancelSnip()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [displayId])

  function handleMouseDown(e: ReactMouseEvent<HTMLDivElement>) {
    if (e.button === 2) {
      e.preventDefault()
      void window.pet.cancelSnip()
      return
    }
    if (e.button !== 0) return
    setStartPt({ x: e.clientX, y: e.clientY })
    setRect({ x: e.clientX, y: e.clientY, w: 0, h: 0 })
  }

  function handleMouseMove(e: ReactMouseEvent<HTMLDivElement>) {
    if (!startPt) return
    const x = Math.min(startPt.x, e.clientX)
    const y = Math.min(startPt.y, e.clientY)
    const w = Math.abs(e.clientX - startPt.x)
    const h = Math.abs(e.clientY - startPt.y)
    setRect({ x, y, w, h })
  }

  function handleMouseUp(e: ReactMouseEvent<HTMLDivElement>) {
    if (e.button !== 0 || !startPt) return
    const finalRect: Rect = {
      x: Math.min(startPt.x, e.clientX),
      y: Math.min(startPt.y, e.clientY),
      w: Math.abs(e.clientX - startPt.x),
      h: Math.abs(e.clientY - startPt.y),
    }
    setStartPt(null)

    if (finalRect.w < 12 || finalRect.h < 12 || !imgRef.current) {
      setRect(null)
      return
    }

    const img = imgRef.current
    if (img.naturalWidth === 0 || img.naturalHeight === 0) {
      void window.pet.cancelSnip()
      return
    }

    const scaleX = img.naturalWidth / window.innerWidth
    const scaleY = img.naturalHeight / window.innerHeight

    const sx = Math.max(0, Math.round(finalRect.x * scaleX))
    const sy = Math.max(0, Math.round(finalRect.y * scaleY))
    const sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(finalRect.w * scaleX)))
    const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(finalRect.h * scaleY)))

    let outW = sw
    let outH = sh
    const longest = Math.max(sw, sh)
    if (longest > MAX_OUT_EDGE) {
      const ratio = MAX_OUT_EDGE / longest
      outW = Math.max(1, Math.round(sw * ratio))
      outH = Math.max(1, Math.round(sh * ratio))
    }

    const canvas = document.createElement('canvas')
    canvas.width = outW
    canvas.height = outH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      void window.pet.cancelSnip()
      return
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH)
    const croppedUrl = canvas.toDataURL('image/jpeg', 0.9)
    void window.pet.completeSnip(croppedUrl, outW, outH)
  }

  if (!source) {
    return <div className="snip-root" />
  }

  return (
    <div
      className="snip-root"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => {
        e.preventDefault()
        void window.pet.cancelSnip()
      }}
    >
      <img
        ref={imgRef}
        className="snip-bg"
        src={source.screenDataUrl}
        alt="屏幕截图"
        draggable={false}
      />

      {!rect && <div className="snip-dim-full" />}

      {!startPt && (
        <div className="snip-banner">
          按住左键拖拽框选识图区域（支持主副屏）· 右键或按 <kbd>Esc</kbd> 取消
        </div>
      )}

      {rect && (
        <div
          className="snip-box"
          style={{
            left: `${rect.x}px`,
            top: `${rect.y}px`,
            width: `${rect.w}px`,
            height: `${rect.h}px`,
          }}
        >
          {rect.w >= 24 && rect.h >= 20 && (
            <span className="snip-size">
              {Math.round(rect.w)} × {Math.round(rect.h)}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
