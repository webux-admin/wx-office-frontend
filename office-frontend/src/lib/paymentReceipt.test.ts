// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { PAYMENT_RECEIPT_RIGHTS, RECEIPT_POSTINGS, postPaymentReceipt } from './paymentReceipt'

/**
 * The late booking of a receipt, «Geldkonto nachtragen» (backend ADR-0194): its right, its
 * words and its call.
 */

describe('paymentReceipt', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /**
   * Naming the money account late is a booking, so it runs on the right of the catch-up run and
   * not on the one that records the money.
   */
  it('paymentReceiptRightsTest', () => {
    expect(PAYMENT_RECEIPT_RIGHTS.read).toBe('INVOICE_READ')
    expect(PAYMENT_RECEIPT_RIGHTS.record).toBe('INVOICE_PAYMENT_RECORD')
    expect(PAYMENT_RECEIPT_RIGHTS.post).toBe('ACCOUNTING_POST')
  })

  /** Every answer of the books has German words, so no code reaches a screen. */
  it('receiptPostingsTest', () => {
    expect(RECEIPT_POSTINGS.POSTED).toBe('gebucht')
    expect(RECEIPT_POSTINGS.UNPOSTED).toBe('fehlt auf 2030')
    expect(RECEIPT_POSTINGS.NOT_KEPT).toBe('ausserhalb der Bücher')
  })

  /** A `POST` under the receipt with the account and nothing else; the answer is the receipt. */
  it('postPaymentReceiptTest', async () => {
    let sent: { url: string; method?: string; body: unknown } | undefined
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      sent = { url, method: init?.method, body: JSON.parse(String(init?.body)) }
      return Promise.resolve(
        new Response(JSON.stringify({ id: 31, posting: 'POSTED', ledgerAccount: '1020' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    })

    const receipt = await postPaymentReceipt(7, 31, '1020')

    expect(sent?.url).toBe('/api/tenants/7/payment-receipts/31/posting')
    expect(sent?.method).toBe('POST')
    expect(sent?.body).toEqual({ ledgerAccount: '1020' })
    expect(receipt.posting).toBe('POSTED')
  })

  /** An account other than the one stored with the receipt is refused at the field. */
  it('postPaymentReceiptWithAnotherAccountTest', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            detail: 'Der Zahlungseingang nennt das Geldkonto 1020.',
            errors: [
              { field: 'ledgerAccount', message: 'Der Zahlungseingang nennt das Geldkonto 1020.' },
            ],
          }),
          { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )

    const failure = await postPaymentReceipt(7, 31, '1000').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(ApiError)
    expect((failure as ApiError).status).toBe(400)
  })
})
