// Factory settings (/factory/:alias/settings/:section): left column with eight sections, content in a 640 px column.
// The header search filters the section list (?q=).
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { Empty } from '@/components/ui'
import { factorySections, findSection } from '@/data/b-settings'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { Access, Compute, DangerZone } from './ComputeAccess'
import { SettingsLayout, SettingsSearch } from './SettingsLayout'
import { FactoryIntegrations, GeneralInfo, Runners, ScorerDefaults, WorkerDefaults } from './sections'

const content: Record<string, ReactNode> = {
  general: <GeneralInfo />,
  'worker-defaults': <WorkerDefaults />,
  'scorer-defaults': <ScorerDefaults />,
  integrations: <FactoryIntegrations />,
  runners: <Runners />,
  compute: <Compute />,
  access: <Access />,
  'danger-zone': <DangerZone />,
}

export default function FactorySettings() {
  const { section } = useParams()
  const found = findSection(factorySections, section)
  const view = found ? content[found.id] : undefined
  return (
    <Page title="Factory settings" crumbs={[{ label: 'Factory settings', to: paths.factorySettings() }, { label: found?.label ?? 'Not found' }]} actions={<SettingsSearch />}>
      <SettingsLayout active={found?.id ?? ''}>
        <h1 className="mb-4 text-xl font-semibold">{found?.label ?? 'Factory settings'}</h1>
        {view ?? (
          <Empty title="This section does not exist" text="Pick a section on the left." className="py-10" />
        )}
        {!found && <Link to={paths.factorySettings()} className="mt-3 inline-block text-sm text-accent-600 hover:underline">Go to General info</Link>}
      </SettingsLayout>
    </Page>
  )
}
