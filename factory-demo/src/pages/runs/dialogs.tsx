// Score run and Add to benchmark dialogs (spec: Körningsdetalj → Dialoger). Choosing works; confirming is view-only.
import { Check, Target } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { Button } from '@/components/ui'
import { agent } from '@/data/factory'
import { scorerList, suiteList } from '@/data/a-runExtras'
import type { Run } from '@/data/types'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/format'
import { AgentIcon } from './components'

function Shell({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer: ReactNode }) {
  return (
    <ModalOverlay isOpen={open} onOpenChange={(o) => !o && onClose()} isDismissable className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4 backdrop-blur-[6px]">
      <Modal className="w-full max-w-md rounded-xl border border-line bg-page shadow-menu outline-none data-[entering]:animate-fade-up">
        <Dialog className="outline-none">
          <Heading slot="title" className="border-b border-line px-5 py-4 text-md font-semibold">{title}</Heading>
          <div className="px-5 py-4">{children}</div>
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}

export function ScoreRunDialog({ run, open, onClose }: { run: Run; open: boolean; onClose: () => void }) {
  const fits = scorerList.filter((s) => s.agent === run.executor)
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <Shell open={open} onClose={onClose} title="Score run" footer={<><Button onPress={onClose}>Cancel</Button><Button variant="primary" viewOnly isDisabled={!fits.length}>Score run</Button></>}>
      {fits.length === 0 ? (
        <div className="grid place-items-center rounded-lg bg-surface px-4 py-8 text-center">
          <Target className="mb-2 size-5 text-fg-muted" />
          <p className="text-sm font-semibold">No scorers for {agent(run.executor).name}</p>
          <p className="mt-1 text-xs text-fg-2">Scorers are tied to a worker. Open one of this run's sub-runs to score that worker's part.</p>
        </div>
      ) : (
        <div role="radiogroup" aria-label="Scorer" className="space-y-2">
          <p className="mb-1 text-xs text-fg-2">Pick the scorer that should judge this run.</p>
          {fits.map((s) => (
            <button key={s.id} role="radio" aria-checked={picked === s.id} onClick={() => setPicked(s.id)}
              className={cn('flex w-full items-start gap-3 rounded-lg border p-3 text-left', picked === s.id ? 'border-accent-500 bg-accent-50 dark:bg-accent-900/20' : 'border-line hover:bg-surface')}>
              <span className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border', picked === s.id ? 'border-accent-600 bg-accent-600 text-white' : 'border-line-field')}>{picked === s.id && <Check className="size-3" />}</span>
              <span className="min-w-0"><span className="block text-sm font-semibold">{s.name}</span><span className="block text-xs text-fg-2">{s.description}</span></span>
            </button>
          ))}
        </div>
      )}
    </Shell>
  )
}

export function AddToBenchmarkDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <Shell open={open} onClose={onClose} title="Add to benchmark" footer={<><Button onPress={onClose}>Cancel</Button><Button variant="primary" viewOnly isDisabled={!picked}>Add task</Button></>}>
      <p className="mb-3 text-xs text-fg-2">Save this run's request as a task in a suite, so future worker settings can be compared on it.</p>
      <div role="radiogroup" aria-label="Benchmark suite" className="space-y-2">
        {suiteList.map((s) => (
          <button key={s.id} role="radio" aria-checked={picked === s.id} onClick={() => setPicked(s.id)}
            className={cn('w-full rounded-lg border p-3 text-left', picked === s.id ? 'border-accent-500 bg-accent-50 dark:bg-accent-900/20' : 'border-line hover:bg-surface')}>
            <span className="flex items-center gap-2"><span className="text-sm font-semibold">{s.name}</span><span className="flex-1" /><span className="text-xs text-fg-muted">{relativeTime(s.created_at)}</span></span>
            <span className="mt-1 flex items-center gap-1.5 text-xs text-fg-2"><AgentIcon id={s.agent} size={16} />{agent(s.agent).name} · {s.tasks} tasks</span>
            <span className="mt-1 block text-xs text-fg-2">{s.description}</span>
          </button>
        ))}
      </div>
    </Shell>
  )
}
