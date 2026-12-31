// Review changes (/factory/:alias/review?branch=): the suggestion's diff against main, with a fixed footer.
import { ChevronsUpDown, FileText, GitBranch } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Link } from 'react-router'
import { useFake } from '@/api/client'
import { Button, Empty, LoadingState, Skeleton } from '@/components/ui'
import { diffLines, improvementByBranch, type DiffLine } from '@/data/improvements'
import { cn } from '@/lib/cn'
import { useQueryParam } from '@/lib/url'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'

const CONTEXT = 3

// Simple Markdown colouring for diff lines.
function Highlighted({ text }: { text: string }) {
  if (/^#{1,6}\s/.test(text)) return <span className="font-semibold text-accent-700 dark:text-accent-300">{text}</span>
  const bullet = /^(\s*)([-*]|\d+\.)(\s.*)$/.exec(text)
  const body = bullet ? bullet[3] : text
  const parts = body.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((p, i) =>
    p.startsWith('`') ? <span key={i} className="text-lila-700 dark:text-lila-300">{p}</span> : p.startsWith('**') ? <span key={i} className="font-semibold">{p}</span> : p)
  return bullet ? <>{bullet[1]}<span className="text-orange-600">{bullet[2]}</span>{parts}</> : <>{parts}</>
}

type Chunk = { kind: 'lines'; lines: DiffLine[] } | { kind: 'hidden'; lines: DiffLine[] }

function chunks(lines: DiffLine[]): Chunk[] {
  const near = lines.map((_, i) => lines.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some((l) => l.kind === 'add'))
  const out: Chunk[] = []
  lines.forEach((l, i) => {
    const kind = near[i] ? 'lines' : 'hidden'
    const last = out[out.length - 1]
    if (last && last.kind === kind) last.lines.push(l)
    else out.push({ kind, lines: [l] })
  })
  return out
}

function DiffCard({ file, lines }: { file: string; lines: DiffLine[] }) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const added = lines.filter((l) => l.kind === 'add').length
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2 text-sm">
        <FileText className="size-4 text-fg-muted" /><span className="font-mono text-xs font-medium">{file}</span>
        <span className="text-xs text-green-600">+{added}</span><span className="text-xs text-red-600">−0</span>
        <span className="flex-1" /><span className="text-xs text-fg-muted">{lines.length} lines</span>
      </div>
      <table className="w-full font-mono text-xs">
        <tbody>
          {chunks(lines).map((c, ci) => (
            <Fragment key={ci}>
              {c.kind === 'hidden' && !expanded.has(ci) ? (
                <tr><td colSpan={3} className="bg-accent-50 dark:bg-accent-900/20">
                  <button onClick={() => setExpanded(new Set([...expanded, ci]))} className="flex w-full items-center gap-2 px-3 py-1 text-left text-accent-700 hover:underline dark:text-accent-300">
                    <ChevronsUpDown className="size-3.5" />Show {c.lines.length} unchanged lines
                  </button>
                </td></tr>
              ) : c.lines.map((l) => (
                <tr key={`${l.newNo}`} className={cn(l.kind === 'add' && 'bg-green-50 dark:bg-green-950/40')}>
                  <td className="w-10 border-r border-line px-2 text-right text-fg-muted select-none">{l.oldNo ?? ''}</td>
                  <td className="w-10 border-r border-line px-2 text-right text-fg-muted select-none">{l.newNo}</td>
                  <td className="px-3 py-px whitespace-pre-wrap"><span className={cn('mr-2 select-none', l.kind === 'add' ? 'text-green-600' : 'text-transparent')}>+</span><Highlighted text={l.text} /></td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Review() {
  const [branch] = useQueryParam('branch', '')
  const { data, isLoading, error } = useFake(['review', branch], () => {
    const i = improvementByBranch(branch)
    return i ? { i, lines: diffLines(i) } : null
  })
  return (
    <Page title="Review changes" scroll={false} crumbs={[{ label: 'Self-improvement', to: paths.selfImprovement }, { label: 'Review changes' }]}>
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-5xl px-6 pt-2 pb-8">
            <LoadingState loading={isLoading} error={error} skeleton={<div className="space-y-3"><Skeleton className="h-8 w-72" /><Skeleton className="h-96" /></div>}>
              {data ? (
                <>
                  <h1 className="text-xl font-semibold">Review changes</h1>
                  <p className="mt-1 text-sm text-fg-2">{data.i.title}</p>
                  <div className="mt-3 mb-5 flex flex-wrap items-center gap-3 text-sm">
                    <span className="inline-flex items-center gap-1.5 rounded bg-surface-2 px-2 py-1 font-mono text-xs"><GitBranch className="size-3.5" />main ← {data.i.branch}</span>
                    <span><span className="text-green-600">+{data.i.diff?.added.length ?? 0}</span> <span className="text-red-600">−0</span></span>
                    <span className="text-fg-2">1 file</span>
                  </div>
                  {data.i.diff && <DiffCard file={data.i.diff.file} lines={data.lines} />}
                </>
              ) : (
                <Empty title="Branch not found" text="This suggestion may have been merged or closed." />
              )}
              {!data && <p className="mt-3 text-center text-sm"><Link to={paths.selfImprovement} className="text-accent-600 hover:underline">Back to Self-improvement</Link></p>}
            </LoadingState>
          </div>
        </div>
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-page px-6 py-3">
          <Button viewOnly>Request changes</Button>
          <Button viewOnly variant="primary">Approve &amp; merge</Button>
        </footer>
      </div>
    </Page>
  )
}
