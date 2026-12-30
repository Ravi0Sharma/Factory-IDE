// Scorers (/factory/:alias/scorers): AI judges that grade runs. Three cards with name, classifications, agent and delete.
import { Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { useFake } from '@/api/client'
import { Button, HelpTip, IconButton, LoadingState, Skeleton } from '@/components/ui'
import { agent } from '@/data/factory'
import { scorers } from '@/data/scorers'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { AgentIcon } from '@/pages/workers/AgentIcon'

export default function Scorers() {
  const { data, isLoading, error } = useFake(['scorers'], () => scorers)
  return (
    <Page title="Scorers" actions={
      <>
        <HelpTip title="Scorers">AI judges that read finished runs and grade them against criteria you write. Their results feed Metrics and Self-improvement.</HelpTip>
        <Button viewOnly variant="primary" icon={<Plus className="size-4" />}>New scorer</Button>
      </>
    }>
      <div className="px-6 pt-2 pb-10">
        <LoadingState loading={isLoading} error={error} skeleton={<div className="grid grid-cols-3 gap-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-32" />)}</div>}>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
            {(data ?? []).map((s) => (
              <div key={s.id} className="relative rounded border border-line bg-page p-4 hover:bg-surface">
                <Link to={paths.scorer(s.id)} aria-label={s.name} className="absolute inset-0 rounded outline-none focus-visible:ring-2 focus-visible:ring-accent-500" />
                <div className="pointer-events-none relative">
                  <div className="flex items-start justify-between">
                    <p className="font-mono text-md font-semibold">{s.name}</p>
                    <span className="pointer-events-auto"><IconButton label={`Delete ${s.name}`} viewOnly><Trash2 className="size-4" /></IconButton></span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-fg-2">{s.description}</p>
                  <div className="mt-4 flex items-center gap-3 text-xs text-fg-2">
                    <span>{s.labels.length} classifications</span>
                    <span className="inline-flex items-center gap-1.5"><AgentIcon id={s.agent} size={18} />{agent(s.agent).name}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </LoadingState>
      </div>
    </Page>
  )
}
