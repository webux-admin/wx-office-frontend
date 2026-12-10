import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLEARING_PATH,
  CLEARING_RIGHTS,
  DUNNING_WARNING_DAYS,
  OUTCOME_NAMES,
  assignWithCharges,
  awaitingDetailSentence,
  chargeProofSentence,
  chargesSettlementLabel,
  conflictsKey,
  dunningNotice,
  mayBook,
  offersChargesSettlement,
  remainderOf,
  shouldWarnDunning,
  worklistCountKey,
  worklistKey,
} from './clearing'
import { formatAmount } from './format'
import type { WorklistCount, WorklistRow } from './types'

function count(over: Partial<WorklistCount> = {}): WorklistCount {
  return {
    open: 4,
    toCheck: 1,
    oldestValueDate: '2026-08-01',
    unassignedAmount: 3240.55,
    currencyCode: 'CHF',
    awaitingDetail: 0,
    awaitingDetailUnexpected: 0,
    awaitingDetailAmount: 0,
    ...over,
  }
}

/** 103.10 arrived on an invoice of 108.10, and Chrgs on the statement say the bank kept 5.00. */
function row(over: Partial<WorklistRow> = {}): WorklistRow {
  return {
    id: 42,
    importId: 7,
    accountIban: 'CH4431999123000889012',
    amount: 103.1,
    currencyCode: 'CHF',
    valueDate: '2026-12-03',
    referenceType: 'NONE',
    referenceValid: false,
    state: 'NEW',
    toCheck: false,
    bestDocumentId: 11,
    bestDocumentNumber: 'RE-2026-0418',
    bestConfidence: 'MITTEL',
    bestRemainder: 5,
    proposalCount: 1,
    safe: false,
    chargeProof: { amount: 5, source: 'CHRGS' },
    ...over,
  }
}

/** One batch credit of 48’000.00 on an account resolved externally, nothing else open. */
function waiting(over: Partial<WorklistCount> = {}): WorklistCount {
  return count({
    open: 0,
    oldestValueDate: undefined,
    unassignedAmount: 0,
    currencyCode: undefined,
    awaitingDetail: 1,
    awaitingDetailAmount: 48000,
    awaitingDetailCurrencyCode: 'CHF',
    ...over,
  })
}

describe('awaitingDetailSentence', () => {
  it('awaitingDetailSentenceTest', () => {
    expect(awaitingDetailSentence(waiting())).toBe(
      '1 Sammelbuchung über 48’000.00 CHF wartet auf camt.054.')
  })

  it('awaitingDetailSentenceWithSeveralBatchesTest', () => {
    expect(awaitingDetailSentence(waiting({ awaitingDetail: 3, awaitingDetailAmount: 61250.4 })))
      .toBe('3 Sammelbuchungen über zusammen 61’250.40 CHF warten auf camt.054.')
  })

  /** Where the bank should have resolved the batch itself, the sentence says to check it. */
  it('awaitingDetailSentenceWhenNoneIsExpectedTest', () => {
    expect(awaitingDetailSentence(waiting({ awaitingDetailUnexpected: 1 }))).toBe(
      '1 Sammelbuchung über 48’000.00 CHF ohne Einzelposten — Detailauflösung bei der Bank'
      + ' prüfen.')
  })

  it('awaitingDetailSentenceWithBothKindsTest', () => {
    expect(awaitingDetailSentence(waiting({ awaitingDetail: 3, awaitingDetailUnexpected: 1 })))
      .toBe('3 Sammelbuchungen über zusammen 48’000.00 CHF haben keine Einzelposten: 2 warten'
        + ' auf camt.054, bei 1 ist die Detailauflösung bei der Bank zu prüfen.')
  })

  it('awaitingDetailSentenceWithNothingWaitingTest', () => {
    expect(awaitingDetailSentence(count())).toBeUndefined()
  })

  /** The module is off, or the call failed: nothing to say. */
  it('awaitingDetailSentenceWithoutAnAnswerTest', () => {
    expect(awaitingDetailSentence(undefined)).toBeUndefined()
  })
})

describe('dunningNotice', () => {
  const today = new Date('2026-08-20T10:00:00Z')

  /** The warning of ADR-0043, word for word as before. */
  it('dunningNoticeTest', () => {
    expect(dunningNotice(count(), today)).toBe(
      'Es liegen 4 nicht zugeordnete Zahlungseingänge über zusammen 3’240.55 CHF, der älteste'
      + ' vom 01.08.2026. Darunter kann Geld eines Kunden sein, den diese Liste mahnen will.')
  })

  /** A waiting batch is named at once — it does not wait for the five days. */
  it('dunningNoticeWithABatchAwaitingDetailTest', () => {
    expect(dunningNotice(waiting(), today)).toBe(
      '1 Sammelbuchung über 48’000.00 CHF wartet auf camt.054. Darunter kann Geld eines Kunden'
      + ' sein, den diese Liste mahnen will.')
  })

  it('dunningNoticeWithBothTest', () => {
    const both = count({ awaitingDetail: 1, awaitingDetailAmount: 48000,
      awaitingDetailCurrencyCode: 'CHF' })

    expect(dunningNotice(both, today)).toBe(
      'Es liegen 4 nicht zugeordnete Zahlungseingänge über zusammen 3’240.55 CHF, der älteste'
      + ' vom 01.08.2026. 1 Sammelbuchung über 48’000.00 CHF wartet auf camt.054. Darunter'
      + ' kann Geld eines Kunden sein, den diese Liste mahnen will.')
  })

  /** Yesterday's import, nothing waiting: no warning. */
  it('dunningNoticeWithAFreshImportTest', () => {
    expect(dunningNotice(count({ oldestValueDate: '2026-08-19' }), today)).toBeUndefined()
  })

  it('dunningNoticeWithoutAnAnswerTest', () => {
    expect(dunningNotice(undefined, today)).toBeUndefined()
  })
})

