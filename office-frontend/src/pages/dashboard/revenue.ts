import type { ChartPeriod } from '../../components/BarChart'
import { formatDate, swissNumberFormat } from '../../lib/format'
import { monthLabel } from '../../lib/subscription'
import type { RevenueMonth } from '../../lib/types'

/** How the two widgets of the invoiced revenue word and arrange what the server worked out. */

const CHANGE = swissNumberFormat({
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
})

/** Beyond this, a percentage says no more than «a great deal». */
const LARGEST_CHANGE = 999

/**
 * @param percent the change against the year before, in per cent
 * @returns «+5.0 %», and «über +999 %» for what no longer means anything as a percentage
 */
export function changeText(percent: number): string {
  if (Math.abs(percent) <= LARGEST_CHANGE) return `${CHANGE.format(percent)} %`
  return percent > 0 ? `über +${LARGEST_CHANGE} %` : `unter -${LARGEST_CHANGE} %`
}

/**
 * @param asOf the day the year runs up to, `yyyy-MM-dd`
 * @returns «01.01. bis 20.12.2026», on New Year the day alone
 */
export function yearToDateText(asOf: string): string {
  return asOf.endsWith('-01-01') ? formatDate(asOf) : `01.01. bis ${formatDate(asOf)}`
}

/**
 * @param first the first month, `yyyy-MM`
 * @param last the last one
 * @returns «Januar bis Dezember 2026», across New Year «April 2025 bis März 2026»
 */
export function monthSpanText(first: string, last: string): string {
  const from = monthLabel(first)
  return first.slice(0, 4) === last.slice(0, 4)
    ? `${from.slice(0, -5)} bis ${monthLabel(last)}`
    : `${from} bis ${monthLabel(last)}`
}

/**
 * The months as the chart draws them. The last one is the running month and not over yet.
 *
 * @param months the twelve months, oldest first
 * @returns one period per month, measured against the same month a year before
 */
export function revenuePeriods(months: readonly RevenueMonth[]): ChartPeriod[] {
  return months.map(({ month, net, invoices, previousYearNet }, index) => ({
    key: month,
    name: monthLabel(month),
    short: monthLabel(month).slice(0, 3),
    values: [net],
    comparison: previousYearNet,
    note: invoicesText(net, invoices),
    incomplete: index === months.length - 1,
  }))
}

/** What is behind the amount of a month, so that one below zero does not look like a mistake. */
function invoicesText(net: number, invoices: number): string {
  if (invoices === 0) return net === 0 ? 'Keine Rechnung' : 'Nur Gutschriften'
  const text = invoices === 1 ? '1 Rechnung' : `${invoices} Rechnungen`
  return net < 0 ? `${text}, abzüglich Gutschriften` : text
}

/**
 * How long the bar of a customer is, beside the one of the largest.
 *
 * @param net what the customer was invoiced
 * @param largest what the largest one was invoiced
 * @returns a share from 0 to 1; 0 for a customer who got more back than they were invoiced
 */
export function barShare(net: number, largest: number): number {
  return largest <= 0 ? 0 : Math.max(0, net / largest)
}
