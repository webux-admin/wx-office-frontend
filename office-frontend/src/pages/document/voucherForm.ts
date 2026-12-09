import { parseDecimal } from '../../lib/format'
import type { SalesDocument, VouchersRequest } from '../../lib/types'

/** Longest voucher number the backend keeps. */
export const MAX_VOUCHER_NUMBER_LENGTH = 40

/** One Wertgutschein while it is being typed: both fields as text. */
export type VoucherRow = {
  voucherNumber: string
  amount: string
}

/** The row «Gutschein hinzufügen» adds. */
export const EMPTY_VOUCHER_ROW: VoucherRow = { voucherNumber: '', amount: '' }

/**
 * Fills the panel from a stored invoice, in the order the vouchers were entered.
 *
 * @param document the invoice as the API returned it
 * @returns one row per voucher, the amount with two decimals as the paper prints it
 */
export function toVoucherRows(document: SalesDocument): VoucherRow[] {
  return (document.vouchers ?? []).map((voucher) => ({
    voucherNumber: voucher.voucherNumber,
    amount: voucher.amount.toFixed(2),
  }))
}

/**
 * Turns the rows into the body of `PUT …/vouchers`.
 *
 * <p>A row nobody typed into is left out rather than refused. An empty list takes every voucher
 * off, which is what removing the last row means — the endpoint replaces the whole list.
 *
 * @param rows the rows, after {@link voucherComplaint} let them through
 * @returns the vouchers as the API wants them, numbers without surrounding blanks
 */
export function toVouchersPayload(rows: VoucherRow[]): VouchersRequest {
  return {
    vouchers: rows
      .filter((row) => !isBlank(row))
      .map((row) => ({
        voucherNumber: row.voucherNumber.trim(),
        // A row the complaint let through always has an amount.
        amount: parseDecimal(row.amount) ?? 0,
      })),
  }
}

/**
 * Checks each row for what the backend would otherwise answer with, so a slip shows at once.
 *
 * <p>Whether the vouchers together pay more than the total is not asked here. The backend knows
 * the total and asks it again when the invoice is issued, because the positions may change in
 * between (backend ADR-0190); a second copy of that sum in the browser could only drift.
 *
 * @param rows the rows as typed
 * @returns the first German complaint, or `null` when the rows may be sent
 */
export function voucherComplaint(rows: VoucherRow[]): string | null {
  for (const row of rows) {
    if (isBlank(row)) continue
    const voucherNumber = row.voucherNumber.trim()
    if (voucherNumber === '') return 'Ein Gutschein braucht seine Nummer.'
    if (voucherNumber.length > MAX_VOUCHER_NUMBER_LENGTH) {
      return `Die Gutscheinnummer darf höchstens ${MAX_VOUCHER_NUMBER_LENGTH} Zeichen lang sein.`
    }
    const amount = parseDecimal(row.amount)
    if (amount === null) return `Der Betrag des Gutscheins ${voucherNumber} ist keine Zahl.`
    if (amount <= 0) return 'Ein Gutschein bezahlt einen Betrag über 0.00.'
    if (decimalsOf(row.amount) > 2) return 'Ein Gutschein hat höchstens zwei Nachkommastellen.'
  }
  return null
}

/**
 * What the panel is keyed by, so it is filled anew when what is stored changes underneath it —
 * after its own save, or after another tab rewrote the draft.
 *
 * @param document the invoice as the API returned it
 * @returns the stored vouchers in one string
 */
export function vouchersKey(document: SalesDocument): string {
  return (document.vouchers ?? [])
    .map((voucher) => `${voucher.voucherNumber}=${voucher.amount}`)
    .join('|')
}

/** Whether nobody typed into a row: such a row is left out, not refused. */
function isBlank(row: VoucherRow): boolean {
  return row.voucherNumber.trim() === '' && row.amount.trim() === ''
}

/**
 * How many decimals a typed amount carries, trailing zeros not counted: «50.000» is fifty francs,
 * as the backend reads it.
 */
function decimalsOf(input: string): number {
  const fraction = input.trim().replace(/[’']/g, '').split(/[.,]/)[1] ?? ''
  return fraction.replace(/0+$/, '').length
}
