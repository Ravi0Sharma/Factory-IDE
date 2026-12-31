// Integration pages (/factory/:alias/settings/integrations/:provider): GitHub, Slack, Linear, AWS and Google Cloud.
import { Check, ExternalLink, FolderGit2, Search, SmilePlus, Trash2, X } from 'lucide-react'
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from 'react-aria-components'
import { useParams } from 'react-router'
import { Button, Empty, IconButton, Pill, ViewOnly } from '@/components/ui'
import {
  emojiChoices, githubRepos, integrationById, linearTeams, selectedLinearTeam, slackReactions, stageReactions, threadReplyModes, type Integration,
} from '@/data/b-settings'
import { factory } from '@/data/factory'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/format'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { SettingsLayout } from './SettingsLayout'
import { Choices, SettingsCard } from './fields'
import { ProviderIcon } from './ProviderIcon'

const card = 'bg-surface'

function StatusHeader({ i }: { i: Integration }) {
  return (
    <SettingsCard className={card}>
      <div className="flex items-center gap-3">
        <ProviderIcon id={i.id} className="size-9" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-md font-semibold">{i.name}{i.connected ? <Pill tone="green">Connected</Pill> : <Pill>Set up</Pill>}</p>
          <p className="text-sm text-fg-2">{i.connected ? i.detail : i.description}</p>
        </div>
        {i.connected
          ? <IconButton label={`Disconnect ${i.name}`} viewOnly><Trash2 className="size-4" /></IconButton>
          : <Button viewOnly variant="primary">Set up</Button>}
      </div>
    </SettingsCard>
  )
}

function GitHub() {
  const [q, setQ] = useQueryParam('repo', '')
  const repos = githubRepos.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <SettingsCard className={card} title="How to tag the factory" description="Ways to hand GitHub work to the factory.">
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-2">
          <li>Mention <code className="rounded bg-surface-2 px-1 font-mono text-xs">{factory.handle}</code> in a pull request comment to ask for changes or a review.</li>
          <li>Add the <code className="rounded bg-surface-2 px-1 font-mono text-xs">factory</code> label to an issue to have it picked up as new work.</li>
          <li>Request a review from <code className="rounded bg-surface-2 px-1 font-mono text-xs">agentide-factory</code> to start the Pull request review automation.</li>
        </ul>
      </SettingsCard>
      <SettingsCard className={card} title="Repositories" description={`${githubRepos.length} repositories the factory can read and open pull requests in.`}>
        <label className="mb-3 flex h-9 items-center gap-1.5 rounded border border-line-field bg-page px-2 focus-within:ring-2 focus-within:ring-accent-500">
          <Search className="size-4 text-fg-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search repositories" aria-label="Search repositories" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
          {q && <button aria-label="Clear search" onClick={() => setQ(null)} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>}
        </label>
        {repos.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-page">
            {repos.map((r) => (
              <li key={r.name}>
                <a href={paths.destination(`repo-${r.name.replace('agentide/', '')}`)} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface">
                  <FolderGit2 className="size-4 text-fg-muted" />
                  <span className="min-w-0 flex-1"><span className="block font-mono text-sm">{r.name}</span><span className="block text-xs text-fg-2">{r.language} · {r.visibility} · active {relativeTime(r.lastActivity)}</span></span>
                  <ExternalLink className="size-3.5 text-fg-muted" />
                </a>
              </li>
            ))}
          </ul>
        ) : <Empty className="py-8" title="No repositories found" text={`Nothing matches “${q}”.`} />}
        <a href={paths.destination('github-app-access')} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm text-accent-600 hover:underline">Change repository access on GitHub<ExternalLink className="size-3.5" /></a>
      </SettingsCard>
    </>
  )
}

