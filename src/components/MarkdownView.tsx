import { useMemo, useState, type ReactNode } from 'react'
import { parseMarkdown, type InlineNode, type MarkdownBlock } from '../../shared/markdown'

function renderInline(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`
    switch (node.type) {
      case 'text':
        return node.value
      case 'code':
        return (
          <code key={key} className="md-inline-code">
            {node.value}
          </code>
        )
      case 'bold':
        return <strong key={key}>{renderInline(node.children, key)}</strong>
      case 'italic':
        return <em key={key}>{renderInline(node.children, key)}</em>
    }
  })
}

function CodeBlock({
  language,
  code,
  onCopy,
}: {
  language: string
  code: string
  onCopy?: (text: string) => Promise<void> | void
}) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    if (onCopy) await onCopy(code)
    else await window.pet.copyText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  return (
    <div className="md-code-wrap">
      <div className="md-code-head">
        <span>{language || 'code'}</span>
        <button type="button" className="md-copy-btn" onClick={() => void handleCopy()}>
          {copied ? '已复制 ✓' : '复制代码'}
        </button>
      </div>
      <pre className="md-pre">
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function MarkdownView({
  text,
  streaming = false,
  onCopyCode,
}: {
  text: string
  streaming?: boolean
  onCopyCode?: (code: string) => Promise<void> | void
}) {
  const blocks = useMemo<MarkdownBlock[]>(() => parseMarkdown(text), [text])

  if (blocks.length === 0) {
    return (
      <div className="md-root md-empty">
        {streaming ? (
          <span className="thinking-dots">
            <span>正在思考</span>
            <i />
            <i />
            <i />
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <div className="md-root">
      {blocks.map((block, index) => {
        const key = `b-${index}`
        const isLast = index === blocks.length - 1
        const cursor = streaming && isLast ? <span className="stream-cursor" aria-hidden="true" /> : null

        switch (block.type) {
          case 'heading': {
            const Tag = (`h${block.level}` as unknown) as 'h1' | 'h2' | 'h3' | 'h4'
            return (
              <Tag key={key} className={`md-h md-h${block.level}`}>
                {renderInline(block.children, key)}
                {cursor}
              </Tag>
            )
          }
          case 'paragraph':
            return (
              <p key={key} className="md-p">
                {renderInline(block.children, key)}
                {cursor}
              </p>
            )
          case 'blockquote':
            return (
              <blockquote key={key} className="md-quote">
                {renderInline(block.children, key)}
                {cursor}
              </blockquote>
            )
          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul'
            return (
              <ListTag key={key} className="md-list">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-li-${itemIdx}`}>
                    {renderInline(item, `${key}-li-${itemIdx}`)}
                    {isLast && itemIdx === block.items.length - 1 ? cursor : null}
                  </li>
                ))}
              </ListTag>
            )
          }
          case 'code':
            return <CodeBlock key={key} language={block.language} code={block.code} onCopy={onCopyCode} />
          case 'hr':
            return <hr key={key} className="md-hr" />
        }
      })}
    </div>
  )
}
