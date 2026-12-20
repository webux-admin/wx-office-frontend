import { PageHeader } from '../components/PageHeader'
import { NoTenantNotice } from '../layout/RequireTenant'
import { useTenantId } from '../layout/useTenantId'
import { formatLongDate } from '../lib/format'
import { Dashboard } from './dashboard/Dashboard'

/**
 * The overview after signing in, arranged by each user for themselves.
 *
 * <p>Every widget leads somewhere and counts something the backend actually answers. Which ones
 * there are says the catalogue in `dashboard/catalogue.tsx`. Another tenant is another overview:
 * a switch ends whatever was being adjusted.
 */
export function DashboardPage() {
  const tenantId = useTenantId()

  return tenantId === null ? (
    <>
      <PageHeader title="Übersicht" subtitle={formatLongDate(new Date())} />
      <NoTenantNotice />
    </>
  ) : (
    <Dashboard key={tenantId} tenantId={tenantId} />
  )
}
