import {
  formatAmount,
  formatDate,
  isCompleteIsoDate,
  parseDecimal,
  toIsoDate,
} from '../../lib/format'
import type {
  CreditNoticeBody,
  CreditUseBody,
  RecordAdvanceBody,
} from '../../lib/customerCredit'
import type { CreditNoticeKind, CreditUseReason, CustomerCredit } from '../../lib/types'
import { moneyAccountComplaint } from './moneyAccount'

/**
 * The customer credit dialogs as pieces of state, with the checks they can make themselves.
 *
 * <p>Nothing here decides what the backend decides. Whether a credit still carries the amount,
 * whether an invoice owes anything and what the tax consequence is are its answers — this file
 * only catches what somebody can see at a glance, so the screen says it in German instead of
 * echoing a sentence from the server.
 */

/** What the prepayment dialog edits. */
export type AdvanceForm = {
  /** As typed, so a half entered amount stays on screen. */
  amount: string
  currency: string
  /** The day the money was valued, `yyyy-MM-dd`. */
  valueDate: string
  payerName: string
  payerReference: string
  /**
   * The account of the chart the money landed on. Required where the prepayment books; empty
   * only where nothing is booked anyway (backend ADR-0194).
   */
  ledgerAccount: string
  note: string
}

/** What the refund and release dialogs edit. */
export type CreditUseForm = {
  reason: CreditUseReason
  /** As typed. */
  amount: string
  /** The day it was decided, `yyyy-MM-dd`. */
  bookingDate: string
  refundIban: string
  /** The account of the chart the money left from; only a refund uses it, and needs it where it books. */
  ledgerAccount: string
  note: string
}

/** Longest note the backend column holds. */
export const MAX_NOTE_LENGTH = 500

/** Longest IBAN there is, in its printed form. */
export const MAX_IBAN_LENGTH = 34

/** What a prepayment that books is told when it names no money account (backend ADR-0194). */
export const ADVANCE_WITHOUT_ACCOUNT =
  'Das Geldkonto fehlt: ab dem Stichtag wird die Vorauszahlung gebucht — Geldkonto an «Erhaltene Anzahlungen».'

/** What a refund that books is told when it names no money account (backend ADR-0194). */
export const REFUND_WITHOUT_ACCOUNT =
  'Das Geldkonto fehlt: ab dem Stichtag wird die Rückzahlung gebucht — «Erhaltene Anzahlungen» an Geldkonto.'

/**
 * What a prepayment starts as: nothing typed, valued today.
 *
 * @param currency the currency to offer
 * @param today    the day the money was valued, as `yyyy-MM-dd`
 */
export function emptyAdvance(currency = 'CHF', today = toIsoDate()): AdvanceForm {
  return {
    amount: '',
    currency,
    valueDate: today,
    payerName: '',
    payerReference: '',
    ledgerAccount: '',
    note: '',
  }
}

/**
 * What a refund or release starts as: the whole remainder, booked today.
 *
 * <p>Pre-filled with what is left, because that is what happens in almost every case, and a
 * wrong pre-fill is corrected in one keystroke while an empty field is typed out every time.
 *
 * @param reason    the reason to start on
 * @param remaining what is still owed on the credit
 * @param today     the day to book on, as `yyyy-MM-dd`
 */
export function proposedUse(reason: CreditUseReason, remaining: number | undefined,
                            today = toIsoDate()): CreditUseForm {
  return {
    reason,
    amount: remaining !== undefined && remaining > 0 ? remaining.toFixed(2) : '',
    bookingDate: today,
    refundIban: '',
    ledgerAccount: '',
    note: '',
  }
}

/**
 * Checks what can be checked before a prepayment is sent.
 *
 * @param form            what is typed
 * @param hasPartner      whether a customer was chosen
 * @param today           the day the mask runs on, as `yyyy-MM-dd`
 * @param accountRequired whether this prepayment books, from `moneyAccountRequired`
 * @returns the German complaint, or `null` when nothing is obviously wrong
 */
