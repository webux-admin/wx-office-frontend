import { formatAmount, formatDate, isCompleteIsoDate, parseDecimal, toIsoDate } from '../../lib/format'
import type { WriteOffBody } from '../../lib/openItem'
import { stillCounts } from '../../lib/receivable'
import type { Payment, WriteOffReason } from '../../lib/types'

/**
 * The write-off dialog as a piece of state, with the checks it can make itself.
 *
 * <p>Nothing here recalculates what the backend decides. Whether a reason reduces the
 * consideration, what the tax consequence comes to and which period it lands in are its
 * answers — this file only catches what somebody can see at a glance, so the screen says it
 * in German instead of echoing a sentence from the server. One of those is a keep booked in
 * another quarter than the money arrived in.
 */

/** What the dialog edits. */
export type WriteOffForm = {
  reason: WriteOffReason
  /** As typed, so a half entered amount stays on screen. */
  amount: string
  /** The period of the tax correction, `yyyy-MM-dd`. */
  bookingDate: string
  evidence: string
  note: string
}

/** Longest evidence or note the backend column holds. */
export const MAX_TEXT_LENGTH = 500

/**
 * What a write-off starts as: the small difference, booked today, for whatever is open.
 *
 * <p>Pre-filled with the open amount because that is what is given up in almost every case,
 * and a wrong pre-fill is corrected in one keystroke while an empty field is typed out every
 * time. <b>Never with a negative amount</b>: an overpayment is a credit the customer is owed,
 * and it is kept with its own reason rather than written off.
 *
 * <p><b>A keep is booked on the day the money arrived.</b> Its tax arises with the booking
 * (backend ADR-0193), so the value date of the latest payment is the proposal — never a day
 * after today, which the backend refuses.
 *
 * @param open  what is still open, `undefined` while it is not known yet. Negative means
 *              the customer overpaid, and that is what a kept surplus is proposed with
 * @param today the day to book on, as `yyyy-MM-dd`
 * @param reason the reason to start on; the overpayment case pre-fills the other way
 * @param paidOn the value date of the latest payment, `yyyy-MM-dd`; only a keep uses it
 */
export function proposedWriteOff(open: number | undefined, today = toIsoDate(),
                                 reason: WriteOffReason = 'KLEINDIFFERENZ',
                                 paidOn?: string): WriteOffForm {
  // The one reason that moves the other way: an overpayment kept is proposed with the
  // surplus, which is what a negative open amount is (backend ADR-0105).
  const proposed = reason === 'UEBERZAHLUNG'
    ? (open !== undefined && open < 0 ? (-open).toFixed(2) : '')
    : (open !== undefined && open > 0 ? open.toFixed(2) : '')
  const keptOn = reason === 'UEBERZAHLUNG' && paidOn !== undefined && paidOn < today
    ? paidOn
    : today
  return {
    reason,
    amount: proposed,
    bookingDate: keptOn,
    evidence: '',
    note: '',
  }
}

/**
 * The value date of the latest payment that brought money onto the Rechnung.
 *
 * <p>Only lines of the kind `PAYMENT` that still count: a counter line takes money back, and
 * a line that was taken back brought none in the end. A Gutschrift, a discount or a voucher
 * moves no money, so none of them dates a keep.
 *
 * @param payments the settlement history of the Rechnung
 * @returns `yyyy-MM-dd`, or `undefined` where no money arrived
 */
export function latestPaymentValueDate(payments: readonly Payment[]): string | undefined {
  let latest: string | undefined
  for (const payment of payments) {
    if (payment.kind !== 'PAYMENT' || payment.amount <= 0 || !stillCounts(payment)) continue
    if (latest === undefined || payment.valueDate > latest) latest = payment.valueDate
  }
  return latest
}

/**
 * Warns when a keep is booked in another quarter than the money arrived in.
 *
 * <p>The tax on a kept surplus lands in the period of its booking date (MWSTG Art. 41 Abs. 1).
 * The tenant's own period is not on record, so the measure is the calendar quarter, the
 * ordinary period of the effective method (Art. 35 Abs. 1 Bst. a). A warning, not a refusal:
 * the keep may be booked later on purpose (backend ADR-0193).
 *
 * @param form   what is typed
 * @param paidOn the value date of the latest payment, `yyyy-MM-dd`
 * @returns the German warning, or `null` where there is nothing to warn of
 */
export function keepPeriodWarning(form: WriteOffForm, paidOn: string | undefined): string | null {
  if (form.reason !== 'UEBERZAHLUNG' || paidOn === undefined) return null
  if (!isCompleteIsoDate(form.bookingDate) || !isCompleteIsoDate(paidOn)) return null
  const paidIn = quarterOf(paidOn)
  const bookedIn = quarterOf(form.bookingDate)
  if (paidIn === bookedIn) return null
  return `Das Geld ist am ${formatDate(paidOn)} eingegangen, im ${paidIn}; gebucht wird im ${bookedIn}. Die Steuer auf den Einbehalt fällt in die MWST-Periode des Buchungsdatums.`
}

