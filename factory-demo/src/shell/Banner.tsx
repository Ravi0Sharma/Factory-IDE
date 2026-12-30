// 56 px demo banner fixed at the top of every page (own brand colour, same in light and dark).
import { ArrowLeft } from 'lucide-react'
import { AGENTIDE_HOME, IN_DESKTOP } from '@/lib/desktop'
import { externalLinks } from './paths'
import { useTour } from './context'

export function Banner() {
  const tour = useTour()
  return (
    <div className="flex h-14 shrink-0 items-center gap-4 bg-banner px-6 text-sm text-banner-fg">
      {IN_DESKTOP && (
        <a href={AGENTIDE_HOME} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md px-2 font-semibold hover:bg-black/5">
          <ArrowLeft className="size-4" aria-hidden />Back to AgentIde
        </a>
      )}
      <p className="min-w-0 flex-1 truncate">
        <strong className="font-semibold">You are looking at a demo factory.</strong>{' '}
        Click around to see how agents take work from request to pull request, or{' '}
        <button onClick={tour.start} className="font-medium underline underline-offset-2 hover:no-underline">take a tour</button>.
      </p>
      <a href={externalLinks.bookDemo} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md border border-black px-4 font-semibold hover:bg-black/5">Book a demo</a>
      <a href={externalLinks.getStarted} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md bg-black px-4 font-semibold text-white hover:bg-black/85">Get started</a>
    </div>
  )
}
