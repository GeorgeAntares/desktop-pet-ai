import { appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { LogEntry } from '../shared/types'

const MAX_BUFFER = 120
const logPath = join(tmpdir(), 'desktop-pet-ai.log')
const buffer: LogEntry[] = []

export function log(level: LogEntry['level'], message: string): void {
  const at = new Date().toISOString()
  const entry: LogEntry = { at, level, message }
  buffer.push(entry)
  if (buffer.length > MAX_BUFFER) {
    buffer.shift()
  }

  const line = `[pet:${level}] ${at} ${message}`
  if (level === 'error') console.error(line)
  else console.log(line)

  try {
    appendFileSync(logPath, `${line}\n`)
  } catch {
    // 临时日志写盘失败不影响主流程
  }
}

export function getRecentLogs(): LogEntry[] {
  return [...buffer]
}
