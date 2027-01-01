/// <reference types="node" />
// Runs the factory overview queries of the AgentIde Rust backend (`overview-dataset --serve`) as a child process,
// for the Vite dev server (/__overview) and the tests. AgentIde itself answers them through the `overview` Tauri command.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const manifest = fileURLToPath(new URL('../desktop/src-tauri/Cargo.toml', import.meta.url))

export type OverviewQuery = (method: string, args?: unknown) => Promise<unknown>
type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void }

export function startOverviewServer(): { query: OverviewQuery; stop: () => void } {
  const child = spawn('cargo', ['run', '-q', '--manifest-path', manifest, '--bin', 'overview-dataset', '--', '--serve'], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const pending = new Map<number, Pending>()
  let next = 1
  let exited: Error | null = null

  createInterface({ input: child.stdout }).on('line', (line) => {
    const reply = JSON.parse(line) as { id: number; ok?: unknown; error?: string }
    const waiting = pending.get(reply.id)
    if (!waiting) return
    pending.delete(reply.id)
    if (reply.error !== undefined) waiting.reject(new Error(reply.error))
    else waiting.resolve(reply.ok)
  })
  child.on('exit', (code) => {
    exited = new Error(`The factory overview server stopped (exit code ${code}).`)
    for (const waiting of pending.values()) waiting.reject(exited)
    pending.clear()
  })

  const query: OverviewQuery = (method, args = null) => new Promise((resolve, reject) => {
    if (exited) return reject(exited)
    const id = next++
    pending.set(id, { resolve, reject })
    child.stdin.write(`${JSON.stringify({ id, method, args })}\n`)
  })
  return { query, stop: () => { child.kill() } }
}
