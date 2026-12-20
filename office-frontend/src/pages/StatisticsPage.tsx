import { useLocation } from 'react-router'
import { PageHeader } from '../components/PageHeader'
import { RegisterNav } from '../components/RegisterNav'
import { RequirePermission, RequireTenant } from '../layout/RequireTenant'
import { STATISTICS_MODULE, STATISTICS_RIGHTS, statisticsRegisters } from '../lib/statistics'
import { SalesOverviewRegister } from './statistics/SalesOverviewRegister'
import { useStatisticsAddress } from './statistics/useStatisticsAddress'

/**
 * «Statistik»: the sales figures of a period the user chooses, beside the period before, the year
 * before or a period of their own (#182, backend ADR-0207, frontend ADR-0121).
 *
 * <p>Behind the module switch and <b>two</b> rights, because the backend asks for both at every
 * endpoint: `REPORT_VIEW` opens the screen, and `INVOICE_READ` stands beside it, since every
 * figure is one of the invoices. The module is asked first — a tenant that does not run the
 * statistics is told so, not sent looking for a right.
 *
 * <p>The registers are screens with addresses of their own; for now there is one. The period
 * stands in the address and travels with every link of the strip.
 */
export function StatisticsPage() {
  return (
    <RequireTenant permission={STATISTICS_RIGHTS.view} module={STATISTICS_MODULE}>
      {(tenantId) => (
        <RequirePermission permission={STATISTICS_RIGHTS.invoices}>
          <Statistics tenantId={tenantId} />
        </RequirePermission>
      )}
    </RequireTenant>
  )
}

function Statistics({ tenantId }: { tenantId: number }) {
  const address = useStatisticsAddress()
  const { search } = useLocation()
  return (
    <>
      <RegisterNav registers={statisticsRegisters(search)} label="Statistik" />
      <PageHeader
        title="Statistik"
        subtitle="Was fakturiert wurde, für einen Zeitraum nach Wahl und neben einem zweiten."
      />
      <div className="grid gap-4 px-8 pb-12">
        <SalesOverviewRegister tenantId={tenantId} address={address} />
      </div>
    </>
  )
}
