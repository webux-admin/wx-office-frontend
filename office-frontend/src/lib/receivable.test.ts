// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  PAYMENT_KINDS,
  PAYMENT_KIND_ORDER,
  REDUCES_CONSIDERATION,
  creditSurplus,
  offeredPaymentKinds,
  openState,
  paymentLabel,
  creditedAfterTheMoney,
  surplusParts,
  isReversibleOnItsOwn,
  stillCounts,
} from './receivable'
import type { Payment, PaymentKind } from './types'

/** One settlement line, with only the parts these functions look at filled in properly. */
function line(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 1,
    documentId: 7,
    kind: 'PAYMENT',
    amount: 100,
    currency: 'CHF',
    valueDate: '2026-08-20',
    originalAmount: 100,
    originalCurrency: 'CHF',
    exchangeRate: 1,
    exchangeRateUnit: 1,
    source: 'MANUAL',
    recordedAt: '2026-08-20T09:15:00Z',
    recordedBy: 'anna',
    ...overrides,
  }
}

describe('openState', () => {
  it('openStateTest', () => {
    expect(openState(250)).toBe('open')
  })

  it('openStateWhenSettledTest', () => {
    expect(openState(0)).toBe('settled')
  })

  it('openStateWhenOverpaidTest', () => {
    expect(openState(-0.2)).toBe('credit')
  })

  /** Absent is not the same as zero for the backend, but on screen both read «nothing open». */
  it('openStateWithoutAnAmountTest', () => {
    expect(openState(undefined)).toBe('settled')
  })

  it('openStateOfATinyDebtTest', () => {
    expect(openState(0.01)).toBe('open')
  })

  it('openStateOfATinyCreditTest', () => {
    expect(openState(-0.01)).toBe('credit')
  })
})

describe('stillCounts', () => {
  it('stillCountsTest', () => {
    expect(stillCounts(line())).toBe(true)
  })

  it('stillCountsOfAReversedLineTest', () => {
    expect(stillCounts(line({ reversedByPaymentId: 2 }))).toBe(false)
  })

  it('stillCountsOfACounterLineTest', () => {
    expect(stillCounts(line({ id: 2, amount: -100, reversesPaymentId: 1 }))).toBe(false)
  })
})

describe('isReversibleOnItsOwn', () => {
  it('isReversibleOnItsOwnTest', () => {
    expect(isReversibleOnItsOwn(line())).toBe(true)
  })

  /** It goes back with the Storno of the Gutschrift, never on its own (backend ADR-0155). */
  it('isReversibleOnItsOwnOfACreditNoteLineTest', () => {
    expect(isReversibleOnItsOwn(line({ kind: 'CREDIT', creditNoteId: 12 }))).toBe(false)
  })

  it('isReversibleOnItsOwnOfACounterLineTest', () => {
    expect(isReversibleOnItsOwn(line({ id: 2, amount: -100, reversesPaymentId: 1 }))).toBe(false)
  })
})

describe('surplusParts', () => {
  /** 1’010.00 paid on 1’000.00, then 100.00 credited: 100.00 and 10.00. */
  it('surplusPartsTest', () => {
    const payments = [line({ amount: 1010 }),
      line({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 12 })]

    expect(surplusParts(110, payments)).toEqual({ fromCreditNotes: 100, overpaid: 10 })
  })

  /** Paid in full, then 125.00 credited: all of it comes out of the Gutschrift. */
  it('surplusPartsOutOfAGutschriftOnlyTest', () => {
    const payments = [line({ amount: 1250 }),
      line({ id: 2, kind: 'CREDIT', amount: 125, creditNoteId: 12 })]

    expect(surplusParts(125, payments)).toEqual({ fromCreditNotes: 125, overpaid: 0 })
  })

  /** Paid 900.00 on 1’000.00, then 150.00 credited: 50.00 over, all from the Gutschrift. */
  it('surplusPartsSmallerThanTheGutschriftTest', () => {
    const payments = [line({ amount: 900 }),
      line({ id: 2, kind: 'CREDIT', amount: 150, creditNoteId: 12 })]

    expect(surplusParts(50, payments)).toEqual({ fromCreditNotes: 50, overpaid: 0 })
  })

  /** An ordinary overpayment, no Gutschrift anywhere. */
  it('surplusPartsWithAnOverpaymentOnlyTest', () => {
    expect(surplusParts(0.4, [line({ amount: 1297.6 })])).toEqual({ fromCreditNotes: 0,
      overpaid: 0.4 })
  })

  it('surplusPartsWithoutASurplusTest', () => {
    expect(surplusParts(0, [])).toEqual({ fromCreditNotes: 0, overpaid: 0 })
  })

  /**
   * 1’010.00 paid on 1’000.00, 100.00 credited and paid back: what is left is the 10.00 paid
   * too much, not a credit out of the Gutschrift.
   */
  it('surplusPartsAfterTheRefundOfTheGutschriftTest', () => {
    const payments = [line({ amount: 1010 }),
      line({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 12 }),
      line({ id: 3, amount: -100 })]

    expect(surplusParts(10, payments)).toEqual({ fromCreditNotes: 0, overpaid: 10 })
  })

  /** Paid back only in part: the rest of the Gutschrift is still the customer's credit. */
  it('surplusPartsAfterAPartialRefundTest', () => {
    const payments = [line({ amount: 1010 }),
      line({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 12 }),
      line({ id: 3, amount: -60 })]

    expect(surplusParts(50, payments)).toEqual({ fromCreditNotes: 40, overpaid: 10 })
  })

  /** The Gutschrift was reversed: its line and the counter line no longer count. */
  it('surplusPartsAfterTheStornoOfTheGutschriftTest', () => {
    const payments = [
      line({ amount: 1010 }),
      line({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 12, reversedByPaymentId: 3 }),
      line({ id: 3, kind: 'CREDIT', amount: -100, reversesPaymentId: 2 }),
    ]

    expect(surplusParts(10, payments)).toEqual({ fromCreditNotes: 0, overpaid: 10 })
  })
})