// Emoji picker: opens for browsing, but choosing an emoji is view-only.
function EmojiPicker({ label, value }: { label: string; value: string | null }) {
  return (
    <DialogTrigger>
      <AriaButton aria-label={`${label}: ${value ?? 'no reaction'}`} className="inline-flex h-8 min-w-12 items-center justify-center gap-1 rounded border border-line-field bg-page px-2 text-md outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
        {value ?? <SmilePlus className="size-4 text-fg-muted" />}
      </AriaButton>
      <Popover placement="bottom end" offset={4} className="w-56 rounded-lg border border-line bg-page p-2 shadow-menu outline-none">
        <Dialog aria-label={`Choose a reaction for ${label}`} className="outline-none">
          <p className="mb-1.5 px-1 text-xs text-fg-muted">{label}</p>
          <div className="grid grid-cols-6 gap-1">
            {emojiChoices.map((e) => (
              <ViewOnly key={e} toastOnClick className="rounded">
                <span className={cn('grid size-8 place-items-center rounded text-md', e === value && 'bg-accent-100 dark:bg-accent-900/40')}>{e}</span>
              </ViewOnly>
            ))}
          </div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

function Slack() {
  return (
    <>
      <SettingsCard className={card} title="Thread reply mode" description="When the factory answers new messages in a thread it is part of.">
        <Choices name="Thread reply mode" value="auto" options={threadReplyModes} />
      </SettingsCard>
      <SettingsCard className={card} title="Reactions" description="Emoji the factory adds to the request message so people can follow progress at a glance.">
        <ul className="divide-y divide-line rounded-lg border border-line bg-page">
          {slackReactions.map((r) => (
            <li key={r.event} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{r.event}</span><span className="block text-xs text-fg-2">{r.description}</span></span>
              <EmojiPicker label={r.event} value={r.emoji} />
            </li>
          ))}
        </ul>
        <h3 className="mt-5 mb-2 text-sm font-semibold">Blueprint stages</h3>
        <p className="mb-2 text-xs text-fg-2">Added when a run enters the stage.</p>
        <ul className="divide-y divide-line rounded-lg border border-line bg-page">
          {stageReactions.map((r) => (
            <li key={r.stage} className="flex items-center gap-3 px-3 py-2">
              <span className="flex-1 text-sm">{r.stage}</span>
              <EmojiPicker label={`${r.stage} stage`} value={r.emoji} />
            </li>
          ))}
        </ul>
      </SettingsCard>
    </>
  )
}

function Linear() {
  return (
    <SettingsCard className={card} title="Team" description="The Linear team whose issues the factory picks up and comments on.">
      <div role="radiogroup" aria-label="Linear team" className="divide-y divide-line rounded-lg border border-line bg-page">
        {linearTeams.map((t) => {
          const on = t.id === selectedLinearTeam
          return (
            <ViewOnly key={t.id} toastOnClick className="block w-full text-left">
              <span role="radio" aria-checked={on} className="flex items-center gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{t.name}</span><span className="block text-xs text-fg-2">{t.key} · {t.members} members</span></span>
                {on && <Check className="size-4 text-accent-600" />}
              </span>
            </ViewOnly>
          )
        })}
      </div>
    </SettingsCard>
  )
}

function Cloud({ i }: { i: Integration }) {
  const steps = i.id === 'aws'
    ? ['Create an IAM role in your AWS account that trusts the factory’s account.', 'Attach only the policies workers need, for example read access to one S3 bucket.', 'Paste the role ARN here. Workers then receive short-lived credentials for each run.']
    : ['Create a service account in your Google Cloud project.', 'Grant it only the roles workers need, for example Storage Object Viewer.', 'Allow the factory to impersonate it. Workers then receive short-lived tokens for each run.']
  return (
    <SettingsCard className={card} title="Set up" description="Nothing is connected yet. It takes about five minutes.">
      <ol className="list-decimal space-y-1.5 pl-5 text-sm text-fg-2">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
    </SettingsCard>
  )
}

export default function IntegrationPage() {
  const { provider } = useParams()
  const i = integrationById(provider)
  const name = i?.name ?? 'Integration'
  return (
    <Page title={name} crumbs={[{ label: 'Factory settings', to: paths.factorySettings() }, { label: 'Factory integrations', to: paths.factorySettings('integrations') }, { label: name }]}>
      <SettingsLayout active="integrations">
        {i ? (
          <div className="space-y-4">
            <StatusHeader i={i} />
            {i.id === 'github' && <GitHub />}
            {i.id === 'slack' && <Slack />}
            {i.id === 'linear' && <Linear />}
            {(i.id === 'aws' || i.id === 'gcp') && <Cloud i={i} />}
          </div>
        ) : <Empty title="Unknown integration" text="Pick one from Factory integrations." className="py-10" />}
      </SettingsLayout>
    </Page>
  )
}
