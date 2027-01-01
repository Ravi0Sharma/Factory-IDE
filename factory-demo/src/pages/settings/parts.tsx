// Building blocks shared by the personal and team settings pages.
import type { ReactNode } from 'react'
import { Empty } from '@/components/ui'
import { Page, type Crumb } from '@/shell/Page'

export function SettingsPage({ title, crumbs, actions, children, notFound }: { title: string; crumbs?: Crumb[]; actions?: ReactNode; children: ReactNode; notFound?: boolean }) {
  return (
    <Page title={title} factoryCrumb={false} crumbs={crumbs ?? [{ label: 'Settings' }, { label: title }]} actions={actions}>
      <div className="mx-auto w-full max-w-[720px] px-6 pt-4 pb-16">
        {notFound ? <Empty title="This settings page does not exist" text="Pick a page in the menu on the left." /> : (
          <>
            <h1 className="mb-5 text-xl font-semibold">{title}</h1>
            <div className="space-y-4">{children}</div>
          </>
        )}
      </div>
    </Page>
  )
}

export function Row({ label, description, children }: { label: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1"><p className="text-sm font-medium">{label}</p>{description && <p className="text-sm text-fg-2">{description}</p>}</div>
      {children}
    </div>
  )
}
