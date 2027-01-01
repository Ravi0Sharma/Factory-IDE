// Date range: Last 7 / 30 / 90 days and Custom…. Custom shows the range next to the menu; clicking it opens a
// two-month calendar with nine shortcuts, two date fields, Cancel and Apply. Everything follows the browser locale.
import { CalendarDate, endOfMonth, endOfYear, parseDate, startOfMonth, startOfWeek, startOfYear } from '@internationalized/date'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import {
  Button as AriaButton, CalendarCell, CalendarGrid, DateField, DateInput, DateSegment, Dialog, DialogTrigger, Heading, Popover, RangeCalendar, useLocale,
} from 'react-aria-components'
import { Menu, MenuItem } from '@/components/menu'
import { Button } from '@/components/ui'
import { FIRST_DAY, matchPreset, presetRange, presets, type PresetId, type Range } from '@/data/metrics'
import { cn } from '@/lib/cn'

type Draft = { start: CalendarDate; end: CalendarDate }

export function formatRange(r: Range, locale: string) {
  const f = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  const a = Date.parse(`${r.from}T00:00:00Z`), b = Date.parse(`${r.to}T00:00:00Z`)
  return a === b ? f.format(a) : f.formatRange(a, b)
}

export function shortcuts(today: CalendarDate, locale: string): { label: string; range: Draft }[] {
  const weekStart = startOfWeek(today, locale)
  const lastMonth = startOfMonth(today.subtract({ months: 1 }))
  const lastYear = startOfYear(today.subtract({ years: 1 }))
  return [
    { label: 'Today', range: { start: today, end: today } },
    { label: 'Yesterday', range: { start: today.subtract({ days: 1 }), end: today.subtract({ days: 1 }) } },
    { label: 'This week', range: { start: weekStart, end: today } },
    { label: 'Last week', range: { start: weekStart.subtract({ weeks: 1 }), end: weekStart.subtract({ days: 1 }) } },
    { label: 'This month', range: { start: startOfMonth(today), end: today } },
    { label: 'Last month', range: { start: lastMonth, end: endOfMonth(lastMonth) } },
    { label: 'This year', range: { start: startOfYear(today), end: today } },
    { label: 'Last year', range: { start: lastYear, end: endOfYear(lastYear) } },
    { label: 'All time', range: { start: parseDate(FIRST_DAY), end: today } },
  ]
}

const segmentClass = 'rounded px-0.5 tabular-nums outline-none data-[focused]:bg-accent-600 data-[focused]:text-white data-[placeholder]:text-fg-muted'

function DayField({ label, value, onChange, maxValue }: { label: string; value: CalendarDate; onChange: (d: CalendarDate) => void; maxValue: CalendarDate }) {
  return (
    <DateField aria-label={label} value={value} maxValue={maxValue} onChange={(d) => d && onChange(d as CalendarDate)} className="flex flex-col gap-1">
      <span className="text-xs font-medium text-fg-2">{label}</span>
      <DateInput className="flex h-8 items-center rounded border border-line-field bg-page px-2 text-sm focus-within:ring-2 focus-within:ring-accent-500">
        {(segment) => <DateSegment segment={segment} className={segmentClass} />}
      </DateInput>
    </DateField>
  )
}

function MonthGrid({ offset }: { offset?: { months: number } }) {
  return (
    <CalendarGrid offset={offset} className="border-separate border-spacing-y-0.5 text-sm" weekdayStyle="short">
      {(date) => (
        <CalendarCell date={date} className={({ isSelected, isSelectionStart, isSelectionEnd, isOutsideMonth, isDisabled, isFocusVisible }) => cn(
          'grid size-8 place-items-center text-xs tabular-nums outline-none',
          isOutsideMonth && 'invisible',
          isDisabled && 'text-fg-muted opacity-40',
          isSelected && 'bg-accent-100 text-accent-800 dark:bg-accent-900/50 dark:text-accent-200',
          (isSelectionStart || isSelectionEnd) && 'rounded bg-primary! text-primary-fg!',
          isSelectionStart && !isSelectionEnd && 'rounded-r-none',
          isSelectionEnd && !isSelectionStart && 'rounded-l-none',
          !isSelected && !isDisabled && 'rounded hover:bg-surface-2',
          isFocusVisible && 'ring-2 ring-accent-500',
        )} />
      )}
    </CalendarGrid>
  )
}

