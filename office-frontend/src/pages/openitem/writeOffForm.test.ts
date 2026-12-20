import { describe, expect, it } from 'vitest'
import type { Payment } from '../../lib/types'
import {
  keepPeriodWarning,
  latestPaymentValueDate,
  proposedWriteOff,
  toWriteOffPayload,
  writeOffComplaint,
  type WriteOffForm,
} from './writeOffForm'

const TODAY = '2026-08-29'

/** One settlement line on the Rechnung, in francs. */
function payment(over: Partial<Payment> = {}): Payment {
  return {
    id: 1,
    documentId: 11,
    kind: 'PAYMENT',
    amount: 100,
    currency: 'CHF',
    valueDate: '2026-08-25',
    originalAmount: 100,
    originalCurrency: 'CHF',
    exchangeRate: 1,
    exchangeRateUnit: 1,
    source: 'MANUAL',
    recordedAt: '2026-08-25T09:00:00Z',
    recordedBy: 'muster',
    ...over,
  }
}

function form(overrides: Partial<WriteOffForm> = {}): WriteOffForm {
  return {
    reason: 'KLEINDIFFERENZ',
    amount: '0.20',
    bookingDate: TODAY,
    evidence: '',
    note: '',
    ...overrides,
  }
}

describe('writeOffForm', () => {
  // --- proposedWriteOff ----------------------------------------------------

  it('proposedWriteOffTest', () => {
    const proposed = proposedWriteOff(0.2, TODAY)

    expect(proposed.amount).toBe('0.20')
    expect(proposed.reason).toBe('KLEINDIFFERENZ')
    expect(proposed.bookingDate).toBe(TODAY)
  })

  /** An overpayment is a credit the customer is owed, never a pre-filled write-off. */
  it('proposedWriteOffWithACreditTest', () => {
    expect(proposedWriteOff(-0.2, TODAY).amount).toBe('')
    expect(proposedWriteOff(0, TODAY).amount).toBe('')
    expect(proposedWriteOff(undefined, TODAY).amount).toBe('')
  })

  // --- writeOffComplaint ---------------------------------------------------

  it('writeOffComplaintTest', () => {
    expect(writeOffComplaint(form(), 0.2, TODAY)).toBeNull()
  })

  it('writeOffComplaintWithAFutureBookingDateTest', () => {
    expect(writeOffComplaint(form({ bookingDate: '2026-08-30' }), 0.2, TODAY)).toBe(
      'Das Buchungsdatum darf nicht in der Zukunft liegen.',
    )
  })

  it('writeOffComplaintWithoutABookingDateTest', () => {
    expect(writeOffComplaint(form({ bookingDate: '' }), 0.2, TODAY)).toBe(
      'Das Buchungsdatum fehlt.',
    )
  })

  it('writeOffComplaintWithoutAnAmountTest', () => {
    expect(writeOffComplaint(form({ amount: '' }), 0.2, TODAY)).toContain('keine Zahl')
    expect(writeOffComplaint(form({ amount: 'nichts' }), 0.2, TODAY)).toContain('keine Zahl')
  })

  it('writeOffComplaintWithZeroTest', () => {
    expect(writeOffComplaint(form({ amount: '0' }), 0.2, TODAY)).toBe(
      'Eine Ausbuchung über 0.00 sagt nichts aus.',
    )
  })

  /** Giving up more than is open means nothing — the payment dialog is the other way round. */
  it('writeOffComplaintAboveTheOpenAmountTest', () => {
    expect(writeOffComplaint(form({ amount: '5.00' }), 0.2, TODAY)).toContain(
      'mehr lässt sich nicht ausbuchen',
    )
  })

  /**
   * The one reason that moves the other way is measured against the surplus, not against what
   * is open: an overpayment kept is additional consideration, not a remainder being given up.
   */
  it('writeOffComplaintOfAKeptOverpaymentTest', () => {
    expect(
      writeOffComplaint(form({ reason: 'UEBERZAHLUNG', amount: '0.20' }), -0.2, TODAY),
    ).toBeNull()
  })

  /** Keeping more than came in too much would leave the invoice open again. */
  it('writeOffComplaintAboveTheSurplusTest', () => {
    const kept = form({ reason: 'UEBERZAHLUNG', amount: '0.80' })

    expect(writeOffComplaint(kept, -0.75, TODAY)).toBe(
      'Es sind nur 0.75 zu viel bezahlt; mehr lässt sich nicht einbehalten.',
    )
    expect(writeOffComplaint({ ...kept, amount: '0.75' }, -0.75, TODAY)).toBeNull()
  })

  /** The catalogue offers the reason on an open invoice too, where there is nothing to keep. */
  it('writeOffComplaintOfAKeepWithoutASurplusTest', () => {
    const kept = form({ reason: 'UEBERZAHLUNG', amount: '0.20' })

    expect(writeOffComplaint(kept, 0.2, TODAY)).toContain('nichts zu viel bezahlt')
    expect(writeOffComplaint(kept, 0, TODAY)).toContain('nichts zu viel bezahlt')
  })

  it('writeOffComplaintWithATooLongTextTest', () => {
    expect(writeOffComplaint(form({ note: 'x'.repeat(501) }), 0.2, TODAY)).toContain('500')
  })

  // --- toWriteOffPayload ---------------------------------------------------

  it('toWriteOffPayloadTest', () => {
    const payload = toWriteOffPayload(
      form({ amount: '1’250,50', evidence: ' Verlustschein 4711 ', note: ' Rest ' }),
    )

    expect(payload).toEqual({
      reason: 'KLEINDIFFERENZ',
      amount: 1250.5,
      bookingDate: TODAY,
      evidence: 'Verlustschein 4711',
      note: 'Rest',
    })
  })

  /** Typed as the surplus, sent as what takes it off again: positive it would double it. */
  it('toWriteOffPayloadOfAKeptOverpaymentTest', () => {
    expect(toWriteOffPayload(proposedWriteOff(-0.75, TODAY, 'UEBERZAHLUNG')).amount).toBe(-0.75)
  })

  /** An empty evidence is «keiner», and a stored empty string would read as one entered. */
  it('toWriteOffPayloadWithoutTextsTest', () => {
    const payload = toWriteOffPayload(form({ evidence: '  ', note: '' }))

    expect(payload.evidence).toBeUndefined()
    expect(payload.note).toBeUndefined()
  })
  // --- the three zones of an overpayment (backend ADR-0105) ------------------

  /**
   * The one reason that moves the other way.
   *
   * <p>A negative open amount <b>is</b> the surplus, so a kept overpayment is proposed with
   * it — while every other reason still refuses to pre-fill a negative figure.
   */
  it('proposedWriteOffOnAnOverpaymentTest', () => {
    expect(proposedWriteOff(-0.4, TODAY, 'UEBERZAHLUNG').amount).toBe('0.40')
    expect(proposedWriteOff(-0.4, TODAY, 'UEBERZAHLUNG').reason).toBe('UEBERZAHLUNG')
    // Nothing overpaid: nothing to keep.
    expect(proposedWriteOff(0.4, TODAY, 'UEBERZAHLUNG').amount).toBe('')
  })

  /**
   * Above the ceiling a keep is refused: «aufgerundet» stops being plausible, and a mistyped
   * transfer is a mistake under OR Art. 63 Abs. 1 the recipient may not decide about alone.
   */
  it('writeOffComplaintAboveTheKeepCeilingTest', () => {
    const form = { ...proposedWriteOff(-7, TODAY, 'UEBERZAHLUNG') }

    expect(writeOffComplaint(form, -7, TODAY, 1, 5)).toContain('Guthaben des Kunden')
  })

  /** The ceiling itself is still allowed — with the note the zone above 1.00 asks for. */
  it('writeOffComplaintAtTheKeepCeilingTest', () => {
    const form = { ...proposedWriteOff(-5, TODAY, 'UEBERZAHLUNG'), note: 'aufgerundet' }

    expect(writeOffComplaint(form, -5, TODAY, 1, 5)).toBeNull()
    // A rappen more and it is refused outright, note or not.
    expect(writeOffComplaint({ ...form, amount: '5.01' }, -5.01, TODAY, 1, 5))
      .toContain('Guthaben des Kunden')
  })

  /** Above the proposal limit «aufgerundet» is a claim, and a claim needs a text. */
  it('writeOffComplaintWithoutTheRequiredNoteTest', () => {
    const form = { ...proposedWriteOff(-2, TODAY, 'UEBERZAHLUNG') }

    expect(writeOffComplaint(form, -2, TODAY, 1, 5)).toContain('Bemerkung')
    expect(writeOffComplaint({ ...form, note: 'Kunde hat aufgerundet' }, -2, TODAY, 1, 5))
      .toBeNull()
  })

  /** Under the proposal limit no text is asked for; forty rappen explain themselves. */
  it('writeOffComplaintUnderTheProposalLimitTest', () => {
    const form = { ...proposedWriteOff(-0.4, TODAY, 'UEBERZAHLUNG') }

    expect(writeOffComplaint(form, -0.4, TODAY, 1, 5)).toBeNull()
  })

  /** Without the limits the mask says nothing about them; the server still refuses. */
  it('writeOffComplaintWithoutTheLimitsTest', () => {
    const form = { ...proposedWriteOff(-7, TODAY, 'UEBERZAHLUNG') }

    expect(writeOffComplaint(form, -7, TODAY)).toBeNull()
  })

  // --- the day a keep is booked on (backend ADR-0193) ------------------------

  /** The tax on a keep arises with its booking, so it is proposed on the day the money came. */
  it('proposedWriteOffOfAKeepOnTheValueDateTest', () => {
    const proposed = proposedWriteOff(-0.4, TODAY, 'UEBERZAHLUNG', '2026-08-25')

    expect(proposed.bookingDate).toBe('2026-08-25')
    expect(proposed.amount).toBe('0.40')
  })

  it('proposedWriteOffOfAKeepWithoutAPaymentTest', () => {
    expect(proposedWriteOff(-0.4, TODAY, 'UEBERZAHLUNG').bookingDate).toBe(TODAY)
  })

  /** A value date ahead of today would be refused as a future booking date. */
  it('proposedWriteOffOfAKeepValuedAfterTodayTest', () => {
    expect(proposedWriteOff(-0.4, TODAY, 'UEBERZAHLUNG', '2026-08-31').bookingDate).toBe(TODAY)
    expect(proposedWriteOff(-0.4, TODAY, 'UEBERZAHLUNG', TODAY).bookingDate).toBe(TODAY)
  })

  /** Every other reason corrects in the period it is booked in, which is today by default. */
  it('proposedWriteOffOfAnotherReasonIgnoresTheValueDateTest', () => {
    expect(proposedWriteOff(0.2, TODAY, 'KLEINDIFFERENZ', '2026-08-25').bookingDate).toBe(TODAY)
  })

  // --- latestPaymentValueDate ----------------------------------------------

  it('latestPaymentValueDateTest', () => {
    const payments = [
      payment({ id: 1, valueDate: '2026-07-10' }),
      payment({ id: 2, valueDate: '2026-08-25' }),
      payment({ id: 3, valueDate: '2026-08-01' }),
    ]

    expect(latestPaymentValueDate(payments)).toBe('2026-08-25')
  })

  it('latestPaymentValueDateWithoutPaymentsTest', () => {
    expect(latestPaymentValueDate([])).toBeUndefined()
  })

  /** A Gutschrift, a voucher or a discount moves no money, so none of them dates a keep. */
  it('latestPaymentValueDateOfLinesWithoutMoneyTest', () => {
    const payments = [
      payment({ id: 1, valueDate: '2026-07-10' }),
      payment({ id: 2, kind: 'CREDIT', valueDate: '2026-08-20', creditNoteId: 21 }),
      payment({ id: 3, kind: 'VOUCHER', valueDate: '2026-08-21', voucherNumber: 'G-7' }),
      payment({ id: 4, kind: 'DISCOUNT', valueDate: '2026-08-22' }),
    ]

    expect(latestPaymentValueDate(payments)).toBe('2026-07-10')
  })

  /** A payment that was taken back brought nothing in the end, and neither did its counter. */
  it('latestPaymentValueDateOfAReversedPaymentTest', () => {
    const payments = [
      payment({ id: 1, valueDate: '2026-07-10' }),
      payment({ id: 2, valueDate: '2026-08-20', reversedByPaymentId: 3 }),
      payment({ id: 3, amount: -100, valueDate: '2026-08-20', reversesPaymentId: 2 }),
    ]

    expect(latestPaymentValueDate(payments)).toBe('2026-07-10')
    expect(latestPaymentValueDate(payments.slice(1))).toBeUndefined()
  })

  // --- keepPeriodWarning ---------------------------------------------------

  it('keepPeriodWarningTest', () => {
    const kept = form({ reason: 'UEBERZAHLUNG', bookingDate: '2026-10-05' })

    expect(keepPeriodWarning(kept, '2026-08-25')).toBe(
      'Das Geld ist am 25.08.2026 eingegangen, im 3. Quartal 2026; gebucht wird im 4. Quartal 2026. Die Steuer auf den Einbehalt fällt in die MWST-Periode des Buchungsdatums.',
    )
  })

  it('keepPeriodWarningInTheSameQuarterTest', () => {
    const kept = form({ reason: 'UEBERZAHLUNG', bookingDate: '2026-09-30' })

    expect(keepPeriodWarning(kept, '2026-07-01')).toBeNull()
  })

  /** The last day of a quarter and the first of the next are two periods. */
  it('keepPeriodWarningAtTheQuarterBoundaryTest', () => {
    expect(keepPeriodWarning(form({ reason: 'UEBERZAHLUNG', bookingDate: '2026-10-01' }),
      '2026-09-30')).toContain('3. Quartal 2026')
    expect(keepPeriodWarning(form({ reason: 'UEBERZAHLUNG', bookingDate: '2027-01-01' }),
      '2026-12-31')).toContain('gebucht wird im 1. Quartal 2027')
  })

  /** The same quarter of another year is another period. */
  it('keepPeriodWarningInTheSameQuarterOfAnotherYearTest', () => {
    expect(keepPeriodWarning(form({ reason: 'UEBERZAHLUNG', bookingDate: '2027-08-25' }),
      '2026-08-25')).toContain('3. Quartal 2027')
  })

  /** Only a keep is dated by the money; nothing to compare without a payment or a date. */
  it('keepPeriodWarningWithoutAKeepTest', () => {
    expect(keepPeriodWarning(form({ bookingDate: '2026-10-05' }), '2026-08-25')).toBeNull()
    expect(keepPeriodWarning(form({ reason: 'UEBERZAHLUNG', bookingDate: '2026-10-05' }),
      undefined)).toBeNull()
    expect(keepPeriodWarning(form({ reason: 'UEBERZAHLUNG', bookingDate: '2026-1' }),
      '2026-08-25')).toBeNull()
  })
})
