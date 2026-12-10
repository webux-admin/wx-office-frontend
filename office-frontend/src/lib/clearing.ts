import { api } from './api'
import { queryStringOf } from './banking'
import { formatAmount, formatDate } from './format'
import { CHARGE_SOURCE_ELEMENTS } from './matching'
import type {
  AssignedPayment,
  AssignmentBody,
  ChargeProof,
  Confidence,
  DunningConflict,
  MatchRunProposal,
  MatchRunResult,
  WorklistCount,
  WorklistRow,
} from './types'

/**
 * The clearing basket: where its screen lives, what rights it runs on, and the calls behind it.
 *
 * <p>Its own building block beside `banking.ts` and `matching.ts`: the statements are one
 * thing, what the cascade proposes is another, and what somebody does about it is a third
 * (ADR-0043).
 */

/** Path of the clearing basket within the application. */
export const CLEARING_PATH = '/zahlungen/klaerung'

/**
 * The rights this screen runs on.
 *
 * <p>The collective action carries one of its own: a run moves many amounts at once, and
 * unlike a single assignment nobody looks at every figure. The same reading the write-off run
 * and the dunning run already follow (backend ADR-0109).
 *
 * <p>Settling with bank charges writes a write-off beside the payment, so it wants the
 * write-off right as well — and no right of its own (backend ADR-0199).
 */
export const CLEARING_RIGHTS = {
  read: 'BANK_STATEMENT_READ',
  assign: 'INVOICE_PAYMENT_RECORD',
  run: 'BANKING_MATCH_RUN',
  writeOff: 'INVOICE_WRITE_OFF',
} as const

/**
 * How old the oldest unassigned payment has to be before the dunning work list warns.
 *
 * <p>Five days: shorter than any dunning period, long enough that yesterday's import raises
 * nothing. Held against `ClearingManagement.DUNNING_WARNING_DAYS`.
 */
export const DUNNING_WARNING_DAYS = 5

/** What each outcome of a collective run is called on screen. */
export const OUTCOME_NAMES: Record<string, string> = {
  POSTED: 'Gebucht',
  SKIPPED: 'Übersprungen',
  FAILED: 'Fehlgeschlagen',
}

/**
 * Whether the dunning work list should warn about unassigned money.
 *
 * <p>Warning, never blocking — the same line the dunning work list itself follows: it is a
 * query, and issuing a reminder is a deliberate release (ADR-0096).
 *
 * @param count what the basket holds
 * @param today the day to measure against
 * @returns true where money has been lying unassigned longer than the limit
 */
export function shouldWarnDunning(
  count: WorklistCount | undefined,
  today: Date = new Date(),
): boolean {
  if (count === undefined || count.open === 0 || count.oldestValueDate === undefined) {
    return false
  }
  // Whole days, no time of day — the same comparison the server makes. With the clock in it,
  // a warning would appear or not depending on the hour somebody opened the screen.
  const oldest = Date.parse(count.oldestValueDate.slice(0, 10))
  const limit = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return oldest + DUNNING_WARNING_DAYS * 86_400_000 < limit
}

/**
 * What the batch credits without items say, in one sentence (backend ADR-0200).
 *
 * <p>Two readings of the same fact. On an account whose bank resolves externally a batch waits
 * for its camt.054 — read it in and the sentence goes. Anywhere else a batch without items
 * should not exist, and the setting at the bank wants checking.
 *
 * @param count what the basket holds
 * @returns the sentence with count and sum, `undefined` where nothing waits
 */
