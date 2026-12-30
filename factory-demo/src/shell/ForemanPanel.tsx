// Foreman: the factory's chat assistant, shown as a resizable right panel (~420 px).
import { ArrowUp, Bug, ChevronDown, DollarSign, FileText, Lightbulb, PanelRightClose, Plus, Search, Smartphone, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { IconButton, viewOnlyToast } from '@/components/ui'
import { relativeTime } from '@/lib/format'
import { useNow } from '@/lib/clock'
import { useShell, type Suggestion } from './context'
import { useResizable } from './useResizable'

const icons: Record<Suggestion['icon'], typeof Bug> = { cost: DollarSign, ios: Smartphone, bug: Bug, summary: FileText, spark: Sparkles, next: Lightbulb }

// Earlier Foreman conversations (titles + when), shown in the "New run" menu.
const previous = [
  { title: 'Why did checkout runs cost more this week?', at: '2026-10-31T16:20:00Z' },
  { title: 'Add a stage for flaky test triage', at: '2026-10-29T09:05:00Z' },
  { title: 'Summarize October for the team', at: '2026-10-27T14:40:00Z' },
  { title: 'Compare Implementer models on the checkout suite', at: '2026-10-21T11:12:00Z' },
]

function HistoryMenu() {
  const [q, setQ] = useState('')
  const now = useNow(30_000)
  const list = previous.filter((p) => p.title.toLowerCase().includes(q.toLowerCase()))
  return (
    <DialogTrigger>
      <AriaButton className="flex h-8 items-center gap-1 rounded px-2 text-sm font-medium outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
        New run<ChevronDown className="size-3.5 text-fg-muted" />
      </AriaButton>
      <Popover placement="bottom start" offset={4} className="w-80 rounded-lg border border-line bg-page p-1 shadow-menu outline-none">
        <Dialog aria-label="Foreman conversations" className="outline-none">
          <label className="flex items-center gap-2 border-b border-line px-2 pb-1.5"><Search className="size-4 text-fg-muted" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search runs" className="h-7 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" /></label>
          {list.map((p) => (
            <button key={p.title} onClick={viewOnlyToast} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-2">
              <span className="min-w-0 flex-1 truncate">{p.title}</span>
              <span className="shrink-0 text-xs text-fg-muted">{relativeTime(p.at, now)}</span>
            </button>
          ))}
          {!list.length && <p className="px-2 py-2 text-sm text-fg-muted">No runs match.</p>}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

export function ForemanPanel() {
  const { foremanOpen, setForemanOpen, suggestions } = useShell()
  const { width, handleProps } = useResizable({ initial: 420, min: 340, max: 720, side: 'right', storageKey: 'fl-foreman' })
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (foremanOpen) ref.current?.focus() }, [foremanOpen])
  if (!foremanOpen) return null
  return (
    <aside aria-label="Foreman" style={{ width }} className="relative flex h-full shrink-0 flex-col border-l border-line bg-page">
      <div {...handleProps} aria-label="Resize Foreman panel" />
      <div className="flex h-14 items-center gap-2 px-3">
        <HistoryMenu />
        <span className="flex-1" />
        <IconButton label="Hide Foreman" onPress={() => setForemanOpen(false)}><PanelRightClose className="size-4" /></IconButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-6 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-accent-50 text-accent-600 dark:bg-accent-900/40 dark:text-accent-300">
          <svg viewBox="0 0 24 24" className="size-8" aria-hidden><path d="M12 3 21 20H3z" fill="currentColor" /></svg>
        </span>
        <div>
          <h2 className="text-lg font-semibold">Ask Foreman</h2>
          <p className="mt-1 text-sm text-fg-3">Foreman knows your blueprint, runs and metrics. Ask it to explain, compare or propose changes.</p>
        </div>
        <div className="flex flex-col items-center gap-2">
          {suggestions.map((s) => {
            const Icon = icons[s.icon]
            return (
              <button key={s.text} onClick={() => { setText(s.text); ref.current?.focus() }}
                className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm text-fg-2 hover:bg-surface-2">
                <Icon className="size-4 text-fg-muted" />{s.text}
              </button>
            )
          })}
        </div>
      </div>
      <div className="p-3">
        <div className="rounded-lg border border-line-field bg-page p-2 focus-within:border-accent-500">
          <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Ask Foreman about your factory…" aria-label="Message Foreman"
            className="w-full resize-none bg-transparent px-1 text-sm outline-none placeholder:text-fg-muted" />
          <div className="flex items-center justify-between">
            <IconButton label="Attach files" viewOnly><Plus className="size-4" /></IconButton>
            <IconButton label="Send" viewOnly className="bg-primary text-primary-fg hover:bg-primary"><ArrowUp className="size-4" /></IconButton>
          </div>
        </div>
      </div>
    </aside>
  )
}
