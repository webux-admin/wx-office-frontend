import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { DataTable, type Column } from '../../components/DataTable'
import { EmptyState } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { QuickSearchField } from '../../components/QuickSearch'
import { api } from '../../lib/api'
import { formatAmount, formatCount } from '../../lib/format'
import { originState, type OriginState } from '../../lib/origin'
import {
  RANKING_SEARCH_MAX,
  STATISTICS_CUSTOMERS_PATH,
  invoiceCountText,
  invoicesOfCustomerPath,
  isAskable,
  isRangeCompared,
  rankingExportUrl,
  rankingKey,
  rankingTotalOf,
  rankingUrl,
  type StatisticsChoice,
} from '../../lib/statistics'
import type { CustomerRanking, CustomerRankingRow } from '../../lib/types'
import { REVENUE_EXPLANATION } from '../dashboard/InvoicedRevenue'
import {
  ChangeCell,
  RankingFrame,
  RankingSummary,
  ShareCell,
} from './RankingParts'
import { NOTHING_IN_PERIOD } from './SalesTrend'
import { StatisticsExport } from './StatisticsExport'
import { useRankingSearch, useRankingStatisticsAddress } from './useStatisticsAddress'

/**
 * The register «Kunden» of the statistics: every customer of the period by their invoiced
 * revenue, with their share of the total and beside the comparison (#184, backend ADR-0209,
 * frontend ADR-0123).
 *
 * <p><b>The screen adds nothing up.</b> Revenue, share, deviation and the total come from the
 * server; the list is searched, ordered and paged there. The total under the list is the revenue
 * of the register «Übersicht» for the same period — all customers of all pages make it, whatever
 * the search narrows the rows to.
 *
 * <p>A row leads to the register «Rechnungen» with that customer and the same period. The name
 * leads to the customer for whoever may read them.
 *
 * <p>«Als CSV exportieren» takes the ranking along as a file: every customer of the search on
 * screen, in the order on screen, in the currency listed (#185).
 *
 * @param tenantId the tenant
 */
export function CustomersRegister({ tenantId }: { tenantId: number }) {
  const address = useRankingStatisticsAddress('customers')
  const { choice, ranking } = address
  const { can } = useAuth()
  const { search: location } = useLocation()
  const search = useRankingSearch(ranking.search, address.setSearch)

  const answer = useQuery({
    queryKey: rankingKey(tenantId, 'customers', choice, ranking),
    queryFn: () => api.get<CustomerRanking>(rankingUrl(tenantId, 'customers', choice, ranking)),
    enabled: isAskable(choice),
    // The rows of the question before stay while the next answer is on its way.
    placeholderData: keepPreviousData,
  })

  return (
    <RankingFrame
      choice={choice}
      onChoice={address.setChoice}
      answer={answer}
      loadingLabel="Kunden werden geladen"
      onCurrency={address.setCurrency}
    >
      {(data) => {
        const compared = isRangeCompared(data.range)
        const total = rankingTotalOf(data)
        const origin = originState(`${STATISTICS_CUSTOMERS_PATH}${location}`, 'Statistik')
        return (
          <>
            <StatisticsExport
              url={rankingExportUrl(tenantId, 'customers', choice, ranking, data.currencyCode)}
            />
            <Panel padded={false}>
              <div className="flex flex-wrap items-end gap-4 border-b border-line-subtle px-5 py-4">
                <QuickSearchField
                  label="Kunden suchen"
                  value={search.value}
                  onChange={search.setValue}
                  placeholder="Name oder Kundennummer"
                  maxLength={RANKING_SEARCH_MAX}
                  className="min-w-[240px] max-w-md flex-1"
                />
              </div>
              <DataTable
                columns={columnsOf(
                  data.currencyCode,
                  compared,
                  choice,
                  can('PARTNER_READ'),
                  origin,
                )}
                rows={data.customers.content}
                keyOf={(row) => row.partnerId}
                rowTo={(row) => invoicesOfCustomerPath(choice, row.partnerId, data.currencyCode)}
                page={data.customers}
                onPageChange={address.setPage}
                sort={ranking.sort}
                onSortChange={address.setSort}
                empty={
                  data.search !== undefined ? (
                    <EmptyState
                      title="Kein Kunde gefunden"
                      description={`Kein Kunde des Zeitraums trägt «${data.search}» im Namen oder in der Kundennummer.`}
                    />
                  ) : (
                    <EmptyState
                      title={NOTHING_IN_PERIOD.replace(/\.$/, '')}
                      description={`Im Zeitraum wurde in ${data.currencyCode} nichts fakturiert${
                        compared ? ', im Vergleich auch nicht' : ''
                      }.`}
                    />
                  )
                }
              />
            </Panel>
            {total !== undefined && (
              <Panel padded={false}>
                <RankingSummary
                  caption="Total aller Kunden des Zeitraums"
                  currencyCode={data.currencyCode}
                  compared={compared}
                  rows={[
                    {
                      key: 'TOTAL',
                      label:
                        data.search === undefined
                          ? 'Total aller Kunden'
                          : 'Total aller Kunden, auch der nicht gefundenen',
                      revenue: total.revenue,
                      total: true,
                    },
                  ]}
                />
              </Panel>
            )}
            <p className="max-w-[90ch] text-small text-text-secondary">
              <span className="font-medium text-text-primary">Fakturierter Umsatz:</span>{' '}
              {REVENUE_EXPLANATION} Das Total ist der Umsatz des Registers «Übersicht» für
              denselben Zeitraum. Ein Kunde steht unter dem Namen seines jüngsten Belegs
              {compared && '; wer nur im Vergleichszeitraum Umsatz hatte, steht mit 0.00 da'}.
              Beträge in {data.currencyCode}.
            </p>
          </>
        )
      }}
    </RankingFrame>
  )
}