export function awaitingDetailSentence(count: WorklistCount | undefined): string | undefined {
  if (count === undefined || !(count.awaitingDetail > 0)) return undefined
  const total = count.awaitingDetail
  const unexpected = count.awaitingDetailUnexpected
  const expected = total - unexpected
  const amount =
    `${formatAmount(count.awaitingDetailAmount)} ${count.awaitingDetailCurrencyCode ?? ''}`.trim()
  const batches = total === 1
    ? `1 Sammelbuchung über ${amount}`
    : `${total} Sammelbuchungen über zusammen ${amount}`
  if (unexpected === 0) {
    return `${batches} ${total === 1 ? 'wartet' : 'warten'} auf camt.054.`
  }
  if (expected === 0) {
    return `${batches} ohne Einzelposten — Detailauflösung bei der Bank prüfen.`
  }
  return `${batches} haben keine Einzelposten: ${expected} ${expected === 1 ? 'wartet' : 'warten'}`
    + ` auf camt.054, bei ${unexpected} ist die Detailauflösung bei der Bank zu prüfen.`
}

/**
 * The warning above the dunning work list, or nothing (ADR-0043, backend ADR-0200).
 *
 * <p>Unassigned payments are named once the oldest is older than the limit. A batch credit
 * waiting for its items is named at once: no assignment reaches the payments inside it until
 * the camt.054 is read, and that is a minute's work, not a day's.
 *
 * @param count what the basket holds
 * @param today the day to measure against
 * @returns the warning, `undefined` where there is nothing to warn about
 */
export function dunningNotice(
  count: WorklistCount | undefined,
  today: Date = new Date(),
): string | undefined {
  const parts: string[] = []
  if (count !== undefined && shouldWarnDunning(count, today)) {
    parts.push(
      `Es liegen ${count.open} nicht zugeordnete Zahlungseingänge über zusammen `
      + `${formatAmount(count.unassignedAmount)} ${count.currencyCode ?? ''}, `
      + `der älteste vom ${formatDate(count.oldestValueDate)}.`,
    )
  }
  const waiting = awaitingDetailSentence(count)
  if (waiting !== undefined) parts.push(waiting)
  if (parts.length === 0) return undefined
  parts.push('Darunter kann Geld eines Kunden sein, den diese Liste mahnen will.')
  return parts.join(' ')
}

/**
 * What is left of a payment once the set lines are taken off it.
 *
 * <p>Computed in the browser for the running display; the server works it out again when the
 * assignment is sent. Two numbers that could disagree must not both reach a line that is
 * afterwards immutable.
 *
 * @param amount what arrived
 * @param lines  what has been set against it
 * @returns what is left, negative where more was set than arrived
 */
export function remainderOf(amount: number, lines: { amount: number }[]): number {
  const set = lines.reduce(
    (sum, line) => sum + (Number.isFinite(line.amount) ? line.amount : 0),
    0,
  )
  const rest = Math.round((amount - set) * 100) / 100
  // Negative zero is still zero, and it reads as «-0.00» in every formatter.
  return rest === 0 ? 0 : rest
}

/**
 * Whether an assignment may be booked.
 *
 * <p><b>The single most important rule of this screen, taken from Xero:</b> the button frees
 * only when the difference is nil or somebody deliberately chose what happens to the rest.
 * «Erst gleich, dann buchbar» — not «buchen und der Rest wird schon irgendwie» (ADR-0043).
 *
 * @param remainder      what is left
 * @param restHandled    whether somebody chose a treatment for the rest
 * @returns whether the button is free
 */
export function mayBook(remainder: number, restHandled: boolean): boolean {
  return Math.abs(remainder) < 0.005 || restHandled
}

/**
 * Whether the basket offers to settle a movement together with its bank charges.
 *
 * <p><b>Only with proof.</b> The server sends `chargeProof` only where the camt statement proves
 * the charges and they are exactly what the invoice leaves open; without it the difference is an
 * underpayment and stays open (backend ADR-0199). Only where the cascade had one answer, as the
 * prefill has it, and only with both rights: the step writes a payment and a write-off.
 *
 * @param row         the movement
 * @param mayAssign   whether the user records payments
 * @param mayWriteOff whether the user writes receivables off
 * @returns whether the button is shown
 */
export function offersChargesSettlement(
  row: WorklistRow,
  mayAssign: boolean,
  mayWriteOff: boolean,
): boolean {
  return (
    mayAssign &&
    mayWriteOff &&
    row.state === 'NEW' &&
    row.chargeProof !== undefined &&
    row.bestDocumentId !== undefined &&
    row.proposalCount === 1
  )
}

