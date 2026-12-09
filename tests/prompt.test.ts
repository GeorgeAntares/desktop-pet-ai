import { describe, expect, it } from 'vitest'
import {
  buildMessages,
  defaultPrompts,
  renderTemplate,
  resolveExecutionMessages,
} from '../electron/ai/prompt'
import { createDefaultStoredData } from '../electron/store'

describe('renderTemplate & prompt resolution', () => {
  it('fills known variables', () => {
    expect(renderTemplate('用{{style}}总结：{{text}}', { style: '简洁', text: '你好' })).toBe('用简洁总结：你好')
  })

  it('throws when a variable is missing', () => {
    expect(() => renderTemplate('{{text}} {{missing}}', { text: 'a' })).toThrow(/missing/)
  })

  it('keeps dollar sequences as literal text', () => {
    expect(renderTemplate('{{text}}', { text: '$& $1' })).toBe('$& $1')
  })

  it('renders built-in summarize, explain, and polish prompts', () => {
    const messages = buildMessages('summarize', defaultPrompts.summarize.template, {
      text: '桌宠会看剪贴板',
      target_lang: '英文',
      style: '要点',
    })
    expect(messages[1]?.content).toContain('桌宠会看剪贴板')
    expect(messages[1]?.content).toContain('要点')
    expect(messages[0]?.role).toBe('system')
    expect(defaultPrompts.explain.template).toContain('{{text}}')
    expect(defaultPrompts.polish.template).toContain('{{text}}')
  })

  it('auto-switches translation target language when source text is already Chinese', () => {
    const data = createDefaultStoredData()
    const zhToEn = resolveExecutionMessages({
      action: 'translate',
      text: '把这句话自动翻译成英文',
      data,
    })
    expect(zhToEn.actionName).toBe('译为英文')
    expect(zhToEn.messages[1]?.content).toContain('英文')

    const enToZh = resolveExecutionMessages({
      action: 'translate',
      text: 'Translate this sentence into Chinese automatically',
      data,
    })
    expect(enToZh.actionName).toBe('译为中文')
    expect(enToZh.messages[1]?.content).toContain('中文')
  })

  it('preserves multi-turn conversation history for follow-up chat', () => {
    const data = createDefaultStoredData()
    const resolved = resolveExecutionMessages({
      action: 'chat',
      text: '能再举个例子吗？',
      conversation: [
        { role: 'user', content: '什么是闭包？' },
        { role: 'assistant', content: '函数与词法作用域的组合。' },
        { role: 'user', content: '能再举个例子吗？' },
      ],
      data,
    })
    expect(resolved.messages).toHaveLength(4)
    expect(resolved.messages[0]?.role).toBe('system')
    expect(resolved.messages[3]?.content).toBe('能再举个例子吗？')
  })

  it('builds multimodal image_url content blocks for vision OCR and image Q&A', () => {
    const data = createDefaultStoredData()
    const ocr = resolveExecutionMessages({
      action: 'vision_ocr',
      text: '',
      imageDataUrl: 'data:image/jpeg;base64,AAAA',
      data,
    })
    expect(ocr.isVision).toBe(true)
    expect(Array.isArray(ocr.messages[1]?.content)).toBe(true)
    const parts = ocr.messages[1]?.content
    if (Array.isArray(parts)) {
      expect(parts[1]).toEqual({
        type: 'image_url',
        image_url: { url: 'data:image/jpeg;base64,AAAA' },
      })
    }
  })
})