/** The calendar quarter of a day, as it is read out: `4. Quartal 2026`. */
function quarterOf(isoDate: string): string {
  const month = Number(isoDate.slice(5, 7))
  return `${Math.ceil(month / 3)}. Quartal ${isoDate.slice(0, 4)}`
}

/**
 * Checks what can be checked here, before anything is sent.
 *
 * <p>Deliberately little. The one rule worth spelling out on screen is that more than open
 * cannot be given up, nor more kept than was overpaid — everything beyond that is the
 * backend's, including whether the period
 * is still open and what the tax correction comes to.
 *
 * @param form  what is typed
 * @param open  what is still open on the Rechnung
 * @param today the day the mask runs on, as `yyyy-MM-dd`
 * @param keepLimit above which a kept overpayment needs a note
 * @param keepMaximum above which a kept overpayment is refused outright
 * @returns the German complaint, or `null` when nothing is obviously wrong
 */
export function writeOffComplaint(
  form: WriteOffForm,
  open: number | undefined,
  today = toIsoDate(),
  keepLimit?: number,
  keepMaximum?: number,
): string | null {
  const amount = parseDecimal(form.amount)
  if (form.amount.trim() === '' || amount === null) {
    return 'Der Betrag ist keine Zahl, zum Beispiel 0.20.'
  }
  if (amount <= 0) {
    return 'Eine Ausbuchung über 0.00 sagt nichts aus.'
  }
  if (!isCompleteIsoDate(form.bookingDate)) {
    return 'Das Buchungsdatum fehlt.'
  }
  if (form.bookingDate > today) {
    return 'Das Buchungsdatum darf nicht in der Zukunft liegen.'
  }
  // An overpayment kept moves the other way, so what limits it is not the open amount but
  // the tenant's ceiling: above it the surplus stays a credit of the customer, because a
  // mistyped transfer is a mistake under OR Art. 63 Abs. 1 that the recipient may not
  // decide about alone (backend ADR-0105).
  if (form.reason === 'UEBERZAHLUNG') {
    if (keepMaximum !== undefined && amount > keepMaximum) {
      return `Über ${formatAmount(keepMaximum)} lässt sich eine Überzahlung nicht einbehalten; sie bleibt ein Guthaben des Kunden.`
    }
    // Keeping more than the surplus would leave the Rechnung open again by the difference.
    if (open !== undefined && open >= 0) {
      return 'Auf dieser Rechnung ist nichts zu viel bezahlt; es gibt nichts einzubehalten.'
    }
    if (open !== undefined && amount > -open) {
      return `Es sind nur ${formatAmount(-open)} zu viel bezahlt; mehr lässt sich nicht einbehalten.`
    }
    if (keepLimit !== undefined && amount > keepLimit && form.note.trim() === '') {
      return `Über ${formatAmount(keepLimit)} braucht ein Einbehalt eine Bemerkung; «aufgerundet» ist dann eine Behauptung.`
    }
  } else if (open !== undefined && amount > open) {
    return `Es sind nur ${formatAmount(open)} offen; mehr lässt sich nicht ausbuchen.`
  }
  if (form.evidence.length > MAX_TEXT_LENGTH || form.note.length > MAX_TEXT_LENGTH) {
    return `Nachweis und Bemerkung fassen höchstens ${MAX_TEXT_LENGTH} Zeichen.`
  }
  return null
}

/**
 * What the dialog sends.
 *
 * <p>Empty text fields are left out rather than sent as `""`: an empty evidence is «keiner»,
 * and a stored empty string would read as one that was entered.
 *
 * <p><b>A kept overpayment goes out negative.</b> It is typed as the surplus it is, but its
 * settlement line takes the surplus off again, and the backend stores the amount as it comes
 * (backend ADR-0105, ADR-0193). Sent positive it would double the surplus instead.
 *
 * @param form what is typed
 * @returns the payload, with the amount as a number
 */
export function toWriteOffPayload(form: WriteOffForm): WriteOffBody {
  const evidence = form.evidence.trim()
  const note = form.note.trim()
  const amount = parseDecimal(form.amount) ?? 0
  return {
    reason: form.reason,
    amount: form.reason === 'UEBERZAHLUNG' ? -amount : amount,
    bookingDate: form.bookingDate,
    evidence: evidence === '' ? undefined : evidence,
    note: note === '' ? undefined : note,
  }
}
