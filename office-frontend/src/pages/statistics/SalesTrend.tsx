import { Badge } from '../../components/Badge'
import { BarChart } from '../../components/BarChart'
import { DataTable, type Column } from '../../components/DataTable'
import { Panel } from '../../components/Panel'
import { formatAmount, formatCount, formatShortAmount } from '../../lib/format'
import {
  GROUPING_LABELS,
  RUNNING_LABELS,
  moneyText,
  sectionDays,
  sectionName,
  spanText,
} from '../../lib/statistics'
import type {
  SalesInCurrency,
  SalesTrendSection,
  StatisticsGrouping,
  StatisticsRange,
} from '../../lib/types'
import { hasRunningSection, trendPeriods, trendTableRows, type TrendTableRow } from './trend'

/** What the chart and the table say where the period holds no document. */
export const NOTHING_IN_PERIOD = 'Im Zeitraum wurde nichts fakturiert.'

/**
 * The trend of the invoiced revenue: bars with the comparison as a line across them, and below
 * the same numbers as a table.
 *
 * <p>The table is not a fallback for the chart but its second half: a chart shows the shape, and
 * whoever needs the amount of March reads it there. Its last row is the total — <b>the figures of
 * the tiles, as the server sent them</b>, not a sum worked out here.
 *
 * <p>The section today lies in is not over yet. Its bar is hatched and its row says «laufend»,
 * so nobody takes a half month for a fall.
 *
 * @param block the figures of one bookkeeping currency
 * @param range both periods, as the server named them
 * @param groupBy the size of a section
 */
export function SalesTrend({
  block,
  range,
  groupBy,
}: {
  block: SalesInCurrency
  range: StatisticsRange
  groupBy: StatisticsGrouping
}) {
  const { currencyCode, trend } = block
  const compared = range.compareFrom !== undefined && range.compareTo !== undefined
  const unit = GROUPING_LABELS[groupBy]

  const columns: Column<TrendTableRow>[] = [
    {
      key: 'section',
      header: unit,
      render: (row) =>
        row.section === undefined ? (
          <span className="text-text-tertiary">Kein Abschnitt</span>
        ) : (
          <SectionCell section={row.section} groupBy={groupBy} />
        ),
    },
    {
      key: 'revenue',
      header: `Umsatz ${currencyCode}`,
      align: 'right',
      render: (row) => (row.section === undefined ? '' : formatAmount(row.section.revenue)),
    },
    {
      key: 'invoices',
      header: 'Rechnungen',
      align: 'right',
      render: (row) => (row.section === undefined ? '' : formatCount(row.section.invoices)),
    },
    ...(compared ? comparisonColumns(currencyCode, groupBy) : []),
  ]

  return (
    <Panel
      title={`Verlauf je ${unit}`}
      description={`Fakturierter Umsatz in ${currencyCode}, ${spanText(range.from, range.to)}`}
      padded={false}
    >
      <div className="h-64 px-5 pt-5">
        <BarChart
          label={`Fakturierter Umsatz je ${unit}, ${spanText(range.from, range.to)}`}
          periodLabel={unit}
          series={['Fakturiert']}
          comparison={compared ? 'Vergleich' : undefined}
          incomplete={hasRunningSection(trend) ? RUNNING_LABELS[groupBy] : undefined}
          periods={trendPeriods(trend, groupBy)}
          format={(value) => moneyText(currencyCode, value)}
          formatTick={formatShortAmount}
          empty={NOTHING_IN_PERIOD}
        />
      </div>
      <div className="mt-4 border-t border-line-subtle">
        <DataTable
          columns={columns}
          rows={trendTableRows(trend)}
          keyOf={(row) => row.index}
          empty={<p className="px-5 py-6 text-body text-text-secondary">{NOTHING_IN_PERIOD}</p>}
          footer={
            <tr>
              <th scope="row" className="px-5 py-2.5 text-left text-body font-semibold">
                Total
              </th>
              <TotalCell>{formatAmount(block.revenue.value)}</TotalCell>
              <TotalCell>{formatCount(block.invoices.value)}</TotalCell>
              {compared && (
                <>
                  <td className="hidden px-5 py-2.5 text-body font-semibold sm:table-cell">
                    {spanText(range.compareFrom ?? '', range.compareTo ?? '')}
                  </td>
                  <TotalCell>{formatAmount(block.revenue.comparison)}</TotalCell>
                  <TotalCell narrow>{formatCount(block.invoices.comparison)}</TotalCell>
                </>
              )}
            </tr>
          }
        />
      </div>
    </Panel>
  )
}

/** The three columns of the comparison: which section it is, and its two figures. */
function comparisonColumns(
  currencyCode: string,
  groupBy: StatisticsGrouping,
): Column<TrendTableRow>[] {
  return [
    {
      key: 'comparison',
      header: 'Vergleich',
      hideBelow: 'sm',
      render: (row) =>
        row.comparison === undefined ? (
          <span className="text-text-tertiary">Kein Abschnitt</span>
        ) : (
          <SectionCell section={row.comparison} groupBy={groupBy} quiet />
        ),
    },
    {
      key: 'comparisonRevenue',
      header: `Vergleich ${currencyCode}`,
      align: 'right',
      render: (row) =>
        row.comparison === undefined ? (
          <span className="sr-only">Kein Wert</span>
        ) : (
          formatAmount(row.comparison.revenue)
        ),
    },
    {
      key: 'comparisonInvoices',
      header: 'Rechnungen Vergleich',
      align: 'right',
      hideBelow: 'sm',
      render: (row) => (row.comparison === undefined ? '' : formatCount(row.comparison.invoices)),
    },
  ]
}

/** A section by its name, with its days where they say more, and «laufend» where it is not over. */
function SectionCell({
  section,
  groupBy,
  quiet = false,
}: {
  section: SalesTrendSection
  groupBy: StatisticsGrouping
  quiet?: boolean
}) {
  const days = sectionDays(section, groupBy)
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className={quiet ? 'text-text-secondary' : 'font-medium'}>
        {sectionName(section, groupBy)}
      </span>
      {days !== undefined && (
        <span className="text-small text-text-tertiary tabular-nums">{days}</span>
      )}
      {section.running && !quiet && <Badge tone="muted">laufend</Badge>}
    </span>
  )
}

function TotalCell({ narrow = false, children }: { narrow?: boolean; children: string }) {
  return (
    <td
      className={`px-5 py-2.5 text-right font-mono text-body font-semibold tabular-nums ${
        narrow ? 'hidden sm:table-cell' : ''
      }`}
    >
      {children}
    </td>
  )
}
