import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnauthorizedError } from './api'
import { formatAmount } from './format'
import {
  INVOICE_RUN_PORTION,
  NO_INVOICE_RUN_MEMORY,
  askInPortions,
  changedSince,
  fetchFinalisePreview,
  fetchMailPreview,
  finaliseActionText,
  finalisePreviewUrl,
  finaliseResultText,
  finaliseRunUrl,
  invoiceLabel,
  invoiceRunMemoryKey,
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
  sendableOf,
  totalsText,
  withHeldBack,
  withIssued,
  withPreviewLeft,
  withSent,
  withoutUnmailable,
  type InvoiceFinaliseOutcome,
  type InvoiceMailOutcome,
} from './invoiceRun'
import type {
  InvoiceFinaliseIssued,
  InvoiceFinaliseLeft,
  InvoiceFinaliseOutlook,
  InvoiceFinalisePreview,
  InvoiceFinalisePreviewLine,
  InvoiceFinaliseRate,
  InvoiceFinaliseRateGroup,
  InvoiceFinaliseResult,
  InvoiceMailOutlook,
  InvoiceMailPreview,
  InvoiceMailResult,
} from './types'

function line(documentId: number, outlook: InvoiceFinaliseOutlook): InvoiceFinalisePreviewLine {
  return {
    documentId,
    outlook,
    currency: 'CHF',
    totalGross: 100,
    notices: [],
    warnings: [],
    cancelled: false,
  }
}

function left(documentId: number, message: string, documentNumber?: string): InvoiceFinaliseLeft {
  return { documentId, message, documentNumber, cancelled: false }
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
const NOTHING_ISSUED: InvoiceFinaliseOutcome = {
  ...EMPTY_RESULT,
  unanswered: [],
  notAsked: [],
  changed: new Map(),
}
const EMPTY_MAIL: InvoiceMailResult = { queued: [], withoutAddress: [], skipped: [], failed: [] }

function manyIds(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1)
}

/** The rate of the ESTV for the euro drafts of 30.11.2026, as the block «Kurse» sends it. */
const EURO_RATE: InvoiceFinaliseRate = {
  currency: 'EUR',
  exchangeRateKind: 'DAILY_RATE',
  rateDate: '2026-11-30',
  exchangeRate: 0.9387,
}

