import { api } from './api'
import type { OpenItem, Payment, PaymentKind, PaymentReceipt } from './types'

/**
 * The calls behind the open item of a Rechnung: what was settled, and what is left.
 *
 * <p>There is no update and no delete, and that is not an omission. A settlement line is
 * append only; a wrong one is taken back with {@link reversePayment}, which books the
 * opposite amount and leaves both lines readable. The backend refuses the other way round
 * anyway, in the database (backend ADR-0091).
 */

/** What each kind of settlement is called on screen. */
export const PAYMENT_KINDS: Record<PaymentKind, string> = {
  PAYMENT: 'Zahlung',
  CREDIT: 'Gutschrift',
  DISCOUNT: 'Skonto',
  WRITE_OFF: 'Debitorenverlust',
  ROUNDING: 'Rundung',
  BANK_CHARGE: 'Bankspesen',
  EXCHANGE_DIFFERENCE: 'Kursdifferenz',
  OVERPAYMENT_KEPT: 'Überzahlung einbehalten',
  ADVANCE_APPLIED: 'Vorauszahlung verrechnet',
  VOUCHER: 'Gutschein',
}

/**
 * The kinds in the order the picker offers them: the everyday one first, the one that gives
 * money up last.
 *
 * <p>`VOUCHER` follows the payment: a Wertgutschein pays like money and is a payment for the
 * customer, only that it books against the account of the vouchers issued and pays no more than
 * is open (backend ADR-0190). {@link offeredPaymentKinds} leaves it out on an invoice in another
 * currency than the books.
 *
 * <p>`BANK_CHARGE` and `EXCHANGE_DIFFERENCE` are here since a payment may be converted: the
 * rest a conversion leaves has to be closable, and neither of the two reduces the agreed
 * consideration (MWSTV Art. 45 and Art. 46, backend ADR-0106).
 *
 * <p><b>`CREDIT` is not here either.</b> A Gutschrift is a document of its own, with a number, a
 * reference to the invoice and its VAT at the rate of the invoice, written with «Gutschrift
 * erstellen» on the invoice. The backend refuses the bare settlement line (backend ADR-0155).
 *
 * <p><b>`ADVANCE_APPLIED` is deliberately not here.</b> It comes into being only through the
 * credit screen, where a customer credit is set against an invoice — never by somebody
 * choosing it in the payment dialog. Offering it would let a settlement claim a prepayment
 * that does not exist (backend ADR-0104).
 */
export const PAYMENT_KIND_ORDER: PaymentKind[] = [
  'PAYMENT',
  'VOUCHER',
  'DISCOUNT',
  'ROUNDING',
  'BANK_CHARGE',
  'EXCHANGE_DIFFERENCE',
  'WRITE_OFF',
]

/**
 * The kinds that reduce the agreed consideration rather than settling it.
 *
 * <p>They carry a VAT consequence under MWSTG Art. 41. Recorded as a plain settlement it is
 * not held anywhere — that is what the write-off does instead, with reason, period and the
 * consequence per rate. The dialog says so where such a kind is chosen, so nobody takes the
 * closed open item for a finished tax matter (backend ADR-0101).
 *
 * <p>`ROUNDING` counts among them, deliberately conservative: Swiss law knows no statutory
 * threshold in francs, and a later exemption removes rows while a correction caught up
 * afterwards has to invent them.
 */
export const REDUCES_CONSIDERATION: PaymentKind[] = [
  'CREDIT',
  'DISCOUNT',
  'WRITE_OFF',
  'ROUNDING',
  'OVERPAYMENT_KEPT',
]

/**
 * The kinds the picker offers on one invoice.
 *
 * <p>A Wertgutschein is money the customer paid in francs, so it pays only an invoice in the
 * bookkeeping currency; elsewhere the backend refuses it, and the picker does not offer it.
 *
 * @param takesVouchers whether the invoice is in the bookkeeping currency
 * @returns the kinds in the order of {@link PAYMENT_KIND_ORDER}
 */
export function offeredPaymentKinds(takesVouchers: boolean): PaymentKind[] {
  return takesVouchers ? PAYMENT_KIND_ORDER : PAYMENT_KIND_ORDER.filter((kind) => kind !== 'VOUCHER')
}

/**
 * What a settlement line is called in the list: its kind, and for a Wertgutschein its number
 * with it — «Gutschein 2026-0042», on the counter line too.
 *
 * @param payment the settlement line
 * @returns the name to show
 */
export function paymentLabel(payment: Payment): string {
  const kind = PAYMENT_KINDS[payment.kind]
  return payment.voucherNumber === undefined ? kind : `${kind} ${payment.voucherNumber}`
}

