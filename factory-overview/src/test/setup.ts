/// <reference types="node" />
// Tests read the dataset the Rust backend writes (`npm run dataset`), like the browser dev server does, and send
// queries to the same Rust backend (`overview-dataset --serve`).
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll } from 'vitest'
import { startOverviewServer } from '../../overview-server'
import { setQueryTransport } from '@/api/overview'
import { setDataset } from '@/data/source'

setDataset(JSON.parse(readFileSync(new URL('../data/dataset.json', import.meta.url), 'utf8')))
const overview = startOverviewServer()
setQueryTransport(overview.query)
// The first query waits for the Rust backend to build and start.
beforeAll(() => overview.query('runs.pinned'), 180_000)
afterAll(() => overview.stop())
