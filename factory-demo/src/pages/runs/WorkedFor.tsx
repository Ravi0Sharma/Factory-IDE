// "Worked for 13m 26s": collapsible list of the individual events (spec: Körningsdetalj → Händelser under "Worked for").
import { Brain, ChevronDown, ChevronRight, FileText, MessageSquare, Pencil, SmilePlus, SquareTerminal } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { SourceMark } from '@/components/run'
import { agent } from '@/data/factory'
import type { EditedFile, LogEvent } from '@/data/runLogs'
import { cn } from '@/lib/cn'
import { duration } from '@/lib/format'
import { paths } from '@/shell/paths'

function Disclosure({ header, children, defaultOpen = false, className }: { header: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className={className}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="group flex w-full min-w-0 items-center gap-2 rounded py-1 text-left text-sm text-fg-2 hover:text-fg">
        {header}
        {open ? <ChevronDown className="size-3.5 shrink-0 text-fg-muted" /> : <ChevronRight className="size-3.5 shrink-0 text-fg-muted opacity-0 group-hover:opacity-100" />}
      </button>
      {open && <div className="mt-1 mb-2">{children}</div>}
    </div>
  )
}

const CodeBox = ({ children, className }: { children: ReactNode; className?: string }) => (
  <pre className={cn('max-h-72 overflow-auto rounded-md bg-surface-2 p-3 font-mono text-xs leading-5 whitespace-pre text-fg-2', className)}>{children}</pre>
)

function Diff({ file }: { file: EditedFile }) {
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <div className="overflow-x-auto font-mono text-xs leading-5">
        {file.lines.map((l, i) => (
          <div key={i} className={cn('flex min-w-max', l.kind === 'add' && 'bg-[#45bb00]/12 text-fg', l.kind === 'del' && 'bg-red-500/10 text-fg-2')}>
            <span className="w-10 shrink-0 pr-2 text-right text-fg-muted select-none">{l.n}</span>
            <span className="w-4 shrink-0 text-fg-muted select-none">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</span>
            <span className="pr-4 whitespace-pre">{l.text}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function EventRow({ ev }: { ev: LogEvent }) {
  const icon = 'size-4 shrink-0 text-fg-muted'
  switch (ev.kind) {
    case 'command':
      return (
        <Disclosure header={<><SquareTerminal className={icon} /><span className="shrink-0">Ran</span><code className="min-w-0 truncate rounded bg-surface-2 px-1.5 font-mono text-xs">{ev.command}</code></>}>
          <CodeBox className="mb-2 whitespace-pre-wrap">{`$ ${ev.command}`}</CodeBox>
          <p className="mb-1 text-3xs font-semibold tracking-wide text-fg-muted">OUTPUT (EXIT {ev.exit})</p>
          <CodeBox>{ev.output}</CodeBox>
        </Disclosure>
      )
    case 'edit':
      return (
        <Disclosure header={<><Pencil className={icon} /><span>Edited {ev.files.length} file{ev.files.length === 1 ? '' : 's'}</span></>}>
          <div className="space-y-1 pl-6">
            {ev.files.map((f) => (
              <Disclosure key={f.path} header={<><span className="min-w-0 truncate font-mono text-xs">{f.path}</span><span className="text-xs text-[#45bb00]">+{f.additions}</span>{f.deletions > 0 && <span className="text-xs text-red-600">−{f.deletions}</span>}</>}>
                <Diff file={f} />
              </Disclosure>
            ))}
          </div>
        </Disclosure>
      )
    case 'message':
      return (
        <Disclosure header={<><MessageSquare className={icon} /><span>Received 1 message from worker</span></>}>
          <div className="rounded-md bg-surface-2 p-3 text-sm">
            <p className="mb-1 font-semibold">{ev.heading}</p>
            <p className="text-fg-2">{ev.text}</p>
            <p className="mt-2 text-xs text-fg-muted">From {agent(ev.from).name}</p>
          </div>
        </Disclosure>
      )
    case 'linear':
      return (
        <Disclosure header={<><SourceMark source="linear" className="size-4" /><span>Commented on Linear</span></>}>
          <div className="rounded-md bg-surface-2 p-3 text-sm text-fg-2">
            <p>{ev.text}</p>
            <a href={paths.destination(`linear-${ev.issue}`)} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-medium text-accent-600 hover:underline">{ev.issue}</a>
          </div>
        </Disclosure>
      )
    case 'slack':
      return (
        <Disclosure header={<><SmilePlus className={icon} /><span>Added a Slack reaction</span></>}>
          <div className="flex items-center gap-2 rounded-md bg-surface-2 p-3 text-sm text-fg-2">
            <span className="text-lg" aria-hidden>{ev.emoji}</span>
            <span>{ev.text} in <a href={paths.destination(`slack-${ev.channel.replace('#', '')}`)} target="_blank" rel="noreferrer" className="font-medium text-accent-600 hover:underline">{ev.channel}</a></span>
          </div>
        </Disclosure>
      )
    case 'read':
      return (
        <Disclosure header={<><FileText className={icon} /><span>Read 1 file</span></>}>
          <p className="mb-1 font-mono text-xs text-fg-2">{ev.path}</p>
          <CodeBox>{ev.excerpt}</CodeBox>
        </Disclosure>
      )
    case 'reasoning':
      return (
        <Disclosure header={<><Brain className={icon} /><span>Reasoned for {ev.seconds}s</span></>}>
          <p className="border-l-2 border-line pl-3 text-sm text-fg-2 italic">{ev.text}</p>
        </Disclosure>
      )
  }
}

export const isToolCall = (ev: LogEvent) => ev.kind === 'command' || ev.kind === 'edit' || ev.kind === 'read' || ev.kind === 'linear' || ev.kind === 'slack'

export function WorkedFor({ seconds, events, showThinking, showToolCalls }: { seconds: number; events: LogEvent[]; showThinking: boolean; showToolCalls: boolean }) {
  const [open, setOpen] = useState(false)
  const visible = events.filter((e) => (e.kind === 'reasoning' ? showThinking : isToolCall(e) ? showToolCalls : true))
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="group flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
        Worked for {duration(seconds)}
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
      </button>
      {open && (
        <div className="mt-1 border-l border-line pl-3">
          {visible.map((ev) => <EventRow key={ev.id} ev={ev} />)}
          {!visible.length && <p className="py-1 text-xs text-fg-muted">Thinking and tool calls are hidden. Turn them on in the More menu.</p>}
        </div>
      )}
    </div>
  )
}
