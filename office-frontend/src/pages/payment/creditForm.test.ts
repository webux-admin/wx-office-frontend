import { describe, expect, it } from 'vitest'
import type { CustomerCredit } from '../../lib/types'
import { NOT_AN_ACCOUNT_NUMBER } from './moneyAccount'
import {
  ADVANCE_WITHOUT_ACCOUNT,
  MAX_EVIDENCE_LENGTH,
  MAX_NOTE_LENGTH,
  REFUND_WITHOUT_ACCOUNT,
  RELEASE_WITHOUT_INVOICE,
  advanceComplaint,
  creditNoticeComplaint,
  creditUseComplaint,
  emptyAdvance,
  emptyNotice,
  proposedApplication,
  proposedUse,
  releaseNoteReason,
  releaseTaxSentence,
  toAdvancePayload,
  toCreditNoticePayload,
  toCreditUsePayload,
  type AdvanceForm,
  type CreditNoticeForm,
  type CreditUseForm,
} from './creditForm'

/**
 * The customer credit dialogs as arithmetic, without any rendering.
 *
 * <p>Three things live here and nowhere else: a prepayment needs a customer, more than is left
 * cannot go out, and the IBAN travels only on a refund.
 */

const TODAY = '2026-04-17'

function advance(over: Partial<AdvanceForm> = {}): AdvanceForm {
  return { ...emptyAdvance('CHF', TODAY), amount: '1250.00', ...over }
}

function use(over: Partial<CreditUseForm> = {}): CreditUseForm {
  return { ...proposedUse('REFUND_ON_REQUEST', 500, TODAY), ...over }
}

function notice(over: Partial<CreditNoticeForm> = {}): CreditNoticeForm {
  return { ...emptyNotice('NOTICE', TODAY), evidence: 'Brief vom 17.04.2026', ...over }
}

/** An overpayment of 50.00, received on 15.03.2026, nothing done with it yet. */
function credit(over: Partial<CustomerCredit> = {}): CustomerCredit {
  return {
    receiptId: 31,
    kind: 'PAYMENT',
    amount: 1131,
    applied: 1081,
    used: 0,
    remaining: 50,
    currency: 'CHF',
    valueDate: '2026-03-15',
    ageDays: 33,
    earliestLimitationDate: '2036-03-15',
    uses: [],
    ...over,
  }
}

// --- advanceComplaint ------------------------------------------------------

describe('advanceComplaint', () => {
  it('advanceComplaintTest', () => {
    expect(advanceComplaint(advance(), true, TODAY)).toBeNull()
  })

  /**
   * The rule that makes a prepayment different from an ordinary receipt.
   *
   * <p>It is money the tenant owes somebody. A debt without a creditor is not a fact anybody
   * can act on, and the receipt whose payer is unknown is a different case.
   */
  it('advanceComplaintWithoutACustomerTest', () => {
    expect(advanceComplaint(advance(), false, TODAY)).toContain('Kunden')
  })

  it('advanceComplaintWithoutAnAmountTest', () => {
    expect(advanceComplaint(advance({ amount: '' }), true, TODAY)).toContain('keine Zahl')
    expect(advanceComplaint(advance({ amount: 'viel' }), true, TODAY)).toContain('keine Zahl')
  })

  it('advanceComplaintWithoutMoneyTest', () => {
    expect(advanceComplaint(advance({ amount: '0.00' }), true, TODAY)).toContain('0.00')
    expect(advanceComplaint(advance({ amount: '-10' }), true, TODAY)).toContain('0.00')
  })

  it('advanceComplaintInTheFutureTest', () => {
    expect(advanceComplaint(advance({ valueDate: '2026-04-18' }), true, TODAY))
      .toContain('Zukunft')
  })

  it('advanceComplaintWithoutAValueDateTest', () => {
    expect(advanceComplaint(advance({ valueDate: '' }), true, TODAY)).toContain('Valutadatum')
  })

  it('advanceComplaintWithABrokenCurrencyTest', () => {
    expect(advanceComplaint(advance({ currency: 'CH' }), true, TODAY))
      .toContain('drei Buchstaben')
  })

  it('advanceComplaintWithATooLongNoteTest', () => {
    expect(advanceComplaint(advance({ note: 'N'.repeat(MAX_NOTE_LENGTH + 1) }), true, TODAY))
      .toContain(String(MAX_NOTE_LENGTH))
  })

  /**
   * <b>Where the prepayment books, its money account is required</b> — the same rule as an
   * ordinary receipt, or 2030 would miss what the credits hold (backend ADR-0194).
   */
  it('advanceComplaintWithoutTheMoneyAccountTest', () => {
    expect(advanceComplaint(advance(), true, TODAY, true)).toBe(ADVANCE_WITHOUT_ACCOUNT)
    expect(advanceComplaint(advance({ ledgerAccount: '1020' }), true, TODAY, true)).toBeNull()
    expect(advanceComplaint(advance(), true, TODAY, false)).toBeNull()
  })

  it('advanceComplaintWithABrokenMoneyAccountTest', () => {
    expect(advanceComplaint(advance({ ledgerAccount: '10 20' }), true, TODAY))
      .toBe(NOT_AN_ACCOUNT_NUMBER)
  })
})

