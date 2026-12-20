import { formatAmount, formatCount } from '../../lib/format'
import type { AgeBucket, OpenItemBucket, OpenItemsInCurrency } from '../../lib/types'
import { barShare } from './revenue'

/** How the widget of the open items words and arranges what the server worked out. */

/** What each bucket is called, short enough to stand beside its bar. */
export const AGE_BUCKET_LABELS: Record<AgeBucket, string> = {
  NOT_DUE: 'Nicht fällig',
  DAYS_1_TO_30: '1–30 Tage',
  DAYS_31_TO_60: '31–60 Tage',
  DAYS_61_TO_90: '61–90 Tage',
  OVER_90_DAYS: 'Über 90 Tage',
}

/** One bucket as it is drawn. */
export type AgeBar = OpenItemBucket & {
  label: string
  /** How long its bar is beside the longest one of its currency, from 0 to 1. */
  share: number
}

/**
 * @param buckets the buckets of one currency, from not due to the oldest
 * @returns them in the same order, measured against the largest
 */
export function ageBars(buckets: readonly OpenItemBucket[]): AgeBar[] {
  const largest = Math.max(0, ...buckets.map(({ amount }) => amount))
  return buckets.map((bucket) => ({
    ...bucket,
    label: AGE_BUCKET_LABELS[bucket.bucket],
    share: barShare(bucket.amount, largest),
  }))
}

/**
 * @param count how many invoices are open
 * @returns «12 offene Rechnungen»
 */
export function openInvoicesText(count: number): string {
  return count === 1 ? '1 offene Rechnung' : `${formatCount(count)} offene Rechnungen`
}

/** What of the open amount is overdue, as far as the texts need it. */
type Overdue = Pick<OpenItemsInCurrency, 'overdueCount' | 'overdueTotal'>

const NOTHING_OVERDUE = 'nichts überfällig'

/**
 * @param currency what is open in one currency
 * @returns «4 überfällig: 23'456.00», or that nothing is
 */
export function overdueText({ overdueCount, overdueTotal }: Overdue): string {
  return overdueCount === 0
    ? NOTHING_OVERDUE
    : `${formatCount(overdueCount)} überfällig: ${formatAmount(overdueTotal)}`
}

/**
 * The same without the count, for currencies one under the other: it has to stand on one line with
 * the open amount, also where both go into the millions.
 *
 * @param currency what is open in one currency
 * @returns «23'456.00 überfällig», or that nothing is
 */
export function overdueAmountText({ overdueCount, overdueTotal }: Overdue): string {
  return overdueCount === 0 ? NOTHING_OVERDUE : `${formatAmount(overdueTotal)} überfällig`
}
