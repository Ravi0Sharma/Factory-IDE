// Provider marks for the integration lists (GitHub, Slack and Linear reuse the run source marks).
import { SourceMark } from '@/components/run'
import type { ProviderId } from '@/data/b-settings'
import { cn } from '@/lib/cn'

export function ProviderIcon({ id, className }: { id: ProviderId; className?: string }) {
  const cls = cn('size-5 shrink-0', className)
  if (id === 'aws') {
    return (
      <svg viewBox="0 0 20 20" className={cls} aria-label="AWS">
        <rect width="20" height="20" rx="4" fill="#232f3e" />
        <path d="M5 12.5c3 1.8 7 1.8 10 0" stroke="#ff9900" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <path d="m13.6 11.6 1.6.8-.5 1.6" stroke="#ff9900" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        <text x="10" y="10" textAnchor="middle" fontSize="5.5" fontWeight="700" fill="#fff" fontFamily="sans-serif">aws</text>
      </svg>
    )
  }
  if (id === 'gcp') {
    return (
      <svg viewBox="0 0 20 20" className={cls} aria-label="Google Cloud">
        <rect width="20" height="20" rx="4" className="fill-page" stroke="var(--line)" />
        <path d="M6 13.5h8a2.5 2.5 0 0 0 .4-5 4 4 0 0 0-7.6-.6A2.8 2.8 0 0 0 6 13.5Z" fill="none" stroke="#4285f4" strokeWidth="1.5" />
        <path d="M6.8 7.9A4 4 0 0 1 12 5.6" fill="none" stroke="#ea4335" strokeWidth="1.5" />
        <path d="M14.4 8.5a2.5 2.5 0 0 1-.4 5h-2" fill="none" stroke="#34a853" strokeWidth="1.5" />
        <path d="M6 13.5a2.8 2.8 0 0 1-1.3-.4" fill="none" stroke="#fbbc05" strokeWidth="1.5" />
      </svg>
    )
  }
  return <SourceMark source={id} className={cls} />
}
