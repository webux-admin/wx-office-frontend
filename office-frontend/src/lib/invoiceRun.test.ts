import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnauthorizedError } from './api'
import { formatAmount } from './format'
import {
  INVOICE_RUN_PORTION,
  askInPortions,
  fetchFinalisePreview,
  fetchMailPreview,
  finaliseActionText,
  finalisePreviewUrl,
  finaliseResultText,
  finaliseRunUrl,
  invoiceLabel,
  invoiceCountText,
  issuableCount,
  issueOrder,
  issuedNumbersText,
  mailActionText,
  mailPreviewUrl,
  mailResultText,
  mailRunUrl,
  mailableCount,
  mayIssueMany,
  maySendMany,
  mergeFinalisePreviews,
  mergeFinaliseResults,
  mergeMailPreviews,
  mergeMailResults,
  portionsOf,
  runFinalise,
  runMail,
  totalsText,
  withPreviewLeft,
} from './invoiceRun'
import type {
  InvoiceFinaliseIssued,
  InvoiceFinaliseOutlook,
  InvoiceFinalisePreview,
  InvoiceFinalisePreviewLine,
  InvoiceFinaliseResult,
  InvoiceMailOutlook,
  InvoiceMailPreview,
  InvoiceMailResult,
} from './types'

function line(documentId: number, outlook: InvoiceFinaliseOutlook): InvoiceFinalisePreviewLine {
  return { documentId, outlook, currency: 'CHF', totalGross: 100, notices: [] }
}

function issued(documentId: number, documentNumber: string): InvoiceFinaliseIssued {
  return {
    documentId,
    documentNumber,
    partnerId: 11,
    recipientName: 'Muster AG',
    documentDate: '2026-11-30',
    currency: 'CHF',
    totalGross: 1081,
  }
}

function mailPreview(...outlooks: InvoiceMailOutlook[]): InvoiceMailPreview {
  return { lines: outlooks.map((outlook, index) => ({ documentId: index + 1, outlook })) }
}

const EMPTY_RESULT: InvoiceFinaliseResult = { issued: [], skipped: [], failed: [] }
const EMPTY_MAIL: InvoiceMailResult = { queued: [], withoutAddress: [], skipped: [], failed: [] }

function manyIds(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1)
}

function holding(...rights: string[]) {
  return (permission: string) => rights.includes(permission)
}

/**
 * Answers the n-th request with what `answer` returns; `null` answers a broken request.
 *
 * @returns the requests sent, filled as they come
 */
function stubFetch(answer: (index: number) => unknown) {
  const sent: { url: string; body: unknown }[] = []
  vi.stubGlobal('document', { cookie: '' })
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const answered = answer(sent.length)
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    sent.push({ url, body })
    return Promise.resolve(
      answered === null
        ? new Response(JSON.stringify({ detail: 'Zeitüberschreitung' }), { status: 504 })
        : new Response(JSON.stringify(answered), { status: 200 }),
    )
  })
  return sent
}

afterEach(() => vi.unstubAllGlobals())

