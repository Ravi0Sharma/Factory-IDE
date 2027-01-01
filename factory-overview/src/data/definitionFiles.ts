// The factory as code (spec: Exempeldata → Filträd and Nycklar per filtyp): 34 files with their contents.
// The files come from the Rust-generated dataset (`definitionFiles`); this module keeps the lookups and the tree.
import { query } from '@/api/overview'
import { ds } from './source'

export type DefinitionFile = { path: string; content: string }

const files: DefinitionFile[] = ds<{ definitionFiles: DefinitionFile[] }>('definitionFiles').definitionFiles

export const definitionFiles: DefinitionFile[] = files

export const fileByPath = (path: string) => files.find((f) => f.path === path)

// Splits a Markdown file with YAML front matter into its parts.
export function splitFrontMatter(content: string): { front: string; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/.exec(content)
  return m ? { front: m[1], body: m[2] } : { front: '', body: content }
}

export const agentPrompt = (agentId: string) => splitFrontMatter(fileByPath(`agents/${agentId}/agent.md`)?.content ?? '').body
export const automationPrompt = (id: string) => splitFrontMatter(fileByPath(`automations/${id}/automation.md`)?.content ?? '').body
export const scorerInstructions = (id: string) => splitFrontMatter(fileByPath(`scorers/${id}/scorer.md`)?.content ?? '').body

// ---------- Tree ----------

export type TreeNode = { name: string; path: string; children?: TreeNode[] }

// Folder tree of file paths (all definition files when none are given), folders first (`definition.tree`).
export const buildTree = (paths?: string[]) => query<TreeNode[]>('definition.tree', { paths: paths ?? null })

export const languageOf = (path: string) => (path.endsWith('.md') ? 'markdown' : path.endsWith('.yaml') || path.endsWith('.yml') ? 'yaml' : 'plaintext')
