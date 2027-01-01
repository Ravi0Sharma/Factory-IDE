// Factory definition (/factory/:alias/definition): the 34 factory files in a tree, opened read-only in Monaco tabs.
// Open tabs (?tabs=), the italic preview tab (?preview=), the active file (?file=), folders (?closed=),
// the search (?q=) and Source/Preview (?mode=) all live in the URL.
import { Ellipsis, FileCode2, FileText, Info, MessageSquare, Save, Settings2, X } from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useFake } from '@/api/client'
import { Menu, MenuItem } from '@/components/menu'
import { Button, Empty, IconButton, LoadingState, Segmented, Skeleton, Spinner } from '@/components/ui'
import { PRODUCT } from '@/data/factory'
import { useOverview } from '@/api/overview'
import { definitionFiles, languageOf, splitFrontMatter, type TreeNode } from '@/data/definitionFiles'
import { cn } from '@/lib/cn'
import { useListParam, useQueryParam } from '@/lib/url'
import { useShell } from '@/shell/context'
import type { Suggestion } from '@/shell/context'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { useResizable } from '@/shell/useResizable'
import { FileTree } from './FileTree'
import { Markdown } from './Markdown'
import { closeTab, openFile, visibleTabs, type TabState } from './tabs'

const CodeViewer = lazy(() => import('./CodeViewer').then((m) => ({ default: m.CodeViewer })))

const NONE = '-'
const DEFAULT_FILE = 'factory.yaml'
const HINT_KEY = 'fl-definition-hint-hidden'
const suggestions: Suggestion[] = [
  { icon: 'summary', text: 'Explain what factory.yaml sets up' },
  { icon: 'spark', text: 'Add a scorer for review quality' },
  { icon: 'bug', text: 'Add a stage for bug reports' },
]

function useTabs() {
  const [params, setParams] = useSearchParams()
  const tabs = (params.get('tabs') ?? '').split(',').filter(Boolean)
  const preview = params.get('preview') ?? DEFAULT_FILE
  const file = params.get('file') ?? DEFAULT_FILE
  const state: TabState = { tabs, preview: preview === NONE ? null : preview, active: file === NONE ? null : file }
  // One URL update for all three values, so they never overwrite each other.
  const apply = (next: TabState) => setParams((prev) => {
    const p = new URLSearchParams(prev)
    const put = (k: string, v: string, fallback: string) => (v === fallback ? p.delete(k) : p.set(k, v))
    put('tabs', next.tabs.join(','), '')
    put('preview', next.preview ?? NONE, DEFAULT_FILE)
    put('file', next.active ?? NONE, DEFAULT_FILE)
    return p
  }, { replace: true })
  return { state, apply }
}

function FrontMatter({ front }: { front: string }) {
  if (!front) return null
  return <pre className="mb-6 overflow-x-auto rounded-lg border border-line bg-surface p-3 font-mono text-xs leading-5 text-fg-2">{front}</pre>
}

