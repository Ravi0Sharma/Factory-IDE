/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// `--mode desktop` builds into the AgentIde Tauri renderer (desktop/renderer/factory-overview) with relative paths.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { setupFiles: ['src/test/setup.ts'] },
  ...(mode === 'desktop' && {
    base: './',
    build: { outDir: fileURLToPath(new URL('../desktop/renderer/factory-overview', import.meta.url)), emptyOutDir: true },
  }),
}))
