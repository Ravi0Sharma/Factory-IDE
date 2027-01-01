// factory.json as text. Edits apply to the same draft as the diagram as soon as they parse.
import { useEffect, useState } from 'react'
import type { Config } from '@/api/types'

export function Definition({ config, onChange }: { config: Config; onChange: (c: Config) => void }) {
  const [text, setText] = useState(() => JSON.stringify(config, null, 2))
  const [error, setError] = useState('')
  // Follow edits made in the side panel, but keep the text as typed while it means the same thing.
  useEffect(() => {
    setText((t) => { try { if (JSON.stringify(JSON.parse(t)) === JSON.stringify(config)) return t } catch { return t } return JSON.stringify(config, null, 2) })
  }, [config])
  const change = (v: string) => {
    setText(v)
    try {
      const next = JSON.parse(v) as Config
      if (!Array.isArray(next?.workflow?.nodes) || !Array.isArray(next.workflow.edges) || !Array.isArray(next.lines) || !next.checks || !next.taskBudget) throw new Error('The file needs workflow, lines, checks and taskBudget.')
      setError('')
      onChange(next)
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="flex h-full flex-col">
      <p className="border-b border-line px-4 py-2 font-mono text-xs text-fg-3">.agentide/factory.json</p>
      <textarea aria-label="factory.json" spellCheck={false} value={text} onChange={(e) => change(e.target.value)} className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-xs leading-relaxed outline-none" />
      {error && <p role="alert" className="border-t border-line px-4 py-2 text-xs text-red-700 dark:text-red-400">Not applied yet: {error}</p>}
    </div>
  )
}