// --- creditUseComplaint ----------------------------------------------------

describe('creditUseComplaint', () => {
  it('creditUseComplaintTest', () => {
    expect(creditUseComplaint(use(), 500, TODAY)).toBeNull()
  })

  /** The one rule worth spelling out on screen. */
  it('creditUseComplaintBeyondTheRemainderTest', () => {
    expect(creditUseComplaint(use({ amount: '600.00' }), 500, TODAY)).toContain('übrig')
  })

  it('creditUseComplaintExactlyTheRemainderTest', () => {
    expect(creditUseComplaint(use({ amount: '500.00' }), 500, TODAY)).toBeNull()
  })

  it('creditUseComplaintWithoutAnAmountTest', () => {
    expect(creditUseComplaint(use({ amount: '' }), 500, TODAY)).toContain('keine Zahl')
  })

  it('creditUseComplaintWithoutMoneyTest', () => {
    expect(creditUseComplaint(use({ amount: '0.00' }), 500, TODAY)).toContain('0.00')
  })

  it('creditUseComplaintInTheFutureTest', () => {
    expect(creditUseComplaint(use({ bookingDate: '2026-04-18' }), 500, TODAY))
      .toContain('Zukunft')
  })

  it('creditUseComplaintWithoutABookingDateTest', () => {
    expect(creditUseComplaint(use({ bookingDate: '' }), 500, TODAY))
      .toContain('Buchungsdatum')
  })

  /**
   * <b>A refund that books names the account the money left from</b>, or 2030 keeps a debt
   * that was paid (backend ADR-0194).
   */
  it('creditUseComplaintWithoutTheMoneyAccountTest', () => {
    expect(creditUseComplaint(use(), 500, TODAY, true)).toBe(REFUND_WITHOUT_ACCOUNT)
    expect(creditUseComplaint(use({ ledgerAccount: '1020' }), 500, TODAY, true)).toBeNull()
    expect(creditUseComplaint(use(), 500, TODAY, false)).toBeNull()
  })

  /** A release moves no money, so no account is asked — not even a broken one. */
  it('creditUseComplaintOnAReleaseTest', () => {
    expect(creditUseComplaint(use({ reason: 'RELEASE_UNCLAIMED' }), 500, TODAY, true))
      .toBeNull()
    expect(
      creditUseComplaint(use({ reason: 'RELEASE_UNCLAIMED', ledgerAccount: 'Bank' }), 500, TODAY),
    ).toBeNull()
  })

  /** Before its day of limitation, a release without a note is held back with the reason. */
  it('creditUseComplaintWithoutTheRequiredNoteTest', () => {
    const release = use({ reason: 'RELEASE_TIME_BARRED' })

    expect(creditUseComplaint(release, 500, TODAY, false, 'Bemerkung fehlt')).toBe(
      'Bemerkung fehlt',
    )
    expect(creditUseComplaint({ ...release, note: '   ' }, 500, TODAY, false, 'Bemerkung fehlt'))
      .toBe('Bemerkung fehlt')
    expect(
      creditUseComplaint({ ...release, note: 'Kunde verzichtet' }, 500, TODAY, false,
        'Bemerkung fehlt'),
    ).toBeNull()
    expect(creditUseComplaint(release, 500, TODAY, false, null)).toBeNull()
  })
})

// --- releaseNoteReason -----------------------------------------------------

/**
 * <b>Up to and including the day, a note; the day after, none</b> — on the last day of the
 * period the customer can still claim the money (OR Art. 132 Abs. 1, backend ADR-0198).
 */
