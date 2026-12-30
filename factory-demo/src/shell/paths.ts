// Route helpers so every page links the same way (spec: Sidkarta).
import { factory } from '@/data/factory'

export const ALIAS = factory.alias
export const UID = factory.uid
export const fp = (sub: string) => `/factory/${ALIAS}/${sub}`

export const paths = {
  home: '/home',
  inboxRun: (id: string) => `/home/${id}`,
  newRun: (inFactory = true) => (inFactory ? `/runs/new?factory_uid=${UID}` : '/runs/new'),
  runs: (inFactory = true) => (inFactory ? `/runs?factory_uid=${UID}&myRuns=true` : '/runs?myRuns=true'),
  run: (id: string, inFactory = true) => (inFactory ? `/runs/${id}?factory_uid=${UID}` : `/runs/${id}`),
  metrics: fp('dashboard'),
  blueprint: fp('blueprint'),
  workers: fp('workers'),
  worker: (id: string) => fp(`workers/${id}`),
  automations: fp('automations'),
  automation: (id: string) => fp(`automations/${id}`),
  webhooks: fp('webhooks'),
  webhook: (id: string) => fp(`webhooks/${id}`),
  scorers: fp('scorers'),
  scorer: (id: string) => fp(`scorers/${id}`),
  selfImprovement: fp('self-improvement'),
  selfImprovementConfig: fp('self-improvement/config'),
  review: (branch: string) => fp(`review?branch=${encodeURIComponent(branch)}`),
  benchmarks: fp('benchmarks'),
  suite: (id: string) => fp(`benchmarks/${id}`),
  suiteRun: (id: string, runId: string) => fp(`benchmarks/${id}/${runId}`),
  definition: fp('definition'),
  factorySettings: (section = 'general') => fp(`settings/${section}`),
  integration: (provider: string) => fp(`settings/integrations/${provider}`),
  settings: (section = 'account') => `/settings/${section}`,
  mcps: '/mcps',
  harnesses: '/agent-harnesses',
  secrets: '/secrets',
  destination: (id: string) => `/demo/destination/${id}`,
  admin: '/demo/outside/admin',
}

export const externalLinks = { bookDemo: '/demo/destination/book-a-demo', getStarted: '/demo/destination/get-started', contactSales: '/demo/destination/contact-sales' }
