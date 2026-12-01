import type { MonthlyInvoiceDetail } from './types'

/** The two details a monthly invoice can be printed in, in the order a choice offers them. */
export const MONTHLY_INVOICE_DETAILS: readonly MonthlyInvoiceDetail[] = ['DETAILED', 'SUMMARY']

/**
 * How a detail of monthly invoices is named on screen.
 *
 * @param detail the detail as the backend sends it
 * @returns `detailliert` or `zusammengefasst`
 */
export function monthlyInvoiceDetailLabel(detail: MonthlyInvoiceDetail): string {
  return detail === 'SUMMARY' ? 'zusammengefasst' : 'detailliert'
}

/**
 * Reads the value of a choice back as a detail.
 *
 * @param value what the `select` holds
 * @returns the detail it names, `undefined` for the empty choice and anything else
 */
export function toMonthlyInvoiceDetail(value: string): MonthlyInvoiceDetail | undefined {
  return MONTHLY_INVOICE_DETAILS.find((detail) => detail === value)
}
