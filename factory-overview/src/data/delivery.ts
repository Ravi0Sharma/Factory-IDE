// The Delivery sub-stage view (spec: Blueprint → Delivsteget Delivery, ?scope=delivery).
// Six stages in a zigzag, each with its own worker in the footer, and the ten transitions inside Delivery.
// Coordinates are in this view's own 800 × 820 canvas; the layout comes from the Rust-generated dataset (`delivery`).
import { ds } from './source'
import type { AgentId } from './types'

export type DeliveryNode = { key: string; x: number; y: number; w: number; h: number; worker: AgentId }

const d = ds<{ deliveryCanvas: { w: number; h: number }; deliveryNodes: DeliveryNode[]; deliveryPaths: Record<string, string> }>('delivery')

export const deliveryCanvas = d.deliveryCanvas
export const deliveryNodes: DeliveryNode[] = d.deliveryNodes
// Same ids as the transitions in factory.ts (t2–t11) so selection and rules are shared with the main diagram.
export const deliveryPaths: Record<string, string> = d.deliveryPaths
export const deliveryTransitionIds = Object.keys(deliveryPaths)