describe('releaseNoteReason', () => {
  it('releaseNoteReasonTest', () => {
    expect(releaseNoteReason('2029-06-01', '2026-04-17')).toContain('01.06.2029')
  })

  it('releaseNoteReasonOnTheLastDayTest', () => {
    expect(releaseNoteReason('2026-04-17', '2026-04-17')).toContain('Bis und mit 17.04.2026')
  })

  it('releaseNoteReasonOnTheDayAfterTest', () => {
    expect(releaseNoteReason('2026-04-16', '2026-04-17')).toBeNull()
  })

  /** A prepayment without a due date has no day at all, so every release needs a note. */
  it('releaseNoteReasonWithoutADayTest', () => {
    expect(releaseNoteReason(undefined, '2026-04-17')).toContain('keine Fälligkeit')
  })

  /** A booking date not yet typed out frees nobody from the note. */
  it('releaseNoteReasonWithoutABookingDateTest', () => {
    expect(releaseNoteReason('2026-04-16', '')).not.toBeNull()
  })
})

// --- releaseTaxSentence ----------------------------------------------------

/** The tax of a release follows where the money came from (backend ADR-0198). */
describe('releaseTaxSentence', () => {
  it('releaseTaxSentenceTest', () => {
    expect(releaseTaxSentence(credit())).toContain('zu ihren Sätzen')
  })

  it('releaseTaxSentenceOfAPrepaymentTest', () => {
    expect(releaseTaxSentence(credit({ kind: 'ADVANCE', applied: 400 })))
      .toContain('Ohne Steuer')
  })

  /** A receipt that settled nothing adds no tax and names MWSTG Art. 69. */
  it('releaseTaxSentenceWithoutAnInvoiceTest', () => {
    expect(releaseTaxSentence(credit({ applied: 0 }))).toBe(RELEASE_WITHOUT_INVOICE)
    expect(releaseTaxSentence(credit({ kind: 'UNALLOCATED', applied: 0 })))
      .toContain('MWSTG Art. 69')
  })
})

// --- the notice ------------------------------------------------------------

describe('emptyNotice', () => {
  it('emptyNoticeTest', () => {
    expect(emptyNotice('REPAYMENT_DUE', TODAY)).toEqual({
      kind: 'REPAYMENT_DUE',
      effectiveOn: TODAY,
      evidence: '',
    })
  })
})

describe('creditNoticeComplaint', () => {
  it('creditNoticeComplaintTest', () => {
    expect(creditNoticeComplaint(notice(), '2026-03-15', TODAY)).toBeNull()
  })

  /** A notice on the very day the money arrived is the earliest there can be. */
  it('creditNoticeComplaintOnTheValueDateTest', () => {
    expect(creditNoticeComplaint(notice({ effectiveOn: '2026-03-15' }), '2026-03-15', TODAY))
      .toBeNull()
  })

  it('creditNoticeComplaintBeforeTheMoneyArrivedTest', () => {
    expect(creditNoticeComplaint(notice({ effectiveOn: '2026-03-14' }), '2026-03-15', TODAY))
      .toContain('15.03.2026')
  })

  it('creditNoticeComplaintWithoutADayTest', () => {
    expect(creditNoticeComplaint(notice({ effectiveOn: '' }), '2026-03-15', TODAY))
      .toContain('Datum fehlt')
  })

  /** A notice has happened or it has not; a due date may lie ahead when a contract names it. */
  it('creditNoticeComplaintInTheFutureTest', () => {
    expect(creditNoticeComplaint(notice({ effectiveOn: '2026-04-18' }), '2026-03-15', TODAY))
      .toContain('Zukunft')
    expect(
      creditNoticeComplaint(
        notice({ kind: 'REPAYMENT_DUE', effectiveOn: '2026-12-31' }), '2026-03-15', TODAY),
    ).toBeNull()
  })

  /** A notice nobody can prove starts no period. */
  it('creditNoticeComplaintWithoutEvidenceTest', () => {
    expect(creditNoticeComplaint(notice({ evidence: '  ' }), '2026-03-15', TODAY))
      .toContain('Nachweis fehlt')
  })

  it('creditNoticeComplaintWithTooLongEvidenceTest', () => {
    expect(
      creditNoticeComplaint(
        notice({ evidence: 'N'.repeat(MAX_EVIDENCE_LENGTH + 1) }), '2026-03-15', TODAY),
    ).toContain(String(MAX_EVIDENCE_LENGTH))
  })
})

describe('toCreditNoticePayload', () => {
  it('toCreditNoticePayloadTest', () => {
    expect(toCreditNoticePayload(notice({ evidence: '  Mail vom 17.04.2026 ' }))).toEqual({
      kind: 'NOTICE',
      effectiveOn: TODAY,
      evidence: 'Mail vom 17.04.2026',
    })
  })
})

