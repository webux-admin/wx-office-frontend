import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { DataTable, type Column } from '../../components/DataTable'
import { EmptyState } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { QuickSearchField } from '../../components/QuickSearch'
import { api } from '../../lib/api'
import { formatAmount } from '../../lib/format'
import { originState, type OriginState } from '../../lib/origin'
import {
  RANKING_SEARCH_MAX,
  STATISTICS_PRODUCTS_PATH,
  WITHOUT_PRODUCT_HINTS,
  WITHOUT_PRODUCT_LABELS,
  isAskable,
  isRangeCompared,
  quantityText,
  rankingExportUrl,
  rankingKey,
  rankingTotalOf,
  rankingUrl,
} from '../../lib/statistics'
import type { ProductRanking, ProductRankingRow } from '../../lib/types'
import { REVENUE_EXPLANATION } from '../dashboard/InvoicedRevenue'
import {
  ChangeCell,
  RankingFrame,
  RankingSummary,
  ShareCell,
  type SummaryRow,
} from './RankingParts'
import { NOTHING_IN_PERIOD } from './SalesTrend'
import { StatisticsExport } from './StatisticsExport'
import { useRankingSearch, useRankingStatisticsAddress } from './useStatisticsAddress'

/**
 * The register «Produkte» of the statistics: every product of the period by the revenue of its
 * positions, with quantity and average price, its share of the total and the comparison (#184,
 * backend ADR-0209, frontend ADR-0123).
 *
 * <p><b>The screen adds nothing up.</b> The products of all pages and the rows under the list —
 * what belongs to no product, each by its name — make the total, and the total is the revenue of
 * the register «Übersicht». Those rows stand apart, lead nowhere, and are the same on every page
 * and for every search: no franc of revenue is left without a name.
 *
 * <p>A product leads to its mask for whoever may read products.
 *
 * @param tenantId the tenant
 */
