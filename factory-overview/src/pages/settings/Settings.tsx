// Settings (/settings/:section): personal pages (account, interface, integrations, privacy) and the team pages
// that live under /settings (api-keys, networking, compute, billing). The menu is in the shell's Settings sidebar.
import { Check, Copy, CreditCard, KeyRound, Monitor, Moon, Plus, Sun, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Link, useParams } from 'react-router'
import { useOverview } from '@/api/overview'
import { Avatar, Button, IconButton, Pill, Toggle } from '@/components/ui'
import { findSection, personalIntegrations, settingsSections, type TeamCompute } from '@/data/b-settings'
import { apiKeys, factory, ipRanges } from '@/data/factory'
import { me, person } from '@/data/people'
import { clockNow } from '@/lib/clock'
import { cn } from '@/lib/cn'
import { formatDate, num, pct } from '@/lib/format'
import { useTheme, type ThemeChoice } from '@/lib/theme'
import { paths } from '@/shell/paths'
import { SettingsCard } from '@/pages/factorySettings/fields'
import { Meter } from '@/pages/factorySettings/ComputeAccess'
import { ProviderIcon } from '@/pages/factorySettings/ProviderIcon'
import { Row, SettingsPage } from './parts'

function Account() {
  return (
    <>
      <SettingsCard>
        <div className="flex items-center gap-3">
          <Avatar name={me.name} color={me.color} size={40} />
          <div><p className="flex items-center gap-2 font-semibold">{me.name}<Pill tone="blue">{me.role}</Pill></p><p className="text-sm text-fg-2">{factory.name}</p></div>
        </div>
        <div className="mt-4 divide-y divide-line border-t border-line">
          <Row label="Email" description={me.email} />
          <Row label="Plan" description={factory.plan}>
            <Button viewOnly icon={<CreditCard className="size-4" />}>Buy more credits</Button>
          </Row>
          <Row label="Team administration" description="Members, roles and sign-in options are managed in the admin panel.">
            <a href={paths.admin} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent-600 hover:underline">Open admin panel</a>
          </Row>
        </div>
      </SettingsCard>
    </>
  )
}

const themes: { id: ThemeChoice; label: string; icon: ReactNode }[] = [
  { id: 'light', label: 'Light', icon: <Sun className="size-4" /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="size-4" /> },
  { id: 'system', label: 'System preference', icon: <Monitor className="size-4" /> },
]

// The theme choice and the full-colour icon switch really work; both are stored in this browser.
function Interface() {
  const { theme, setTheme, fullColorIcons, setFullColorIcons } = useTheme()
  return (
    <>
      <SettingsCard title="Theme" description="Saved in this browser.">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3"
          onKeyDown={(e) => {
            const i = themes.findIndex((t) => t.id === theme)
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { setTheme(themes[(i + 1) % 3].id); e.preventDefault() }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { setTheme(themes[(i + 2) % 3].id); e.preventDefault() }
          }}>
          {themes.map((t) => {
            const on = t.id === theme
            return (
              <button key={t.id} role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => setTheme(t.id)}
                className={cn('overflow-hidden rounded-lg border text-left outline-none focus-visible:ring-2 focus-visible:ring-accent-500', on ? 'border-accent-500 ring-1 ring-accent-500' : 'border-line hover:border-line-field')}>
                <ThemePreview id={t.id} />
                <span className="flex items-center gap-2 px-3 py-2 text-sm font-medium">{t.icon}{t.label}{on && <Check className="ml-auto size-4 text-accent-600" />}</span>
              </button>
            )
          })}
        </div>
      </SettingsCard>
      <SettingsCard>
        <Row label="Full-color factory icons" description="Show every factory icon in the rail in color, not only the active one. Saved in this browser.">
          <Toggle viewOnly={false} checked={fullColorIcons} onChange={setFullColorIcons} label="Full-color factory icons" />
        </Row>
      </SettingsCard>
    </>
  )
}