export default function Definition() {
  const navigate = useNavigate()
  const { setForemanOpen } = useShell()
  const { data: files, isLoading, error } = useFake(['definition-files'], () => definitionFiles)
  const tree = useOverview<TreeNode[]>('definition.tree').data ?? []
  const [q, setQ] = useQueryParam('q', '')
  const [closed, setClosed] = useListParam('closed')
  const [mode, setMode] = useQueryParam('mode', 'source')
  const [hintHidden, setHintHidden] = useState(() => localStorage.getItem(HINT_KEY) === '1')
  const { width, handleProps } = useResizable({ initial: 280, min: 200, max: 480, side: 'left', storageKey: 'fl-definition-tree' })
  const { state, apply } = useTabs()
  const active = files?.find((f) => f.path === state.active)
  const isMd = active?.path.endsWith('.md')
  const open = (path: string, keep: boolean) => apply(openFile(state, path, keep))

  return (
    <Page title="Factory definition" scroll={false} suggestions={suggestions} actions={
      <Menu label="Definition actions" placement="bottom end" trigger={<IconButton label="More actions"><Ellipsis className="size-4" /></IconButton>}>
        <MenuItem icon={<Settings2 />} onAction={() => navigate(paths.factorySettings())}>Settings</MenuItem>
        <MenuItem icon={<Save />} viewOnly>Save</MenuItem>
        <MenuItem icon={<MessageSquare />} onAction={() => setForemanOpen(true)}>Foreman</MenuItem>
      </Menu>
    }>
      <div className="flex h-full flex-col">
        {!hintHidden && (
          <div className="mx-4 mb-3 flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm">
            <Info className="size-4 shrink-0 text-fg-2" />
            <p className="min-w-0 flex-1 text-fg-2"><span className="font-medium text-fg">This factory is code.</span> Every worker, automation, scorer and stage below is a plain file in a Git repository, and {PRODUCT} runs whatever is merged to main.</p>
            <Button variant="ghost" onPress={() => { localStorage.setItem(HINT_KEY, '1'); setHintHidden(true) }}>Don’t show this again</Button>
          </div>
        )}
        <LoadingState loading={isLoading} error={error} skeleton={<div className="flex flex-1 gap-4 px-4"><Skeleton className="h-full w-[280px]" /><Skeleton className="h-full flex-1" /></div>}>
          <div className="flex min-h-0 flex-1 border-t border-line">
            <nav aria-label="Files" className="relative shrink-0 border-r border-line bg-surface" style={{ width }}>
              <FileTree tree={tree} query={q} onQuery={setQ} collapsed={closed} selected={state.active}
                onToggle={(p) => setClosed(closed.includes(p) ? closed.filter((x) => x !== p) : [...closed, p])} onOpen={open} />
              <div {...handleProps} aria-label="Resize file tree" />
            </nav>
            <section aria-label="Editor" className="flex min-w-0 flex-1 flex-col">
              <div role="tablist" aria-label="Open files" className="flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-line bg-surface">
                {visibleTabs(state).map((p) => {
                  const isActive = p === state.active
                  const isPreview = p === state.preview && !state.tabs.includes(p)
                  const name = p.split('/').pop()!
                  const Icon = p.endsWith('.md') ? FileText : FileCode2
                  return (
                    <div key={p} className={cn('group flex shrink-0 items-center gap-1 border-r border-line pr-1 pl-3 text-sm', isActive ? 'bg-page text-fg' : 'text-fg-2 hover:bg-surface-2')}>
                      <button role="tab" aria-selected={isActive} title={isPreview ? `${p} (preview, double-click to keep open)` : p}
                        onClick={() => apply({ ...state, active: p })} onDoubleClick={() => open(p, true)}
                        className={cn('flex h-full items-center gap-1.5 outline-none focus-visible:underline', isPreview && 'italic')}>
                        <Icon aria-hidden className={cn('size-3.5', p.endsWith('.md') ? 'text-accent-600' : 'text-orange-600')} />{name}
                      </button>
                      <IconButton label={`Close ${name}`} tooltip={false} className="size-6 opacity-60 group-hover:opacity-100" onPress={() => apply(closeTab(state, p))}><X className="size-3.5" /></IconButton>
                    </div>
                  )
                })}
                <span className="flex-1" />
                {isMd && (
                  <div className="flex items-center px-2">
                    <Segmented label="Markdown view" style="soft" value={mode === 'preview' ? 'preview' : 'source'} onChange={setMode}
                      options={[{ value: 'source', label: 'Source' }, { value: 'preview', label: 'Preview' }]} />
                  </div>
                )}
              </div>
              {active && <p className="shrink-0 border-b border-line px-4 py-1.5 font-mono text-xs text-fg-muted">{active.path.split('/').join(' › ')}</p>}
              <div className="min-h-0 flex-1">
                {!active ? <Empty className="m-6" title="No file open" text="Pick a file in the tree. Double-click to keep its tab open." />
                  : isMd && mode === 'preview' ? (
                    <div className="h-full overflow-y-auto">
                      <div className="mx-auto max-w-[760px] px-8 py-6">
                        <FrontMatter front={splitFrontMatter(active.content).front} />
                        <Markdown source={active.content} />
                      </div>
                    </div>
                  ) : (
                    <Suspense fallback={<div className="grid h-full place-items-center"><Spinner /></div>}>
                      <CodeViewer value={active.content} language={languageOf(active.path)} />
                    </Suspense>
                  )}
              </div>
            </section>
          </div>
        </LoadingState>
      </div>
    </Page>
  )
}