describe('shouldWarnDunning', () => {
  const today = new Date('2026-08-20T10:00:00Z')

  it('shouldWarnDunningTest', () => {
    expect(shouldWarnDunning(count(), today)).toBe(true)
  })

  /** Yesterday's import raises nothing. */
  it('shouldWarnDunningWithAFreshImportTest', () => {
    expect(shouldWarnDunning(count({ oldestValueDate: '2026-08-19' }), today)).toBe(false)
  })

  /** Exactly at the limit is not yet older than it. */
  it('shouldWarnDunningAtTheLimitTest', () => {
    expect(shouldWarnDunning(count({ oldestValueDate: '2026-08-15' }), today)).toBe(false)
    expect(shouldWarnDunning(count({ oldestValueDate: '2026-08-14' }), today)).toBe(true)
  })

  it('shouldWarnDunningWithNothingOpenTest', () => {
    expect(shouldWarnDunning(count({ open: 0 }), today)).toBe(false)
  })

  it('shouldWarnDunningWithoutADateTest', () => {
    expect(shouldWarnDunning(count({ oldestValueDate: undefined }), today)).toBe(false)
  })

  /** The module is off, or the call failed: the mask says nothing at all. */
  it('shouldWarnDunningWithoutAnAnswerTest', () => {
    expect(shouldWarnDunning(undefined, today)).toBe(false)
  })

  it('theLimitIsShorterThanAnyDunningPeriodTest', () => {
    expect(DUNNING_WARNING_DAYS).toBe(5)
  })
})

describe('remainderOf', () => {
  it('remainderOfTest', () => {
    expect(remainderOf(1000, [{ amount: 400 }, { amount: 600 }])).toBe(0)
  })

  it('remainderOfWithNothingSetTest', () => {
    expect(remainderOf(1000, [])).toBe(1000)
  })

  it('remainderOfWithTooMuchSetTest', () => {
    expect(remainderOf(1000, [{ amount: 1200 }])).toBe(-200)
  })

  /** Rappen, not floating dust: 0.1 + 0.2 must not leave a remainder of 3e-17. */
  it('remainderOfRoundsToRappenTest', () => {
    expect(remainderOf(0.3, [{ amount: 0.1 }, { amount: 0.2 }])).toBe(0)
  })

  /** A half-typed number is not a number, and must not turn the remainder into NaN. */
  it('remainderOfWithAHalfTypedAmountTest', () => {
    expect(remainderOf(1000, [{ amount: Number.NaN }])).toBe(1000)
  })
})

describe('mayBook', () => {
  /**
   * The single most important rule of the screen: «erst gleich, dann buchbar» — not «buchen und
   * der Rest wird schon irgendwie».
   */
  it('mayBookTest', () => {
    expect(mayBook(0, false)).toBe(true)
  })

  it('mayBookWithARemainderTest', () => {
    expect(mayBook(0.03, false)).toBe(false)
    expect(mayBook(-12, false)).toBe(false)
  })

  /** A deliberately chosen treatment for the rest frees the button. */
  it('mayBookWithAHandledRestTest', () => {
    expect(mayBook(0.03, true)).toBe(true)
  })

  /** Below half a rappen is nil. */
  it('mayBookAtTheRappenTest', () => {
    expect(mayBook(0.004, false)).toBe(true)
    expect(mayBook(0.005, false)).toBe(false)
  })
})

describe('the catalogue', () => {
  it('everyOutcomeIsNamedTest', () => {
    for (const outcome of ['POSTED', 'SKIPPED', 'FAILED']) {
      expect(OUTCOME_NAMES[outcome]).toBeTruthy()
    }
  })

  /**
   * The collective action carries a right of its own: a run moves many amounts at once, and
   * nobody looks at every figure.
   */
  it('theRunHasItsOwnRightTest', () => {
    expect(CLEARING_RIGHTS.run).toBe('BANKING_MATCH_RUN')
    expect(CLEARING_RIGHTS.run).not.toBe(CLEARING_RIGHTS.assign)
  })

  it('thePathLivesUnderPaymentsTest', () => {
    expect(CLEARING_PATH.startsWith('/zahlungen/')).toBe(true)
  })
})

