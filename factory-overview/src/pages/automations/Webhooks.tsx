// Webhooks (/factory/:alias/webhooks and /webhooks/:id): list, and a 448 px side panel with the webhook's details.
import { ChevronLeft, ChevronRight, Info, Plus, Trash2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useFake } from '@/api/client'
import { Button, Empty, IconButton, LoadingState, Pill, Skeleton, Toggle } from '@/components/ui'
import { webhooks } from '@/data/factory'
import type { Webhook } from '@/data/types'
import { formatDate, formatDateTime, relativeTime } from '@/lib/format'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { CopyValue } from '@/pages/factorySettings/fields'

const resultTone = { Accepted: 'green', Duplicate: 'neutral', 'Rejected (auth)': 'red' } as const

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-3 py-2 text-sm">
      <span className="text-fg-2">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function Panel({ w, onClose }: { w: Webhook; onClose: () => void }) {
  const index = webhooks.indexOf(w)
  const navigate = useNavigate()
  const go = (i: number) => navigate(paths.webhook(webhooks[i].id))
  return (
    <aside aria-label={`Webhook ${w.name}`} className="flex h-full w-[448px] shrink-0 flex-col border-l border-line bg-page">
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-3">
        <IconButton label="Previous webhook" isDisabled={index <= 0} onPress={() => go(index - 1)}><ChevronLeft className="size-4" /></IconButton>
        <span className="text-xs tabular-nums text-fg-2">{index + 1}/{webhooks.length}</span>
        <IconButton label="Next webhook" isDisabled={index >= webhooks.length - 1} onPress={() => go(index + 1)}><ChevronRight className="size-4" /></IconButton>
        <span className="flex-1" />
        <IconButton label="Delete webhook" viewOnly><Trash2 className="size-4" /></IconButton>
        <IconButton label="Close" onPress={onClose}><X className="size-4" /></IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <p className="text-xs font-semibold tracking-wide text-fg-muted uppercase">Incoming webhook</p>
        <h2 className="mt-1 font-mono text-lg font-semibold">{w.name}</h2>
        <p className="text-xs text-fg-muted">Created {formatDate(w.created_at)}</p>
        <div className="mt-4 divide-y divide-line border-y border-line">
          <Row label="Enabled"><Toggle checked={w.status === 'Active'} label="Enabled" /></Row>
          <Row label="UID"><CopyValue value={w.uid} /></Row>
          <Row label="URL"><CopyValue value={w.url} /></Row>
          <Row label="Authentication">{w.auth}</Row>
          <Row label="Secret">
            <span className="flex items-center gap-2"><span className="font-mono text-xs">{w.secret}</span><Link to={paths.secrets} className="text-xs text-accent-600 hover:underline">Open Secrets</Link></span>
          </Row>
          <Row label="Last delivery">{formatDateTime(w.last_delivery)} <span className="text-fg-muted">· {relativeTime(w.last_delivery)}</span></Row>
        </div>
        <h3 className="mt-6 mb-2 text-sm font-semibold">Recent deliveries</h3>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {w.deliveries.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="font-mono text-xs text-fg-muted">{d.id}</span>
              <span className="flex-1 text-fg-2">{formatDateTime(d.at)}</span>
              <Pill tone={resultTone[d.result]}>{d.result}</Pill>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}

export default function Webhooks() {
  const { webhookId } = useParams()
  const navigate = useNavigate()
  const { data, isLoading, error } = useFake(['webhooks'], () => webhooks)
  const selected = data?.find((w) => w.id === webhookId)
  return (
    <Page title="Webhooks" scroll={false} crumbs={[{ label: 'Automations', to: paths.automations }, { label: 'Webhooks' }]} actions={<Button viewOnly variant="primary" icon={<Plus className="size-4" />}>New webhook</Button>}>
      <div className="flex h-full">
        <div className="min-w-0 flex-1 overflow-y-auto px-6 pt-2 pb-10">
          <div className="mb-4 flex items-start gap-3 rounded-lg border border-line bg-surface p-4">
            <Info className="mt-0.5 size-4 shrink-0 text-fg-2" />
            <div className="flex-1 text-sm">
              <p className="font-medium">Webhooks start automations</p>
              <p className="text-fg-2">A webhook only receives events. To do something with them, point an automation at the webhook as its trigger.</p>
            </div>
            <Button viewOnly>Create automation</Button>
          </div>
          <LoadingState loading={isLoading} error={error} skeleton={<Skeleton className="h-14" />}>
            {data?.length ? (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-fg-muted">
                  <tr className="border-b border-line">{['Name', 'Authentication', 'Status', 'Last delivery', 'URL'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {data.map((w) => (
                    <tr key={w.id} tabIndex={0} aria-selected={w.id === webhookId} onClick={() => navigate(paths.webhook(w.id))} onKeyDown={(e) => e.key === 'Enter' && navigate(paths.webhook(w.id))}
                      className={`cursor-pointer border-b border-line hover:bg-surface ${w.id === webhookId ? 'bg-accent-50 dark:bg-accent-900/20' : ''}`}>
                      <td className="py-3 pr-3 font-mono font-medium">{w.name}</td>
                      <td className="py-3 pr-3 text-fg-2">{w.auth}</td>
                      <td className="py-3 pr-3"><Pill tone={w.status === 'Active' ? 'green' : 'neutral'}>{w.status}</Pill></td>
                      <td className="py-3 pr-3 text-fg-2">{relativeTime(w.last_delivery)}</td>
                      <td className="max-w-72 truncate py-3 font-mono text-xs text-fg-2">{w.url}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty title="No webhooks" text="Create one to let other systems start automations." />}
          </LoadingState>
        </div>
        {selected && <Panel w={selected} onClose={() => navigate(paths.webhooks)} />}
        {webhookId && data && !selected && <aside className="w-[448px] border-l border-line p-6"><Empty title="Webhook not found" /></aside>}
      </div>
    </Page>
  )
}
