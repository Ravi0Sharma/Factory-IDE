// Try the rules on some files, read the commands, then approve them on this computer. Runs only use approved rules.
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { call } from '@/api/host'
import { useProject } from '@/api/hooks'
import type { Config, Simulation } from '@/api/types'
import { Button } from '@/components/ui'
import { stationName } from '@/lib/stations'
import { Area, Check, Field } from './fields'

const color = { low: '#45bb00', medium: '#f59e6b', high: '#ff6568' }

export function Activate({ config, active, saving, result, onResult, onActivate }: {
  config: Config; active: boolean; saving: boolean; result: Simulation | null; onResult: (r: Simulation | null) => void; onActivate: () => void
}) {
  const project = useProject()
  const [paths, setPaths] = useState(() => example(config))
  const [read, setRead] = useState(false)
  const list = paths.split('\n').map((p) => p.trim()).filter(Boolean)
  const simulate = useMutation({ mutationFn: () => call<Simulation>('simulateFactory', project!, config, list), onSuccess: onResult, onError: () => onResult(null) })
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div><h2 className="font-semibold">Try the rules</h2><p className="text-xs text-fg-3">Shows the route a change to these files would take. Nothing runs.</p></div>
        <Field label="Changed files, one per line"><Area mono value={paths} onChange={(v) => { setPaths(v); onResult(null) }} /></Field>
        <Button isDisabled={!list.length || simulate.isPending} onPress={() => simulate.mutate()}>Try</Button>
        {simulate.error && <p role="alert" className="text-red-700 dark:text-red-400">{simulate.error.message}</p>}
        {result && (
          <div className="space-y-2 rounded-lg border border-line p-3" data-risk={result.risk}>
            <p className="font-semibold" style={{ color: color[result.risk] }}>{result.risk[0].toUpperCase() + result.risk.slice(1)} risk</p>
            <p>{result.route.map((s) => stationName[s]).join(' → ')}</p>
            <p className="text-fg-2">{result.uncertain ? 'The risk could not be settled, so the run would stop.' : result.requiresHuman ? 'You approve the verified change.' : 'When all checks pass, you only say yes to putting it in the project.'}</p>
            {result.reasons.length > 0 && <ul className="list-disc pl-4 text-xs text-fg-3">{result.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
            <p className="text-xs text-fg-3">Checks: {result.checks.join(', ')}</p>
          </div>
        )}
      </section>
      <section className="space-y-3">
        <div><h2 className="font-semibold">Approve on this computer</h2><p className="text-xs text-fg-3">{active ? 'These rules are approved.' : 'Runs can use these commands after you approve them.'}</p></div>
        <ul className="space-y-1 rounded-lg bg-surface-2 p-3 font-mono text-xs">{Object.entries(config.checks).map(([id, args]) => <li key={id}><span className="text-fg-3">{id}</span> {args.join(' ')}</li>)}</ul>
        {!active && <>
          <Check checked={read} onChange={setRead}>I have read these commands and trust the scripts they run.</Check>
          <Button variant="primary" isDisabled={!read || !result || saving} onPress={onActivate}>Save and approve</Button>
          {!result && <p className="text-xs text-fg-3">Try the rules first.</p>}
        </>}
      </section>
    </div>
  )
}

const example = (c: Config) => (c.cwd === 'desktop' ? 'desktop/renderer/style.css' : c.template === 'electron' ? 'renderer/style.css' : '')
