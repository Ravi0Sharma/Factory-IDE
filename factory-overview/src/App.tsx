// Pages shown inside AgentIde. The desktop sidebar navigates by setting the hash, so paths here must match desktop/renderer/app.js.
import { QueryClientProvider } from '@tanstack/react-query'
import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, HashRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router'
import { Toaster } from 'sonner'
import { host } from '@/api/host'
import { queryClient, useProject } from '@/api/hooks'
import { Empty, ReloadMessage } from '@/components/ui'
import { IN_DESKTOP } from '@/lib/desktop'

const Home = lazy(() => import('@/pages/home/Home'))
const Runs = lazy(() => import('@/pages/runs/Runs'))
const Run = lazy(() => import('@/pages/runs/Run'))
const Blueprint = lazy(() => import('@/pages/blueprint/Blueprint'))
const Dependencies = lazy(() => import('@/pages/dependencies/Dependencies'))
const Metrics = lazy(() => import('@/pages/metrics/Metrics'))

const Router = IN_DESKTOP ? HashRouter : BrowserRouter

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() { return this.state.error ? <ReloadMessage title="This page could not be shown" text={this.state.error.message} /> : this.props.children }
}

// Starts over when the project changes, so no draft or selection carries into another project.
function Layout() {
  const project = useProject()
  const { pathname } = useLocation()
  useEffect(() => host().pageChanged(pathname), [pathname]) // keeps the desktop sidebar on the right item
  if (!project) return <div className="p-6"><Empty title="No project open" text="Open a folder in the sidebar." /></div>
  return <ErrorBoundary key={`${project} ${pathname}`}><Suspense fallback={null}><Outlet /></Suspense></ErrorBoundary>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <Routes>
          <Route element={<Layout />}>
            <Route path="home" element={<Home />} />
            <Route path="runs" element={<Runs />} />
            <Route path="runs/:runId" element={<Run />} />
            <Route path="factory" element={<Blueprint />} />
            <Route path="dependencies" element={<Dependencies />} />
            <Route path="metrics" element={<Metrics />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Route>
        </Routes>
      </Router>
      <Toaster theme="dark" position="bottom-right" />
    </QueryClientProvider>
  )
}
