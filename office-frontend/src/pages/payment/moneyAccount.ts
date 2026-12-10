import { isCompleteIsoDate } from '../../lib/format'
import type { AccountingSettings } from '../../lib/types'

/**
 * When money that comes in or goes out has to name its money account, as far as a mask can see.
 *
 * <p><b>The backend decides; this only says it early.</b> A receipt, a prepayment and a refund
 * book over 2030 «Erhaltene Anzahlungen» where the books keep their day and the money is in the
 * currency of the books — and there the account is required, or the server answers 400 at the
 * field `ledgerAccount` (backend ADR-0194, `ReceiptPosting.needsAccount`). A mask that knows the
 * books says so before anybody presses «Speichern»; one that does not — no right to read them —
 * leaves the answer to the server.
 */

/**
 * What a mask knows about the books: the confirmed changeover day, their currency, and why they
 * cannot be kept here, where they cannot.
 */
export type BooksKept = Pick<AccountingSettings, 'ledgerCurrency' | 'postingStartsOn' | 'blocker'>

/** An account number as the backend takes it: digits and dots, a digit first, at most 20. */
export const ACCOUNT_NUMBER_PATTERN = /^[0-9][0-9.]{0,19}$/

/** What a typed account number that cannot be one is told. */
export const NOT_AN_ACCOUNT_NUMBER =
  'Eine Kontonummer besteht aus Ziffern und Punkten und beginnt mit einer Ziffer.'

/**
 * Whether money of this day and currency books, and so has to name its money account.
 *
 * @param day      the value date or the booking date, `yyyy-MM-dd`
 * @param currency what the money is in, as typed
 * @param books    the books as the settings answer them; absent where they are unknown — the
 *                 module is off, the session may not read them, or the answer is on its way
 * @returns true from the changeover day on, in the currency of the books, unless the books are
 *   barred — then nothing books
 */
export function moneyAccountRequired(
  day: string,
  currency: string,
  books: BooksKept | undefined,
): boolean {
  if (!books?.postingStartsOn || !books.ledgerCurrency || books.blocker) return false
  if (!isCompleteIsoDate(day)) return false
  return day >= books.postingStartsOn && currency.trim().toUpperCase() === books.ledgerCurrency
}

/**
 * Whether a refund of this day and currency books, and so has to name the account the money
 * left from.
 *
 * <p><b>One condition more than a receipt: 2030 has an account.</b> A receipt keeps its money
 * account for the catch-up run, which books it once 2030 is assigned; a refund keeps none — the
 * catch-up run books receipts, not their uses —, so where 2030 has no account, as in the chart
 * `OR_MINIMAL`, there is nothing to name it for (backend `CustomerCreditManagement`).
 *
 * @param day              the booking date of the refund, `yyyy-MM-dd`
 * @param currency         what the credit is in
 * @param books            the books, as for {@link moneyAccountRequired}
 * @param advancesAssigned whether 2030 «Erhaltene Anzahlungen» has an account; absent where unknown
 * @returns true only where all of it is known and the refund books
 */
export function refundAccountRequired(
  day: string,
  currency: string,
  books: BooksKept | undefined,
  advancesAssigned: boolean | undefined,
): boolean {
  return advancesAssigned === true && moneyAccountRequired(day, currency, books)
}

/**
 * What is wrong with the money account as typed, if anything.
 *
 * @param account  the account number, as typed or chosen
 * @param required whether this money books, from {@link moneyAccountRequired}
 * @param missing  the sentence for a required account left empty — it names what is booked
 * @returns the German complaint, or `null` when the account may be sent as it stands
 */
export function moneyAccountComplaint(
  account: string,
  required: boolean,
  missing: string,
): string | null {
  const typed = account.trim()
  if (typed === '') return required ? missing : null
  return ACCOUNT_NUMBER_PATTERN.test(typed) ? null : NOT_AN_ACCOUNT_NUMBER
}
