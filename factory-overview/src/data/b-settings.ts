// Data for Factory settings, the integration pages and personal/team Settings (spec: Factory settings, Settings).
// The tables come from the Rust-generated dataset (`b-settings`); this module keeps the search and compute maths.
import { query } from '@/api/overview'
import { agents, runners } from './factory'
import { ds } from './source'
import type { AgentId, PersonId } from './types'

export type Section = { id: string; label: string; keywords?: string }
export type ProviderId = 'github' | 'slack' | 'linear' | 'aws' | 'gcp'
export type Integration = { id: ProviderId; name: string; group: string; connected: boolean; description: string; detail: string }
export type Sandbox = { id: string; worker: AgentId; runner: string; vcpu: number; memoryGb: number; startedAt: string; runTitle: string }
export type ComputeRange = '1h' | '24h' | '7d'
export type GithubRepo = { name: string; language: string; visibility: string; lastActivity: string }
export type ThreadReplyMode = { id: string; label: string; description: string }
export type LinearTeam = { id: string; name: string; key: string; members: number }
export type PrewarmPool = { runner: string; warm: number; utilization: Record<ComputeRange, number> }
export type HarnessKey = { harness: string; secret: string | null; provider: string }
export type PersonalIntegration = { id: 'github' | 'slack' | 'linear'; name: string; connected: boolean; account: string }

const d = ds<{
  factorySections: Section[]
  settingsSections: Section[]
  teamPages: (Section & { path: string })[]
  integrations: Integration[]
  integrationGroups: string[]
  githubRepos: GithubRepo[]
  threadReplyModes: ThreadReplyMode[]
  slackReactions: { event: string; emoji: string | null; description: string }[]
  stageReactions: { stage: string; emoji: string | null }[]
  emojiChoices: string[]
  linearTeams: LinearTeam[]
  selectedLinearTeam: string
  activeSandboxes: Sandbox[]
  computeQuota: { vcpu: number; memoryGb: number }
  prewarmPools: PrewarmPool[]
  computeRanges: { id: ComputeRange; label: string }[]
  accessRoles: Record<PersonId, string>
  harnessKeys: HarnessKey[]
  personalIntegrations: PersonalIntegration[]
}>('b-settings')

// ---------- Section lookup ----------

export const factorySections: Section[] = d.factorySections
export const settingsSections: Section[] = d.settingsSections
export const teamPages: (Section & { path: string })[] = d.teamPages

export const findSection = <T extends Section>(list: T[], id: string | undefined): T | undefined => list.find((s) => s.id === id)

// Sections whose label or keywords contain every word of the query (`settings.sections`).
export const searchSections = (list: 'factory' | 'settings', q: string) => query<Section[]>('settings.sections', { list, query: q })

// ---------- Integrations ----------

export const integrations: Integration[] = d.integrations
export const integrationGroups: string[] = d.integrationGroups
export const integrationById = (id: string | undefined) => integrations.find((i) => i.id === id)

export const githubRepos: GithubRepo[] = d.githubRepos
export const threadReplyModes: ThreadReplyMode[] = d.threadReplyModes
export const slackReactions = d.slackReactions
export const stageReactions = d.stageReactions
export const emojiChoices: string[] = d.emojiChoices
export const linearTeams: LinearTeam[] = d.linearTeams
export const selectedLinearTeam: string = d.selectedLinearTeam

// ---------- Compute ----------

// Five agents at work right now: four on the 4 vCPU runner and one on 8 vCPU, which adds up to 24 vCPU and 96 GB.
export const activeSandboxes: Sandbox[] = d.activeSandboxes
export const computeQuota = d.computeQuota
export const prewarmPools: PrewarmPool[] = d.prewarmPools
export const computeRanges = d.computeRanges

// Active sandboxes on a runner and worker (all when unset) and the vCPU and memory they use.
export type ComputeUsage = { list: Sandbox[]; vcpu: number; memoryGb: number }
export type ComputeFilter = { runner?: string; worker?: string }
export const computeUsage = (filter: ComputeFilter = {}) => query<ComputeUsage>('settings.compute', filter)
export const runnerName = (id: string) => runners.find((r) => r.id === id)?.name ?? id
export const workerName = (id: AgentId) => agents.find((a) => a.id === id)?.name ?? id

// Team compute (Settings → Compute): share of the team quota in use, plus the prewarmed reserve.
type Share = { used: number; warm: number; total: number; share: number }
export type TeamCompute = { cpu: Share; memory: Share; agents: number }
export const teamCompute = () => query<TeamCompute>('settings.teamCompute')

// ---------- Team ----------

export const accessRoles: Record<PersonId, string> = d.accessRoles
export const harnessKeys: HarnessKey[] = d.harnessKeys
export const personalIntegrations: PersonalIntegration[] = d.personalIntegrations