describe('the kind catalogue', () => {
  /**
   * Every kind has a name, or a settlement line would show up unnamed.
   *
   * <p>The picker is a shorter list than the catalogue and has to stay one: the three kinds
   * a write-off produces — Bankspesen, Kursdifferenz and eine einbehaltene Überzahlung —
   * arise from the write-off dialog and never from recording a payment (backend ADR-0101).
   */
  it('paymentKindsNameEveryKindTest', () => {
    const named = Object.keys(PAYMENT_KINDS) as PaymentKind[]

    for (const kind of PAYMENT_KIND_ORDER) expect(named).toContain(kind)
    expect(named).toContain('BANK_CHARGE')
    expect(named).toContain('EXCHANGE_DIFFERENCE')
    expect(named).toContain('OVERPAYMENT_KEPT')
  })

  /**
   * Two kinds became choosable with the foreign-currency payment, and two stayed out.
   *
   * <p>`BANK_CHARGE` and `EXCHANGE_DIFFERENCE` close what a conversion leaves over — the
   * bank keeps its fee on the way, and the rate moves between invoice and payment. Neither
   * reduces the agreed consideration (MWSTV Art. 45 and Art. 46), which is why they are
   * offered here and still absent from `REDUCES_CONSIDERATION` (backend ADR-0106).
   *
   * <p>`OVERPAYMENT_KEPT` and `ADVANCE_APPLIED` stay out: the first is a decision with a
   * ceiling and belongs in the write-off dialog (ADR-0039), the second comes into being only
   * through the credit screen (backend ADR-0104).
   */
  it('paymentKindOrderOffersWhatAConversionLeavesTest', () => {
    expect(PAYMENT_KIND_ORDER).toContain('BANK_CHARGE')
    expect(PAYMENT_KIND_ORDER).toContain('EXCHANGE_DIFFERENCE')
    expect(PAYMENT_KIND_ORDER).not.toContain('OVERPAYMENT_KEPT')
    expect(PAYMENT_KIND_ORDER).not.toContain('ADVANCE_APPLIED')
    // And neither of the two newcomers ever became an Entgeltsminderung.
    expect(REDUCES_CONSIDERATION).not.toContain('BANK_CHARGE')
    expect(REDUCES_CONSIDERATION).not.toContain('EXCHANGE_DIFFERENCE')
  })

  /** A Gutschrift is a document of its own and no kind of payment (backend ADR-0155). */
  it('paymentKindOrderWithoutCreditTest', () => {
    expect(PAYMENT_KIND_ORDER).not.toContain('CREDIT')
  })

  it('paymentKindOrderStartsWithTheEverydayCaseTest', () => {
    expect(PAYMENT_KIND_ORDER[0]).toBe('PAYMENT')
  })

  /**
   * The kinds that carry a VAT consequence under MWSTG Art. 41.
   *
   * <p>`ROUNDING` is among them since the write-off was built: Swiss law knows no statutory
   * threshold in francs, and a later exemption removes rows while a correction caught up
   * afterwards has to invent them (backend ADR-0101).
   */
  it('reducesConsiderationTest', () => {
    expect([...REDUCES_CONSIDERATION].sort()).toEqual([
      'CREDIT',
      'DISCOUNT',
      'OVERPAYMENT_KEPT',
      'ROUNDING',
      'WRITE_OFF',
    ])
  })

  /** Money that arrived, and the two that close the item without touching the price. */
  it('reducesConsiderationExcludesMoneyAndFeesTest', () => {
    expect(REDUCES_CONSIDERATION).not.toContain('PAYMENT')
    expect(REDUCES_CONSIDERATION).not.toContain('BANK_CHARGE')
    expect(REDUCES_CONSIDERATION).not.toContain('EXCHANGE_DIFFERENCE')
  })

  /**
   * A Wertgutschein pays, it does not reduce: the picker offers it right after the payment, and
   * it carries no VAT consequence (backend ADR-0190).
   */
  it('paymentKindOrderOffersTheVoucherTest', () => {
    expect(PAYMENT_KINDS.VOUCHER).toBe('Gutschein')
    expect(PAYMENT_KIND_ORDER.slice(0, 2)).toEqual(['PAYMENT', 'VOUCHER'])
    expect(REDUCES_CONSIDERATION).not.toContain('VOUCHER')
  })
})

