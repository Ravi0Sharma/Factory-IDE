// Formatted text editor (read-only in the factory overview): paragraph style, bold, italic, underline, strikethrough, link,
// numbered list, bullet list, quote and code. The toolbar is view-only; the text is rendered from Markdown.
import { Bold, ChevronDown, Code, Italic, Link2, List, ListOrdered, Quote, Strikethrough, Underline } from 'lucide-react'
import { Button as AriaButton } from 'react-aria-components'
import { Menu, MenuItem } from '@/components/menu'
import { IconButton } from '@/components/ui'
import { Markdown } from '@/pages/definition/Markdown'

const tools = [
  { label: 'Bold', icon: Bold },
  { label: 'Italic', icon: Italic },
  { label: 'Underline', icon: Underline },
  { label: 'Strikethrough', icon: Strikethrough },
  { label: 'Link', icon: Link2 },
  { label: 'Numbered list', icon: ListOrdered },
  { label: 'Bullet list', icon: List },
  { label: 'Quote', icon: Quote },
  { label: 'Code', icon: Code },
]

export function RichText({ source, minHeight = 320, label }: { source: string; minHeight?: number; label: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line-field">
      <div role="toolbar" aria-label={`${label} formatting`} className="flex items-center gap-0.5 border-b border-line bg-surface px-1.5 py-1">
        <Menu label="Paragraph style" trigger={
          <AriaButton className="inline-flex h-7 items-center gap-1 rounded px-2 text-sm text-fg-2 outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">Paragraph<ChevronDown className="size-3.5" /></AriaButton>
        }>
          {['Paragraph', 'Heading 1', 'Heading 2', 'Heading 3'].map((s) => <MenuItem key={s} viewOnly>{s}</MenuItem>)}
        </Menu>
        <span aria-hidden className="mx-1 h-4 w-px bg-line" />
        {tools.map(({ label: l, icon: Icon }, i) => (
          <span key={l} className="contents">
            {(i === 4 || i === 5 || i === 7) && <span aria-hidden className="mx-1 h-4 w-px bg-line" />}
            <IconButton label={l} viewOnly className="size-7"><Icon className="size-3.5" /></IconButton>
          </span>
        ))}
      </div>
      <div aria-label={label} aria-readonly className="bg-page px-4 py-3" style={{ minHeight }}>
        <Markdown source={source} />
      </div>
    </div>
  )
}