/** What one settlement to record looks like on the wire. */
export type RecordPaymentBody = {
  kind: PaymentKind
  /** What arrived, in the currency below — not what the invoice settles. */
  amount: number
  currency: string
  valueDate: string
  /**
   * Converts the amount into the currency of the invoice.
   *
   * <p>Required where the two currencies differ, refused where they are the same. The
   * settled amount is worked out by the server: two figures sent together could contradict
   * each other, and the row is unchangeable once written (backend ADR-0106).
   */
  exchangeRate?: number
  /** How many units the rate refers to: 1 or 100. Left out counts as 1. */
  exchangeRateUnit?: number
  /** The day of the rate; required together with the rate. */
  exchangeRateDate?: string
  note?: string
  /**
   * The account of the chart the money landed on, as a number — the bank, the cash box.
   *
   * <p>Left out where the tenant keeps no books here, and then nothing is booked. It is not
   * guessed from the payment account printed on the invoice: that is the IBAN the customer was
   * told, not necessarily the one the money arrived on (backend ADR-0128).
   *
   * <p>Never with a voucher: it books on the account of the vouchers issued.
   */
  ledgerAccount?: string
  /**
   * The number of the Wertgutschein, required with `VOUCHER` and refused with any other kind
   * (backend ADR-0190).
   */
  voucherNumber?: string
}

/**
 * The settlement history of one Rechnung, oldest value date first.
 *
 * @param tenantId   the tenant
 * @param documentId the Rechnung
 */
export function fetchPayments(tenantId: number, documentId: number): Promise<Payment[]> {
  return api.get<Payment[]>(`/api/tenants/${tenantId}/invoices/${documentId}/payments`)
}

/**
 * The three zones a payment that is too large falls into.
 *
 * <p>Worked out on the server, not here: the same rule has to hold when a statement import
 * asks it, and two implementations of one limit drift apart (backend ADR-0105).
 */
export type OverpaymentZone = 'ROUNDING' | 'KEEP_PROPOSED' | 'CREDIT_ONLY'

/**
 * What would happen if this amount were recorded.
 *
 * <p>It writes nothing. The mask <b>warns and does not block</b> — a customer who transfers
 * twenty rappen too much must not become an error dialog.
 */
export type OverpaymentAdvice = {
  zone: OverpaymentZone
  /** How much too much; zero or negative means it is not an overpayment. */
  difference: number
  currency: string
  openAmount: number
  /** Whether a keep of this size may be chosen at all. */
  keepAllowed: boolean
  /** Whether a keep of this size has to say why. */
  noteRequired: boolean
  /** Above this a keep needs a note — «aufgerundet» is then a claim. */
  keepLimit: number
  keepMaximum: number
}

/**
 * Asks what would happen if this amount were recorded on this Rechnung.
 *
 * @param tenantId   the tenant
 * @param documentId the Rechnung
 * @param amount     what would be recorded
 */
export function fetchOverpaymentAdvice(
  tenantId: number,
  documentId: number,
  amount: number,
): Promise<OverpaymentAdvice> {
  return api.get<OverpaymentAdvice>(
    `/api/tenants/${tenantId}/invoices/${documentId}/overpayment-advice?amount=${amount}`,
  )
}
/**
 * What one Rechnung still owes.
 *
 * <p>Answers 400 for a document that carries no receivable at all — a draft, a reversed
 * Rechnung, the counter document of a reversal. Callers ask only where the mask already knows
 * the Rechnung is issued.
 *
 * @param tenantId   the tenant
 * @param documentId the Rechnung
 */
export function fetchOpenItem(tenantId: number, documentId: number): Promise<OpenItem> {
  return api.get<OpenItem>(`/api/tenants/${tenantId}/invoices/${documentId}/open-item`)
}

/**
 * Records a settlement.
 *
 * @param tenantId   the tenant
 * @param documentId the Rechnung
 * @param body       what to record
 */
export function recordPayment(
  tenantId: number,
  documentId: number,
  body: RecordPaymentBody,
): Promise<Payment> {
  return api.post<Payment>(`/api/tenants/${tenantId}/invoices/${documentId}/payments`, body)
}

/**
 * Takes a settlement back by booking the opposite amount.
 *
 * @param tenantId   the tenant
 * @param documentId the Rechnung
 * @param paymentId  the line to take back
 * @param reason     why, may be left out
 */
export function reversePayment(
  tenantId: number,
  documentId: number,
  paymentId: number,
  reason?: string,
): Promise<Payment> {
  return api.post<Payment>(
    `/api/tenants/${tenantId}/invoices/${documentId}/payments/${paymentId}/reverse`,
    { reason: reason ?? null },
  )
}

/** What carrying a surplus on as a credit takes. */
export type CreditSurplusBody = {
  /** At most the surplus on the Rechnung, and no finer than a rappen. */
  amount: number
  /** Only where the payment was never booked and the server asked for it. */
  ledgerAccount?: string
}

/**
 * Carries what was paid too much on a Rechnung on as a credit of the customer.
 *
 * <p>The server takes the payment back, records it as a payment receipt of the same day and
 * assigns what the Rechnung is owed, in one transaction (backend ADR-0206).
 *
 * @param tenantId   the tenant
 * @param documentId the Rechnung
 * @param body       how much, and the money account where the server asked for it
 * @returns the receipts the credit now stands on
 */
export function creditSurplus(
  tenantId: number,
  documentId: number,
  body: CreditSurplusBody,
): Promise<PaymentReceipt[]> {
  return api.post<PaymentReceipt[]>(
    `/api/tenants/${tenantId}/invoices/${documentId}/surplus-credit`,
    body,
  )
}

