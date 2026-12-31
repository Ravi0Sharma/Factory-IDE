// Small Markdown renderer for the factory overview's own files (prompt editors, Markdown preview, self-improvement instructions).
// Supports headings, paragraphs, lists, quotes, fenced code, tables and inline code/bold/italic/links.
import { Fragment, type ReactNode } from 'react'
import { splitFrontMatter } from '@/data/definitionFiles'
import { cn } from '@/lib/cn'

function inline(text: string, key = 0): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*|_[^_]+_)|(\[[^\]]+\]\([^)]+\))/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    const k = `${key}-${i++}`
    if (m[1]) out.push(<code key={k} className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em]">{t.slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={k} className="font-semibold">{inline(t.slice(2, -2), i)}</strong>)
    else if (m[3]) out.push(<em key={k}>{inline(t.slice(1, -1), i)}</em>)
    else {
      const [, label, href] = /\[([^\]]+)\]\(([^)]+)\)/.exec(t)!
      out.push(<a key={k} href={href} target="_blank" rel="noreferrer" className="text-accent-600 underline">{label}</a>)
    }
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

type Block =
  | { type: 'h'; level: number; text: string }
  | { type: 'p'; text: string }
  | { type: 'ul' | 'ol'; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string }
  | { type: 'table'; rows: string[][] }

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r/g, '').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    if (line.startsWith('```')) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++])
      i++
      blocks.push({ type: 'code', text: body.join('\n') })
      continue
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line)
    if (h) { blocks.push({ type: 'h', level: h[1].length, text: h[2] }); i++; continue }
    if (line.startsWith('|')) {
      const rows: string[][] = []
      while (i < lines.length && lines[i].startsWith('|')) {
        const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim())
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells)
        i++
      }
      blocks.push({ type: 'table', rows })
      continue
    }
    if (/^>\s?/.test(line)) {
      const body: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) body.push(lines[i++].replace(/^>\s?/, ''))
      blocks.push({ type: 'quote', text: body.join(' ') })
      continue
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items: string[] = []
      while (i < lines.length && (ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/).test(lines[i])) items.push(lines[i++].replace(/^\s*(?:[-*]|\d+\.)\s+/, ''))
      blocks.push({ type: ordered ? 'ol' : 'ul', items })
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\||\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) para.push(lines[i++])
    blocks.push({ type: 'p', text: para.join(' ') })
  }
  return blocks
}

const headingClass = ['text-xl font-semibold', 'text-lg font-semibold', 'text-md font-semibold', 'text-sm font-semibold', 'text-sm font-semibold', 'text-sm font-semibold']

export function Markdown({ source, className }: { source: string; className?: string }) {
  const { body } = splitFrontMatter(source)
  return (
    <div className={cn('space-y-3 text-sm leading-6 text-fg', className)}>
      {parseBlocks(body).map((b, i) => {
        switch (b.type) {
          case 'h': {
            const Tag = `h${Math.min(b.level, 6)}` as 'h1'
            return <Tag key={i} className={cn(headingClass[b.level - 1], i > 0 && 'pt-2')}>{inline(b.text)}</Tag>
          }
          case 'p': return <p key={i}>{inline(b.text)}</p>
          case 'ul': return <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ul>
          case 'ol': return <ol key={i} className="list-decimal space-y-1 pl-5">{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>
          case 'quote': return <blockquote key={i} className="border-l-2 border-line-field pl-3 text-fg-2">{inline(b.text)}</blockquote>
          case 'code': return <pre key={i} className="overflow-x-auto rounded-md bg-surface-2 p-3 font-mono text-xs">{b.text}</pre>
          case 'table':
            return (
              <table key={i} className="w-full border-collapse text-left text-sm">
                <thead><tr>{b.rows[0]?.map((c, j) => <th key={j} className="border border-line bg-surface px-2 py-1 font-semibold">{inline(c)}</th>)}</tr></thead>
                <tbody>{b.rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className="border border-line px-2 py-1">{inline(c)}</td>)}</tr>)}</tbody>
              </table>
            )
        }
        return <Fragment key={i} />
      })}
    </div>
  )
}
