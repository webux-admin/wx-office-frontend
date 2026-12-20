import type { ChartPeriod } from '../../components/BarChart'
import { invoiceCountText, sectionName, sectionShort, trendRowName } from '../../lib/statistics'
import type { SalesTrendRow, StatisticsGrouping } from '../../lib/types'

/** How the trend of the sales overview is arranged for the chart and the table. */

/**
 * The rows of the trend as the chart draws them: one bar per section, with the section of the
 * comparison as the line across it.
 *
 * <p>A row the period has no section for — the comparison is longer — keeps its place with an
 * empty bar, so the line of the comparison is not lost.
 *
 * @param trend the rows, oldest first
 * @param groupBy the size of the sections
 * @returns one period per row
 */
export function trendPeriods(
  trend: readonly SalesTrendRow[],
  groupBy: StatisticsGrouping,
): ChartPeriod[] {
  return trend.map((row, index) => ({
    key: String(index),
    name: trendRowName(row, groupBy),
    short: shortOf(row, groupBy),
    values: [row.section?.revenue ?? 0],
    comparison: row.comparison?.revenue,
    note: noteOf(row, groupBy),
    incomplete: row.section?.running === true,
  }))
}

function shortOf(row: SalesTrendRow, groupBy: StatisticsGrouping): string {
  const section = row.section ?? row.comparison
  return section === undefined ? '' : sectionShort(section, groupBy)
}

/** What is behind the bar, and which section the line across it belongs to. */
function noteOf(row: SalesTrendRow, groupBy: StatisticsGrouping): string | undefined {
  const parts: string[] = []
  if (row.section !== undefined) parts.push(invoiceCountText(row.section.invoices))
  if (row.section !== undefined && row.comparison !== undefined) {
    parts.push(`Vergleich: ${sectionName(row.comparison, groupBy)}`)
  }
  return parts.length === 0 ? undefined : parts.join(' · ')
}

/** One row of the table, with its place as the key. */
export type TrendTableRow = SalesTrendRow & { index: number }

/**
 * @param trend the rows of the trend
 * @returns the same rows, each knowing its place
 */
export function trendTableRows(trend: readonly SalesTrendRow[]): TrendTableRow[] {
  return trend.map((row, index) => ({ ...row, index }))
}

/**
 * @param trend the rows of the trend
 * @returns whether a section of the period is not over yet
 */
export function hasRunningSection(trend: readonly SalesTrendRow[]): boolean {
  return trend.some((row) => row.section?.running === true)
}
