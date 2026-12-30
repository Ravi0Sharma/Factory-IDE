// Editor tab and file tree logic for Factory definition, kept pure so it can be tested.
import type { TreeNode } from '@/data/definitionFiles'

// `tabs` are kept tabs; `preview` is the single italic tab that the next single click replaces.
export type TabState = { tabs: string[]; preview: string | null; active: string | null }

export const visibleTabs = (s: TabState) => (s.preview && !s.tabs.includes(s.preview) ? [...s.tabs, s.preview] : s.tabs)

export function openFile(s: TabState, path: string, keep: boolean): TabState {
  if (s.tabs.includes(path)) return { ...s, active: path }
  if (keep) return { tabs: [...s.tabs, path], preview: s.preview === path ? null : s.preview, active: path }
  return { ...s, preview: path, active: path }
}

export function closeTab(s: TabState, path: string): TabState {
  const order = visibleTabs(s)
  const i = order.indexOf(path)
  const rest = order.filter((p) => p !== path)
  const active = s.active !== path ? s.active : rest[Math.min(i, rest.length - 1)] ?? null
  return { tabs: s.tabs.filter((p) => p !== path), preview: s.preview === path ? null : s.preview, active }
}

// Files whose path contains the query, with the folders that lead to them.
export function filterTree(nodes: TreeNode[], q: string): TreeNode[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return nodes
  return nodes.flatMap((n) => {
    if (!n.children) return n.path.toLowerCase().includes(needle) ? [n] : []
    const children = filterTree(n.children, q)
    return children.length ? [{ ...n, children }] : []
  })
}

export const countFiles = (nodes: TreeNode[]): number => nodes.reduce((a, n) => a + (n.children ? countFiles(n.children) : 1), 0)
