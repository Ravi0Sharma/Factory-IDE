// The "app help" info button: how to send work to the factory from the connected apps (Slack, Linear, GitHub).
// Used in the Metrics and Workers headers. Quirk kept from the original: the handle is written with a double @.
import { Info } from 'lucide-react'
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { SourceMark } from '@/components/run'
import { Tip } from '@/components/ui'
import { factory } from '@/data/factory'

const handle = `@${factory.handle}` // "@@acme-engineering"

const groups = [
  { source: 'slack' as const, title: 'Slack', lines: [`Mention ${handle} in a channel or thread the app has joined.`] },
  { source: 'linear' as const, title: 'Linear', lines: ['Assign an issue to the factory.', `Or mention ${handle} in a comment on the issue.`] },
  { source: 'github' as const, title: 'GitHub', lines: ['Add the factory label to an issue or pull request.', `Or mention ${handle} on a pull request.`] },
]

export function AppHelp() {
  return (
    <DialogTrigger>
      <Tip content="Send work from your apps">
        <AriaButton aria-label="Send work from your apps" className="inline-grid size-8 place-items-center rounded text-fg-2 outline-none hover:bg-surface-2 hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
          <Info className="size-4" />
        </AriaButton>
      </Tip>
      <Popover placement="bottom end" offset={6} className="w-80 rounded-lg border border-line bg-page p-3 text-sm shadow-menu outline-none data-[entering]:animate-fade-up">
        <Dialog aria-label="Send work from your apps" className="space-y-3 outline-none">
          <p className="font-semibold">Send work from your apps</p>
          {groups.map((g) => (
            <div key={g.title}>
              <p className="flex items-center gap-1.5 font-medium"><SourceMark source={g.source} />{g.title}</p>
              <ul className="mt-1 space-y-0.5 pl-5 text-fg-2">
                {g.lines.map((l) => <li key={l} className="list-disc">{l}</li>)}
              </ul>
            </div>
          ))}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}
