import { describe, expect, it } from 'vitest'
import { parseMarkdown } from '../shared/markdown'

describe('parseMarkdown', () => {
  it('parses headings, lists, blockquotes, and fenced code blocks', () => {
    const md = [
      '## 核心要点',
      '',
      '- **第一项**：支持 `safeStorage` 加密',
      '- *第二项*：支持多显示器',
      '',
      '> 引用提示信息',
      '',
      '```ts',
      'const x = 42',
      '```',
    ].join('\n')

    const blocks = parseMarkdown(md)
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'list', 'blockquote', 'code'])
    const codeBlock = blocks[3]
    expect(codeBlock?.type === 'code' && codeBlock.language).toBe('ts')
    expect(codeBlock?.type === 'code' && codeBlock.code).toBe('const x = 42')
  })

  it('handles unclosed streaming code fences and treats raw HTML as safe literal text', () => {
    const streaming = '```python\ndef hello():\n    print("<script>alert(1)</script>")'
    const blocks = parseMarkdown(streaming)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toEqual({
      type: 'code',
      language: 'python',
      code: 'def hello():\n    print("<script>alert(1)</script>")',
    })

    const htmlParagraph = parseMarkdown('恶意的 <img src=x onerror=alert(1)> 文本')
    expect(htmlParagraph[0]).toEqual({
      type: 'paragraph',
      children: [{ type: 'text', value: '恶意的 <img src=x onerror=alert(1)> 文本' }],
    })
  })
})