export function ProductsRegister({ tenantId }: { tenantId: number }) {
  const address = useRankingStatisticsAddress('products')
  const { choice, ranking } = address
  const { can } = useAuth()
  const { search: location } = useLocation()
  const search = useRankingSearch(ranking.search, address.setSearch)

  const answer = useQuery({
    queryKey: rankingKey(tenantId, 'products', choice, ranking),
    queryFn: () => api.get<ProductRanking>(rankingUrl(tenantId, 'products', choice, ranking)),
    enabled: isAskable(choice),
    // The rows of the question before stay while the next answer is on its way.
    placeholderData: keepPreviousData,
  })

  return (
    <RankingFrame
      choice={choice}
      onChoice={address.setChoice}
      answer={answer}
      loadingLabel="Produkte werden geladen"
      onCurrency={address.setCurrency}
    >
      {(data) => {
        const compared = isRangeCompared(data.range)
        const total = rankingTotalOf(data)
        const linked = can('PRODUCT_READ')
        const origin = originState(`${STATISTICS_PRODUCTS_PATH}${location}`, 'Statistik')
        const closing: SummaryRow[] = data.withoutProduct.map((row) => ({
          key: row.kind,
          label: WITHOUT_PRODUCT_LABELS[row.kind],
          hint: WITHOUT_PRODUCT_HINTS[row.kind],
          revenue: row.revenue,
          share: row.share,
        }))
        if (total !== undefined) {
          closing.push({
            key: 'TOTAL',
            label:
              data.withoutProduct.length === 0
                ? 'Total aller Produkte'
                : 'Total: alle Produkte und was kein Produkt hat',
            revenue: total.revenue,
            total: true,
          })
        }
        return (
          <>
            <StatisticsExport
              url={rankingExportUrl(tenantId, 'products', choice, ranking, data.currencyCode)}
            />
            <Panel padded={false}>
              <div className="flex flex-wrap items-end gap-4 border-b border-line-subtle px-5 py-4">
                <QuickSearchField
                  label="Produkte suchen"
                  value={search.value}
                  onChange={search.setValue}
                  placeholder="Bezeichnung oder Produktnummer"
                  maxLength={RANKING_SEARCH_MAX}
                  className="min-w-[240px] max-w-md flex-1"
                />
              </div>
              <DataTable
                columns={columnsOf(data.currencyCode, compared, linked, origin)}
                rows={data.products.content}
                keyOf={(row) => row.productId}
                rowTo={(row) => (linked ? productPath(row) : undefined)}
                rowState={origin}
                page={data.products}
                onPageChange={address.setPage}
                sort={ranking.sort}
                onSortChange={address.setSort}
                empty={
                  data.search !== undefined ? (
                    <EmptyState
                      title="Kein Produkt gefunden"
                      description={`Kein Produkt des Zeitraums trägt «${data.search}» in der Bezeichnung oder in der Produktnummer.`}
                    />
                  ) : data.withoutProduct.length > 0 ? (
                    <EmptyState
                      title="Kein Umsatz mit Produkten"
                      description="Der Umsatz des Zeitraums stammt aus Positionen ohne Produkt. Sie stehen unten, jede unter ihrem Namen."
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
            {closing.length > 0 && (
              <Panel
                padded={false}
                title={data.withoutProduct.length === 0 ? undefined : 'Ohne Produkt'}
                description={
                  data.withoutProduct.length === 0
                    ? undefined
                    : 'Umsatz, der zu keinem Produkt gehört. Diese Zeilen stehen auf jeder Seite und bei jeder Suche gleich.'
                }
              >
                <RankingSummary
                  caption="Umsatz ohne Produkt und Total des Zeitraums"
                  currencyCode={data.currencyCode}
                  compared={compared}
                  rows={closing}
                />
              </Panel>
            )}
            <p className="max-w-[90ch] text-small text-text-secondary">
              <span className="font-medium text-text-primary">Fakturierter Umsatz:</span>{' '}
              {REVENUE_EXPLANATION} Das Total ist der Umsatz des Registers «Übersicht» für
              denselben Zeitraum. Der Umsatz eines Produkts steht vor dem Rabatt auf dem ganzen
              Beleg. Menge und Durchschnittspreis stehen nur, wo alle Positionen eines Produkts
              dieselbe Einheit tragen. Beträge in {data.currencyCode}.
            </p>
          </>
        )
      }}
    </RankingFrame>
  )
}

function productPath(row: ProductRankingRow): string {
  return `/produkte/${row.productId}`
}

/**
 * The columns of the ranking. The amounts carry the currency in their heading: the list holds
 * one currency, so it stands once and not in every row.
 */
function columnsOf(
  currencyCode: string,
  compared: boolean,
  linked: boolean,
  origin: OriginState,
): Column<ProductRankingRow>[] {
  const columns: Column<ProductRankingRow>[] = [
    {
      key: 'name',
      header: 'Produkt',
      sortKey: 'name',
      render: (row) =>
        linked ? (
          <Link
            to={productPath(row)}
            state={origin}
            className="font-medium transition-colors hover:text-accent-text"
          >
            {row.name}
          </Link>
        ) : (
          <span className="font-medium">{row.name}</span>
        ),
    },
    {
      key: 'productNumber',
      header: 'Nummer',
      sortKey: 'productNumber',
      hideBelow: 'sm',
      render: (row) => (
        <span className="whitespace-nowrap text-text-secondary">{row.productNumber ?? '-'}</span>
      ),
    },
    {
      key: 'quantity',
      header: 'Menge',
      align: 'right',
      sortKey: 'quantity',
      hideBelow: 'sm',
      render: (row) =>
        row.quantity === undefined ? (
          <span className="font-sans text-text-tertiary" title="Mehrere Einheiten im Zeitraum">
            -
          </span>
        ) : (
          <span className="whitespace-nowrap">{quantityText(row.quantity, row.unitName)}</span>
        ),
    },
    {
      key: 'averagePrice',
      header: `Ø Preis ${currencyCode}`,
      label: 'Durchschnittspreis',
      align: 'right',
      hideBelow: 'sm',
      render: (row) =>
        row.averagePrice === undefined ? (
          <span className="text-text-tertiary">-</span>
        ) : (
          formatAmount(row.averagePrice)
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
  return columns
}
