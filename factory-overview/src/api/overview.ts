// Factory overview queries: filtering, sorting and aggregation run in the AgentIde Rust backend
// (desktop/src-tauri/src/overview/query). Inside AgentIde they go through the `overview` Tauri command; with
// `npm run dev` through /__overview, which the Vite dev server answers with the same Rust code; in tests through
// the transport the test setup installs.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { tauriBridge } from '@/lib/desktop'

type Transport = (method: string, args: unknown) => Promise<unknown>
const KEY = '__AGENTIDE_OVERVIEW_QUERY__'
const holder = globalThis as unknown as Record<string, Transport | undefined>

export function setQueryTransport(transport: Transport) {
  holder[KEY] = transport
}

export async function query<T>(method: string, args: unknown = null): Promise<T> {
  const transport = holder[KEY]
  if (transport) return (await transport(method, args)) as T
  if (import.meta.env.MODE === 'desktop') return tauriBridge().core.invoke<T>('overview', { method, args })
  const response = await fetch('/__overview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, args }),
  })
  const body = (await response.json()) as { ok?: T; error?: string }
  if (body.error !== undefined) throw new Error(body.error)
  return body.ok as T
}

// Keeps showing the previous answer while the next one loads, so typing in a search box does not flash.
export const useOverview = <T,>(method: string, args: unknown = null, enabled = true) =>
  useQuery({ queryKey: ['overview', method, args], queryFn: () => query<T>(method, args), enabled, placeholderData: keepPreviousData })
