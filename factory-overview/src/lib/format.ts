// Formatting helpers. Dates are shown in the user's time zone; times are relative to the factory clock.
import { clockNow } from './clock'

export type DateInput = string | number | Date
export const toMs = (d: DateInput) => (typeof d === 'number' ? d : new Date(d).getTime())

export function relativeTime(d: DateInput, now = clockNow()): string {
  const s = Math.round((now - toMs(d)) / 1000)
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const days = Math.round(h / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  const months = Math.round(days / 30)
  return `${months} month${months === 1 ? '' : 's'} ago`
}

// Compact form for narrow rows: "5m", "3h", "2d".
export function shortAgo(d: DateInput, now = clockNow()): string {
  const m = Math.max(0, Math.round((now - toMs(d)) / 60000))
  if (m < 1) return 'now'
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.round(h / 24)}d`
}

export const formatDate = (d: DateInput, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  new Intl.DateTimeFormat(undefined, opts).format(toMs(d))
export const formatDateTime = (d: DateInput) =>
  new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(toMs(d))
export const formatTime = (d: DateInput) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(toMs(d))

export const usd = (n: number, digits = 2) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
export const usdShort = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
export const num = (n: number) => n.toLocaleString('en-US')
export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`

// "13m 26s", "1h 4m"; long style "19min 0s".
export function duration(seconds: number, style: 'short' | 'long' = 'short') {
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  if (style === 'long') return h ? `${h}h ${m}min` : `${m}min ${r}s`
  if (h) return `${h}h ${m}m`
  if (m) return `${m}m ${r}s`
  return `${r}s`
}