/**
 * @param proof        the proven charges
 * @param currencyCode the currency of the movement
 * @returns the label of the button: «Ausgleich mit Bankspesen CHF 5.00»
 */
export function chargesSettlementLabel(proof: ChargeProof, currencyCode: string): string {
  return `Ausgleich mit Bankspesen ${currencyCode} ${formatAmount(proof.amount)}`
}

/**
 * What the statement proves about the charges, in one sentence that names the camt element —
 * so whoever settles can find it in the file.
 *
 * @param proof        the proven charges
 * @param currencyCode the currency of the movement
 * @returns the sentence
 */
export function chargeProofSentence(proof: ChargeProof, currencyCode: string): string {
  const amount = `${currencyCode} ${formatAmount(proof.amount)}`
  const element = CHARGE_SOURCE_ELEMENTS[proof.source]
  return proof.source === 'CHRGS'
    ? `Der Bankauszug weist ${amount} Bankspesen aus, im Betrag enthalten (${element}).`
    : `Der Auftrag lautete auf ${amount} mehr, als gutgeschrieben wurde (${element}): ` +
        'so viel haben die Banken behalten.'
}

/**
 * @param tenantId the tenant
 * @returns cache key of the basket
 */
export function worklistKey(tenantId: number, query?: string): readonly unknown[] {
  return query === undefined ? ['banking-worklist', tenantId] : ['banking-worklist', tenantId, query]
}

/**
 * @param tenantId the tenant
 * @returns cache key of the figures behind the badge
 */
export function worklistCountKey(tenantId: number): readonly unknown[] {
  return ['banking-worklist-count', tenantId]
}

/**
 * @param tenantId      the tenant
 * @param transactionId the movement
 * @returns cache key of what a withdrawal would touch in the dunning
 */
export function conflictsKey(tenantId: number, transactionId: number): readonly unknown[] {
  return ['banking-dunning-conflicts', tenantId, transactionId]
}

/** What the basket can be narrowed by. */
export type WorklistQuery = {
  importId?: number
  state?: string
  confidence?: Confidence
  toCheck?: boolean
  minAmount?: number
  page?: number
  size?: number
}

/**
 * @param tenantId the tenant
 * @param query    what to keep
 * @returns the basket, largest amount first
 */
export function fetchWorklist(
  tenantId: number,
  query: WorklistQuery = {},
): Promise<WorklistRow[]> {
  return api.get<WorklistRow[]>(
    `/api/tenants/${tenantId}/banking/worklist${queryStringOf(query)}`,
  )
}

/**
 * @param tenantId the tenant
 * @returns how much is still open
 */
export function fetchWorklistCount(tenantId: number): Promise<WorklistCount> {
  return api.get<WorklistCount>(`/api/tenants/${tenantId}/banking/worklist/count`)
}

/** Assigns one bank movement to one or several invoices. */
export function assignTransaction(
  tenantId: number,
  transactionId: number,
  body: AssignmentBody,
): Promise<AssignedPayment[]> {
  return api.post<AssignedPayment[]>(
    `/api/tenants/${tenantId}/banking/transactions/${transactionId}/assignment`,
    body,
  )
}

/**
 * Assigns one bank movement to its invoice and writes off the bank charges the statement
 * proves, in one transaction: both lines or neither.
 *
 * <p>The server checks the proof again under the lock of the movement and answers 409 where it
 * no longer explains what the invoice leaves open (backend ADR-0199).
 *
 * @returns the two settlement lines: the payment, then the charges
 */
export function assignWithCharges(
  tenantId: number,
  transactionId: number,
  documentId: number,
): Promise<AssignedPayment[]> {
  return api.post<AssignedPayment[]>(
    `/api/tenants/${tenantId}/banking/transactions/${transactionId}/assignment-with-charges`,
    { documentId },
  )
}

