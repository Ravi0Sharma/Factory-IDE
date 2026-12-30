import { CalendarClock } from 'lucide-react'
import { SourceMark } from '@/components/run'
import type { Automation } from '@/data/types'

export function TriggerIcon({ a }: { a: Automation }) {
  return a.trigger.provider === 'schedule' ? <CalendarClock className="size-4 text-fg-2" /> : <SourceMark source={a.trigger.provider} className="size-4" />
}