export function advanceComplaint(form: AdvanceForm, hasPartner: boolean,
                                 today = toIsoDate(), accountRequired = false): string | null {
  if (!hasPartner) {
    // A prepayment is money the tenant owes somebody. A debt without a creditor is not a
    // fact anybody can act on (backend ADR-0104).
    return 'Eine Vorauszahlung braucht einen Kunden — sonst ist nicht bekannt, wem das Geld gehört.'
  }
  const amount = parseDecimal(form.amount)
  if (form.amount.trim() === '' || amount === null) {
    return 'Der Betrag ist keine Zahl, zum Beispiel 1250.00.'
  }
  if (amount <= 0) {
    return 'Eine Vorauszahlung über 0.00 sagt nichts aus.'
  }
  if (!isCompleteIsoDate(form.valueDate)) {
    return 'Das Valutadatum fehlt.'
  }
  if (form.valueDate > today) {
    return 'Das Valutadatum darf nicht in der Zukunft liegen.'
  }
  if (form.currency.trim().length !== 3) {
    return 'Die Währung ist ein Code aus drei Buchstaben, zum Beispiel CHF.'
  }
  if (form.note.length > MAX_NOTE_LENGTH) {
    return `Die Notiz fasst höchstens ${MAX_NOTE_LENGTH} Zeichen.`
  }
  return moneyAccountComplaint(form.ledgerAccount, accountRequired, ADVANCE_WITHOUT_ACCOUNT)
}

/**
 * Why a release on this day needs a note, or `null` when it does not.
 *
 * <p><b>Up to and including the earliest day of limitation, a release needs a note</b> — on the
 * last day of the period the customer can still claim the money (OR Art. 132 Abs. 1). Without
 * that day, a prepayment whose due date nobody recorded, every day needs one. The server
 * refuses the same at the field `note`; this only says it before the round trip (backend
 * ADR-0198). Nothing is refused for good: limitation is a defence the tenant may raise or not
 * (OR Art. 142).
 *
 * @param earliestLimitationDate the server's «Verjährt frühestens am», absent when it has none
 * @param bookingDate            the day of the release, `yyyy-MM-dd`
 */
export function releaseNoteReason(earliestLimitationDate: string | undefined,
                                  bookingDate: string): string | null {
  if (earliestLimitationDate === undefined) {
    return 'Für diese Vorauszahlung ist keine Fälligkeit erfasst, also auch kein Verjährungstag. Eine Auflösung braucht eine Bemerkung, warum der Kunde das Geld nicht mehr fordern kann.'
  }
  if (isCompleteIsoDate(bookingDate) && bookingDate > earliestLimitationDate) return null
  return `Bis und mit ${formatDate(earliestLimitationDate)} ist dieses Guthaben nicht verjährt. Eine Auflösung braucht bis dahin eine Bemerkung, warum der Kunde das Geld nicht mehr fordern kann.`
}

/**
 * What the release dialog says about a receipt that settled no invoice (MWSTG Art. 69).
 *
 * <p>Whether money transferred by mistake, with no service behind it, is taxed when the tenant
 * keeps it is not settled. The server books it without tax; on a material amount the tenant asks
 * the ESTV (backend ADR-0198).
 */
export const RELEASE_WITHOUT_INVOICE =
  'Dieser Eingang beglich keine Rechnung. Ob Geld ohne Leistung beim Behalten steuerbar ist, ist ungeklärt — gebucht wird ohne Steuer. Bei einem wesentlichen Betrag holen Sie eine Auskunft der ESTV ein (MWSTG Art. 69).'

/**
 * What a release does about the tax, in one sentence: it follows where the money came from.
 *
 * <p>A prepayment was taxed when it arrived (MWSTG Art. 40 Abs. 1 Bst. c) and adds nothing. The
 * rest of a receipt that settled invoices is taxed at their rates, like a kept overpayment, in
 * the period of the release. A receipt that settled nothing adds no tax and an open question.
 * The server decides; this only says beforehand what it will do (backend ADR-0198).
 *
 * @param credit the credit being released
 */