describe('cache keys', () => {
  it('worklistKeyTest', () => {
    expect(worklistKey(4)).toEqual(['banking-worklist', 4])
    expect(worklistKey(4, '{}')).toEqual(['banking-worklist', 4, '{}'])
  })

  it('worklistCountKeyTest', () => {
    expect(worklistCountKey(4)).toEqual(['banking-worklist-count', 4])
  })

  it('conflictsKeyTest', () => {
    expect(conflictsKey(4, 9)).toEqual(['banking-dunning-conflicts', 4, 9])
  })
})

/** Settling a movement with the bank charges the statement proves (backend ADR-0199). */
describe('offersChargesSettlement', () => {
  it('offersChargesSettlementTest', () => {
    expect(offersChargesSettlement(row(), true, true)).toBe(true)
  })

  /** No proof, no offer: the same 5.00 short is an underpayment and stays open. */
  it('offersChargesSettlementWithoutProofTest', () => {
    expect(offersChargesSettlement(row({ chargeProof: undefined }), true, true)).toBe(false)
  })

  /** Recording payments is not the right to write charges off — and the other way round. */
  it('offersChargesSettlementWithoutBothRightsTest', () => {
    expect(offersChargesSettlement(row(), true, false)).toBe(false)
    expect(offersChargesSettlement(row(), false, true)).toBe(false)
  })

  /** Several proposals: nothing is chosen, so nothing is settled in one click either. */
  it('offersChargesSettlementWithSeveralProposalsTest', () => {
    expect(offersChargesSettlement(row({ proposalCount: 2 }), true, true)).toBe(false)
  })

  it('offersChargesSettlementWithoutAnInvoiceTest', () => {
    expect(offersChargesSettlement(row({ bestDocumentId: undefined }), true, true)).toBe(false)
  })

  it('offersChargesSettlementOnAnAssignedMovementTest', () => {
    expect(offersChargesSettlement(row({ state: 'MATCHED' }), true, true)).toBe(false)
  })

  it('theChargesWantTheWriteOffRightTest', () => {
    expect(CLEARING_RIGHTS.writeOff).toBe('INVOICE_WRITE_OFF')
    expect(CLEARING_RIGHTS.writeOff).not.toBe(CLEARING_RIGHTS.assign)
  })
})

describe('chargesSettlementLabel', () => {
  it('chargesSettlementLabelTest', () => {
    expect(chargesSettlementLabel({ amount: 5, source: 'CHRGS' }, 'CHF')).toBe(
      'Ausgleich mit Bankspesen CHF 5.00',
    )
  })

  /** One rappen and a four-digit amount: both to the rappen, with the Swiss separator. */
  it('chargesSettlementLabelAtTheEdgesTest', () => {
    expect(chargesSettlementLabel({ amount: 0.01, source: 'INSTD_AMT' }, 'EUR')).toBe(
      'Ausgleich mit Bankspesen EUR 0.01',
    )
    expect(chargesSettlementLabel({ amount: 1250, source: 'CHRGS' }, 'CHF')).toBe(
      `Ausgleich mit Bankspesen CHF ${formatAmount(1250)}`,
    )
  })
})

describe('chargeProofSentence', () => {
  it('chargeProofSentenceTest', () => {
    expect(chargeProofSentence({ amount: 5, source: 'CHRGS' }, 'CHF')).toBe(
      'Der Bankauszug weist CHF 5.00 Bankspesen aus, im Betrag enthalten (Chrgs).',
    )
  })

  it('chargeProofSentenceByTheInstructedAmountTest', () => {
    const sentence = chargeProofSentence({ amount: 7.5, source: 'INSTD_AMT' }, 'CHF')

    expect(sentence).toContain('CHF 7.50 mehr')
    expect(sentence).toContain('(InstdAmt)')
  })
})

describe('assignWithCharges', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('assignWithChargesTest', async () => {
    const sent: { url: string; method?: string; body: unknown }[] = []
    vi.stubGlobal('document', { cookie: '' })
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      sent.push({
        url,
        method: init?.method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      })
      return Promise.resolve(
        new Response(
          JSON.stringify([
            { id: 1, documentId: 11, amount: 103.1, currencyCode: 'CHF' },
            { id: 2, documentId: 11, amount: 5, currencyCode: 'CHF' },
          ]),
          { status: 201 },
        ),
      )
    })

    const written = await assignWithCharges(4, 42, 11)

    expect(sent).toEqual([
      {
        url: '/api/tenants/4/banking/transactions/42/assignment-with-charges',
        method: 'POST',
        body: { documentId: 11 },
      },
    ])
    expect(written.map((line) => line.amount)).toEqual([103.1, 5])
  })

  /** The proof no longer explains the rest: the server's sentence reaches the mask. */
  it('assignWithChargesRefusedTest', async () => {
    vi.stubGlobal('document', { cookie: '' })
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: 'nur was sie auf den Rappen erklären' }), {
          status: 409,
        }),
      ),
    )

    await expect(assignWithCharges(4, 42, 11)).rejects.toThrow('auf den Rappen')
  })
})