/**
 * The columns of the ranking. The amounts carry the currency in their heading: the list holds
 * one currency, so it stands once and not in every row.
 */
function columnsOf(
  currencyCode: string,
  compared: boolean,
  choice: StatisticsChoice,
  linked: boolean,
  origin: OriginState,
): Column<CustomerRankingRow>[] {
  const columns: Column<CustomerRankingRow>[] = [
    {
      key: 'name',
      header: 'Kunde',
      sortKey: 'name',
      render: (row) => (
        <>
          {linked ? (
            <Link
              to={`/kunden/${row.partnerId}`}
              state={origin}
              className="font-medium transition-colors hover:text-accent-text"
            >
              {row.name}
            </Link>
          ) : (
            <span className="font-medium">{row.name}</span>
          )}{' '}
          {row.partnerNumber !== undefined && (
            <span className="whitespace-nowrap text-text-tertiary">{row.partnerNumber}</span>
          )}
        </>
      ),
    },
    {
      key: 'revenue',
      header: `Umsatz ${currencyCode}`,
      align: 'right',
      sortKey: 'revenue',
      render: (row) => formatAmount(row.revenue.value),
    },
    {
      key: 'share',
      header: 'Anteil',
      align: 'right',
      render: (row) => <ShareCell share={row.share} />,
    },
  ]
  if (compared) {
    columns.push(
      {
        key: 'comparison',
        header: `Vergleich ${currencyCode}`,
        align: 'right',
        hideBelow: 'sm',
        render: (row) => formatAmount(row.revenue.comparison),
      },
      {
        key: 'change',
        header: 'Abweichung',
        align: 'right',
        sortKey: 'change',
        render: (row) => <ChangeCell figure={row.revenue} />,
      },
    )
  }
  columns.push({
    key: 'invoices',
    header: 'Rechnungen',
    align: 'right',
    sortKey: 'invoices',
    hideBelow: 'sm',
    // The link is the way into the register «Rechnungen» for the keyboard; a click anywhere on
    // the row is the same way for the mouse.
    render: (row) => (
      <Link
        to={invoicesOfCustomerPath(choice, row.partnerId, currencyCode)}
        aria-label={`${invoiceCountText(row.invoices)} an ${row.name} im Zeitraum ansehen`}
        className="underline decoration-line underline-offset-2 transition-colors hover:text-accent-text"
      >
        {formatCount(row.invoices)}
      </Link>
    ),
  })
  return columns
}
