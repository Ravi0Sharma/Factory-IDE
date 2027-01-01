// App help popover: how to reach the factory from connected apps (used by New run; Metrics shows the same help).
// Quirk kept from the original: the handle is written with a double @.
import { Info } from 'lucide-react'
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { SourceMark } from '@/components/run'
import { factory } from '@/data/factory'
import { cn } from '@/lib/cn'

const handle = `@${factory.handle}` // "@@acme-engineering", as in the original

export function AppHelp({ className, label = 'How to reach this factory from your apps' }: { className?: string; label?: string }) {
  const groups = [
    { id: 'slack' as const, title: 'Slack', text: <>Mention <code className="rounded bg-surface-2 px-1 font-mono text-xs">{handle}</code> in a channel the app has joined. The run replies in the thread.</> },
    { id: 'linear' as const, title: 'Linear', text: <>Assign an issue to <code className="rounded bg-surface-2 px-1 font-mono text-xs">{handle}</code>, or mention it in a comment to hand over that issue.</> },
    { id: 'github' as const, title: 'GitHub', text: <>Add the <code className="rounded bg-surface-2 px-1 font-mono text-xs">factory</code> label, or mention <code className="rounded bg-surface-2 px-1 font-mono text-xs">{handle}</code> on a pull request.</> },
  ]
  return (
    <DialogTrigger>
      <AriaButton aria-label={label} className={cn('inline-grid size-6 place-items-center rounded text-fg-muted outline-none hover:bg-surface-2 hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500', className)}>
        <Info className="size-4" />
      </AriaButton>
      <Popover placement="bottom" offset={6} className="w-80 rounded-lg border border-line bg-page p-3 text-sm shadow-menu outline-none data-[entering]:animate-fade-up">
        <Dialog aria-label="Reach the factory from your apps" className="space-y-3 outline-none">
          <p className="font-semibold">Start runs from your tools</p>
          {groups.map((g) => (
            <div key={g.id} className="flex gap-2.5">
              <SourceMark source={g.id} className="mt-0.5 size-4" />
              <div><p className="font-medium">{g.title}</p><p className="text-fg-2">{g.text}</p></div>
            </div>
          ))}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}