// --- proposedUse -----------------------------------------------------------

describe('proposedUse', () => {
  /** The whole remainder, because that is what happens in almost every case. */
  it('proposedUseTest', () => {
    expect(proposedUse('REFUND_ON_REQUEST', 500, TODAY).amount).toBe('500.00')
    expect(proposedUse('REFUND_ON_REQUEST', 500, TODAY).bookingDate).toBe(TODAY)
  })

  it('proposedUseWithNothingLeftTest', () => {
    expect(proposedUse('RELEASE_UNCLAIMED', 0, TODAY).amount).toBe('')
    expect(proposedUse('RELEASE_UNCLAIMED', undefined, TODAY).amount).toBe('')
  })
})

// --- proposedApplication ---------------------------------------------------

describe('proposedApplication', () => {
  /** Whichever runs out first is what can actually be assigned. */
  it('proposedApplicationTest', () => {
    expect(proposedApplication(400, 1250)).toBe('400.00')
    expect(proposedApplication(1250, 400)).toBe('400.00')
  })

  it('proposedApplicationWithNothingLeftTest', () => {
    expect(proposedApplication(400, 0)).toBe('')
    expect(proposedApplication(0, 400)).toBe('')
  })
})

// --- the payloads ----------------------------------------------------------

describe('toAdvancePayload', () => {
  it('toAdvancePayloadTest', () => {
    const body = toAdvancePayload(
      advance({ payerName: ' Meier AG ', currency: 'chf', note: ' Vorschuss ' }), 42)

    expect(body).toEqual({
      partnerId: 42,
      payerName: 'Meier AG',
      amount: 1250,
      currency: 'CHF',
      valueDate: TODAY,
      payerReference: undefined,
      note: 'Vorschuss',
    })
  })

  it('toAdvancePayloadWithBlankTextsTest', () => {
    const body = toAdvancePayload(advance({ payerName: '  ', note: ' ' }), 42)

    expect(body.payerName).toBeUndefined()
    expect(body.note).toBeUndefined()
  })

  /**
   * The account the prepayment books from, trimmed.
   *
   * <p>Empty travels as nothing: where the prepayment books, the complaint has refused it
   * before, and where it does not, nothing is booked anyway (backend ADR-0194). Nothing is
   * guessed from the payment account printed on an invoice.
   */
  it('toAdvancePayloadWithALedgerAccountTest', () => {
    expect(toAdvancePayload(advance({ ledgerAccount: '1020' }), 42).ledgerAccount).toBe('1020')
    expect(toAdvancePayload(advance({ ledgerAccount: ' 1020 ' }), 42).ledgerAccount).toBe('1020')
    expect(toAdvancePayload(advance(), 42).ledgerAccount).toBeUndefined()
  })
})

describe('toCreditUsePayload', () => {
  it('toCreditUsePayloadTest', () => {
    const body = toCreditUsePayload(use({ refundIban: ' CH44 ', note: ' auf Wunsch ' }))

    expect(body.reason).toBe('REFUND_ON_REQUEST')
    expect(body.amount).toBe(500)
    expect(body.refundIban).toBe('CH44')
    expect(body.note).toBe('auf Wunsch')
  })

  /**
   * A release pays nothing out.
   *
   * <p>An account it went to would be a receipt for a payment that never happened. The server
   * refuses it too; this saves the round trip.
   */
  it('toCreditUsePayloadOnAReleaseTest', () => {
    const body = toCreditUsePayload(
      use({ reason: 'RELEASE_UNCLAIMED', refundIban: 'CH4431999123000889012' }))

    expect(body.refundIban).toBeUndefined()
  })

  /**
   * Only a refund names a money account.
   *
   * <p>A release moves nothing in a bank — it books the advances against income by itself —
   * so an account here would say something that did not happen.
   */
  it('toCreditUsePayloadWithALedgerAccountTest', () => {
    expect(toCreditUsePayload(use({ ledgerAccount: '1020' })).ledgerAccount).toBe('1020')
    expect(toCreditUsePayload(use({ ledgerAccount: ' 1020 ' })).ledgerAccount).toBe('1020')
    expect(toCreditUsePayload(use()).ledgerAccount).toBeUndefined()
    expect(toCreditUsePayload(
      use({ reason: 'RELEASE_UNCLAIMED', ledgerAccount: '1020' })).ledgerAccount)
      .toBeUndefined()
  })
})
