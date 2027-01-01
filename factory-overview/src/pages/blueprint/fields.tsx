import { useId, useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

const box = 'w-full rounded border border-line-field bg-page px-2 text-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent-500 disabled:opacity-50'

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="block min-w-0"><span className="mb-1 block text-xs text-fg-3">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-fg-3">{hint}</span>}</label>
}
export const Text = ({ value, onChange, disabled, mono, placeholder }: { value: string; onChange: (v: string) => void; disabled?: boolean; mono?: boolean; placeholder?: string }) =>
  <input value={value} disabled={disabled} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} className={cn(box, 'h-8', mono && 'font-mono text-xs')} />
export const Area = ({ value, onChange, rows = 3, mono, className }: { value: string; onChange: (v: string) => void; rows?: number; mono?: boolean; className?: string }) =>
  <textarea value={value} rows={rows} spellCheck={false} onChange={(e) => onChange(e.target.value)} className={cn(box, 'block resize-y py-1.5', mono && 'font-mono text-xs', className)} />
export const Num = ({ value, onChange }: { value: number; onChange: (v: number) => void }) =>
  <input type="number" value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.valueAsNumber)} className={cn(box, 'h-8 tabular-nums')} />
export function Select<T extends string>({ value, options, onChange, disabled }: { value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)} className={cn(box, 'h-8')}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
}
export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  const id = useId()
  return <span className="flex items-start gap-2"><input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-accent-500" /><label htmlFor={id}>{children}</label></span>
}
export const splitList = (v: string) => v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)

// Edits a list as text. Shows the text as typed while it still means `value`, and follows `value` when it changes elsewhere.
export function useListText(value: string[], parse: (v: string) => string[], separator: string, onChange: (v: string[]) => void): [string, (v: string) => void] {
  const [text, setText] = useState(value.join(separator))
  const shown = JSON.stringify(parse(text)) === JSON.stringify(value) ? text : value.join(separator)
  return [shown, (v) => { setText(v); onChange(parse(v)) }]
}