/** A group of euro drafts of 30.11.2026, as one portion of the preview counts it. */
function euroGroup(count: number, needingRate: number): InvoiceFinaliseRateGroup {
  return {
    currency: 'EUR',
    exchangeRateKind: 'DAILY_RATE',
    rateDate: '2026-11-30',
    count,
    needingRate,
    draftRate: 0.9412,
    exchangeRate: 0.9387,
    suggestedRate: 0.9387,
    suggestionOrigin: 'wie RE-2026-0412',
  }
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

const NOTHING_SENT: InvoiceMailOutcome = {
  ...EMPTY_MAIL,
  unanswered: [],
  notAsked: [],
  deselected: [],
  waiting: [],
}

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
    expect(done).toEqual({ answers: [2, 2, 1], unanswered: [], notAsked: [], error: null })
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
    expect(done).toEqual({ answers: [1], unanswered: [3, 4], notAsked: [5], error: broken })
  })

  it('askInPortionsWithoutAnyAnswerTest', async () => {
    const broken = new Error('Verbindung unterbrochen')

    await expect(askInPortions([1, 2], () => Promise.reject(broken))).rejects.toBe(broken)
  })

  /** A session that ends on the way: what the portions before it did is kept. */
  it('askInPortionsWithoutASessionTest', async () => {
    const gone = new UnauthorizedError()
    const ask = (portion: number[]) =>
      portion[0] === 2 ? Promise.reject(gone) : Promise.resolve('answered')

    expect(await askInPortions([1, 2, 3], ask, undefined, 1)).toEqual({
      answers: ['answered'],
      unanswered: [2],
      notAsked: [3],
      error: gone,
    })
  })

  // --- merging ---------------------------------------------------------------------------------

  it('mergeFinalisePreviewsTest', () => {
    const first: InvoiceFinalisePreview = {
      lines: [line(1, 'ISSUE'), line(2, 'ISSUE')],
      totals: [
        { currency: 'CHF', count: 1, totalGross: 1250.1 },
        { currency: 'EUR', count: 1, totalGross: 480.1 },
      ],
      rates: [],
    }
    const second: InvoiceFinalisePreview = {
      lines: [line(3, 'ISSUE')],
      totals: [{ currency: 'CHF', count: 1, totalGross: 0.2 }],
      rates: [],
    }

    const merged = mergeFinalisePreviews([first, second])

    expect(merged.lines.map((entry) => entry.documentId)).toEqual([1, 2, 3])
    expect(merged.totals).toEqual([
      { currency: 'CHF', count: 2, totalGross: 1250.3 },
      { currency: 'EUR', count: 1, totalGross: 480.1 },
    ])
  })

  /** A group of rates in several portions counts its drafts over all of them (backend ADR-0189). */
  it('mergeFinalisePreviewsWithRatesTest', () => {
    const merged = mergeFinalisePreviews([
      { lines: [line(1, 'ISSUE')], totals: [], rates: [euroGroup(1, 1)] },
      { lines: [line(2, 'ISSUE')], totals: [], rates: [] },
      { lines: [line(3, 'ISSUE')], totals: [], rates: [euroGroup(2, 0)] },
    ])

    expect(merged.rates).toEqual([{ ...euroGroup(3, 1) }])
  })

  it('mergeFinalisePreviewsWithoutPreviewsTest', () => {
    expect(mergeFinalisePreviews([])).toEqual({ lines: [], totals: [], rates: [] })
  })

  it('mergeFinaliseResultsTest', () => {
    const merged = mergeFinaliseResults([
      { issued: [issued(1, 'RE-2026-0001')], skipped: [], failed: [] },
      {
        issued: [issued(2, 'RE-2026-0002')],
        skipped: [left(3, 'schon ausgestellt')],
        failed: [left(4, 'Satzwechsel')],
      },
    ])

    expect(merged.issued.map((entry) => entry.documentNumber)).toEqual([
      'RE-2026-0001',
      'RE-2026-0002',
    ])
    expect(merged.skipped).toHaveLength(1)
    expect(merged.failed).toEqual([left(4, 'Satzwechsel')])
  })

  it('mergeFinaliseResultsWithoutResultsTest', () => {
    expect(mergeFinaliseResults([])).toEqual(EMPTY_RESULT)
  })

  it('mergeMailPreviewsTest', () => {
    expect(mergeMailPreviews([mailPreview('MAIL'), mailPreview('NO_ADDRESS')]).lines.map(
      (entry) => entry.outlook,
    )).toEqual(['MAIL', 'NO_ADDRESS'])
    expect(mergeMailPreviews([])).toEqual({ lines: [] })
  })

  it('mergeMailResultsTest', () => {
    const merged = mergeMailResults([
      {
        queued: [
          { documentId: 1, documentNumber: 'RE-1', recipient: 'a@example.ch', messageId: 5 },
        ],
        withoutAddress: [{ documentId: 2, message: 'zum Drucken' }],
        skipped: [],
        failed: [],
      },
      {
        ...EMPTY_MAIL,
        skipped: [{ documentId: 3, message: 'im Postausgang' }],
        failed: [{ documentId: 4, message: 'abgewiesen' }],
      },
    ])

    expect(merged.queued).toHaveLength(1)
    expect(merged.withoutAddress).toHaveLength(1)
    expect(merged.skipped).toHaveLength(1)
    expect(merged.failed).toEqual([{ documentId: 4, message: 'abgewiesen' }])
    expect(mergeMailResults([])).toEqual(EMPTY_MAIL)
  })

  it('withPreviewLeftTest', () => {
    const preview: InvoiceFinalisePreview = {
      lines: [
        line(1, 'ISSUE'),
        { ...line(2, 'REFUSE'), recipientName: 'Keller GmbH', reason: 'Satzwechsel' },
        { ...line(3, 'SKIP'), documentNumber: 'RE-2026-0003', reason: 'schon ausgestellt' },
      ],
      totals: [],
      rates: [],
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
    const preview: InvoiceFinalisePreview = { lines: [line(1, 'ISSUE')], totals: [], rates: [] }

    expect(withPreviewLeft(EMPTY_RESULT, preview)).toEqual(EMPTY_RESULT)
  })

  // --- requests --------------------------------------------------------------------------------

  it('fetchFinalisePreviewTest', async () => {
    const sent = stubFetch(() => ({ lines: [line(1, 'ISSUE')], totals: [], rates: [] }))

    const preview = await fetchFinalisePreview(7, [1])

    expect(sent).toEqual([
      { url: '/api/tenants/7/invoice-finalise-run/preview', body: { documentIds: [1] } },
    ])
    expect(preview.lines).toHaveLength(1)
  })

  /** Every portion gets all rates: a group may stand in several of them. */
  it('fetchFinalisePreviewWithRatesTest', async () => {
    const sent = stubFetch(() => ({ lines: [], totals: [], rates: [] }))
    const ids = manyIds(INVOICE_RUN_PORTION + 1)

    await fetchFinalisePreview(7, ids, [EURO_RATE])

    expect(sent.map((request) => request.body)).toEqual([
      { documentIds: ids.slice(0, INVOICE_RUN_PORTION), rates: [EURO_RATE] },
      { documentIds: [INVOICE_RUN_PORTION + 1], rates: [EURO_RATE] },
    ])
  })

  it('fetchFinalisePreviewWithABrokenPortionTest', async () => {
    stubFetch((index) => (index === 0 ? { lines: [], totals: [], rates: [] } : null))

    await expect(fetchFinalisePreview(7, manyIds(INVOICE_RUN_PORTION + 1))).rejects.toThrow(
      'Zeitüberschreitung',
    )
  })

  it('runFinaliseTest', async () => {
    const sent = stubFetch(() => ({ ...EMPTY_RESULT, issued: [issued(1, 'RE-2026-0001')] }))
    const preview: InvoiceFinalisePreview = {
      lines: [line(1, 'ISSUE'), { ...line(2, 'REFUSE'), reason: 'Satzwechsel' }],
      totals: [],
      rates: [],
    }

    const result = await runFinalise(7, preview)

    expect(sent).toEqual([{ url: '/api/tenants/7/invoice-finalise-run', body: { documentIds: [1] } }])
    expect(issuedNumbersText(result)).toBe('RE-2026-0001')
    expect(result.failed).toMatchObject([{ documentId: 2, message: 'Satzwechsel' }])
  })

  /** The run issues at exactly the rates its preview was worked out with. */
  it('runFinaliseWithRatesTest', async () => {
    const sent = stubFetch(() => ({ ...EMPTY_RESULT, issued: [issued(1, 'RE-2026-0001')] }))
    const preview: InvoiceFinalisePreview = {
      lines: [line(1, 'ISSUE'), { ...line(2, 'REFUSE'), reason: 'Kurs fehlt' }],
      totals: [],
      rates: [euroGroup(1, 1)],
    }

    await runFinalise(7, preview, [EURO_RATE])

    expect(sent).toEqual([
      {
        url: '/api/tenants/7/invoice-finalise-run',
        body: { documentIds: [1], rates: [EURO_RATE] },
      },
    ])
  })

  it('runFinaliseWithABrokenPortionTest', async () => {
    stubFetch((index) => (index === 0 ? EMPTY_RESULT : null))
    const ids = manyIds(INVOICE_RUN_PORTION + 1)
    const done: number[] = []

    const result = await runFinalise(
      7,
      { lines: ids.map((id) => line(id, 'ISSUE')), totals: [], rates: [] },
      [],
      (count) => done.push(count),
    )

    expect(done).toEqual([INVOICE_RUN_PORTION])
    expect(result.failed).toEqual([])
    expect(result.unanswered).toMatchObject([
      {
        documentId: INVOICE_RUN_PORTION + 1,
        message: 'Ohne Antwort des Servers (Zeitüberschreitung). Den Beleg öffnen und prüfen.',
      },
    ])
    expect(result.notAsked).toEqual([])
  })

  /** Asked without an answer and never asked are two things, and both keep their names. */
  it('runFinaliseNeverSendsWhatComesAfterABrokenPortionTest', async () => {
    const sent = stubFetch((index) => (index === 0 ? EMPTY_RESULT : null))
    const ids = manyIds(2 * INVOICE_RUN_PORTION + 1)

    const result = await runFinalise(7, {
      lines: ids.map((id) => ({ ...line(id, 'ISSUE'), recipientName: `Kunde ${id}` })),
      totals: [],
      rates: [],
    })

    expect(sent).toHaveLength(2)
    expect(result.unanswered).toHaveLength(INVOICE_RUN_PORTION)
    expect(result.unanswered[0].recipientName).toBe(`Kunde ${INVOICE_RUN_PORTION + 1}`)
    expect(result.notAsked).toEqual([
      {
        documentId: ids.length,
        documentNumber: undefined,
        recipientName: `Kunde ${ids.length}`,
        message: 'Nicht gesendet: der Lauf hat vorher angehalten.',
      },
    ])
  })

  it('changedSinceTest', () => {
    const preview: InvoiceFinalisePreview = {
      lines: [line(1, 'ISSUE'), line(2, 'ISSUE'), line(3, 'ISSUE'), line(4, 'ISSUE')],
      totals: [],
      rates: [],
    }
    const result: InvoiceFinaliseResult = {
      ...EMPTY_RESULT,
      issued: [
        { ...issued(1, 'RE-1'), totalGross: 100 },
        { ...issued(2, 'RE-2'), totalGross: 100.01 },
        { ...issued(3, 'RE-3'), totalGross: 100, currency: 'EUR' },
        { ...issued(9, 'RE-9'), totalGross: 5 },
      ],
    }

    expect([...changedSince(preview, result)]).toEqual([
      [2, '100.00 CHF'],
      [3, '100.00 CHF'],
    ])
  })

  it('changedSinceEdgeCasesTest', () => {
    const preview: InvoiceFinalisePreview = {
      lines: [{ ...line(1, 'ISSUE'), totalGross: 100.004 }, { ...line(2, 'ISSUE'), totalGross: null }],
      totals: [],
      rates: [],
    }

    expect(
      changedSince(preview, {
        ...EMPTY_RESULT,
        issued: [
          { ...issued(1, 'RE-1'), totalGross: 100 },
          { ...issued(2, 'RE-2'), totalGross: 7 },
        ],
      }).size,
    ).toBe(0)
    expect(changedSince(preview, EMPTY_RESULT).size).toBe(0)
  })

  it('sendableOfTest', () => {
    expect(
      sendableOf({
        issued: [issued(1, 'RE-1')],
        skipped: [
          left(2, 'wurde inzwischen ausgestellt', 'RE-2'),
          left(3, 'gibt es nicht (mehr)'),
          { ...left(4, 'ist storniert', 'RE-4'), cancelled: true },
        ],
      }),
    ).toEqual([1, 2])
    expect(sendableOf({ issued: [], skipped: [] })).toEqual([])
  })

  it('runFinaliseWithoutAnyAnswerTest', async () => {
    stubFetch(() => null)

    const preview = { lines: [line(1, 'ISSUE')], totals: [], rates: [] }
    await expect(runFinalise(7, preview)).rejects.toThrow(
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

  /** Only what the preview showed by mail and stayed ticked goes out; the rest is listed. */
  it('runMailTest', async () => {
    const sent = stubFetch(() => ({
      ...EMPTY_MAIL,
      queued: [{ documentId: 1, documentNumber: 'RE-1', recipient: 'a@example.ch', messageId: 5 }],
      failed: [{ documentId: 5, message: 'abgewiesen' }],
    }))

    const outcome = await runMail(
      7,
      mailPreview('MAIL', 'NO_ADDRESS', 'SKIP', 'REFUSE', 'MAIL', 'MAIL'),
      new Set([6]),
    )

    expect(sent).toEqual([
      { url: '/api/tenants/7/outbox/invoice-batch', body: { documentIds: [1, 5] } },
    ])
    expect(outcome.queued).toHaveLength(1)
    expect(outcome.withoutAddress.map((row) => row.documentId)).toEqual([2])
    expect(outcome.skipped.map((row) => row.documentId)).toEqual([3])
    expect(outcome.failed.map((row) => row.documentId)).toEqual([4, 5])
    expect(outcome.deselected.map((row) => row.documentId)).toEqual([6])
    // What was refused for good is not waiting; what broke or was taken out is.
    expect(outcome.waiting).toEqual([5, 6])
  })

  it('runMailWithABrokenPortionTest', async () => {
    stubFetch((index) => (index === 0 ? EMPTY_MAIL : null))
    const all = manyIds(2 * INVOICE_RUN_PORTION + 1)

    const outcome = await runMail(7, mailPreview(...all.map(() => 'MAIL' as const)), new Set())

    expect(outcome.unanswered).toHaveLength(INVOICE_RUN_PORTION)
    expect(outcome.notAsked.map((row) => row.documentId)).toEqual([all.length])
    expect(outcome.waiting).toEqual(all.slice(INVOICE_RUN_PORTION))
  })

  it('runMailWithoutAnyAnswerTest', async () => {
    stubFetch(() => null)

    await expect(runMail(7, mailPreview('MAIL'), new Set())).rejects.toThrow('Zeitüberschreitung')
  })

  // --- what the session keeps --------------------------------------------------------------------

  it('invoiceRunMemoryKeyTest', () => {
    expect(invoiceRunMemoryKey(7, 3)).not.toEqual(invoiceRunMemoryKey(8, 3))
    expect(invoiceRunMemoryKey(7, 3)).not.toEqual(invoiceRunMemoryKey(7, 4))
    expect(invoiceRunMemoryKey(7, undefined)).toEqual(['invoice-run-memory', 7, null])
  })

  it('withIssuedTest', () => {
    const before = { issued: [{ documentId: 1, documentNumber: 'RE-1' }], unsent: [], heldBack: [3] }

    const after = withIssued(before, {
      issued: [issued(2, 'RE-2')],
      skipped: [
        left(1, 'schon ausgestellt', 'RE-1'),
        left(3, 'inzwischen ausgestellt', 'RE-3'),
        left(4, 'gibt es nicht (mehr)'),
      ],
    })

    // RE-1 was issued and sent from here before, so it does not wait a second time.
    expect(after).toEqual({
      issued: [
        { documentId: 1, documentNumber: 'RE-1' },
        { documentId: 2, documentNumber: 'RE-2' },
        { documentId: 3, documentNumber: 'RE-3' },
      ],
      unsent: [2, 3],
      heldBack: [],
    })
    expect(withIssued(NO_INVOICE_RUN_MEMORY, EMPTY_RESULT)).toEqual(NO_INVOICE_RUN_MEMORY)
  })

  /** Reversed: no draft any more, and nothing to send — not even where it waited already. */
  it('withIssuedOfAReversedInvoiceTest', () => {
    const before = {
      issued: [{ documentId: 1, documentNumber: 'RE-1' }],
      unsent: [1, 5],
      heldBack: [2],
    }

    const after = withIssued(before, {
      issued: [],
      skipped: [
        { ...left(1, 'ist storniert', 'RE-1'), cancelled: true },
        { ...left(2, 'ist storniert', 'RE-2'), cancelled: true },
      ],
    })

    expect(after).toEqual({
      issued: [
        { documentId: 1, documentNumber: 'RE-1' },
        { documentId: 2, documentNumber: 'RE-2' },
      ],
      unsent: [5],
      heldBack: [],
    })
  })

  /** Only what goes by mail may wait: everything else no run would ever take. */
  it('withoutUnmailableTest', () => {
    const before = { issued: [], unsent: [1, 2, 3, 4, 9], heldBack: [7] }

    const after = withoutUnmailable(before, mailPreview('MAIL', 'NO_ADDRESS', 'SKIP', 'REFUSE'))

    expect(after).toEqual({ issued: [], unsent: [1, 9], heldBack: [7] })
    expect(withoutUnmailable(before, mailPreview('NO_ADDRESS', 'SKIP')).unsent).toEqual([3, 4, 9])
    expect(withoutUnmailable(before, mailPreview())).toEqual(before)
    expect(withoutUnmailable(NO_INVOICE_RUN_MEMORY, mailPreview('SKIP'))).toEqual(
      NO_INVOICE_RUN_MEMORY,
    )
  })

  it('withSentTest', () => {
    const before = { issued: [], unsent: [1, 2, 3, 4], heldBack: [] }

    expect(withSent(before, [1, 2, 3], { waiting: [2] }).unsent).toEqual([2, 4])
    expect(withSent(before, [], { waiting: [] }).unsent).toEqual([1, 2, 3, 4])
  })

  it('withHeldBackTest', () => {
    const before = { issued: [], unsent: [], heldBack: [1, 2] }

    expect(withHeldBack(before, [2, 3], [1]).heldBack).toEqual([2, 3])
    expect(withHeldBack(before, [], []).heldBack).toEqual([1, 2])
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
      rates: [],
    }

    expect(issuableCount(preview)).toBe(2)
    expect(finaliseActionText(preview)).toBe('2 Rechnungen ausstellen')
    expect(finaliseActionText({ lines: [line(1, 'ISSUE')], totals: [], rates: [] })).toBe(
      '1 Rechnung ausstellen',
    )
  })

  it('finaliseActionTextWithNothingToIssueTest', () => {
    expect(finaliseActionText({ lines: [line(1, 'SKIP')], totals: [], rates: [] })).toBe(
      'Nichts auszustellen',
    )
    expect(finaliseActionText({ lines: [], totals: [], rates: [] })).toBe('Nichts auszustellen')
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
        ...NOTHING_ISSUED,
        issued: [issued(1, 'RE-1'), issued(2, 'RE-2')],
        skipped: [left(3, 'x')],
        failed: [left(4, 'y')],
        unanswered: [{ documentId: 5, message: 'z' }],
        notAsked: [
          { documentId: 6, message: 'z' },
          { documentId: 7, message: 'z' },
        ],
      }),
    ).toBe(
      '2 Rechnungen ausgestellt, 1 übersprungen, 1 fehlgeschlagen, 1 ohne Antwort, 2 nicht gesendet.',
    )
    expect(finaliseResultText({ ...NOTHING_ISSUED, issued: [issued(1, 'RE-1')] })).toBe(
      '1 Rechnung ausgestellt.',
    )
    expect(finaliseResultText(NOTHING_ISSUED)).toBe('0 Rechnungen ausgestellt.')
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

  /** «bis» is a promise about every number between; a gap, a fall, a year or a kind breaks it. */
  it('issuedNumbersTextWithoutAStretchTest', () => {
    const text = (...numbers: string[]) =>
      issuedNumbersText({ issued: numbers.map((number, index) => issued(index, number)) })

    expect(text('RE-2026-0001', 'RE-2026-0003')).toBe('RE-2026-0001, RE-2026-0003')
    expect(text('RE-2026-0002', 'RE-2026-0001')).toBe('RE-2026-0002, RE-2026-0001')
    expect(text('RE-2026-0009', 'RE-2026-0010', 'RE-2027-0011')).toBe(
      'RE-2026-0009 bis RE-2026-0010, RE-2027-0011',
    )
    expect(text('RE-2026-0001', 'SR-2026-0002')).toBe('RE-2026-0001, SR-2026-0002')
    expect(text('RE-2026-9999', 'RE-2026-10000')).toBe('RE-2026-9999 bis RE-2026-10000')
    expect(text('ohne', 'Ziffer')).toBe('ohne, Ziffer')
  })

  it('mailActionTextTest', () => {
    const preview = mailPreview('MAIL', 'NO_ADDRESS', 'MAIL', 'SKIP', 'REFUSE')

    expect(mailableCount(preview)).toBe(2)
    expect(mailableCount(preview, new Set([1, 2]))).toBe(1)
    expect(mailableCount(mailPreview('NO_ADDRESS'))).toBe(0)
    expect(mailActionText(2)).toBe('2 Rechnungen per Mail senden')
    expect(mailActionText(1)).toBe('1 Rechnung per Mail senden')
    expect(mailActionText(0)).toBe('Nichts zu senden')
  })

  it('mailResultTextTest', () => {
    expect(
      mailResultText({
        ...NOTHING_SENT,
        queued: [{ documentId: 1, documentNumber: 'RE-1', recipient: 'a@example.ch', messageId: 5 }],
        withoutAddress: [{ documentId: 2, message: 'x' }],
        skipped: [{ documentId: 3, message: 'y' }],
        failed: [{ documentId: 4, message: 'z' }],
        deselected: [{ documentId: 5, message: 'a' }],
      }),
    ).toBe(
      '1 Rechnung eingereiht, 1 ohne E-Mail-Adresse, 1 übersprungen, 1 fehlgeschlagen, 1 abgewählt.',
    )
    expect(mailResultText(NOTHING_SENT)).toBe('0 Rechnungen eingereiht.')
  })

  it('invoiceLabelTest', () => {
    expect(invoiceLabel({ documentId: 17, documentNumber: 'RE-2026-0017' })).toBe('RE-2026-0017')
    expect(invoiceLabel({ documentId: 17 })).toBe('Entwurf 17')
    expect(invoiceLabel({ documentId: 17, documentNumber: null })).toBe('Entwurf 17')
  })
})
