import type { BuiltinActionId, TextKind } from './types'

export interface TextAnalysis {
  kind: TextKind
  cjkRatio: number
  latinRatio: number
  isLikelyCode: boolean
  isJson: boolean
  suggestedTargetLang: string
  recommendedAction: BuiltinActionId
}

const CODE_LINE_PATTERNS = [
  /^\s*(import|export|from|const|let|var|function|class|interface|type|enum|async|await|return)\b/,
  /^\s*(def|elif|except|finally|lambda|yield|from\s+\S+\s+import)\b/,
  /^\s*(pub\s+fn|fn\s+\w+|impl\b|let\s+mut\b|use\s+\w+::|#\[derive)/,
  /^\s*(package\s+\w+|func\s+\w+|fmt\.Print|go\s+func)/,
  /^\s*(#include\s*[<"]|std::|template\s*<|public:|private:)/,
  /^\s*(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE)\b/i,
  /^\s*<\/?[a-zA-Z][\w-]*(\s+[\w-:]+(=["'][^"']*["'])?)*\s*\/?>/,
  /^\s*(at\s+\S+\s*\([^)]+:\d+:\d+\)|Traceback \(most recent call last\):|Error:|Exception:)/,
  /=>\s*[{(]?|;\s*$/,
]

export function detectValidJson(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length < 2 || trimmed.length > 200_000) return false
  const startsObj = trimmed.startsWith('{') && trimmed.endsWith('}')
  const startsArr = trimmed.startsWith('[') && trimmed.endsWith(']')
  if (!startsObj && !startsArr) return false
  try {
    const parsed = JSON.parse(trimmed) as unknown
    return typeof parsed === 'object' && parsed !== null
  } catch {
    return false
  }
}

export function formatJsonText(text: string): string | null {
  if (!detectValidJson(text)) return null
  try {
    return JSON.stringify(JSON.parse(text.trim()), null, 2)
  } catch {
    return null
  }
}

export function detectCodeSnippet(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length < 12) return false
  if (detectValidJson(trimmed)) return true
  if (/^```[\s\S]*```$/m.test(trimmed)) return true

  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0)
  let codeSignals = 0
  for (const line of lines.slice(0, 40)) {
    if (CODE_LINE_PATTERNS.some((re) => re.test(line))) {
      codeSignals++
    }
  }

  const symbolMatches = trimmed.match(/[{}[\]();=<>]/g)?.length ?? 0
  const symbolDensity = symbolMatches / trimmed.length

  if (lines.length >= 2 && codeSignals >= 2) return true
  if (codeSignals >= 1 && symbolDensity >= 0.045) return true
  if (lines.length >= 3 && symbolDensity >= 0.085) return true
  return false
}

export function resolveTranslationTarget(
  cjkRatio: number,
  primaryLang = '中文',
  secondaryLang = '英文',
): string {
  const primary = primaryLang.trim() || '中文'
  const secondary = secondaryLang.trim() || '英文'
  const primaryIsChinese = /中|汉|chinese|zh/i.test(primary)
  const sourceIsChinese = cjkRatio >= 0.32

  if (primaryIsChinese && sourceIsChinese) {
    return secondary
  }
  if (!primaryIsChinese && !sourceIsChinese && /英|english|en/i.test(primary) && cjkRatio < 0.08) {
    return secondary
  }
  return primary
}

export function analyzeText(
  text: string,
  primaryLang = '中文',
  secondaryLang = '英文',
): TextAnalysis {
  const compact = text.replace(/\s+/g, '')
  const total = Math.max(compact.length, 1)

  const cjkCount = (compact.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length
  const latinCount = (compact.match(/[a-zA-Z]/g) ?? []).length

  const cjkRatio = cjkCount / total
  const latinRatio = latinCount / total
  const isJson = detectValidJson(text)
  const isLikelyCode = isJson || detectCodeSnippet(text)

  let kind: TextKind = 'mixed'
  if (isLikelyCode) kind = 'code'
  else if (cjkRatio >= 0.35) kind = 'cjk'
  else if (latinRatio >= 0.5) kind = 'latin'

  const suggestedTargetLang = resolveTranslationTarget(cjkRatio, primaryLang, secondaryLang)

  let recommendedAction: BuiltinActionId = 'summarize'
  if (isLikelyCode) {
    recommendedAction = 'explain'
  } else if (kind === 'latin' && text.trim().length <= 420) {
    recommendedAction = 'translate'
  } else if (text.trim().length <= 160) {
    recommendedAction = 'translate'
  } else {
    recommendedAction = 'summarize'
  }

  return {
    kind,
    cjkRatio,
    latinRatio,
    isLikelyCode,
    isJson,
    suggestedTargetLang,
    recommendedAction,
  }
}
