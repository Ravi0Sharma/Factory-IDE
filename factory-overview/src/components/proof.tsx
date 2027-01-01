// Pictures and text that show the change working. Pictures load at once, text when it is opened.
import { useState } from 'react'
import { useProof } from '@/api/hooks'
import type { Proof, RoleId } from '@/api/types'
import { roleName } from '@/lib/stations'
import { Skeleton } from './ui'

const from = (proof: Proof) => (proof.from === 'build' ? 'Build' : roleName[proof.from as RoleId] ?? `${proof.from} check`)

export function ProofList({ chatId, proof }: { chatId: string; proof: Proof[] }) {
  const pictures = proof.filter((p) => p.image)
  return (
    <>
      {pictures.length > 0 && <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{pictures.map((p) => <Picture key={p.file} chatId={chatId} proof={p} />)}</ul>}
      {proof.filter((p) => !p.image).map((p) => <TextFile key={p.file} chatId={chatId} proof={p} />)}
    </>
  )
}

function Picture({ chatId, proof }: { chatId: string; proof: Proof }) {
  const [large, setLarge] = useState(false)
  const { data, error } = useProof(chatId, proof, true)
  return (
    <li className={large ? 'col-span-full' : 'min-w-0'}>
      <button aria-expanded={large} aria-label={`${large ? 'Shrink' : 'Enlarge'} ${proof.name}`} onClick={() => setLarge(!large)} className="block w-full overflow-hidden rounded border border-line bg-surface-2">
        {data?.image ? <img src={data.image} alt={`${proof.name}, saved by ${from(proof)}`} className={large ? 'w-full' : 'h-32 w-full object-cover object-top'} />
          : error ? <span className="block p-3 text-xs text-fg-3">{error.message}</span> : <Skeleton className="h-32 w-full" />}
      </button>
      <p className="mt-1 truncate text-xs text-fg-3">{from(proof)} · {proof.name}</p>
    </li>
  )
}

function TextFile({ chatId, proof }: { chatId: string; proof: Proof }) {
  const [open, setOpen] = useState(false)
  const { data, error } = useProof(chatId, proof, open)
  return (
    <details className="mt-2 text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer">{proof.name} <span className="text-xs text-fg-3">{from(proof)}</span></summary>
      <pre className="mt-2 max-h-60 overflow-auto rounded bg-surface-2 p-2 text-xs whitespace-pre-wrap">{data?.text ?? error?.message ?? 'Loading…'}</pre>
    </details>
  )
}