/**
 * Takes an assignment back.
 *
 * <p>A counter entry, never a deletion — in the journal a correction always stands as a pair.
 */
export function withdrawAssignment(
  tenantId: number,
  transactionId: number,
  reason: string,
): Promise<AssignedPayment[]> {
  return api.post<AssignedPayment[]>(
    `/api/tenants/${tenantId}/banking/transactions/${transactionId}/assignment/withdraw`,
    { reason },
  )
}

/** What the ledger wrote for a movement: the id a screen navigates by and the journal number. */
export type AccountBooking = {
  entryId: number
  entryNumber: string
}

/** What the dialog sends to book a movement onto an account of the chart. */
export type AccountBookingBody = {
  /** The account of the chart, as a number. The bank side is resolved over the IBAN. */
  accountNumber: string
  /**
   * The tax code out of the catalogue of this tenant, left out where nothing is owed.
   *
   * <p>A code and not a rate: `VSM81` and `VSI81` are the same 8.1 % on two different accounts
   * and two different ESTV digits, and that choice belongs to the person (backend ADR-0128).
   */
  taxCode?: string
  /** The day the entry sits on; left out means the day the bank booked it. */
  bookingDate?: string
  /** The Buchungstext; left out means the remittance information of the movement. */
  description?: string
}

/**
 * Books a movement straight onto an account of the chart.
 *
 * <p>The third way out of the basket, for money that moved without an invoice of this house
 * behind it: rent, a bank charge, a tax payment. No settlement line is written and no open item
 * moves.
 */
export function bookTransactionToAccount(
  tenantId: number,
  transactionId: number,
  body: AccountBookingBody,
): Promise<AccountBooking> {
  return api.post<AccountBooking>(
    `/api/tenants/${tenantId}/banking/transactions/${transactionId}/account-booking`,
    body,
  )
}

/**
 * Takes an account booking back.
 *
 * <p>A counter entry, never a deletion. The movement goes back to «neu» and reappears in the
 * basket — undecided, which is exactly what it was.
 */
export function withdrawAccountBooking(
  tenantId: number,
  transactionId: number,
  reason: string,
): Promise<AccountBooking> {
  return api.post<AccountBooking>(
    `/api/tenants/${tenantId}/banking/transactions/${transactionId}/account-booking/withdraw`,
    { reason },
  )
}

/**
 * @param tenantId      the tenant
 * @param transactionId the movement
 * @returns what a withdrawal would touch in the dunning
 */
export function fetchDunningConflicts(
  tenantId: number,
  transactionId: number,
): Promise<DunningConflict[]> {
  return api.get<DunningConflict[]>(
    `/api/tenants/${tenantId}/banking/transactions/${transactionId}/dunning-conflicts`,
  )
}

/** Sets or clears «clarify later». */
export function markToCheck(
  tenantId: number,
  transactionId: number,
  toCheck: boolean,
  note?: string,
): Promise<void> {
  return api.put<void>(
    `/api/tenants/${tenantId}/banking/transactions/${transactionId}/to-check`,
    { toCheck, note },
  )
}

/**
 * What a collective run would book. Writes nothing.
 */
export function fetchMatchRunProposal(
  tenantId: number,
  importId: number,
  minConfidence: Confidence = 'HOCH',
): Promise<MatchRunProposal> {
  return api.get<MatchRunProposal>(
    `/api/tenants/${tenantId}/banking/match-runs/proposal?importId=${importId}` +
      `&minConfidence=${minConfidence}`,
  )
}

/**
 * Books what is safe, one transaction per movement.
 *
 * <p>The ids narrow, they do not decide: the run recomputes the proposal, because minutes can
 * pass between the screen and the click.
 */
export function runMatch(
  tenantId: number,
  importId: number,
  minConfidence: Confidence,
  transactionIds?: number[],
): Promise<MatchRunResult> {
  return api.post<MatchRunResult>(`/api/tenants/${tenantId}/banking/match-runs`, {
    importId,
    minConfidence,
    transactionIds,
  })
}