/** Issuing many invoice drafts and sending them: portions, joins and wording (ADR-0099). */
describe('invoiceRun', () => {
  it('urlsTest', () => {
    expect(finalisePreviewUrl(7)).toBe('/api/tenants/7/invoice-finalise-run/preview')
    expect(finaliseRunUrl(7)).toBe('/api/tenants/7/invoice-finalise-run')
    expect(mailPreviewUrl(7)).toBe('/api/tenants/7/outbox/invoice-batch/preview')
    expect(mailRunUrl(7)).toBe('/api/tenants/7/outbox/invoice-batch')
  })

  // --- portionsOf ---------------------------------------------------------------------------

  it('portionsOfTest', () => {
    expect(portionsOf([5, 3, 9, 1, 7], 2)).toEqual([[5, 3], [9, 1], [7]])
  })

  it('portionsOfWithTheDefaultSizeTest', () => {
    const ids = Array.from({ length: INVOICE_RUN_PORTION + 1 }, (_, index) => index + 1)

    const portions = portionsOf(ids)

    expect(portions.map((portion) => portion.length)).toEqual([INVOICE_RUN_PORTION, 1])
    expect(portions.flat()).toEqual(ids)
  })

  it('portionsOfEdgeCasesTest', () => {
    expect(portionsOf([], 50)).toEqual([])
    expect(portionsOf([4], 50)).toEqual([[4]])
    expect(portionsOf([1, 2], 2)).toEqual([[1, 2]])
    expect(portionsOf([1, 2], 1)).toEqual([[1], [2]])
  })

  it('portionsOfWithAWrongSizeTest', () => {
    expect(() => portionsOf([1], 0)).toThrow(RangeError)
    expect(() => portionsOf([1], -3)).toThrow(RangeError)
    expect(() => portionsOf([1], 1.5)).toThrow(RangeError)
  })

  // --- askInPortions --------------------------------------------------------------------------

  it('askInPortionsTest', async () => {
    const asked: number[][] = []
    const answered: number[] = []

    const done = await askInPortions(
      [1, 2, 3, 4, 5],
      (portion) => {
        asked.push(portion)
        return Promise.resolve(portion.length)
      },
      (count) => answered.push(count),
      2,
    )

    expect(asked).toEqual([[1, 2], [3, 4], [5]])
    expect(answered).toEqual([2, 4, 5])
    expect(done).toEqual({ answers: [2, 2, 1], unanswered: [], error: null })
  })

  it('askInPortionsWithNothingToAskTest', async () => {
    let called = false

    const done = await askInPortions([], () => {
      called = true
      return Promise.resolve(1)
    })

    expect(called).toBe(false)
    expect(done.answers).toEqual([])
  })

  it('askInPortionsStopsAtABrokenPortionTest', async () => {
    const broken = new Error('Verbindung unterbrochen')
    const asked: number[][] = []

    const done = await askInPortions(
      [1, 2, 3, 4, 5],
      (portion) => {
        asked.push(portion)
        return portion[0] === 3 ? Promise.reject(broken) : Promise.resolve(portion[0])
      },
      undefined,
      2,
    )

    expect(asked).toEqual([[1, 2], [3, 4]])
    expect(done).toEqual({ answers: [1], unanswered: [3, 4, 5], error: broken })
  })

  it('askInPortionsWithoutAnyAnswerTest', async () => {
    const broken = new Error('Verbindung unterbrochen')

    await expect(askInPortions([1, 2], () => Promise.reject(broken))).rejects.toBe(broken)
  })

  it('askInPortionsWithoutASessionTest', async () => {
    const ask = (portion: number[]) =>
      portion[0] === 2 ? Promise.reject(new UnauthorizedError()) : Promise.resolve(1)

    await expect(askInPortions([1, 2], ask, undefined, 1)).rejects.toBeInstanceOf(
      UnauthorizedError,
    )
  })

  // --- merging ---------------------------------------------------------------------------------

  it('mergeFinalisePreviewsTest', () => {
    const first: InvoiceFinalisePreview = {
      lines: [line(1, 'ISSUE'), line(2, 'ISSUE')],
      totals: [
        { currency: 'CHF', count: 1, totalGross: 1250.1 },
        { currency: 'EUR', count: 1, totalGross: 480.1 },
      ],
    }
    const second: InvoiceFinalisePreview = {
      lines: [line(3, 'ISSUE')],
      totals: [{ currency: 'CHF', count: 1, totalGross: 0.2 }],
    }

    const merged = mergeFinalisePreviews([first, second])

    expect(merged.lines.map((entry) => entry.documentId)).toEqual([1, 2, 3])
    expect(merged.totals).toEqual([
      { currency: 'CHF', count: 2, totalGross: 1250.3 },
      { currency: 'EUR', count: 1, totalGross: 480.1 },
    ])
  })

  it('mergeFinalisePreviewsWithoutPreviewsTest', () => {
    expect(mergeFinalisePreviews([])).toEqual({ lines: [], totals: [] })
  })

  it('mergeFinaliseResultsTest', () => {
    const merged = mergeFinaliseResults([
      { issued: [issued(1, 'RE-2026-0001')], skipped: [], failed: [] },
      {
        issued: [issued(2, 'RE-2026-0002')],
        skipped: [{ documentId: 3, message: 'schon ausgestellt' }],
        failed: [{ documentId: 4, message: 'Satzwechsel' }],
      },
    ])

    expect(merged.issued.map((entry) => entry.documentNumber)).toEqual([
      'RE-2026-0001',
      'RE-2026-0002',
    ])
    expect(merged.skipped).toHaveLength(1)
    expect(merged.failed).toEqual([{ documentId: 4, message: 'Satzwechsel' }])
  })

  it('mergeFinaliseResultsWithUnansweredPortionsTest', () => {
    const merged = mergeFinaliseResults([EMPTY_RESULT], [8, 9], 'Nicht ausgestellt: Zeitüberschreitung')

    expect(merged.failed).toEqual([
      { documentId: 8, message: 'Nicht ausgestellt: Zeitüberschreitung' },
      { documentId: 9, message: 'Nicht ausgestellt: Zeitüberschreitung' },
    ])
  })

  it('mergeMailPreviewsTest', () => {
    expect(mergeMailPreviews([mailPreview('MAIL'), mailPreview('NO_ADDRESS')]).lines.map(
      (entry) => entry.outlook,
    )).toEqual(['MAIL', 'NO_ADDRESS'])
    expect(mergeMailPreviews([])).toEqual({ lines: [] })
  })

  it('mergeMailResultsTest', () => {
    const merged = mergeMailResults(
      [
        {
          queued: [
            { documentId: 1, documentNumber: 'RE-1', recipient: 'a@example.ch', messageId: 5 },
          ],
          withoutAddress: [{ documentId: 2, message: 'zum Drucken' }],
          skipped: [],
          failed: [],
        },
        { ...EMPTY_MAIL, skipped: [{ documentId: 3, message: 'im Postausgang' }] },
      ],
      [4],
      'Nicht gesendet',
    )

    expect(merged.queued).toHaveLength(1)
    expect(merged.withoutAddress).toHaveLength(1)
    expect(merged.skipped).toHaveLength(1)
    expect(merged.failed).toEqual([{ documentId: 4, message: 'Nicht gesendet' }])
  })

  it('withPreviewLeftTest', () => {
    const preview: InvoiceFinalisePreview = {
      lines: [
        line(1, 'ISSUE'),
        { ...line(2, 'REFUSE'), recipientName: 'Keller GmbH', reason: 'Satzwechsel' },
        { ...line(3, 'SKIP'), documentNumber: 'RE-2026-0003', reason: 'schon ausgestellt' },
      ],
      totals: [],
    }

    const result = withPreviewLeft({ ...EMPTY_RESULT, issued: [issued(1, 'RE-1')] }, preview)

    expect(result.issued).toHaveLength(1)
    expect(result.failed).toMatchObject([
      { documentId: 2, recipientName: 'Keller GmbH', message: 'Satzwechsel' },
    ])
    expect(result.skipped).toMatchObject([
      { documentId: 3, documentNumber: 'RE-2026-0003', message: 'schon ausgestellt' },
    ])
  })

  it('withPreviewLeftWithEverythingIssuableTest', () => {
    const preview: InvoiceFinalisePreview = { lines: [line(1, 'ISSUE')], totals: [] }

    expect(withPreviewLeft(EMPTY_RESULT, preview)).toEqual(EMPTY_RESULT)
  })

  // --- requests --------------------------------------------------------------------------------

  it('fetchFinalisePreviewTest', async () => {
    const sent = stubFetch(() => ({ lines: [line(1, 'ISSUE')], totals: [] }))

    const preview = await fetchFinalisePreview(7, [1])

    expect(sent).toEqual([
      { url: '/api/tenants/7/invoice-finalise-run/preview', body: { documentIds: [1] } },
    ])
    expect(preview.lines).toHaveLength(1)
  })

  it('fetchFinalisePreviewWithABrokenPortionTest', async () => {
    stubFetch((index) => (index === 0 ? { lines: [], totals: [] } : null))

    await expect(fetchFinalisePreview(7, manyIds(INVOICE_RUN_PORTION + 1))).rejects.toThrow(
      'Zeitüberschreitung',
    )
  })

  it('runFinaliseTest', async () => {
    const sent = stubFetch(() => ({ ...EMPTY_RESULT, issued: [issued(1, 'RE-2026-0001')] }))
    const preview: InvoiceFinalisePreview = {
      lines: [line(1, 'ISSUE'), { ...line(2, 'REFUSE'), reason: 'Satzwechsel' }],
      totals: [],
    }

    const result = await runFinalise(7, preview)

    expect(sent).toEqual([{ url: '/api/tenants/7/invoice-finalise-run', body: { documentIds: [1] } }])
    expect(issuedNumbersText(result)).toBe('RE-2026-0001')
    expect(result.failed).toMatchObject([{ documentId: 2, message: 'Satzwechsel' }])
  })

  it('runFinaliseWithABrokenPortionTest', async () => {
    stubFetch((index) => (index === 0 ? EMPTY_RESULT : null))
    const ids = manyIds(INVOICE_RUN_PORTION + 1)
    const done: number[] = []

    const result = await runFinalise(
      7,
      { lines: ids.map((id) => line(id, 'ISSUE')), totals: [] },
      (count) => done.push(count),
    )

    expect(done).toEqual([INVOICE_RUN_PORTION])
    expect(result.failed).toEqual([
      {
        documentId: INVOICE_RUN_PORTION + 1,
        message: 'Ohne Antwort des Servers (Zeitüberschreitung). Den Beleg öffnen und prüfen.',
      },
    ])
  })

  it('runFinaliseWithoutAnyAnswerTest', async () => {
    stubFetch(() => null)

    await expect(runFinalise(7, { lines: [line(1, 'ISSUE')], totals: [] })).rejects.toThrow(
      'Zeitüberschreitung',
    )
  })

  it('fetchMailPreviewTest', async () => {
    const sent = stubFetch(() => mailPreview('MAIL'))

    expect((await fetchMailPreview(7, [4])).lines).toHaveLength(1)
    expect(sent[0].url).toBe('/api/tenants/7/outbox/invoice-batch/preview')
  })

  it('fetchMailPreviewWithABrokenPortionTest', async () => {
    stubFetch((index) => (index === 0 ? mailPreview('MAIL') : null))

    await expect(fetchMailPreview(7, manyIds(INVOICE_RUN_PORTION + 1))).rejects.toThrow(
      'Zeitüberschreitung',
    )
  })

  it('runMailTest', async () => {
    const sent = stubFetch(() => EMPTY_MAIL)

    expect(await runMail(7, [4, 5])).toEqual(EMPTY_MAIL)
    expect(sent).toEqual([
      { url: '/api/tenants/7/outbox/invoice-batch', body: { documentIds: [4, 5] } },
    ])
  })

  it('runMailWithABrokenPortionTest', async () => {
    stubFetch((index) => (index === 0 ? EMPTY_MAIL : null))

    const result = await runMail(7, manyIds(INVOICE_RUN_PORTION + 2))

    expect(result.failed.map((left) => left.documentId)).toEqual([
      INVOICE_RUN_PORTION + 1,
      INVOICE_RUN_PORTION + 2,
    ])
  })

  it('runMailWithoutAnyAnswerTest', async () => {
    stubFetch(() => null)

    await expect(runMail(7, [4])).rejects.toThrow('Zeitüberschreitung')
  })

  // --- rights and order ------------------------------------------------------------------------

  it('mayIssueManyTest', () => {
    expect(mayIssueMany(holding('INVOICE_FINALISE_RUN', 'INVOICE_READ'))).toBe(true)
    expect(mayIssueMany(holding('INVOICE_FINALISE', 'INVOICE_READ'))).toBe(false)
    expect(mayIssueMany(holding('INVOICE_FINALISE_RUN'))).toBe(false)
  })

  it('maySendManyTest', () => {
    expect(maySendMany(holding('OUTBOX_SEND', 'INVOICE_READ'), () => true)).toBe(true)
    expect(maySendMany(holding('OUTBOX_SEND', 'INVOICE_READ'), () => false)).toBe(false)
    expect(maySendMany(holding('INVOICE_READ'), () => true)).toBe(false)
    expect(maySendMany(holding('OUTBOX_SEND'), () => true)).toBe(false)
  })

  it('issueOrderTest', () => {
    expect(
      issueOrder([
        { id: 4, documentDate: '2026-11-30', partnerName: 'Zürcher AG' },
        { id: 3, documentDate: '2026-11-30', partnerName: 'Ämtli GmbH' },
        { id: 2, documentDate: '2026-10-31', partnerName: 'Zürcher AG' },
        { id: 1, documentDate: '2026-11-30', partnerName: 'Ämtli GmbH' },
      ]),
    ).toEqual([2, 1, 3, 4])
  })

  it('issueOrderEdgeCasesTest', () => {
    expect(issueOrder([])).toEqual([])
    expect(
      issueOrder([
        { id: 2, documentDate: '2026-11-30', partnerName: 'Muster AG' },
        { id: 1, documentDate: '2026-11-30', partnerName: null },
      ]),
    ).toEqual([1, 2])
  })

  // --- wording ---------------------------------------------------------------------------------

  it('invoiceCountTextTest', () => {
    expect(invoiceCountText(1)).toBe('1 Rechnung')
    expect(invoiceCountText(0)).toBe('0 Rechnungen')
    expect(invoiceCountText(3)).toBe('3 Rechnungen')
    expect(invoiceCountText(1250)).toMatch(/^1.250 Rechnungen$/)
  })

  it('finaliseActionTextTest', () => {
    const preview: InvoiceFinalisePreview = {
      lines: [line(1, 'ISSUE'), line(2, 'REFUSE'), line(3, 'ISSUE'), line(4, 'SKIP')],
      totals: [],
    }

    expect(issuableCount(preview)).toBe(2)
    expect(finaliseActionText(preview)).toBe('2 Rechnungen ausstellen')
    expect(finaliseActionText({ lines: [line(1, 'ISSUE')], totals: [] })).toBe(
      '1 Rechnung ausstellen',
    )
  })

  it('finaliseActionTextWithNothingToIssueTest', () => {
    expect(finaliseActionText({ lines: [line(1, 'SKIP')], totals: [] })).toBe('Nichts auszustellen')
    expect(finaliseActionText({ lines: [], totals: [] })).toBe('Nichts auszustellen')
  })

  it('totalsTextTest', () => {
    expect(
      totalsText([
        { currency: 'CHF', count: 2, totalGross: 1250 },
        { currency: 'EUR', count: 1, totalGross: 480.1 },
      ]),
    ).toBe(`${formatAmount(1250)} CHF · ${formatAmount(480.1)} EUR`)
    expect(totalsText([])).toBe('–')
  })

  it('finaliseResultTextTest', () => {
    expect(
      finaliseResultText({
        issued: [issued(1, 'RE-1'), issued(2, 'RE-2')],
        skipped: [{ documentId: 3, message: 'x' }],
        failed: [{ documentId: 4, message: 'y' }],
      }),
    ).toBe('2 Rechnungen ausgestellt, 1 übersprungen, 1 fehlgeschlagen.')
    expect(finaliseResultText({ ...EMPTY_RESULT, issued: [issued(1, 'RE-1')] })).toBe(
      '1 Rechnung ausgestellt.',
    )
    expect(finaliseResultText(EMPTY_RESULT)).toBe('0 Rechnungen ausgestellt.')
  })

  it('issuedNumbersTextTest', () => {
    expect(
      issuedNumbersText({
        ...EMPTY_RESULT,
        issued: [issued(1, 'RE-2026-0001'), issued(2, 'RE-2026-0002'), issued(3, 'RE-2026-0003')],
      }),
    ).toBe('RE-2026-0001 bis RE-2026-0003')
    expect(issuedNumbersText({ ...EMPTY_RESULT, issued: [issued(1, 'RE-2026-0001')] })).toBe(
      'RE-2026-0001',
    )
    expect(issuedNumbersText(EMPTY_RESULT)).toBeNull()
  })

  it('mailActionTextTest', () => {
    const preview = mailPreview('MAIL', 'NO_ADDRESS', 'MAIL', 'SKIP', 'REFUSE')

    expect(mailableCount(preview)).toBe(2)
    expect(mailActionText(preview)).toBe('2 Rechnungen per Mail senden')
    expect(mailActionText(mailPreview('MAIL'))).toBe('1 Rechnung per Mail senden')
    expect(mailActionText(mailPreview('NO_ADDRESS'))).toBe('Nichts zu senden')
  })

  it('mailResultTextTest', () => {
    expect(
      mailResultText({
        queued: [{ documentId: 1, documentNumber: 'RE-1', recipient: 'a@example.ch', messageId: 5 }],
        withoutAddress: [{ documentId: 2, message: 'x' }],
        skipped: [{ documentId: 3, message: 'y' }],
        failed: [{ documentId: 4, message: 'z' }],
      }),
    ).toBe('1 Rechnung eingereiht, 1 ohne E-Mail-Adresse, 1 übersprungen, 1 fehlgeschlagen.')
    expect(mailResultText(EMPTY_MAIL)).toBe('0 Rechnungen eingereiht.')
  })

  it('invoiceLabelTest', () => {
    expect(invoiceLabel({ documentId: 17, documentNumber: 'RE-2026-0017' })).toBe('RE-2026-0017')
    expect(invoiceLabel({ documentId: 17 })).toBe('Entwurf 17')
    expect(invoiceLabel({ documentId: 17, documentNumber: null })).toBe('Entwurf 17')
  })
})