function ThemePreview({ id }: { id: ThemeChoice }) {
  const pane = (dark: boolean) => (
    <span className={cn('flex h-full flex-1 gap-1 p-2', dark ? 'bg-[#121212]' : 'bg-[#fafafa]')}>
      <span className={cn('w-3 rounded-sm', dark ? 'bg-white/10' : 'bg-black/10')} />
      <span className="flex flex-1 flex-col gap-1">
        <span className={cn('h-1.5 w-2/3 rounded-sm', dark ? 'bg-white/30' : 'bg-black/25')} />
        <span className={cn('h-1.5 w-1/2 rounded-sm', dark ? 'bg-white/15' : 'bg-black/10')} />
        <span className={cn('mt-auto h-3 w-8 rounded-sm', dark ? 'bg-[#faf9f6]' : 'bg-black')} />
      </span>
    </span>
  )
  return <span aria-hidden className="flex h-20 border-b border-line">{id === 'system' ? <>{pane(false)}{pane(true)}</> : pane(id === 'dark')}</span>
}

function Integrations() {
  return (
    <SettingsCard title="Personal accounts" description="Link your own accounts so runs you start are credited to you and replies reach you directly.">
      <ul className="divide-y divide-line rounded-lg border border-line">
        {personalIntegrations.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-3 py-3">
            <ProviderIcon id={i.id} className="size-6" />
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{i.name}</span><span className="block text-xs text-fg-2">{i.connected ? i.account : 'Not connected'}</span></span>
            {i.connected ? <Button viewOnly variant="ghost">Disconnect</Button> : <Button viewOnly>Connect</Button>}
          </li>
        ))}
      </ul>
    </SettingsCard>
  )
}

function Privacy() {
  return (
    <SettingsCard>
      <Row label="Share anonymous usage data" description="Helps us see which features are used. It never includes code, prompts or run contents.">
        <Toggle checked label="Share anonymous usage data" />
      </Row>
    </SettingsCard>
  )
}

