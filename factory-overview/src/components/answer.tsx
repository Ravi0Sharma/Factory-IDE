// The parts every card on Home shares.
import { useEffect, useRef } from 'react'
import { host } from '@/api/host'

// Enter sends, Shift+Enter starts a new line, Escape closes.
export function AnswerBox({ label, value, maxLength, onChange, onSend, onCancel }: { label: string; value: string; maxLength?: number; onChange: (v: string) => void; onSend: () => void; onCancel: () => void }) {
  return (
    <label className="mt-4 block">
      <span className="mb-1 block text-xs text-fg-3">{label}</span>
      <textarea autoFocus rows={3} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel()
          else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend() }
        }}
        className="block w-full resize-y rounded border border-line-field bg-page px-2 py-1.5 text-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent-500" />
    </label>
  )
}

// Agent text, rendered by the same safe Markdown renderer as the chat.
export function Markdown({ text, className }: { text: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.replaceChildren(host().markdown(text)) }, [text])
  return <div ref={box} className={`md ${className ?? ''}`} />
}
