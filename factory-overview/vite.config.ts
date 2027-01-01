/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { startOverviewServer } from './overview-server.ts'

// Answers factory overview queries at /__overview with the AgentIde Rust backend, like the Tauri command does in AgentIde.
function overviewQueries(): Plugin {
  return {
    name: 'agentide-overview-queries',
    apply: 'serve',
    configureServer(server) {
      if (process.env.VITEST) return
      const overview = startOverviewServer()
      server.httpServer?.on('close', overview.stop)
      server.middlewares.use('/__overview', (req, res) => {
        let body = ''
        req.on('data', (chunk) => { body += chunk })
        req.on('end', async () => {
          res.setHeader('content-type', 'application/json')
          try {
            const { method, args } = JSON.parse(body) as { method: string; args?: unknown }
            res.end(JSON.stringify({ ok: await overview.query(method, args ?? null) }))
          } catch (error) {
            res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
          }
        })
      })
    },
  }
}

// `--mode desktop` builds into the AgentIde Tauri renderer (desktop/renderer/factory-overview) with relative paths.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), overviewQueries()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { setupFiles: ['src/test/setup.ts'] },
  ...(mode === 'desktop' && {
    base: './',
    build: { outDir: fileURLToPath(new URL('../desktop/renderer/factory-overview', import.meta.url)), emptyOutDir: true },
  }),
}))
