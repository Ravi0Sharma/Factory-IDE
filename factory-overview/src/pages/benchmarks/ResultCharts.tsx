// Results page charts: the scatter plot with selectable axes, and the per-scorer heatmap (task × configuration).
import { Check, ChevronDown } from 'lucide-react'
import { Button as AriaButton } from 'react-aria-components'
import { CartesianGrid, LabelList, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { Menu, MenuItem } from '@/components/menu'
import { axes, axisById, heatColor, type AxisId } from '@/data/b-benchmarks'
import { benchScorers, heatCell, type BenchTask, type ConfigResult, type SuiteRun } from '@/data/benchmarks'
import { useQueryParam } from '@/lib/url'

function AxisPicker({ label, value, onChange }: { label: string; value: AxisId; onChange: (v: string) => void }) {
  const current = axisById(value, 'overall')
  return (
    <Menu label={`${label} axis`} placement="bottom start" onAction={onChange} trigger={
      <AriaButton aria-label={`${label} axis: ${current.label}`} className="inline-flex h-8 items-center gap-1.5 rounded border border-line-field bg-page px-2.5 text-sm outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
        <span className="text-fg-muted">{label}</span><span className="font-medium">{current.label}</span><ChevronDown className="size-3.5 text-fg-muted" />
      </AriaButton>
    }>
      {axes.map((a) => <MenuItem key={a.id} id={a.id} icon={a.id === value ? <Check /> : <span />}>{a.label}</MenuItem>)}
    </Menu>
  )
}

type Point = { x: number; y: number; name: string; color: string; label: 'right' | 'left' | 'bottom' | 'top' }

function PointTooltip({ active, payload, xLabel, yLabel, fx, fy }: { active?: boolean; payload?: readonly { payload?: Point }[]; xLabel: string; yLabel: string; fx: (v: number) => string; fy: (v: number) => string }) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div className="rounded-lg border border-line bg-page px-3 py-2 text-xs shadow-menu">
      <p className="mb-1 flex items-center gap-1.5 font-semibold"><span className="size-2 rounded-full" style={{ background: p.color }} />{p.name}</p>
      <p className="text-fg-2">{xLabel}: <span className="font-medium text-fg">{fx(p.x)}</span></p>
      <p className="text-fg-2">{yLabel}: <span className="font-medium text-fg">{fy(p.y)}</span></p>
    </div>
  )
}

export function ResultsScatter({ results }: { results: ConfigResult[] }) {
  const [xId, setX] = useQueryParam('x', 'avgCost')
  const [yId, setY] = useQueryParam('y', 'overall')
  const xa = axisById(xId, 'avgCost'), ya = axisById(yId, 'overall')
  const points = results.flatMap((r): Point[] => {
    const x = xa.get(r), y = ya.get(r)
    return x === null || y === null ? [] : [{ x, y, name: r.config.name, color: r.config.color, label: 'right' as const }]
  })
  // Points that (nearly) coincide get their labels below and above instead of on top of each other.
  const span = (k: 'x' | 'y') => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k])) || 1
  const sx = span('x'), sy = span('y')
  points.forEach((p, i) => {
    const near = points.slice(0, i).filter((q) => Math.abs(q.x - p.x) / sx < 0.12 && Math.abs(q.y - p.y) / sy < 0.08).length
    const atRightEdge = (p.x - Math.min(...points.map((q) => q.x))) / sx > 0.8
    p.label = near === 1 ? 'bottom' : near > 1 ? 'top' : atRightEdge ? 'left' : 'right'
  })
  const isScore = (id: AxisId) => id === 'overall' || benchScorers.some((s) => s.key === id)
  return (
    <section aria-label="Scatter plot" className="rounded-lg border border-line p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-md font-semibold">Compare setups</h2>
        <AxisPicker label="X" value={xa.id} onChange={setX} />
        <AxisPicker label="Y" value={ya.id} onChange={setY} />
      </div>
      {points.length ? (
        <div role="img" aria-label={`${ya.label} against ${xa.label}: ${points.map((p) => `${p.name} ${xa.format(p.x)}, ${ya.format(p.y)}`).join('; ')}`}>
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 16, right: 32, bottom: 8, left: 4 }}>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
              <XAxis type="number" dataKey="x" name={xa.label} tickFormatter={xa.format} domain={isScore(xa.id) ? [0, 1] : ['auto', 'auto']} tick={{ fontSize: 12, fill: 'var(--fg-2)' }} stroke="var(--line-field)"
                label={{ value: xa.label, position: 'insideBottom', offset: -4, fontSize: 12, fill: 'var(--fg-muted)' }} height={40} />
              <YAxis type="number" dataKey="y" name={ya.label} tickFormatter={ya.format} domain={isScore(ya.id) ? [0, 1] : ['auto', 'auto']} tick={{ fontSize: 12, fill: 'var(--fg-2)' }} stroke="var(--line-field)" width={72} />
              <ZAxis range={[110, 110]} />
              <Tooltip cursor={{ strokeDasharray: '3 3' }} content={(p) => <PointTooltip active={p.active} payload={p.payload as never} xLabel={xa.label} yLabel={ya.label} fx={xa.format} fy={ya.format} />} />
              {points.map((p) => (
                <Scatter key={p.name} name={p.name} data={[p]} fill={p.color} isAnimationActive={false}>
                  <LabelList dataKey="name" position={p.label} offset={8} style={{ fontSize: 12, fill: 'var(--fg-2)' }} />
                </Scatter>
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="py-16 text-center text-sm text-fg-muted">No scored trials for the selected tags.</p>}
    </section>
  )
}

export function Heatmaps({ run, tasks, results }: { run: SuiteRun; tasks: BenchTask[]; results: ConfigResult[] }) {
  return (
    <section aria-label="Heatmaps" className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="mr-auto text-md font-semibold">Scores by task</h2>
        <span className="flex items-center gap-2 text-xs text-fg-2" aria-hidden>
          0<span className="h-2.5 w-28 rounded-full" style={{ background: `linear-gradient(to right, ${heatColor(0)}, ${heatColor(0.5)}, ${heatColor(1)})` }} />1.0
        </span>
        <span className="text-xs text-fg-2">* only some trials scored</span>
      </div>
      {benchScorers.map((s) => (
        <div key={s.key} className="overflow-x-auto rounded-lg border border-line p-4">
          <h3 className="mb-3 text-sm font-semibold">{s.label}</h3>
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th className="w-56 text-left font-medium text-fg-muted">Task</th>
                {results.map((r) => <th key={r.config.id} scope="col" className="min-w-24 px-1 text-center font-medium text-fg-2"><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: r.config.color }} />{r.config.name}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <th scope="row" className="max-w-56 truncate pr-2 text-left font-normal text-fg">{t.title}</th>
                  {results.map((r) => {
                    const cell = heatCell(run, t.id, r.config.id, s.key)
                    if (cell.value === null) return <td key={r.config.id} className="h-9 text-center text-fg-muted">Not scored</td>
                    const v = cell.value
                    return (
                      <td key={r.config.id} title={`${t.title} · ${r.config.name}: ${v.toFixed(2)}${cell.partial ? ' (some trials not scored)' : ''}`}
                        className="h-9 rounded text-center font-medium tabular-nums" style={{ background: heatColor(v), color: v > 0.6 ? '#fff' : '#3b1d6e' }}>
                        {v.toFixed(2)}{cell.partial && '*'}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  )
}
