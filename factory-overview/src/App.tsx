// Routes (spec: Sidkarta). Pages are lazy so each area loads on its own; Monaco and recharts stay out of the first bundle.
import { QueryClientProvider } from '@tanstack/react-query'
import { lazy } from 'react'
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router'
import { queryClient } from '@/api/client'
import { IN_DESKTOP } from '@/lib/desktop'
import { ThemeProvider } from '@/lib/theme'
import { AppShell } from '@/shell/AppShell'
import { ShellProvider } from '@/shell/context'
import { paths } from '@/shell/paths'

// Agent A
const Inbox = lazy(() => import('@/pages/home/Inbox'))
const NewRun = lazy(() => import('@/pages/home/NewRun'))
const RunsList = lazy(() => import('@/pages/runs/RunsList'))
const RunDetail = lazy(() => import('@/pages/runs/RunDetail'))
const Blueprint = lazy(() => import('@/pages/blueprint/Blueprint'))
// Agent B
const Metrics = lazy(() => import('@/pages/metrics/Metrics'))
const Workers = lazy(() => import('@/pages/workers/Workers'))
const WorkerPage = lazy(() => import('@/pages/workers/WorkerPage'))
const Automations = lazy(() => import('@/pages/automations/Automations'))
const AutomationPage = lazy(() => import('@/pages/automations/AutomationPage'))
const Webhooks = lazy(() => import('@/pages/automations/Webhooks'))
const Scorers = lazy(() => import('@/pages/scorers/Scorers'))
const ScorerPage = lazy(() => import('@/pages/scorers/ScorerPage'))
const SelfImprovement = lazy(() => import('@/pages/improvement/SelfImprovement'))
const ImprovementConfig = lazy(() => import('@/pages/improvement/ImprovementConfig'))
const Review = lazy(() => import('@/pages/improvement/Review'))
const Benchmarks = lazy(() => import('@/pages/benchmarks/Benchmarks'))
const SuitePage = lazy(() => import('@/pages/benchmarks/SuitePage'))
const SuiteRunPage = lazy(() => import('@/pages/benchmarks/SuiteRunPage'))
const Definition = lazy(() => import('@/pages/definition/Definition'))
const FactorySettings = lazy(() => import('@/pages/factorySettings/FactorySettings'))
const IntegrationPage = lazy(() => import('@/pages/factorySettings/IntegrationPage'))
const Settings = lazy(() => import('@/pages/settings/Settings'))
const TeamConfig = lazy(() => import('@/pages/settings/TeamConfig'))
const Destination = lazy(() => import('@/pages/external/Destination'))
const NotFound = lazy(() => import('@/pages/NotFound'))

// The desktop build is served as static files inside AgentIde, so it routes on the hash.
const Router = IN_DESKTOP ? HashRouter : BrowserRouter

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <Router>
          <ShellProvider>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={<Navigate to={paths.blueprint} replace />} />
                <Route path="home" element={<Inbox />} />
                <Route path="home/:runId" element={<Inbox />} />
                <Route path="runs" element={<RunsList />} />
                <Route path="runs/new" element={<NewRun />} />
                <Route path="runs/:runId" element={<RunDetail />} />
                <Route path="factory/:alias">
                  <Route index element={<Navigate to="blueprint" replace />} />
                  <Route path="dashboard" element={<Metrics />} />
                  <Route path="blueprint" element={<Blueprint />} />
                  <Route path="workers" element={<Workers />} />
                  <Route path="workers/:workerId" element={<WorkerPage />} />
                  <Route path="automations" element={<Automations />} />
                  <Route path="automations/:automationId" element={<AutomationPage />} />
                  <Route path="webhooks" element={<Webhooks />} />
                  <Route path="webhooks/:webhookId" element={<Webhooks />} />
                  <Route path="scorers" element={<Scorers />} />
                  <Route path="scorers/:scorerId" element={<ScorerPage />} />
                  <Route path="self-improvement" element={<SelfImprovement />} />
                  <Route path="self-improvement/config" element={<ImprovementConfig />} />
                  <Route path="review" element={<Review />} />
                  <Route path="benchmarks" element={<Benchmarks />} />
                  <Route path="benchmarks/:suiteId" element={<SuitePage />} />
                  <Route path="benchmarks/:suiteId/:suiteRunId" element={<SuiteRunPage />} />
                  <Route path="definition" element={<Definition />} />
                  <Route path="settings" element={<Navigate to="general" replace />} />
                  <Route path="settings/integrations/:provider" element={<IntegrationPage />} />
                  <Route path="settings/:section" element={<FactorySettings />} />
                </Route>
                <Route path="settings" element={<Navigate to="account" replace />} />
                <Route path="settings/:section" element={<Settings />} />
                <Route path="mcps" element={<TeamConfig />} />
                <Route path="agent-harnesses" element={<TeamConfig />} />
                <Route path="secrets" element={<TeamConfig />} />
                <Route path="external/destination/:destinationId" element={<Destination />} />
                <Route path="external/admin" element={<Destination />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </ShellProvider>
        </Router>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