function ApiKeys() {
  return (
    <SettingsCard title="Factory API keys" description="Tokens that let scripts and CI start runs and read results." actions={<Button viewOnly variant="primary" icon={<Plus className="size-4" />}>Generate new token</Button>}>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-fg-muted"><tr className="border-b border-line">{['Name', 'Scope', 'Created by', 'Expires', ''].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {apiKeys.map((k) => {
            const creator = person(k.createdBy)
            return (
              <tr key={k.name} className="border-b border-line last:border-0">
                <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-2 font-medium"><KeyRound className="size-4 text-fg-muted" />{k.name}</span></td>
                <td className="py-2.5 pr-3"><Pill>{k.scope}</Pill></td>
                <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-1.5"><Avatar name={creator.name} color={creator.color} size={18} />{creator.name}</span></td>
                <td className="py-2.5 pr-3 text-fg-2">in {k.expiresInDays} days <span className="text-fg-muted">· {formatDate(clockNow() + k.expiresInDays * 86_400_000)}</span></td>
                <td className="py-2.5 text-right"><IconButton label={`Revoke ${k.name}`} viewOnly><Trash2 className="size-4" /></IconButton></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </SettingsCard>
  )
}

function Networking() {
  const copyAll = () => { void navigator.clipboard?.writeText(ipRanges.join('\n')); toast('Copied to clipboard', { position: 'bottom-center', duration: 1500 }) }
  return (
    <SettingsCard title="Outbound IP ranges" description="Sandboxes reach the internet from these addresses. Allow them in firewalls in front of private services."
      actions={<Button icon={<Copy className="size-4" />} onPress={copyAll}>Copy all</Button>}>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {ipRanges.map((ip) => <li key={ip} className="px-3 py-2.5 font-mono text-sm">{ip}</li>)}
      </ul>
    </SettingsCard>
  )
}

function Compute() {
  const c = useOverview<TeamCompute>('settings.teamCompute').data
  if (!c) return null
  const legend = (
    <div className="mt-2 flex gap-4 text-xs text-fg-2">
      <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />In use</span>
      <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[repeating-linear-gradient(135deg,var(--fg-muted)_0_1px,transparent_1px_3px)]" />Prewarmed</span>
      <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-surface-3" />Free</span>
    </div>
  )
  return (
    <>
      <SettingsCard title="Team share" description="How much of the team’s compute quota is in use right now.">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-sm text-fg-2">CPU</p>
            <p className="mb-2"><span className="text-display-xs font-semibold tabular-nums">{pct(c.cpu.share)}</span> <span className="text-sm text-fg-2">{c.cpu.used} of {c.cpu.total} vCPU</span></p>
            <Meter used={c.cpu.used} reserve={c.cpu.warm} total={c.cpu.total} label="Team CPU in use" />
          </div>
          <div>
            <p className="text-sm text-fg-2">Memory</p>
            <p className="mb-2"><span className="text-display-xs font-semibold tabular-nums">{pct(c.memory.share)}</span> <span className="text-sm text-fg-2">{c.memory.used} of {c.memory.total} GB</span></p>
            <Meter used={c.memory.used} reserve={c.memory.warm} total={c.memory.total} label="Team memory in use" />
          </div>
        </div>
        {legend}
      </SettingsCard>
      <SettingsCard title="By factory">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-fg-muted"><tr className="border-b border-line">{['Factory', 'Active agents', 'CPU', 'Memory', 'Prewarmed'].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            <tr>
              <td className="py-2.5 pr-3"><Link to={paths.factorySettings('compute')} className="font-medium hover:underline">{factory.name}</Link></td>
              <td className="py-2.5 pr-3 tabular-nums">{c.agents}</td>
              <td className="py-2.5 pr-3 tabular-nums">{c.cpu.used} vCPU</td>
              <td className="py-2.5 pr-3 tabular-nums">{c.memory.used} GB</td>
              <td className="py-2.5 tabular-nums">{c.cpu.warm} vCPU · {c.memory.warm} GB</td>
            </tr>
          </tbody>
        </table>
      </SettingsCard>
    </>
  )
}

function Billing() {
  const { personal, personalLimit, team, resetsOn, expiresOn } = factory.credits
  return (
    <>
      <SettingsCard title="Personal credits" description="Credits you can spend this period.">
        <p className="mb-2"><span className="text-display-xs font-semibold tabular-nums">{num(personal)}</span> <span className="text-sm text-fg-2">/ {num(personalLimit)} remaining</span></p>
        <Meter used={personal} total={personalLimit} label="Personal credits remaining" />
        <p className="mt-2 text-xs text-fg-muted">Resets on {formatDate(resetsOn)}</p>
      </SettingsCard>
      <SettingsCard title="Team credits" description={`Shared by everyone in ${factory.name}.`} actions={<Button viewOnly icon={<CreditCard className="size-4" />}>Buy more credits</Button>}>
        <p><span className="text-display-xs font-semibold tabular-nums">{num(team)}</span> <span className="text-sm text-fg-2">credits remaining</span></p>
        <p className="mt-1 text-xs text-fg-muted">Purchased credits expire on {formatDate(expiresOn)}</p>
      </SettingsCard>
    </>
  )
}

const content: Record<string, ReactNode> = {
  account: <Account />, interface: <Interface />, integrations: <Integrations />, privacy: <Privacy />,
  'api-keys': <ApiKeys />, networking: <Networking />, compute: <Compute />, billing: <Billing />,
}

export default function Settings() {
  const { section } = useParams()
  const found = findSection(settingsSections, section)
  const view = found && content[found.id]
  return (
    <SettingsPage title={found?.label ?? 'Settings'} notFound={!view}>
      {view}
    </SettingsPage>
  )
}
