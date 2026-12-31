// File tree for Factory definition: search, collapsible folders, Markdown icon, selected file with a blue border.
// Keyboard: Up/Down move between rows, Left/Right collapse and expand folders, Enter opens a file and keeps its tab.
import { ChevronDown, ChevronRight, FileCode2, FileText, Folder, FolderOpen, Search, X } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import type { TreeNode } from '@/data/definitionFiles'
import { cn } from '@/lib/cn'
import { countFiles, filterTree } from './tabs'

function moveFocus(e: KeyboardEvent<HTMLElement>, dir: 1 | -1) {
  const items = [...(e.currentTarget.closest('[role=tree]')?.querySelectorAll<HTMLElement>('[role=treeitem]') ?? [])]
  const i = items.indexOf(e.currentTarget)
  items[i + dir]?.focus()
  e.preventDefault()
}

function Rows({ nodes, depth, collapsed, searching, selected, onToggle, onOpen }: {
  nodes: TreeNode[]; depth: number; collapsed: string[]; searching: boolean; selected: string | null
  onToggle: (path: string) => void; onOpen: (path: string, keep: boolean) => void
}) {
  return (
    <>
      {nodes.map((n) => {
        const pad = { paddingLeft: 8 + depth * 14 }
        if (n.children) {
          const open = searching || !collapsed.includes(n.path)
          return (
            <li key={n.path} role="none">
              <button role="treeitem" aria-expanded={open} style={pad} onClick={() => onToggle(n.path)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') moveFocus(e, 1)
                  else if (e.key === 'ArrowUp') moveFocus(e, -1)
                  else if ((e.key === 'ArrowLeft' && open) || (e.key === 'ArrowRight' && !open)) { onToggle(n.path); e.preventDefault() }
                }}
                className="flex h-7 w-full items-center gap-1.5 rounded border border-transparent pr-2 text-left text-sm text-fg-2 outline-none hover:bg-surface-2 focus-visible:border-accent-400">
                {open ? <ChevronDown className="size-3.5 shrink-0 text-fg-muted" /> : <ChevronRight className="size-3.5 shrink-0 text-fg-muted" />}
                {open ? <FolderOpen className="size-4 shrink-0 text-fg-muted" /> : <Folder className="size-4 shrink-0 text-fg-muted" />}
                <span className="truncate">{n.name}</span>
              </button>
              {open && <ul role="group"><Rows nodes={n.children} depth={depth + 1} collapsed={collapsed} searching={searching} selected={selected} onToggle={onToggle} onOpen={onOpen} /></ul>}
            </li>
          )
        }
        const md = n.name.endsWith('.md')
        const Icon = md ? FileText : FileCode2
        const isSel = selected === n.path
        return (
          <li key={n.path} role="none">
            <button role="treeitem" aria-selected={isSel} title={n.path} style={{ paddingLeft: 8 + depth * 14 + 20 }}
              onClick={() => onOpen(n.path, false)} onDoubleClick={() => onOpen(n.path, true)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') moveFocus(e, 1)
                else if (e.key === 'ArrowUp') moveFocus(e, -1)
                else if (e.key === 'Enter') { onOpen(n.path, true); e.preventDefault() }
              }}
              className={cn('flex h-7 w-full items-center gap-1.5 rounded border pr-2 text-left text-sm outline-none hover:bg-surface-2 focus-visible:border-accent-400',
                isSel ? 'border-accent-500 bg-accent-50 text-fg dark:bg-accent-900/20' : 'border-transparent text-fg-2')}>
              <Icon aria-label={md ? 'Markdown file' : 'YAML file'} className={cn('size-4 shrink-0', md ? 'text-accent-600' : 'text-orange-600')} />
              <span className="truncate">{n.name}</span>
            </button>
          </li>
        )
      })}
    </>
  )
}

export function FileTree({ tree, query, onQuery, collapsed, onToggle, selected, onOpen }: {
  tree: TreeNode[]; query: string; onQuery: (q: string | null) => void; collapsed: string[]; onToggle: (path: string) => void
  selected: string | null; onOpen: (path: string, keep: boolean) => void
}) {
  const visible = filterTree(tree, query)
  return (
    <div className="flex h-full flex-col">
      <label className="m-2 flex h-8 items-center gap-1.5 rounded border border-line-field bg-page px-2 focus-within:ring-2 focus-within:ring-accent-500">
        <Search className="size-4 shrink-0 text-fg-muted" />
        <input value={query} onChange={(e) => onQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onQuery(null)} placeholder="Search files" aria-label="Search files" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
        {query && <button aria-label="Clear search" onClick={() => onQuery(null)} className="text-fg-muted hover:text-fg"><X className="size-3.5" /></button>}
      </label>
      <p className="px-3 pb-1 text-xs text-fg-muted">{query ? `${countFiles(visible)} of ${countFiles(tree)} files` : `${countFiles(tree)} files`}</p>
      {visible.length
        ? <ul role="tree" aria-label="Factory files" className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-4"><Rows nodes={visible} depth={0} collapsed={collapsed} searching={!!query} selected={selected} onToggle={onToggle} onOpen={onOpen} /></ul>
        : <p className="px-3 py-6 text-sm text-fg-muted">No files match “{query}”.</p>}
    </div>
  )
}
