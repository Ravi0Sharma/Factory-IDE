// A mistake that keeps coming back. Yes prepares a contract for a change that stops it; nothing is built before that is approved.
import { useAnswerGuard } from '@/api/hooks'
import type { Guard } from '@/api/types'
import { useAnswerKeys } from '@/lib/keys'
import { Button, Card, Kbd } from './ui'

export function GuardCard({ guard, onLater }: { guard: Guard; onLater?: () => void }) {
  const answer = useAnswerGuard()
  const say = (yes: boolean) => () => { if (!answer.isPending) answer.mutate({ guard, yes }) }
  useAnswerKeys({ y: say(true), n: say(false), l: onLater })
  return (
    <Card className="p-5">
      <p className="truncate text-xs text-fg-3">{guard.title}</p>
      <h3 className="mt-1 text-lg font-semibold">Stop this from happening again?</h3>
      <p className="mt-2 whitespace-pre-wrap break-words text-fg-2">{guard.text}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" isDisabled={answer.isPending} onPress={say(true)}>Write a contract <Kbd>Y</Kbd></Button>
        <Button isDisabled={answer.isPending} onPress={say(false)}>No <Kbd>N</Kbd></Button>
        {onLater && <Button variant="ghost" onPress={onLater}>Later <Kbd>L</Kbd></Button>}
      </div>
    </Card>
  )
}

// A suggestion further down the queue.
export const GuardRow = ({ guard }: { guard: Guard }) => (
  <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5">
    <span className="min-w-0"><span className="block truncate font-medium">{guard.title}</span><span className="block truncate text-xs text-fg-3">{guard.text}</span></span>
    <span className="text-xs text-fg-2">Keeps coming back</span>
  </li>
)
