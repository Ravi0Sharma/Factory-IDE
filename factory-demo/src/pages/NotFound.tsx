// Unknown route: short message and a way back to the blueprint.
import { Link } from 'react-router'
import { Empty } from '@/components/ui'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'

export default function NotFound() {
  return (
    <Page title="Not found" factoryCrumb={false}>
      <div className="m-6 space-y-3">
        <Empty title="Page not found" text="This page does not exist in the demo factory." />
        <Link to={paths.blueprint} className="text-sm text-accent-600 underline">Go to the blueprint</Link>
      </div>
    </Page>
  )
}