function CustomCalendar({ range, today, onApply, close }: { range: Range; today: CalendarDate; onApply: (r: Range) => void; close: () => void }) {
  const { locale } = useLocale()
  const [draft, setDraft] = useState<Draft>({ start: parseDate(range.from), end: parseDate(range.to) })
  const [focused, setFocused] = useState<CalendarDate>(draft.end.subtract({ months: 1 }))
  const pick = (d: Draft) => { setDraft(d); setFocused(d.end.subtract({ months: d.start.month === d.end.month && d.start.year === d.end.year ? 1 : 0 })) }
  return (
    <div className="flex">
      <ul aria-label="Shortcuts" className="w-36 shrink-0 border-r border-line p-2">
        {shortcuts(today, locale).map((s) => {
          const active = s.range.start.compare(draft.start) === 0 && s.range.end.compare(draft.end) === 0
          return (
            <li key={s.label}>
              <button onClick={() => pick(s.range)} className={cn('flex h-8 w-full items-center rounded px-2 text-left text-sm', active ? 'bg-surface-2 font-medium text-fg' : 'text-fg-2 hover:bg-surface-2')}>
                {s.label}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="p-3">
        <RangeCalendar aria-label="Date range" value={draft} onChange={(v) => setDraft(v as Draft)} visibleDuration={{ months: 2 }} maxValue={today}
          focusedValue={focused} onFocusChange={(d) => setFocused(d as CalendarDate)}>
          <header className="mb-2 flex items-center gap-2">
            <AriaButton slot="previous" aria-label="Previous month" className="grid size-7 place-items-center rounded text-fg-2 outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500"><ChevronLeft className="size-4" /></AriaButton>
            <Heading className="flex-1 text-center text-sm font-semibold" />
            <AriaButton slot="next" aria-label="Next month" className="grid size-7 place-items-center rounded text-fg-2 outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500"><ChevronRight className="size-4" /></AriaButton>
          </header>
          <div className="flex gap-6 [&_th]:pb-1 [&_th]:text-3xs [&_th]:font-medium [&_th]:text-fg-muted">
            <MonthGrid />
            <MonthGrid offset={{ months: 1 }} />
          </div>
        </RangeCalendar>
        <div className="mt-3 flex items-end gap-2 border-t border-line pt-3">
          <DayField label="Start date" value={draft.start} maxValue={today} onChange={(d) => setDraft((x) => ({ start: d, end: d.compare(x.end) > 0 ? d : x.end }))} />
          <span className="pb-1.5 text-fg-muted">–</span>
          <DayField label="End date" value={draft.end} maxValue={today} onChange={(d) => setDraft((x) => ({ start: d.compare(x.start) < 0 ? d : x.start, end: d }))} />
          <span className="flex-1" />
          <Button onPress={close}>Cancel</Button>
          <Button variant="primary" onPress={() => { onApply({ from: draft.start.toString(), to: draft.end.toString() }); close() }}>Apply</Button>
        </div>
      </div>
    </div>
  )
}

export function DateRangeControl({ range, today, onChange }: { range: Range; today: string; onChange: (r: Range) => void }) {
  const { locale } = useLocale()
  const preset = matchPreset(range, today)
  const [customMode, setCustomMode] = useState(!preset)
  const [open, setOpen] = useState(false)
  const isCustom = customMode || !preset
  const label = isCustom ? 'Custom…' : presets.find((p) => p.id === preset)!.label
  const todayDate = parseDate(today)
  return (
    <div className="flex items-center gap-2">
      {isCustom && (
        <DialogTrigger isOpen={open} onOpenChange={setOpen}>
          <AriaButton className="inline-flex h-8 items-center gap-1.5 rounded border border-line-field bg-page px-3 text-sm font-medium shadow-button outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
            <CalendarDays className="size-4 text-fg-muted" />{formatRange(range, locale)}
          </AriaButton>
          <Popover placement="bottom end" offset={6} className="rounded-lg border border-line bg-page shadow-menu outline-none data-[entering]:animate-fade-up">
            <Dialog aria-label="Choose a date range" className="outline-none">
              {({ close }) => <CustomCalendar range={range} today={todayDate} onApply={onChange} close={close} />}
            </Dialog>
          </Popover>
        </DialogTrigger>
      )}
      <Menu label="Date range" placement="bottom end" onAction={(key) => {
        if (key === 'custom') { setCustomMode(true); setOpen(true); return }
        setCustomMode(false)
        onChange(presetRange(key as PresetId, today))
      }} trigger={
        <AriaButton className="inline-flex h-8 items-center gap-1.5 rounded border border-line-field bg-page px-3 text-sm font-medium shadow-button outline-none hover:bg-surface-2 data-[focus-visible]:ring-2 data-[focus-visible]:ring-accent-500">
          {label}<ChevronDown className="size-3.5 text-fg-muted" />
        </AriaButton>
      }>
        {presets.map((p) => (
          <MenuItem key={p.id} id={p.id} icon={!isCustom && preset === p.id ? <Check /> : <span />}>{p.label}</MenuItem>
        ))}
        <MenuItem id="custom" icon={isCustom ? <Check /> : <span />}>Custom…</MenuItem>
      </Menu>
    </div>
  )
}
