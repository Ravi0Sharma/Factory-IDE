// The demo factory: Acme Engineering (fictional). Agents, automations, blueprint, versions, webhooks and team config.
// The tables come from the Rust-generated dataset (`factory`); this module types them and keeps the lookups.
import { ds } from './source'
import type { Agent, AgentId, Automation, PersonId, Stage, Transition, Webhook } from './types'

export type Factory = {
  uid: string
  team_uid: string
  name: string
  alias: string
  handle: string
  description: string
  created_at: string
  created_by: PersonId
  default_model: string
  credential_strategy: string
  repositories: { name: string; kind: string }[]
  credits: { team: number; personal: number; personalLimit: number; resetsOn: string; expiresOn: string }
  plan: string
}
export type NodeBox = { x: number; y: number; w: number; h: number; nested?: boolean }
export type CanvasIntegration = { id: string; label: string; attach: string; side: 'left' | 'right' }
export type BlueprintVersion = { hash: string; date: string; message: string; author: PersonId }
export type Runner = { id: string; name: string; shape: string; isDefault: boolean; description: string }
export type Secret = { name: string; type: string; createdBy: PersonId; createdAt: string }
export type McpServer = { id: string; name: string; description: string; managed: boolean }
export type ApiKey = { name: string; scope: string; expiresInDays: number; createdBy: PersonId }

const d = ds<{
  PRODUCT: string
  factory: Factory
  agents: Agent[]
  automations: Automation[]
  stages: Stage[]
  nodeBoxes: Record<string, NodeBox>
  canvasSize: { w: number; h: number }
  integrationsOnCanvas: CanvasIntegration[]
  transitions: Transition[]
  blueprintVersions: BlueprintVersion[]
  runners: Runner[]
  secrets: Secret[]
  mcpServers: McpServer[]
  webhooks: Webhook[]
  ipRanges: string[]
  apiKeys: ApiKey[]
}>('factory')

export const PRODUCT: string = d.PRODUCT
export const factory: Factory = d.factory

export const agents: Agent[] = d.agents
export const agent = (id: AgentId) => agents.find((a) => a.id === id)!

export const automations: Automation[] = d.automations

// ---------- Blueprint ----------
// 10 stages and 13 transitions. Coordinates are in the blueprint's own 760 × 1016 canvas (spec: Blueprint-banor).

export const stages: Stage[] = d.stages
// Node boxes: key → x, y, width, height. Keys: outer stages plain, nested stages prefixed with "delivery.".
export const nodeBoxes: Record<string, NodeBox> = d.nodeBoxes
export const canvasSize = d.canvasSize
// Integrations hanging off the graph with dotted lines.
export const integrationsOnCanvas: CanvasIntegration[] = d.integrationsOnCanvas
export const transitions: Transition[] = d.transitions
export const blueprintVersions: BlueprintVersion[] = d.blueprintVersions

// ---------- Team and factory configuration ----------

export const runners: Runner[] = d.runners
export const secrets: Secret[] = d.secrets
export const mcpServers: McpServer[] = d.mcpServers
export const webhooks: Webhook[] = d.webhooks
export const ipRanges: string[] = d.ipRanges
export const apiKeys: ApiKey[] = d.apiKeys
