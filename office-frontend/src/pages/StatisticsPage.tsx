import { useLocation } from 'react-router'
import { PageHeader } from '../components/PageHeader'
import { RegisterNav } from '../components/RegisterNav'
import { RequirePermission, RequireTenant } from '../layout/RequireTenant'
import { STATISTICS_MODULE, STATISTICS_RIGHTS, statisticsRegisters } from '../lib/statistics'
import { CustomersRegister } from './statistics/CustomersRegister'
import { InvoicesRegister } from './statistics/InvoicesRegister'
import { ProductsRegister } from './statistics/ProductsRegister'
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
 * <p>The registers are screens with addresses of their own: «Übersicht» with the invoiced
 * revenue, and «Rechnungen» with the invoices of the period by where they stand today (#183,
 * ADR-0122), and «Kunden» and «Produkte» with the revenue of the period by customer and by product
 * (#184, ADR-0123). The period stands in the address and travels with every link of the strip.
 *
 * @param register which register the address opens; the overview where none is named
 */
export function StatisticsPage({ register = 'overview' }: { register?: StatisticsRegister }) {
  return (
    <RequireTenant permission={STATISTICS_RIGHTS.view} module={STATISTICS_MODULE}>
      {(tenantId) => (
        <RequirePermission permission={STATISTICS_RIGHTS.invoices}>
          <Statistics tenantId={tenantId} register={register} />
        </RequirePermission>
      )}
    </RequireTenant>
  )
}

/** The registers of the screen, by the route that opens them. */
export type StatisticsRegister = 'overview' | 'invoices' | 'customers' | 'products'

const SUBTITLES: Record<StatisticsRegister, string> = {
  overview: 'Was fakturiert wurde, für einen Zeitraum nach Wahl und neben einem zweiten.',
  invoices: 'Die Rechnungen eines Zeitraums: was bezahlt, offen und überfällig ist.',
  customers: 'Der Umsatz eines Zeitraums nach Kunde, mit Anteil am Total und Vergleich.',
  products: 'Der Umsatz eines Zeitraums nach Produkt, mit Menge, Anteil und Vergleich.',
}

function Statistics({ tenantId, register }: { tenantId: number; register: StatisticsRegister }) {
  const { search } = useLocation()
  return (
    <>
      <RegisterNav registers={statisticsRegisters(search)} label="Statistik" />
      <PageHeader title="Statistik" subtitle={SUBTITLES[register]} />
      <div className="grid grid-cols-1 gap-4 px-8 pb-12">
        {register === 'invoices' ? (
          <InvoicesRegister tenantId={tenantId} />
        ) : register === 'customers' ? (
          <CustomersRegister tenantId={tenantId} />
        ) : register === 'products' ? (
          <ProductsRegister tenantId={tenantId} />
        ) : (
          <SalesOverview tenantId={tenantId} />
        )}
      </div>
    </>
  )
}

/** The register «Übersicht», with the question its address holds. */
function SalesOverview({ tenantId }: { tenantId: number }) {
  const address = useStatisticsAddress()
  return <SalesOverviewRegister tenantId={tenantId} address={address} />
}
