/// <reference types="node" />
// Tests read the dataset the Rust backend writes (`npm run dataset`), like the browser dev server does.
import { readFileSync } from 'node:fs'
import { setDataset } from '@/data/source'

setDataset(JSON.parse(readFileSync(new URL('../data/dataset.json', import.meta.url), 'utf8')))
