// Automations (/factory/:alias/automations): table of triggers with Enabled switches and a row menu on hover.
import { Ellipsis, Plus, Webhook } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem } from '@/components/menu'
import { Button, IconButton, LoadingState, Skeleton, Toggle } from '@/components/ui'
import { automations } from '@/data/factory'
import { relativeTime } from '@/lib/format'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { AgentIcon } from '@/pages/workers/AgentIcon'
import { TriggerIcon } from './TriggerIcon'

export default function Automations() {
  const navigate = useNavigate()
  const { data, isLoading, error } = useFake(['automations'], () => automations)
  return (
    <Page title="Automations" actions={
      <>
        <Button icon={<Webhook className="size-4" />} onPress={() => navigate(paths.webhooks)}>Manage Webhooks</Button>
        <Button viewOnly variant="primary" icon={<Plus className="size-4" />}>New</Button>
      </>
    }>
      <div className="px-6 pt-2 pb-10">
        <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-fg-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Automation</th>
                <th className="py-2 pr-3 font-medium">Trigger</th>
                <th className="py-2 pr-3 font-medium">Last run</th>
                <th className="py-2 pr-3 font-medium">Enabled</th>
                <th className="w-10" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((a) => (
                <tr key={a.id} className="group border-b border-line hover:bg-surface">
                  <td className="py-3 pr-3">
                    <Link to={paths.automation(a.id)} className="flex items-center gap-2.5 font-medium hover:underline">
                      <AgentIcon id={a.agent} size={24} />{a.name}
                    </Link>
                  </td>
                  <td className="py-3 pr-3 text-fg-2"><span className="inline-flex items-center gap-1.5"><TriggerIcon a={a} />{a.trigger.summary}</span></td>
                  <td className="py-3 pr-3 text-fg-2">{relativeTime(a.last_run)}</td>
                  <td className="py-3 pr-3"><Toggle checked={a.enabled} label={`${a.name} enabled`} /></td>
                  <td className="py-3 text-right">
                    <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                      <Menu label={`${a.name} actions`} placement="bottom end" trigger={<IconButton label="More actions"><Ellipsis className="size-4" /></IconButton>}>
                        <MenuItem onAction={() => navigate(paths.automation(a.id))}>Open</MenuItem>
                        <MenuItem viewOnly>Run now</MenuItem>
                        <MenuItem viewOnly>Duplicate</MenuItem>
                        <MenuItem viewOnly>Delete</MenuItem>
                      </Menu>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </LoadingState>
      </div>
    </Page>
  )
}
