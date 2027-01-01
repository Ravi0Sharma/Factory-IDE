// Local Monaco setup: the bare editor API plus the few features a read-only viewer needs.
// Nothing is fetched from a CDN, and only YAML and Markdown highlighting are bundled.
import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/editor/editor.api'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import 'monaco-editor/editor/contrib/folding/browser/folding.js'
import 'monaco-editor/editor/contrib/stickyScroll/browser/stickyScrollContribution.js'
import 'monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js'
import 'monaco-editor/editor/contrib/readOnlyMessage/browser/contribution.js'
import 'monaco-editor/features/find/register.js'
import 'monaco-editor/features/codicon/register.js'
import 'monaco-editor/languages/definitions/yaml/register.js'
import 'monaco-editor/languages/definitions/markdown/register.js'

self.MonacoEnvironment = { getWorker: () => new EditorWorker() }

// Themes tuned to the app's neutral surfaces (spec: Färger → Ytor och text).
monaco.editor.defineTheme('factory-light', {
  base: 'vs', inherit: true, rules: [],
  colors: { 'editor.background': '#ffffff', 'editorLineNumber.foreground': '#a3a3a3', 'editorIndentGuide.background1': '#ececec', 'editorStickyScroll.background': '#fafafa' },
})
monaco.editor.defineTheme('factory-dark', {
  base: 'vs-dark', inherit: true, rules: [],
  colors: { 'editor.background': '#121212', 'editorLineNumber.foreground': '#585755', 'editorIndentGuide.background1': '#2a2a2a', 'editorStickyScroll.background': '#1b1b1b' },
})

loader.config({ monaco: monaco as never })

export { monaco }
