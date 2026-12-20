import type { ChartPeriod } from '../../components/BarChart'
import { formatAmount, formatCount } from '../../lib/format'
import { monthLabel } from '../../lib/subscription'
import type { OfferOutcomeMonth, OpenOffers } from '../../lib/types'

/** How the widget of the offers words and arranges what the server worked out. */

/**
 * @param count how many offers are open
 * @returns «7 offene Offerten»
 */
export function openOffersText(count: number): string {
  if (count === 0) return 'Keine Offerte ist offen'
  return count === 1 ? '1 offene Offerte' : `${formatCount(count)} offene Offerten`
}

/**
 * @param open the open offers of one currency
 * @returns «2 abgelaufen: 12'000.00», or that none is
 */
export function expiredText({
  expiredCount,
  expiredNet,
}: Pick<OpenOffers, 'expiredCount' | 'expiredNet'>): string {
  return expiredCount === 0
    ? 'keine abgelaufen'
    : `${formatCount(expiredCount)} abgelaufen: ${formatAmount(expiredNet)}`
}

/**
 * The months as the chart draws them: accepted, and declined on top. The last one is the running
 * month and not over yet.
 *
 * @param months the twelve months, oldest first
 * @returns one period per month
 */
export function outcomePeriods(months: readonly OfferOutcomeMonth[]): ChartPeriod[] {
  return months.map(({ month, accepted, declined }, index) => ({
    key: month,
    name: monthLabel(month),
    short: monthLabel(month).slice(0, 3),
    values: [accepted, declined],
    incomplete: index === months.length - 1,
  }))
}
