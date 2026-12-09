export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'bold'; children: InlineNode[] }
  | { type: 'italic'; children: InlineNode[] }

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'code'; language: string; code: string }
  | { type: 'blockquote'; children: InlineNode[] }
  | { type: 'list'; ordered: boolean; items: InlineNode[][] }
  | { type: 'hr' }

/**
 * 纯函数级安全 Markdown 解析器（无 HTML 注入风险、零第三方运行时依赖）
 * 支持标题、无序/有序列表、引用块、围栏代码块（含流式未闭合代码块）与行内粗体/斜体/代码。
 */
export function parseMarkdown(source: string): MarkdownBlock[] {
  const normalized = source.replace(/\r\n/g, '\n')
  if (!normalized.trim()) return []

  const lines = normalized.split('\n')
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // 1. 围栏代码块 ```lang
    const fenceMatch = trimmed.match(/^```([\w.+-]*)\s*$/)
    if (fenceMatch) {
      const language = fenceMatch[1] ?? ''
      const codeLines: string[] = []
      i++
      while (i < lines.length) {
        const current = lines[i] ?? ''
        if (/^\s*```\s*$/.test(current)) {
          i++
          break
        }
        codeLines.push(current)
        i++
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
      })
      continue
    }

    // 2. 分割线
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    // 3. 标题 # ~ ####
    const headingMatch = line.match(/^\s*(#{1,4})\s+(.+)$/)
    if (headingMatch) {
      const level = Math.min(Math.max(headingMatch[1].length, 1), 4) as 1 | 2 | 3 | 4
      blocks.push({
        type: 'heading',
        level,
        children: parseInline(headingMatch[2].trim()),
      })
      i++
      continue
    }

    // 4. 引用块 > ...
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i] ?? '')) {
        quoteLines.push((lines[i] ?? '').replace(/^\s*>\s?/, ''))
        i++
      }
      blocks.push({
        type: 'blockquote',
        children: parseInline(quoteLines.join('\n').trim()),
      })
      continue
    }

    // 5. 无序列表 - / * / •
    if (/^\s*[-*+•]\s+/.test(line)) {
      const items: InlineNode[][] = []
      while (i < lines.length && /^\s*[-*+•]\s+/.test(lines[i] ?? '')) {
        const content = (lines[i] ?? '').replace(/^\s*[-*+•]\s+/, '').trim()
        items.push(parseInline(content))
        i++
      }
      blocks.push({ type: 'list', ordered: false, items })
      continue
    }

    // 6. 有序列表 1. / 1)
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: InlineNode[][] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i] ?? '')) {
        const content = (lines[i] ?? '').replace(/^\s*\d+[.)]\s+/, '').trim()
        items.push(parseInline(content))
        i++
      }
      blocks.push({ type: 'list', ordered: true, items })
      continue
    }

    // 7. 普通段落（合并连续普通文本行）
    const paraLines: string[] = []
    while (i < lines.length) {
      const current = lines[i] ?? ''
      const curTrim = current.trim()
      if (
        !curTrim ||
        /^```/.test(curTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(curTrim) ||
        /^\s*#{1,4}\s+/.test(current) ||
        /^\s*>\s?/.test(current) ||
        /^\s*[-*+•]\s+/.test(current) ||
        /^\s*\d+[.)]\s+/.test(current)
      ) {
        break
      }
      paraLines.push(current)
      i++
    }
    blocks.push({
      type: 'paragraph',
      children: parseInline(paraLines.join('\n')),
    })
  }

  return blocks
}

export function parseInline(input: string): InlineNode[] {
  const nodes: InlineNode[] = []
  let rest = input

  const tokenRegex = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|(?<!\*)\*[^*\n]+\*(?!\*))/

  while (rest.length > 0) {
    const match = tokenRegex.exec(rest)
    if (!match || match.index === undefined) {
      nodes.push({ type: 'text', value: rest })
      break
    }

    if (match.index > 0) {
      nodes.push({ type: 'text', value: rest.slice(0, match.index) })
    }

    const token = match[0]
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) })
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      nodes.push({ type: 'bold', children: parseInline(token.slice(2, -2)) })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({ type: 'italic', children: parseInline(token.slice(1, -1)) })
    } else {
      nodes.push({ type: 'text', value: token })
    }

    rest = rest.slice(match.index + token.length)
  }

  return nodes
}
