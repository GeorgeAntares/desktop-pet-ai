import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { SpriteManifest } from '../shared/types'

const EMPTY_MANIFEST: SpriteManifest = {
  available: false,
  name: '原创桌宠',
  fps: 8,
  canvas: { width: 256, height: 256 },
  anchor: { x: 128, y: 230 },
  frames: {
    idle: [],
    notice: [],
    thinkingStart: [],
    thinkingLoop: [],
    thinkingEnd: [],
    success: [],
    error: [],
  },
}

interface RawPetJson {
  name?: string
  fps?: number
  canvas?: { width?: number; height?: number }
  anchor?: { x?: number; y?: number }
}

function loadPngFrames(dir: string): string[] {
  if (!existsSync(dir)) return []
  try {
    const files = readdirSync(dir)
      .filter((name) => /^\d+\.png$/.test(name))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    return files.map((file) => {
      const buf = readFileSync(join(dir, file))
      return `data:image/png;base64,${buf.toString('base64')}`
    })
  } catch {
    return []
  }
}

export function loadSpriteManifest(roots: string[]): SpriteManifest {
  for (const root of roots) {
    const dir = resolve(root, 'pets', 'original')
    if (!existsSync(dir)) continue

    let meta: RawPetJson = {}
    const metaFile = join(dir, 'pet.json')
    if (existsSync(metaFile)) {
      try {
        meta = JSON.parse(readFileSync(metaFile, 'utf8')) as RawPetJson
      } catch {
        // pet.json 损坏时采用规格默认帧率与锚点
      }
    }

    const idle = loadPngFrames(join(dir, 'idle'))
    if (idle.length === 0) continue

    return {
      available: true,
      name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : '原创桌宠',
      fps: typeof meta.fps === 'number' && meta.fps > 0 && meta.fps <= 60 ? meta.fps : 8,
      canvas: {
        width: meta.canvas?.width ?? 256,
        height: meta.canvas?.height ?? 256,
      },
      anchor: {
        x: meta.anchor?.x ?? 128,
        y: meta.anchor?.y ?? 230,
      },
      frames: {
        idle,
        notice: loadPngFrames(join(dir, 'notice')),
        thinkingStart: loadPngFrames(join(dir, 'thinking', 'start')),
        thinkingLoop: loadPngFrames(join(dir, 'thinking', 'loop')),
        thinkingEnd: loadPngFrames(join(dir, 'thinking', 'end')),
        success: loadPngFrames(join(dir, 'success')),
        error: loadPngFrames(join(dir, 'error')),
      },
    }
  }

  return EMPTY_MANIFEST
}
