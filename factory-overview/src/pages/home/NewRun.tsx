// New run (spec: Home → Ny körning). Centred input on a soft blue glow, factory picker, app help at the bottom.
// Typing works; sending is view-only. Params: factory_uid (selected factory) and pinned.
import { ArrowUp, Check, ChevronDown, Maximize2, Minimize2, Pin, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button as AriaButton, Menu as AriaMenu, MenuItem as AriaMenuItem, MenuTrigger, Popover } from 'react-aria-components'
import { popoverClass } from '@/components/menu'
import { IconButton, Logo } from '@/components/ui'
import { factory } from '@/data/factory'
import { FactoryMark } from '@/shell/FactoryRail'
import { Page } from '@/shell/Page'
import { cn } from '@/lib/cn'
import { useQueryParam } from '@/lib/url'
import { AppHelp } from './AppHelp'

export default function NewRun() {
  const [uid, setUid] = useQueryParam('factory_uid', '')
  const [pinned, setPinned] = useQueryParam('pinned', '')
  const [text, setText] = useState('')
  const [expanded, setExpanded] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const selected = uid === factory.uid
  useEffect(() => { ref.current?.focus() }, [uid])
  const placeholder = selected ? `Ask ${factory.name} to fix a bug, build a feature or answer a question…` : 'Pick a factory, then describe the work…'
  return (
    <Page title="New run" factoryCrumb={selected} crumbs={[{ label: 'New run' }]}>
      <div className="relative grid min-h-full place-items-center overflow-hidden px-6 py-10">
        <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-200/50 blur-3xl dark:bg-accent-800/25" />
        <div className="relative w-full max-w-[680px]">
          <Logo faded className="mx-auto mb-6 size-10" />
          <div className="rounded-xl border border-accent-500 bg-page p-3 shadow-menu ring-4 ring-accent-500/10">
            <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Describe the run"
              rows={expanded ? 14 : 3} className="w-full resize-none bg-transparent px-1 text-md outline-none placeholder:text-fg-muted" />
            <div className="mt-2 flex items-center gap-1">
              <IconButton label="Attach files" viewOnly><Plus className="size-4" /></IconButton>
              <MenuTrigger>
                <AriaButton aria-label="Choose factory" className="flex h-8 items-center gap-1.5 rounded px-2 text-sm font-medium text-fg-2 outline-none hover:bg-surface-2 hover:text-fg data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
                  {selected ? <><FactoryMark size={16} />{factory.name}</> : 'Choose a factory'}<ChevronDown className="size-3.5 text-fg-muted" />
                </AriaButton>
                <Popover placement="bottom start" offset={4} className={cn(popoverClass, 'w-60')}>
                  <AriaMenu aria-label="Factory" className="outline-none" onAction={(k) => setUid(k === 'agentide' ? factory.uid : null)}>
                    <AriaMenuItem id="agentide" textValue={factory.name} className="flex h-8 items-center gap-2 rounded px-2 outline-none data-[focused]:bg-surface-2">
                      <FactoryMark size={16} /><span className="flex-1">{factory.name}</span>{selected && <Check className="size-4" />}
                    </AriaMenuItem>
                    <AriaMenuItem id="none" textValue="No factory" className="flex h-8 items-center gap-2 rounded px-2 text-fg-2 outline-none data-[focused]:bg-surface-2">
                      <span className="size-4" /><span className="flex-1">No factory</span>{!selected && <Check className="size-4" />}
                    </AriaMenuItem>
                  </AriaMenu>
                </Popover>
              </MenuTrigger>
              <IconButton label={pinned ? 'Do not pin this run' : 'Pin this run'} active={!!pinned} onPress={() => setPinned(pinned ? null : 'true')}><Pin className="size-4" /></IconButton>
              <span className="flex-1" />
              <IconButton label={expanded ? 'Collapse input' : 'Expand input'} onPress={() => setExpanded(!expanded)}>{expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</IconButton>
              <IconButton label="Send" viewOnly className="rounded-full bg-primary text-primary-fg hover:bg-primary"><ArrowUp className="size-4" /></IconButton>
            </div>
          </div>
          <p className="mt-4 flex items-center justify-center gap-1 text-center text-xs text-fg-2">
            You can also start a run from Slack, Linear or GitHub by mentioning the factory.
            <AppHelp />
          </p>
        </div>
      </div>
    </Page>
  )
}
