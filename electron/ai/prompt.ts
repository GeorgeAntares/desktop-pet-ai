import { analyzeText } from '../../shared/language'
import type { ActionId, BuiltinActionId, ChatMessage, PromptView } from '../../shared/types'
import explain from '../../prompts/explain.json'
import polish from '../../prompts/polish.json'
import summarize from '../../prompts/summarize.json'
import translate from '../../prompts/translate.json'
import type { StoredData } from '../store'

export interface PromptFile {
  id: BuiltinActionId
  name: string
  icon: string
  version: number
  systemPrompt: string
  template: string
}

interface RawPromptJson {
  name: string
  icon?: string
  version: number
  systemPrompt?: string
  template: string
}

function loadPrompt(file: RawPromptJson, id: BuiltinActionId, fallbackIcon: string, fallbackSystem: string): PromptFile {
  return {
    id,
    name: file.name,
    icon: file.icon ?? fallbackIcon,
    version: file.version,
    systemPrompt: file.systemPrompt ?? fallbackSystem,
    template: file.template,
  }
}

export const BUILTIN_ORDER: BuiltinActionId[] = ['translate', 'summarize', 'explain', 'polish']

export const defaultPrompts: Record<BuiltinActionId, PromptFile> = {
  translate: loadPrompt(
    translate,
    'translate',
    '译',
    '你是桌面上的翻译助手。只输出译文，不要解释，不要加引号。',
  ),
  summarize: loadPrompt(
    summarize,
    'summarize',
    '摘',
    '你是桌面上的小助手。只输出用户要求的正文，不要加开场白或结束语。',
  ),
  explain: loadPrompt(
    explain,
    'explain',
    '解',
    '你是桌面上的技术与知识讲解助手。只输出清晰简明的解释正文。',
  ),
  polish: loadPrompt(
    polish,
    'polish',
    '润',
    '你是桌面上的文字润色助手。只输出润色后的正文。',
  ),
}

export interface PromptVars {
  text: string
  target_lang: string
  style: string
}

export function renderTemplate(template: string, vars: object): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(vars, key)) {
      throw new Error(`缺少 Prompt 变量：${key}`)
    }
    const value = (vars as Record<string, unknown>)[key]
    if (typeof value !== 'string') throw new Error(`缺少 Prompt 变量：${key}`)
    return value
  })
}

export function isBuiltinAction(id: string): id is BuiltinActionId {
  return Object.prototype.hasOwnProperty.call(defaultPrompts, id)
}

export function buildMessages(
  action: ActionId,
  template: string,
  vars: PromptVars,
  customSystemPrompt?: string,
): ChatMessage[] {
  const defaultSystem = isBuiltinAction(action)
    ? defaultPrompts[action].systemPrompt
    : '你是桌面上的小助手。只输出用户要求的正文，不要加开场白或结束语。'
  const system = customSystemPrompt?.trim() || defaultSystem
  return [
    { role: 'system', content: system },
    { role: 'user', content: renderTemplate(template, vars) },
  ]
}

export function listPromptViews(data: StoredData): PromptView[] {
  const builtins: PromptView[] = BUILTIN_ORDER.map((id) => {
    const base = defaultPrompts[id]
    const override = data.promptOverrides[id]
    const customTpl = override?.template?.trim()
    const customSys = override?.systemPrompt?.trim()
    const customized = Boolean(customTpl && customTpl !== base.template.trim()) || Boolean(customSys && customSys !== base.systemPrompt.trim())

    return {
      id,
      name: base.name,
      icon: base.icon,
      builtin: true,
      enabled: true,
      version: base.version,
      systemPrompt: customSys || base.systemPrompt,
      template: customTpl || base.template,
      defaultTemplate: base.template,
      customized,
    }
  })

  const customs: PromptView[] = data.customActions.map((item) => ({
    id: item.id,
    name: item.name,
    icon: item.icon,
    builtin: false,
    enabled: item.enabled,
    version: 1,
    systemPrompt: item.systemPrompt,
    template: item.template,
    defaultTemplate: item.template,
    customized: true,
  }))

  return [...builtins, ...customs]
}

export function resolveExecutionMessages(input: {
  action: ActionId
  text: string
  conversation?: ChatMessage[]
  data: StoredData
}): { actionName: string; messages: ChatMessage[] } {
  const { action, text, conversation, data } = input

  // 多轮自由对话或结果气泡内继续追问
  if (action === 'chat' || (conversation && conversation.length > 0)) {
    const system: ChatMessage = {
      role: 'system',
      content:
        '你是常驻在用户桌面上的灵动 AI 助手。回答应当准确、简明、结构清晰（可使用 Markdown 列表或代码块），避免空洞套话。',
    }
    const history = (conversation ?? []).filter(
      (m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim().length > 0,
    )
    const lastIsSameUser =
      history.length > 0 && history[history.length - 1]?.role === 'user' && history[history.length - 1]?.content === text
    const messages: ChatMessage[] = lastIsSameUser
      ? [system, ...history]
      : [system, ...history, { role: 'user', content: text }]

    const matchedView = listPromptViews(data).find((v) => v.id === action)
    return {
      actionName: matchedView ? matchedView.name : '对话',
      messages,
    }
  }

  const views = listPromptViews(data)
  const targetView = views.find((v) => v.id === action)
  if (!targetView) {
    throw new Error(`未知动作：${action}`)
  }

  // 智能双向语种决议：中文源文本在目标语言为中文时自动互译成第二语言（如英文）
  const analysis = analyzeText(text, data.targetLang, data.secondaryLang)
  const effectiveTargetLang = action === 'translate' ? analysis.suggestedTargetLang : data.targetLang || '中文'

  const vars: PromptVars = {
    text,
    target_lang: effectiveTargetLang,
    style: data.summaryStyle || '简洁',
  }

  return {
    actionName: action === 'translate' ? `译为${effectiveTargetLang}` : targetView.name,
    messages: buildMessages(action, targetView.template, vars, targetView.systemPrompt),
  }
}