export function releaseTaxSentence(credit: CustomerCredit): string {
  if (credit.kind === 'ADVANCE') {
    return 'Ohne Steuer: eine Vorauszahlung wurde beim Eingang versteuert (MWSTG Art. 40 Abs. 1 Bst. c).'
  }
  if (credit.applied > 0) {
    return 'Mit der Steuer der Rechnungen, die dieser Eingang beglich, zu ihren Sätzen — wie ein Einbehalt, in der Periode der Auflösung.'
  }
  return RELEASE_WITHOUT_INVOICE
}

/**
 * Checks what can be checked before a refund or a release is sent.
 *
 * <p>The one rule worth spelling out on screen is that more than is left cannot go out. The
 * money account counts only on a refund: a release moves no money. A release before its day of
 * limitation needs a note, and `noteReason` says why.
 *
 * @param form            what is typed
 * @param remaining       what is still owed on the credit
 * @param today           the day the mask runs on, as `yyyy-MM-dd`
 * @param accountRequired whether a refund on this day books, from `moneyAccountRequired`
 * @param noteReason      why a note is required, from {@link releaseNoteReason}; `null` when not
 * @returns the German complaint, or `null` when nothing is obviously wrong
 */
export function creditUseComplaint(form: CreditUseForm, remaining: number | undefined,
                                   today = toIsoDate(), accountRequired = false,
                                   noteReason: string | null = null): string | null {
  const amount = parseDecimal(form.amount)
  if (form.amount.trim() === '' || amount === null) {
    return 'Der Betrag ist keine Zahl, zum Beispiel 400.00.'
  }
  if (amount <= 0) {
    return 'Ein Betrag über 0.00 sagt nichts aus.'
  }
  if (!isCompleteIsoDate(form.bookingDate)) {
    return 'Das Buchungsdatum fehlt.'
  }
  if (form.bookingDate > today) {
    return 'Das Buchungsdatum darf nicht in der Zukunft liegen.'
  }
  if (remaining !== undefined && amount > remaining) {
    return `Es sind nur noch ${formatAmount(remaining)} übrig; mehr lässt sich nicht verwenden.`
  }
  if (form.refundIban.length > MAX_IBAN_LENGTH) {
    return `Die IBAN fasst höchstens ${MAX_IBAN_LENGTH} Zeichen.`
  }
  if (form.note.length > MAX_NOTE_LENGTH) {
    return `Die Notiz fasst höchstens ${MAX_NOTE_LENGTH} Zeichen.`
  }
  if (noteReason !== null && form.note.trim() === '') {
    return noteReason
  }
  return form.reason.startsWith('REFUND_')
    ? moneyAccountComplaint(form.ledgerAccount, accountRequired, REFUND_WITHOUT_ACCOUNT)
    : null
}

/** What the notice dialog edits. */
export type CreditNoticeForm = {
  kind: CreditNoticeKind
  /** The day of the notice, or the day the repayment fell due, `yyyy-MM-dd`. */
  effectiveOn: string
  /** What proves it — a letter, a mail, a clause of the contract. */
  evidence: string
}

/** Longest evidence the backend column holds. */
export const MAX_EVIDENCE_LENGTH = 500

/**
 * What a notice starts as: dated today, with no evidence.
 *
 * @param kind  a notice to the customer, or the due date of a prepayment
 * @param today the day the mask runs on, as `yyyy-MM-dd`
 */
export function emptyNotice(kind: CreditNoticeKind, today = toIsoDate()): CreditNoticeForm {
  return { kind, effectiveOn: today, evidence: '' }
}

