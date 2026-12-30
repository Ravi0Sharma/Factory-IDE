// Read-only code viewer (Monaco). Used by Factory definition and lazy-imported by the Blueprint's definition view.
// Keep the props stable: { value, language, className }.
import Editor from '@monaco-editor/react'
import { Lock } from 'lucide-react'
import { Spinner } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useTheme } from '@/lib/theme'
import './monacoSetup'

export function CodeViewer({ value, language, className }: { value: string; language: 'yaml' | 'markdown' | string; className?: string }) {
  const { resolved } = useTheme()
  return (
    <div className={cn('relative h-full min-h-0 w-full', className)}>
      <Editor
        value={value}
        language={language}
        theme={resolved === 'dark' ? 'factory-dark' : 'factory-light'}
        loading={<Spinner />}
        options={{
          readOnly: true,
          domReadOnly: true,
          readOnlyMessage: { value: 'This file is read-only in the demo.' },
          minimap: { enabled: false },
          lineNumbers: 'on',
          fontSize: 13,
          lineHeight: 20,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          scrollBeyondLastLine: false,
          renderLineHighlight: 'none',
          guides: { indentation: true, highlightActiveIndentation: true },
          stickyScroll: { enabled: true, defaultModel: 'indentationModel' },
          folding: true,
          wordWrap: language === 'markdown' ? 'on' : 'off',
          padding: { top: 12, bottom: 12 },
          automaticLayout: true,
          contextmenu: false,
          tabSize: 2,
        }}
      />
      <span className="pointer-events-none absolute top-2 right-4 z-10 inline-flex h-6 items-center gap-1 rounded border border-line bg-page/90 px-2 text-xs font-medium text-fg-2">
        <Lock aria-hidden className="size-3" />Read-only
      </span>
    </div>
  )
}
