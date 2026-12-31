// Metrics (/factory/:alias/dashboard?from=&to=&view=): five tabs, User/Automation filters and a date range.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { useMemo } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { useSearchParams } from 'react-router'
import { fake } from '@/api/client'
import { SearchableMultiSelect } from '@/components/menu'
import { Avatar, LoadingState, Segmented } from '@/components/ui'
import { automationOptions, chartPoints, daysBetween, clockToday, parseRange, previousRange, totals, userOptions, type MetricFilters, type Range } from '@/data/metrics'
import { people } from '@/data/people'
import { useListParam, useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { AppHelp } from './AppHelp'
import { DateRangeControl } from './DateRange'
import { MetricsSkeleton } from './parts'
import { AutonomyTab, EfficiencyTab, ProductivityTab, ScorersTab, SpendTab, type TabData } from './Tabs'

const tabs = [
  { value: 'spend', label: 'Spend' },
  { value: 'efficiency', label: 'Efficiency' },
  { value: 'productivity', label: 'Productivity' },
  { value: 'scorers', label: 'Scorers' },
  { value: 'autonomy', label: 'Autonomy' },
] as const
type Tab = (typeof tabs)[number]['value']

const suggestions = [
  { icon: 'summary' as const, text: 'Summarize how the factory did this quarter' },
  { icon: 'cost' as const, text: 'How can I bring the cost per merged PR down?' },
  { icon: 'next' as const, text: 'Suggest the next improvement to make' },
]

function FilterButton({ label, count }: { label: string; count: number }) {
  return (
    <AriaButton className="inline-flex h-8 items-center gap-1.5 rounded border border-line-field bg-page px-3 text-sm shadow-button outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
      <span className="text-fg-2">{label}</span><span className="text-fg-muted">·</span>
      <span className="font-medium">{count ? `${count} selected` : 'All'}</span>
      <ChevronDown className="size-3.5 text-fg-muted" />
    </AriaButton>
  )
}

export default function Metrics() {
  const [params, setParams] = useSearchParams()
  const [view, setView] = useQueryParam('view', 'spend')
  const [users, setUsers] = useListParam('users')
  const [autos, setAutos] = useListParam('automations')
  const tab: Tab = tabs.some((t) => t.value === view) ? (view as Tab) : 'spend'
  const today = useMemo(clockToday, [])
  const range = parseRange(params.get('from'), params.get('to'), today)
  const filters: MetricFilters = tab === 'autonomy' ? { users: [], automations: [] } : { users, automations: autos }
  const setRange = (r: Range) => setParams((prev) => { const p = new URLSearchParams(prev); p.set('from', r.from); p.set('to', r.to); return p }, { replace: true })

  const query = useQuery({
    queryKey: ['metrics', range, filters],
    placeholderData: keepPreviousData,
    queryFn: () => fake((): Omit<TabData, 'filters' | 'range'> => {
      const weekly = daysBetween(range.from, range.to) > 31
      return {
        cur: totals(range, filters),
        prev: totals(previousRange(range), filters),
        points: chartPoints(range, filters),
        daily: chartPoints(range, filters, 'day'),
        weeklyPts: chartPoints(range, filters, 'week'),
        weekly,
      }
    }),
  })
  const data: TabData | undefined = query.data && { ...query.data, range, filters }

  return (
    <Page title="Metrics" suggestions={suggestions} actions={
      <>
        <Segmented label="Metrics views" value={tab} onChange={(v) => setView(v)} options={tabs.map((t) => ({ value: t.value, label: t.label }))} />
        <AppHelp />
      </>
    }>
      <div className="mx-auto max-w-6xl space-y-4 px-6 pt-2 pb-10">
        <div className="flex flex-wrap items-center gap-2">
          {tab !== 'autonomy' && (
            <>
              <SearchableMultiSelect label="Users" selected={users} onChange={setUsers} clearLabel="Clear users" trigger={<FilterButton label="User" count={users.length} />}
                options={userOptions.map((u) => { const p = people.find((x) => x.id === u.id)!; return { ...u, icon: <Avatar name={p.name} color={p.color} size={16} /> } })} />
              <SearchableMultiSelect label="Automations" selected={autos} onChange={setAutos} clearLabel="Clear automations" trigger={<FilterButton label="Automation" count={autos.length} />}
                options={automationOptions} />
            </>
          )}
          <span className="flex-1" />
          <DateRangeControl range={range} today={today} onChange={setRange} />
        </div>
        <LoadingState loading={!data} error={query.error} skeleton={<MetricsSkeleton cols={tab === 'efficiency' ? 3 : 2} />}>
          {data && (
            <div className={query.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
              {tab === 'spend' && <SpendTab d={data} />}
              {tab === 'efficiency' && <EfficiencyTab d={data} />}
              {tab === 'productivity' && <ProductivityTab d={data} />}
              {tab === 'scorers' && <ScorersTab d={data} />}
              {tab === 'autonomy' && <AutonomyTab d={data} />}
            </div>
          )}
        </LoadingState>
      </div>
    </Page>
  )
}
