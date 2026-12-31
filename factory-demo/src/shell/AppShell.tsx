// The app frame: demo banner on top (web build only), then factory rail | sidebar | page | optional Foreman panel.
import { Component, Suspense, type ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Toaster } from 'sonner'
import { ReloadMessage, Skeleton } from '@/components/ui'
import { TourCard } from '@/pages/tour/TourCard'
import { IN_DESKTOP } from '@/lib/desktop'
import { Banner } from './Banner'
import { FactoryRail } from './FactoryRail'
import { ForemanPanel } from './ForemanPanel'
import { Sidebar } from './Sidebar'

class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null; key: string }> {
  state = { error: null as Error | null, key: this.props.resetKey }
  static getDerivedStateFromError(error: Error) { return { error } }
  static getDerivedStateFromProps(props: { resetKey: string }, state: { error: Error | null; key: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }
  render() {
    if (this.state.error) return <div className="p-6"><ReloadMessage title="This page could not be shown" text={this.state.error.message} /></div>
    return this.props.children
  }
}

export function PageSkeleton() {
  return (
    <div className="flex h-full flex-1 flex-col" aria-busy aria-label="Loading">
      <div className="flex h-14 items-center px-4"><Skeleton className="h-4 w-48" /></div>
      <div className="space-y-3 p-6">
        <Skeleton className="h-8 w-1/3" />
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
      </div>
    </div>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  return (
    <div className="flex h-dvh flex-col bg-page text-fg">
      {!IN_DESKTOP && <Banner />}
      <div className="flex min-h-0 flex-1">
        <FactoryRail />
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden border-l border-line bg-page">
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<PageSkeleton />}><Outlet /></Suspense>
          </ErrorBoundary>
        </main>
        <ForemanPanel />
      </div>
      <TourCard />
      <Toaster />
    </div>
  )
}
