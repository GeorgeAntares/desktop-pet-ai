import { analyzeText } from '../../shared/language'
import type {
  ActionId,
  BuiltinActionId,
  ChatContentPart,
  ChatMessage,
  PromptView,
  VisionActionId,
} from '../../shared/types'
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

export const VISION_PROMPTS: Record<
  VisionActionId,
  { name: string; systemPrompt: string; buildPrompt: (data: StoredData, extraText?: string) => string }
> = {
  vision_ocr: {
    name: '提取图中文字',
    systemPrompt:
      '你是高精度 OCR 与版面还原助手。请准确提取图片中的全部文字、代码或表格，保持合理分段或 Markdown 代码块/表格排版。只输出提取结果，不要解释。',
    buildPrompt: (_data, extra) =>
      extra?.trim()
        ? `请提取这张图片中的文字，并重点关注：${extra.trim()}`
        : '请准确提取并还原这张图片中的所有文字内容（代码请放入代码块，表格请用 Markdown 整理）。',
  },
  vision_translate: {
    name: '翻译图片内容',
    systemPrompt:
      '你是多模态图片翻译助手。识别图片中的主要文字并自然准确地翻译成目标语言；若图中已是目标语言，则自动翻译为互译第二语言。只输出译文正文。',
    buildPrompt: (data) =>
      `请识别这张图片中的文字内容，并将其翻译为${data.targetLang || '中文'}（若图片原文主要已经是${data.targetLang || '中文'}，请自动翻译为${data.secondaryLang || '英文'}）。`,
  },
  vision_explain: {
    name: '解析截图/报错',
    systemPrompt:
      '你是桌面视觉分析与排错专家。若截图是报错弹窗或代码，请指出原因与解决步骤；若截图是图表、题目或架构图，请用清晰的中文结构化解读重点。',
    buildPrompt: (_data, extra) =>
      extra?.trim()
        ? `请结合截图回答：${extra.trim()}`
        : '请详细解析这张截图的核心内容（若是程序报错或题目，请给出原因分析与解决方案）。',
  },
}

export function isVisionAction(id: string): id is VisionActionId {
  return Object.prototype.hasOwnProperty.call(VISION_PROMPTS, id)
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
    const customized =
      Boolean(customTpl && customTpl !== base.template.trim()) ||
      Boolean(customSys && customSys !== base.systemPrompt.trim())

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

function hasNonEmptyContent(content: ChatMessage['content']): boolean {
  if (typeof content === 'string') return content.trim().length > 0
  if (Array.isArray(content)) return content.length > 0
  return false
}

export function messageContainsImage(messages: ChatMessage[]): boolean {
  return messages.some(
    (m) => Array.isArray(m.content) && m.content.some((part) => part.type === 'image_url'),
  )
}

export function resolveExecutionMessages(input: {
  action: ActionId
  text: string
  imageDataUrl?: string
  conversation?: ChatMessage[]
  data: StoredData
}): { actionName: string; messages: ChatMessage[]; isVision: boolean } {
  const { action, text, imageDataUrl, conversation, data } = input

  // 1. 内置多模态视觉动作
  if (isVisionAction(action)) {
    if (!imageDataUrl) throw new Error('识图动作缺少图片数据')
    const spec = VISION_PROMPTS[action]
    const promptText = spec.buildPrompt(data, text)
    const parts: ChatContentPart[] = [
      { type: 'text', text: promptText },
      { type: 'image_url', image_url: { url: imageDataUrl } },
    ]
    return {
      actionName: spec.name,
      isVision: true,
      messages: [
        { role: 'system', content: spec.systemPrompt },
        { role: 'user', content: parts },
      ],
    }
  }

  // 2. 多轮自由对话、带图提问或气泡追问
  if (action === 'chat' || (conversation && conversation.length > 0)) {
    const system: ChatMessage = {
      role: 'system',
      content:
        '你是常驻在用户桌面上的灵动 AI 助手。回答应当准确、简明、结构清晰（可使用 Markdown 列表或代码块），避免空洞套话。',
    }
    const history = (conversation ?? []).filter(
      (m) => (m.role === 'user' || m.role === 'assistant') && hasNonEmptyContent(m.content),
    )

    let messages: ChatMessage[]
    if (imageDataUrl && history.length === 0) {
      messages = [
        system,
        {
          role: 'user',
          content: [
            { type: 'text', text: text.trim() || '请帮我看看这张图。' },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        },
      ]
    } else {
      const last = history[history.length - 1]
      const lastIsSameUser =
        last?.role === 'user' && typeof last.content === 'string' && last.content === text
      messages = lastIsSameUser
        ? [system, ...history]
        : [system, ...history, { role: 'user', content: text }]
    }

    const matchedView = listPromptViews(data).find((v) => v.id === action)
    return {
      actionName: imageDataUrl ? '截图问答' : matchedView ? matchedView.name : '对话',
      isVision: Boolean(imageDataUrl) || messageContainsImage(messages),
      messages,
    }
  }

  // 3. 标准剪贴板文本动作
  const views = listPromptViews(data)
  const targetView = views.find((v) => v.id === action)
  if (!targetView) {
    throw new Error(`未知动作：${action}`)
  }

  const analysis = analyzeText(text, data.targetLang, data.secondaryLang)
  const effectiveTargetLang = action === 'translate' ? analysis.suggestedTargetLang : data.targetLang || '中文'

  const vars: PromptVars = {
    text,
    target_lang: effectiveTargetLang,
    style: data.summaryStyle || '简洁',
  }

  return {
    actionName: action === 'translate' ? `译为${effectiveTargetLang}` : targetView.name,
    isVision: false,
    messages: buildMessages(action, targetView.template, vars, targetView.systemPrompt),
  }
}