/**
 * Checks what can be checked before a notice is sent.
 *
 * <p>The same rules the server applies (backend ADR-0198): a day, not before the money arrived,
 * a notice not in the future — a due date may be, when the contract names one — and evidence,
 * because a notice nobody can prove starts no period.
 *
 * @param form      what is typed
 * @param valueDate the day the money arrived, `yyyy-MM-dd`
 * @param today     the day the mask runs on, as `yyyy-MM-dd`
 * @returns the German complaint, or `null` when nothing is obviously wrong
 */
export function creditNoticeComplaint(form: CreditNoticeForm, valueDate: string,
                                      today = toIsoDate()): string | null {
  if (!isCompleteIsoDate(form.effectiveOn)) {
    return 'Das Datum fehlt.'
  }
  if (form.effectiveOn < valueDate) {
    return `Das Datum liegt vor dem Eingang des Geldes am ${formatDate(valueDate)}.`
  }
  if (form.kind === 'NOTICE' && form.effectiveOn > today) {
    return 'Eine Mitteilung liegt nie in der Zukunft.'
  }
  if (form.evidence.trim() === '') {
    return 'Der Nachweis fehlt — ein Brief, eine Mail oder eine Klausel des Vertrags.'
  }
  if (form.evidence.length > MAX_EVIDENCE_LENGTH) {
    return `Der Nachweis fasst höchstens ${MAX_EVIDENCE_LENGTH} Zeichen.`
  }
  return null
}

/**
 * What the notice dialog sends.
 *
 * @param form what is typed
 */
export function toCreditNoticePayload(form: CreditNoticeForm): CreditNoticeBody {
  return {
    kind: form.kind,
    effectiveOn: form.effectiveOn,
    evidence: form.evidence.trim(),
  }
}

/**
 * What the prepayment dialog sends.
 *
 * <p>Empty text fields are left out rather than sent as `""`.
 *
 * @param form      what is typed
 * @param partnerId the customer that was chosen
 */
export function toAdvancePayload(form: AdvanceForm, partnerId: number): RecordAdvanceBody {
  const payerName = form.payerName.trim()
  const payerReference = form.payerReference.trim()
  const note = form.note.trim()
  const ledgerAccount = form.ledgerAccount.trim()
  return {
    partnerId,
    payerName: payerName === '' ? undefined : payerName,
    amount: parseDecimal(form.amount) ?? 0,
    currency: form.currency.trim().toUpperCase(),
    valueDate: form.valueDate,
    payerReference: payerReference === '' ? undefined : payerReference,
    ledgerAccount: ledgerAccount === '' ? undefined : ledgerAccount,
    note: note === '' ? undefined : note,
  }
}

/**
 * What the refund and release dialogs send.
 *
 * <p>The IBAN travels only on a refund: a release pays nothing out, and an account it went to
 * would be a receipt for a payment that never happened. The server refuses it either way; this
 * saves the round trip.
 *
 * @param form what is typed
 */
export function toCreditUsePayload(form: CreditUseForm): CreditUseBody {
  const refundIban = form.refundIban.trim()
  const note = form.note.trim()
  const ledgerAccount = form.ledgerAccount.trim()
  const isRefund = form.reason.startsWith('REFUND_')
  return {
    reason: form.reason,
    amount: parseDecimal(form.amount) ?? 0,
    bookingDate: form.bookingDate,
    refundIban: isRefund && refundIban !== '' ? refundIban : undefined,
    // Only a refund names a money account: a release books against income by itself, and the
    // server would have nothing to do with one here (backend ADR-0128).
    ledgerAccount: isRefund && ledgerAccount !== '' ? ledgerAccount : undefined,
    note: note === '' ? undefined : note,
  }
}

/**
 * What one invoice would take out of a credit.
 *
 * <p><b>`min(Rest des Guthabens, offener Posten)`.</b> Whichever runs out first is what can
 * actually be assigned, and only that pre-fill is never refused by the server.
 *
 * @param openAmount what is still open on the invoice
 * @param remaining  what is left of the credit
 */
export function proposedApplication(openAmount: number, remaining: number): string {
  const amount = Math.min(openAmount, remaining)
  return amount > 0 ? amount.toFixed(2) : ''
}
