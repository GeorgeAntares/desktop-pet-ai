import { describe, expect, it } from 'vitest'
import {
  analyzeText,
  detectCodeSnippet,
  detectValidJson,
  formatJsonText,
  resolveTranslationTarget,
} from '../shared/language'

describe('analyzeText & bidirectional translation', () => {
  it('translates Chinese into secondary language (English) when primary target is Chinese', () => {
    const res = analyzeText('这是一段需要翻译成英文的中文产品说明文档。', '中文', '英文')
    expect(res.kind).toBe('cjk')
    expect(res.suggestedTargetLang).toBe('英文')
  })

  it('translates English into primary language (Chinese)', () => {
    const res = analyzeText(' Electron allows building cross-platform desktop apps with TypeScript.', '中文', '英文')
    expect(res.kind).toBe('latin')
    expect(res.suggestedTargetLang).toBe('中文')
    expect(res.recommendedAction).toBe('translate')
  })

  it('detects code snippets and stack traces and recommends explain', () => {
    const tsCode = `
      import { readFileSync } from 'node:fs'
      export function loadConfig(path: string) {
        const raw = readFileSync(path, 'utf8')
        return JSON.parse(raw)
      }
    `
    expect(detectCodeSnippet(tsCode)).toBe(true)
    const analysis = analyzeText(tsCode)
    expect(analysis.kind).toBe('code')
    expect(analysis.recommendedAction).toBe('explain')
  })

  it('recommends summarize for long natural language passages', () => {
    const article = '人工智能桌面助手的设计核心在于克制与低打扰。'.repeat(20)
    const analysis = analyzeText(article)
    expect(analysis.kind).toBe('cjk')
    expect(analysis.recommendedAction).toBe('summarize')
  })

  it('handles custom primary/secondary language pairs cleanly', () => {
    expect(resolveTranslationTarget(0.8, '中文', '日文')).toBe('日文')
    expect(resolveTranslationTarget(0.02, '中文', '日文')).toBe('中文')
  })

  it('detects and pretty-prints valid JSON payloads locally', () => {
    expect(detectValidJson('{"name":"pet","version":3}')).toBe(true)
    expect(detectValidJson('not json {')).toBe(false)
    expect(formatJsonText('{"a":1,"b":[2,3]}')).toBe('{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}')
    expect(analyzeText('{"ok":true}').isJson).toBe(true)
  })
})