describe('offeredPaymentKinds', () => {
  it('offeredPaymentKindsTest', () => {
    expect(offeredPaymentKinds(true)).toEqual(PAYMENT_KIND_ORDER)
  })

  /** On an invoice in euros a voucher is refused by the backend, so it is not offered either. */
  it('offeredPaymentKindsInAnotherCurrencyTest', () => {
    const offered = offeredPaymentKinds(false)

    expect(offered).not.toContain('VOUCHER')
    expect(offered).toEqual(PAYMENT_KIND_ORDER.filter((kind) => kind !== 'VOUCHER'))
  })
})

describe('paymentLabel', () => {
  it('paymentLabelTest', () => {
    expect(paymentLabel(line({ kind: 'VOUCHER', voucherNumber: '2026-0042' })))
      .toBe('Gutschein 2026-0042')
  })

  /** The counter line carries the number too, so the list says which voucher went back. */
  it('paymentLabelOfACounterLineTest', () => {
    expect(paymentLabel(line({
      kind: 'VOUCHER', voucherNumber: '2026-0042', amount: -50, reversesPaymentId: 3,
    }))).toBe('Gutschein 2026-0042')
  })

  it('paymentLabelWithoutAVoucherNumberTest', () => {
    expect(paymentLabel(line())).toBe('Zahlung')
    expect(paymentLabel(line({ kind: 'DISCOUNT' }))).toBe('Skonto')
  })
})

describe('creditSurplus', () => {
  afterEach(() => vi.unstubAllGlobals())

  function answer(status: number, body: unknown) {
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  }

  /** A `POST` under the Rechnung; the answer is the receipts the credit stands on. */
  it('creditSurplusTest', async () => {
    let sent: { url: string; method?: string; body: unknown } | undefined
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      sent = { url, method: init?.method, body: JSON.parse(String(init?.body)) }
      return answer(201, [{ id: 31 }])
    })

    const receipts = await creditSurplus(7, 42, { amount: 200 })

    expect(sent).toEqual({
      url: '/api/tenants/7/invoices/42/surplus-credit',
      method: 'POST',
      body: { amount: 200 },
    })
    expect(receipts.map(({ id }) => id)).toEqual([31])
  })

  /** The dialog reads the field to know that it has to ask for the money account. */
  it('creditSurplusWithoutAMoneyAccountTest', async () => {
    const message = 'Geben Sie das Geldkonto an.'
    vi.stubGlobal('fetch', () =>
      answer(400, { detail: message, errors: [{ field: 'ledgerAccount', message }] }),
    )

    const failure = await creditSurplus(7, 42, { amount: 200 }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(ApiError)
    expect((failure as ApiError).status).toBe(400)
  })
})

describe('creditedAfterTheMoney', () => {
  it('creditedAfterTheMoneyTest', () => {
    expect(
      creditedAfterTheMoney([
        line({ id: 1, amount: 1010 }),
        line({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 21 }),
      ]),
    ).toBe(true)
  })

  /** The Gutschrift lowered what was still open; what was paid twice afterwards is no refund. */
  it('creditedAfterTheMoneyWithALaterPaymentTest', () => {
    expect(
      creditedAfterTheMoney([
        line({ id: 1, kind: 'CREDIT', amount: 100, creditNoteId: 21 }),
        line({ id: 2, amount: 900 }),
        line({ id: 3, amount: 900 }),
      ]),
    ).toBe(false)
  })

  it('creditedAfterTheMoneyAfterTheRefundTest', () => {
    expect(
      creditedAfterTheMoney([
        line({ id: 1, amount: 1010 }),
        line({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 21 }),
        line({ id: 3, amount: -100 }),
      ]),
    ).toBe(false)
  })

  it('creditedAfterTheMoneyWithoutAStandingGutschriftTest', () => {
    expect(creditedAfterTheMoney([])).toBe(false)
    expect(
      creditedAfterTheMoney([
        line({ id: 1, amount: 1010 }),
        line({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 21, reversedByPaymentId: 3 }),
        line({ id: 3, kind: 'CREDIT', amount: -100, reversesPaymentId: 2 }),
      ]),
    ).toBe(false)
  })
})