/**
 * How an open amount should read: as a debt, as settled, or as a credit we owe back.
 *
 * <p>Three states and not two, because a negative open amount is a real answer. The backend
 * allows an overpayment on purpose — twenty rappen too much must not be an error dialog — and
 * a mask that showed it as «offen: -0.20» would read as a debt of minus twenty rappen.
 *
 * @param open what the backend worked out
 * @returns which of the three states it is
 */
export function openState(open: number | undefined): 'open' | 'settled' | 'credit' {
  if (open === undefined || open === null) return 'settled'
  if (open > 0) return 'open'
  if (open < 0) return 'credit'
  return 'settled'
}

/**
 * Whether a line still counts towards the open item.
 *
 * <p>A line that was taken back stays in the list — the history has to stay readable — but it
 * is struck through rather than silently dropped, and so is the counter line that did it.
 *
 * @param payment the line
 */
export function stillCounts(payment: Payment): boolean {
  return payment.reversedByPaymentId === undefined && payment.reversesPaymentId === undefined
}

/**
 * Whether a settlement line may be taken back on its own, in the register of the invoice.
 *
 * <p>Not a line a Gutschrift wrote: it goes back with the Storno of that Gutschrift, which also
 * takes its booking back. Reversing the line alone would raise the open item while the
 * Gutschrift stood (backend ADR-0155).
 *
 * @param payment the line
 */
export function isReversibleOnItsOwn(payment: Payment): boolean {
  return stillCounts(payment) && payment.creditNoteId === undefined
}

/** A surplus on an invoice, told apart by where it comes from. */
export type SurplusParts = {
  /** What standing Gutschriften gave back beyond what is owed: paid back, never kept. */
  fromCreditNotes: number
  /** What arrived beyond what was owed: an ordinary overpayment (backend ADR-0105). */
  overpaid: number
}

/**
 * Splits the surplus of an invoice into the part a Gutschrift made and the part paid too much.
 *
 * <p>A surplus out of a Gutschrift is no overpayment: keeping it would be additional
 * consideration that undoes the Gutschrift, and the customer credit on 2030 is not the way
 * back either, because no money arrived. It goes back as a negative payment on the invoice.
 * What is left beyond the Gutschriften is money that did arrive, and it keeps the ways of an
 * overpayment. The Gutschriften take their share first, at most what their lines still
 * settle: 1’010.00 paid on 1’000.00 and 100.00 credited are 100.00 from the Gutschrift and
 * 10.00 paid too much (backend ADR-0157).
 *
 * <p><b>What was paid back counts against the Gutschriften first.</b> The mask proposes a
 * negative payment only for the part out of a Gutschrift; an overpayment goes back over the
 * customer credit or is kept. 1’010.00 paid, 100.00 credited and 100.00 paid back leave
 * 10.00 paid too much — not 10.00 of a Gutschrift (backend ADR-0158).
 *
 * <p>Worked out from the lines the server sends, not guessed: each line a Gutschrift wrote
 * names it and carries its amount, and a payment back is a negative payment.
 *
 * @param surplus  what the invoice owes the customer, zero or more
 * @param payments the settlement lines of the invoice
 * @returns the two parts, in cents exact
 */
export function surplusParts(surplus: number, payments: readonly Payment[]): SurplusParts {
  const surplusCents = Math.max(0, Math.round(surplus * 100))
  const standing = payments.filter(stillCounts)
  const creditedCents = standing
    .filter((payment) => payment.creditNoteId !== undefined)
    .reduce((cents, payment) => cents + Math.round(payment.amount * 100), 0)
  const paidBackCents = standing
    .filter((payment) => payment.kind === 'PAYMENT' && payment.amount < 0)
    .reduce((cents, payment) => cents - Math.round(payment.amount * 100), 0)
  const fromCreditNotes = Math.min(surplusCents, Math.max(0, creditedCents - paidBackCents))
  return { fromCreditNotes: fromCreditNotes / 100, overpaid: (surplusCents - fromCreditNotes) / 100 }
}

/**
 * Whether a Gutschrift lowered a Rechnung that was already paid, and nothing was paid back since.
 *
 * <p>As long as that is so the server carries no surplus on as a credit: the correction of the
 * collected consideration belongs into the period in which the money goes back (backend ADR-0206).
 * A Gutschrift that came before the money only lowered what was still owed and is no obstacle. The
 * ids tell the order the lines were written in; the value date of a payment says when the money
 * arrived, not when somebody recorded it.
 *
 * @param payments the settlement lines of the invoice
 */
export function creditedAfterTheMoney(payments: readonly Payment[]): boolean {
  const lastOf = (lines: Payment[]) => Math.max(0, ...lines.map(({ id }) => id))
  const credited = payments.filter((line) => stillCounts(line) && line.creditNoteId !== undefined)
  const money = payments.filter(({ kind }) => kind === 'PAYMENT' || kind === 'ADVANCE_APPLIED')
  return lastOf(credited) > lastOf(money)
}
