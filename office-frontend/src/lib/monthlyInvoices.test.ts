// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnauthorizedError } from './api'
import {
  MAX_RUN_IDS,
  availableParts,
  combineOutcomes,
  contractCountText,
  customerNotices,
  customerTotals,
  defaultHead,
  deliveryNoteCountText,
  deliveryNoteOutcomes,
  deliveryNotePieces,
  deliveryNotesFromOf,
  draftsOf,
  heldBackText,
  issuableDrafts,
  existingDraftIds,
  failedHintText,
  failedParts,
  fetchDeliveryNotePart,
  fetchTimePart,
  headForMonth,
  includedText,
  invoiceDateWarning,
  invoicesText,
  isBillable,
  lastDayOfMonth,
  mergePreviews,
  missingPartWarnings,
  monthlyRunRequests,
  olderDeliveryNotesText,
  outcomeLists,
  outcomeText,
  partMissingReason,
  periodCountText,
  previousMonth,
  rateReadyText,
  requestsFor,
  retryLabel,
  retryRequests,
  retryableParts,
  runPart,
  runningText,
  skippedPeriodText,
  subscriptionAmounts,
  subscriptionNeedsRate,
  subscriptionOutcomes,
  subscriptionPieces,
  timeHoursText,
  timeMinutes,
  timeOutcomes,
  timePieces,
  timeTargetChunks,
  wholePartFailed,
  withPartOutcome,
  type CustomerOutcome,
  type MonthlyCustomer,
  type MonthlyInvoiceHead,
  type MonthlyInvoicePart,
  type MonthlyRunOutcome,
  type OutcomeItem,
  type PartOutcome,
} from './monthlyInvoices'
import {
  DELIVERY_NOTE_PREVIEW,
  HUBER,
  KELLER,
  MUSTER,
  SUBSCRIPTION_PREVIEW,
  TIME_PART,
  WEBSITE,
  contract,
  deliveryNote,
  subscriptionDraft,
  timeLine,
} from './monthlyInvoicesTesting'
import type { SubscriptionSkippedPeriod, TimeBillingRunTarget } from './types'

const ALL_RIGHTS = [
  'SUBSCRIPTION_READ',
  'SUBSCRIPTION_RUN',
  'INVOICE_READ',
  'INVOICE_WRITE',
  'TIME_BILL',
]
const holds = (rights: string[]) => (permission: string) => rights.includes(permission)
const runsAll = () => true

const HEAD: MonthlyInvoiceHead = {
  month: '2026-11',
  until: '2026-11-30',
  from: '2025-12-01',
  invoiceDate: '2026-12-01',
}

/** Monthly hours of a contract with a yearly price: skipped, and nothing is left unbilled. */
function onlyInclusive(): SubscriptionSkippedPeriod {
  return {
    contractId: 5,
    contractNumber: 'V-00007',
    positionKey: 'k-2',
    title: 'Support',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    reason: 'ONLY_INCLUSIVE',
    message: 'In diesem Monat ist nur Inklusives zu verrechnen.',
  }
}

/** The three customers of the fixtures, merged. */
function month(): MonthlyCustomer[] {
  return mergePreviews({
    subscription: SUBSCRIPTION_PREVIEW,
    deliveryNotes: DELIVERY_NOTE_PREVIEW,
    times: TIME_PART,
  })
}

function customer(partnerId: number, customers = month()): MonthlyCustomer {
  const found = customers.find((candidate) => candidate.partnerId === partnerId)
  if (found === undefined) throw new Error(`no customer ${partnerId}`)
  return found
}

const NONE = new Set<number>()

function outcomeOf(outcome: MonthlyRunOutcome, key: string) {
  const found = outcome.get(key)
  if (found === undefined) throw new Error(`no outcome ${key}`)
  return found
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('partMissingReason', () => {
  it('partMissingReasonTest', () => {
    expect(partMissingReason('TIMES', holds(ALL_RIGHTS), runsAll)).toBeNull()
  })

  it('partMissingReasonWithTheModuleOffTest', () => {
    expect(partMissingReason('SUBSCRIPTION', holds(ALL_RIGHTS), () => false)).toBe(
      'Das Abo fehlt: Abo-Lauf ist für diesen Mandanten nicht eingeschaltet.',
    )
  })

  it('partMissingReasonWithOneRightMissingTest', () => {
    expect(partMissingReason('SUBSCRIPTION', holds(['SUBSCRIPTION_RUN']), runsAll)).toBe(
      'Das Abo fehlt: dazu fehlt das Recht SUBSCRIPTION_READ.',
    )
  })

  it('partMissingReasonWithTwoRightsMissingTest', () => {
    expect(partMissingReason('DELIVERY_NOTES', holds([]), runsAll)).toBe(
      'Die Lieferscheine fehlen: dazu fehlen die Rechte INVOICE_READ und INVOICE_WRITE.',
    )
  })

  /** The Lieferscheine have no switch: `document` cannot be off. */
  it('partMissingReasonOfTheLieferscheineWithoutModulesTest', () => {
    expect(partMissingReason('DELIVERY_NOTES', holds(ALL_RIGHTS), () => false)).toBeNull()
  })
})

describe('availableParts', () => {
  it('availablePartsTest', () => {
    expect(availableParts(holds(ALL_RIGHTS), runsAll)).toEqual([
      'SUBSCRIPTION',
      'DELIVERY_NOTES',
      'TIMES',
    ])
  })

  it('availablePartsWithTheSubscriptionRunOnlyTest', () => {
    expect(availableParts(holds(['SUBSCRIPTION_READ', 'SUBSCRIPTION_RUN']), runsAll)).toEqual([
      'SUBSCRIPTION',
    ])
  })

  it('availablePartsWithTimeBillingOnlyTest', () => {
    expect(availableParts(holds(['TIME_BILL', 'INVOICE_WRITE']), runsAll)).toEqual(['TIMES'])
  })

  it('availablePartsWithNothingTest', () => {
    expect(availableParts(holds([]), runsAll)).toEqual([])
    expect(availableParts(holds(['SUBSCRIPTION_READ', 'SUBSCRIPTION_RUN', 'TIME_BILL', 'INVOICE_WRITE']), () => false)).toEqual([])
  })
})

describe('the head', () => {
  it('previousMonthTest', () => {
    expect(previousMonth(new Date(2026, 11, 1))).toBe('2026-11')
  })

  it('previousMonthInJanuaryTest', () => {
    expect(previousMonth(new Date(2027, 0, 31))).toBe('2026-12')
  })

  it('lastDayOfMonthTest', () => {
    expect(lastDayOfMonth('2026-11')).toBe('2026-11-30')
    expect(lastDayOfMonth('2026-12')).toBe('2026-12-31')
  })

  it('lastDayOfMonthInFebruaryTest', () => {
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29')
    expect(lastDayOfMonth('2027-02')).toBe('2027-02-28')
  })

  it('lastDayOfMonthWithoutAMonthTest', () => {
    expect(lastDayOfMonth('')).toBe('')
    expect(lastDayOfMonth('2026-13')).toBe('')
  })

  it('deliveryNotesFromOfTest', () => {
    expect(deliveryNotesFromOf('2026-11')).toBe('2025-12-01')
  })

  it('deliveryNotesFromOfDecemberTest', () => {
    expect(deliveryNotesFromOf('2026-12')).toBe('2026-01-01')
    expect(deliveryNotesFromOf('2026-01')).toBe('2025-02-01')
  })

  it('deliveryNotesFromOfWithoutAMonthTest', () => {
    expect(deliveryNotesFromOf('2026')).toBe('')
  })

  /** The month before, its last day, twelve months of Lieferscheine and today. */
  it('defaultHeadTest', () => {
    expect(defaultHead(new Date(2026, 11, 1, 9, 30))).toEqual({
      month: '2026-11',
      until: '2026-11-30',
      from: '2025-12-01',
      invoiceDate: '2026-12-01',
    })
  })

  it('defaultHeadOnTheLastDayOfAMonthTest', () => {
    expect(defaultHead(new Date(2028, 2, 31))).toEqual({
      month: '2028-02',
      until: '2028-02-29',
      from: '2027-03-01',
      invoiceDate: '2028-03-31',
    })
  })

  it('headForMonthTest', () => {
    expect(headForMonth('2026-10', '2026-12-01')).toEqual({
      month: '2026-10',
      until: '2026-10-31',
      from: '2025-11-01',
      invoiceDate: '2026-12-01',
    })
  })

  it('headForMonthHalfTypedTest', () => {
    expect(headForMonth('2026-1', '2026-12-01')).toEqual({
      month: '2026-1',
      until: '',
      from: '',
      invoiceDate: '2026-12-01',
    })
  })
})

describe('timeTargetChunks', () => {
  const rows = (partnerId: number, count: number): TimeBillingRunTarget[] =>
    Array.from({ length: count }, (_, index) => ({ partnerId, projectId: index + 1 }))

  it('timeTargetChunksTest', () => {
    const targets = [...rows(1, 2), ...rows(2, 3)]

    expect(timeTargetChunks(targets, 10)).toEqual([targets])
  })

  /** A customer that does not fit goes whole into the next request. */
  it('timeTargetChunksKeepsACustomerTogetherTest', () => {
    const chunks = timeTargetChunks([...rows(1, 3), ...rows(2, 3), ...rows(3, 1)], 4)

    expect(chunks.map((chunk) => chunk.map((row) => row.partnerId))).toEqual([
      [1, 1, 1],
      [2, 2, 2, 3],
    ])
  })

  it('timeTargetChunksWithACustomerTooBigTest', () => {
    const chunks = timeTargetChunks(rows(1, 5), 2)

    expect(chunks.map((chunk) => chunk.length)).toEqual([2, 2, 1])
  })

  it('timeTargetChunksWithoutRowsTest', () => {
    expect(timeTargetChunks([])).toEqual([])
  })

  /** The rows of a customer stand together even when the worklist interleaves them. */
  it('timeTargetChunksInterleavedTest', () => {
    const chunks = timeTargetChunks([
      { partnerId: 1, projectId: 1 },
      { partnerId: 2, projectId: null },
      { partnerId: 1, projectId: null },
    ])

    expect(chunks).toEqual([
      [
        { partnerId: 1, projectId: 1 },
        { partnerId: 1, projectId: null },
        { partnerId: 2, projectId: null },
      ],
    ])
  })
})

describe('mergePreviews', () => {
  /** Three previews, three customers, one row each, by name. */
  it('mergePreviewsTest', () => {
    const customers = month()

    expect(customers.map((row) => row.customerName)).toEqual([
      'Bäckerei Huber AG',
      'Keller GmbH',
      'Muster AG',
    ])
    const huber = customer(HUBER, customers)
    expect(huber.subscription?.contracts.map((plan) => plan.contractNumber)).toEqual(['V-00007'])
    expect(huber.deliveryNotes?.map((line) => line.deliveryNoteNumber)).toEqual(['LS-00042'])
    expect(huber.times?.map((line) => line.projectId)).toEqual([WEBSITE])
    expect(customer(KELLER, customers).subscription).toBeNull()
    expect(customer(KELLER, customers).deliveryNotes).toHaveLength(2)
    expect(customer(MUSTER, customers).deliveryNotes).toBeNull()
  })

  it('mergePreviewsWithoutPreviewsTest', () => {
    expect(mergePreviews({})).toEqual([])
  })

  /** A contract with nothing due and nothing to say has no row. */
  it('mergePreviewsLeavesOutContractsWithoutAnythingTest', () => {
    const customers = mergePreviews({
      subscription: {
        ...SUBSCRIPTION_PREVIEW,
        contracts: [contract({ lines: [] })],
        drafts: [],
      },
    })

    expect(customers).toEqual([])
  })

  /** A customer the Lieferscheine could not read stands with the reason. */
  it('mergePreviewsWithACustomerThatFailedTest', () => {
    const customers = mergePreviews({
      deliveryNotes: {
        ...DELIVERY_NOTE_PREVIEW,
        lines: [],
        failed: [{ partnerId: 77, message: 'Partner 77 wurde nicht gefunden' }],
      },
    })

    expect(customers).toHaveLength(1)
    expect(customers[0].customerName).toBe('Kunde 77')
    expect(customers[0].failures).toEqual(['Lieferscheine: Partner 77 wurde nicht gefunden'])
  })

  /** A refused row of time names no customer; the worklist does. */
  it('mergePreviewsNamesARefusedRowByTheWorklistTest', () => {
    const customers = mergePreviews({
      times: {
        worklist: TIME_PART.worklist,
        lines: [timeLine({ customerName: null, refusal: 'Nichts offen.', entries: 0 })],
      },
    })

    expect(customers[0].customerName).toBe('Bäckerei Huber AG')
  })
})

describe('sums and minutes', () => {
  /** Francs of the contract and the time, euros of the Lieferschein: two sums. */
  it('customerTotalsTest', () => {
    expect(customerTotals(customer(HUBER), NONE)).toEqual([
      { currency: 'CHF', amount: 262.5 },
      { currency: 'EUR', amount: 80 },
    ])
    expect(customerTotals(customer(KELLER), NONE)).toEqual([{ currency: 'CHF', amount: 250 }])
  })

  /** Added to the rappen: 0.10 and 0.20 are 0.30, not 0.30000000000000004. */
  it('customerTotalsToTheRappenTest', () => {
    const customers = mergePreviews({
      deliveryNotes: {
        ...DELIVERY_NOTE_PREVIEW,
        lines: [
          deliveryNote({ currency: 'CHF', totalNet: 0.1 }),
          deliveryNote({ deliveryNoteId: 43, currency: 'CHF', totalNet: 0.2 }),
        ],
      },
    })

    expect(customerTotals(customers[0], NONE)).toEqual([{ currency: 'CHF', amount: 0.3 }])
  })

  /**
   * A Lieferschein taken off, a refused one and a draft without rate count for nothing in the
   * sum; the contract waiting for a rate still makes the customer one to tick (backend ADR-0178).
   */
  it('customerTotalsWithoutWhatIsNotWrittenTest', () => {
    const customers = mergePreviews({
      subscription: {
        ...SUBSCRIPTION_PREVIEW,
        contracts: [contract({ currency: 'EUR' })],
        drafts: [subscriptionDraft({ currency: 'EUR', needsExchangeRate: true })],
      },
      deliveryNotes: {
        ...DELIVERY_NOTE_PREVIEW,
        lines: [
          deliveryNote(),
          deliveryNote({ deliveryNoteId: 43, refusal: 'Kein Vorgänger der Rechnung.' }),
        ],
      },
    })

    expect(customerTotals(customers[0], new Set([42]))).toEqual([])
    expect(subscriptionNeedsRate(customers[0])).toBe(true)
    expect(isBillable(customers[0], new Set([42]))).toBe(true)
  })

  /** Nothing due at all: no tick. */
  it('isBillableWithNothingDueTest', () => {
    const customers = mergePreviews({
      deliveryNotes: {
        ...DELIVERY_NOTE_PREVIEW,
        lines: [deliveryNote({ refusal: 'Kein Vorgänger der Rechnung.' })],
      },
    })

    expect(isBillable(customers[0], NONE)).toBe(false)
    expect(subscriptionNeedsRate(customers[0])).toBe(false)
  })

  /** A price including VAT counts without it: the preview splits it as the draft will. */
  it('subscriptionAmountsWithoutVatTest', () => {
    const customers = mergePreviews({
      subscription: {
        ...SUBSCRIPTION_PREVIEW,
        contracts: [contract({ total: 108.1, totalNet: 100 })],
        drafts: [subscriptionDraft({ total: 108.1, totalNet: 100 })],
      },
    })

    expect(subscriptionAmounts(customers[0])).toEqual([{ currency: 'CHF', amount: 100 }])
  })

  it('timeMinutesTest', () => {
    expect(timeMinutes(customer(HUBER))).toEqual({ billed: 45, included: 30 })
  })

  it('timeMinutesWithoutTimeTest', () => {
    expect(timeMinutes(customer(KELLER))).toEqual({ billed: 0, included: 0 })
  })

  it('timeHoursTextTest', () => {
    expect(timeHoursText(45, 30)).toBe('1:15 Std.')
    expect(timeHoursText(0, 0)).toBe('0:00 Std.')
    expect(timeHoursText(600, 0)).toBe('10:00 Std.')
  })

  it('includedTextTest', () => {
    expect(includedText(30)).toBe('davon 0:30 im Vertrag')
    expect(includedText(0)).toBeNull()
  })

  it('existingDraftIdsTest', () => {
    const customers = mergePreviews({
      subscription: { ...SUBSCRIPTION_PREVIEW, drafts: [subscriptionDraft({ documentId: 900 })] },
      times: { ...TIME_PART, lines: [timeLine({ documentId: 900 })] },
    })

    expect(existingDraftIds(customer(HUBER, customers))).toEqual([900])
    expect(existingDraftIds(customer(KELLER))).toEqual([])
  })
})

describe('customerNotices', () => {
  /** Two currencies are said here: no single preview sees both. */
  it('customerNoticesTest', () => {
    expect(customerNotices(customer(HUBER), NONE)).toEqual(['2 Rechnungen: CHF und EUR'])
  })

  it('customerNoticesWithNothingToSayTest', () => {
    expect(customerNotices(customer(KELLER), NONE)).toEqual([])
  })

  /** A yearly price and monthly hours: the customer is not listed eleven months a year for that. */
  it('mergePreviewsWithoutOnlyInclusiveTest', () => {
    const preview = (contracts: ReturnType<typeof contract>[]) =>
      mergePreviews({ subscription: { ...SUBSCRIPTION_PREVIEW, contracts, drafts: [] } })

    expect(preview([contract({ lines: [], skipped: [onlyInclusive()], notices: [] })])).toEqual([])
    expect(
      preview([contract({ lines: [], skipped: [onlyInclusive()], notices: ['Tage ohne Periode.'] })])[0]
        .subscription?.skipped,
    ).toEqual([])
  })

  /** Every part says what it leaves out; a sentence said twice stands once. */
  it('customerNoticesOfWhatIsLeftOutTest', () => {
    const customers = mergePreviews({
      subscription: {
        ...SUBSCRIPTION_PREVIEW,
        contracts: [
          contract({
            skipped: [
              {
                contractId: 5,
                contractNumber: 'V-00007',
                positionKey: 'k-1',
                title: 'SLA Basic',
                periodStart: '2026-11-01',
                periodEnd: '2026-11-30',
                reason: 'ALREADY_BILLED',
                message: 'Schon verrechnet.',
                documentId: 800,
              },
            ],
            notices: ['Tage ohne Periode.'],
          }),
        ],
        drafts: [subscriptionDraft({ documentId: 800, notices: ['Zwei Rechnungen.'] })],
      },
      deliveryNotes: {
        ...DELIVERY_NOTE_PREVIEW,
        lines: [deliveryNote({ refusal: 'Nicht sicher.', notices: ['Zwei Rechnungen.'] })],
      },
      times: {
        ...TIME_PART,
        lines: [
          timeLine({
            skipped: [{ entryId: 1, reason: 'UNIT_NOT_HOURS', message: 'In Tagen.' }],
          }),
          timeLine({ projectId: null, refusal: 'Nichts offen.', entries: 0 }),
        ],
      },
    })

    expect(customerNotices(customers[0], NONE)).toEqual([
      'Sammelentwurf vorhanden: neue Teile kommen darunter, sein Rechnungsdatum bleibt.',
      'Zwei Rechnungen.',
      'V-00007: Tage ohne Periode.',
      'Abo: 1 Periode übersprungen.',
      'Lieferscheine: 1 Lieferschein übersprungen.',
      'Zeiten: 1 Eintrag bleibt offen.',
      'Zeiten: Nichts offen.',
    ])
  })
})

describe('monthlyRunRequests', () => {
  const ALL = new Set([HUBER, KELLER, MUSTER])

  /**
   * One request per part, the invoice date in all three. Every customer with something due is
   * ticked, so the subscription goes without a choice and covers the month.
   */
  it('monthlyRunRequestsTest', () => {
    const requests = monthlyRunRequests(HEAD, month(), ALL, NONE, [
      'SUBSCRIPTION',
      'DELIVERY_NOTES',
      'TIMES',
    ])

    expect(requests).toEqual({
      SUBSCRIPTION: {
        month: '2026-11',
        collect: true,
        invoiceDate: '2026-12-01',
      },
      DELIVERY_NOTES: {
        month: '2026-11',
        until: '2026-11-30',
        from: '2025-12-01',
        partnerIds: [HUBER, KELLER],
        deliveryNoteIds: [42, 43, 44],
        invoiceDate: '2026-12-01',
      },
      TIMES: {
        until: '2026-11-30',
        collectMonth: '2026-11',
        targets: [
          { partnerId: HUBER, projectId: WEBSITE },
          { partnerId: MUSTER, projectId: null },
        ],
        invoiceDate: '2026-12-01',
      },
    })
  })

  /** A customer not ticked appears in no part. */
  it('monthlyRunRequestsWithoutACustomerTest', () => {
    const requests = monthlyRunRequests(HEAD, month(), new Set([KELLER, MUSTER]), new Set([44]), [
      'SUBSCRIPTION',
      'DELIVERY_NOTES',
      'TIMES',
    ])

    expect(JSON.stringify(requests)).not.toContain(`"partnerId":${HUBER}`)
    expect(requests.SUBSCRIPTION?.partnerIds).toEqual([MUSTER])
    expect(requests.DELIVERY_NOTES?.partnerIds).toEqual([KELLER])
    expect(requests.DELIVERY_NOTES?.deliveryNoteIds).toEqual([43])
  })

  it('monthlyRunRequestsWithoutAPartTest', () => {
    const requests = monthlyRunRequests({ ...HEAD, from: '' }, month(), ALL, NONE, [
      'DELIVERY_NOTES',
    ])

    expect(Object.keys(requests)).toEqual(['DELIVERY_NOTES'])
    expect(requests.DELIVERY_NOTES).not.toHaveProperty('from')
  })

  it('monthlyRunRequestsWithNothingTickedTest', () => {
    expect(monthlyRunRequests(HEAD, month(), new Set(), NONE, ['SUBSCRIPTION', 'TIMES'])).toEqual({})
  })
})

describe('requestsFor', () => {
  it('requestsForTest', () => {
    const all = monthlyRunRequests(HEAD, month(), new Set([HUBER, KELLER, MUSTER]), NONE, [
      'SUBSCRIPTION',
      'DELIVERY_NOTES',
      'TIMES',
    ])

    const huber = requestsFor(all, HUBER, month())

    expect(huber.SUBSCRIPTION?.partnerIds).toEqual([HUBER])
    expect(huber.DELIVERY_NOTES?.partnerIds).toEqual([HUBER])
    expect(huber.DELIVERY_NOTES?.deliveryNoteIds).toEqual([42])
    expect(huber.TIMES?.targets).toEqual([{ partnerId: HUBER, projectId: WEBSITE }])
  })

  /** Keller has no contract and no time: only the Lieferscheine. */
  it('requestsForACustomerWithOnePartTest', () => {
    const all = monthlyRunRequests(HEAD, month(), new Set([HUBER, KELLER, MUSTER]), NONE, [
      'SUBSCRIPTION',
      'DELIVERY_NOTES',
      'TIMES',
    ])

    expect(Object.keys(requestsFor(all, KELLER, month()))).toEqual(['DELIVERY_NOTES'])
    expect(requestsFor({}, KELLER, month())).toEqual({})
  })
})

describe('outcomes', () => {
  /** The contract knows its customer through the preview. */
  it('subscriptionOutcomesTest', () => {
    const outcomes = subscriptionOutcomes(
      {
        runId: 1,
        month: '2026-11',
        created: [
          {
            contractId: 5,
            contractNumber: 'V-00007',
            customerName: 'Bäckerei Huber AG',
            documentId: 900,
            versionNo: 1,
            lineCount: 1,
            currency: 'CHF',
            totalGross: 162.15,
            newDraft: true,
          },
        ],
        skipped: [],
        failed: [
          {
            contractId: 6,
            contractNumber: 'V-00008',
            customerName: 'Muster AG',
            message: 'Die Belegart steht nicht zur Verfügung.',
          },
        ],
        notices: [],
      },
      month(),
    )

    expect(outcomes.get(`id:${HUBER}`)?.outcome).toEqual({
      written: [{ key: 'contract:5', text: 'Vertrag V-00007' }],
      skipped: [],
      failed: [],
      drafts: [{ documentId: 900, currency: 'CHF', newDraft: true }],
      awaitingRate: [],
    })
    expect(texts(outcomes.get(`id:${MUSTER}`)?.outcome.failed)).toEqual([
      'Vertrag V-00008: Die Belegart steht nicht zur Verfügung.',
    ])
  })

  /** A month with only inclusive positions leaves nothing unbilled and is no outcome. */
  it('subscriptionOutcomesWithoutOnlyInclusiveTest', () => {
    const outcomes = subscriptionOutcomes(
      {
        runId: 1,
        month: '2026-11',
        created: [],
        skipped: [onlyInclusive()],
        failed: [],
        notices: [],
      },
      month(),
    )

    expect(outcomes.size).toBe(0)
  })

  /** A contract skipped for want of a rate says so, with the currency it waits for. */
  it('subscriptionOutcomesWaitingForARateTest', () => {
    const customers = mergePreviews({
      subscription: {
        ...SUBSCRIPTION_PREVIEW,
        contracts: [contract({ currency: 'EUR' })],
        drafts: [subscriptionDraft({ currency: 'EUR', needsExchangeRate: true })],
      },
    })

    const outcomes = subscriptionOutcomes(
      {
        runId: 1,
        month: '2026-11',
        created: [],
        skipped: [
          {
            contractId: 5,
            contractNumber: 'V-00007',
            positionKey: 'k-1',
            title: 'SLA Basic',
            periodStart: '2026-11-01',
            periodEnd: '2026-11-30',
            reason: 'NEEDS_EXCHANGE_RATE',
            message: 'Kein Sammelentwurf in EUR für diesen Monat.',
          },
        ],
        failed: [],
        notices: [],
      },
      customers,
    )

    const huber = outcomes.get(`id:${HUBER}`)?.outcome
    expect(huber?.awaitingRate).toEqual(['EUR'])
    expect(texts(huber?.skipped)).toEqual([
      'V-00007 SLA Basic 01.11.2026 – 30.11.2026: Kurs fehlt. Kein Sammelentwurf in EUR für diesen Monat.',
    ])
  })

  /** A contract due since the preview is placed by the name the run gives it. */
  it('subscriptionOutcomesOfAContractNotPreviewedTest', () => {
    const outcomes = subscriptionOutcomes(
      {
        runId: 1,
        month: '2026-11',
        created: [
          {
            contractId: 99,
            contractNumber: 'V-00099',
            customerName: 'Neu AG',
            documentId: 905,
            versionNo: 1,
            lineCount: 1,
            currency: 'CHF',
            totalGross: 10,
            newDraft: true,
          },
        ],
        skipped: [],
        failed: [],
        notices: [],
      },
      month(),
    )

    expect(outcomes.get('name:Neu AG')?.partnerId).toBeNull()
  })

  it('deliveryNoteOutcomesTest', () => {
    const outcomes = deliveryNoteOutcomes(
      {
        written: [
          {
            deliveryNoteId: 43,
            deliveryNoteNumber: 'LS-00043',
            partnerId: KELLER,
            documentId: 903,
            newDraft: true,
            lineCount: 1,
            currency: 'CHF',
            totalGross: 216.2,
          },
          {
            deliveryNoteId: 44,
            deliveryNoteNumber: 'LS-00044',
            partnerId: KELLER,
            documentId: 903,
            newDraft: false,
            lineCount: 1,
            currency: 'CHF',
            totalGross: 270.25,
          },
        ],
        skipped: [
          { deliveryNoteId: 42, deliveryNoteNumber: 'LS-00042', partnerId: HUBER, message: 'Schon verrechnet.' },
        ],
        failed: [{ partnerId: null, message: 'Lieferschein 7 gibt es nicht' }],
      },
      month(),
    )

    const keller = outcomes.get(`id:${KELLER}`)?.outcome
    expect(texts(keller?.written)).toEqual(['Lieferschein LS-00043', 'Lieferschein LS-00044'])
    expect(keller?.drafts).toEqual([{ documentId: 903, currency: 'CHF', newDraft: true }])
    expect(outcomes.get(`id:${HUBER}`)?.outcome.skipped).toEqual([
      { key: 'note:42', text: 'Schon verrechnet.' },
    ])
    expect(texts(outcomes.get('name:Ohne Kunde')?.outcome.failed)).toEqual([
      'Lieferschein 7 gibt es nicht',
    ])
  })

  it('timeOutcomesTest', () => {
    const outcomes = timeOutcomes(
      {
        created: [
          {
            partnerId: MUSTER,
            projectId: null,
            documentId: 902,
            newDraft: false,
            lines: 1,
            entries: 1,
            skipped: 0,
            totalNet: 400,
            currency: 'CHF',
          },
        ],
        skipped: [],
        failed: [{ partnerId: HUBER, projectId: WEBSITE, message: 'Das Abrechnen ist fehlgeschlagen.' }],
      },
      month(),
    )

    expect(texts(outcomes.get(`id:${MUSTER}`)?.outcome.written)).toEqual(['Weitere Leistungen'])
    expect(outcomes.get(`id:${HUBER}`)?.outcome.failed).toEqual([
      { key: `row:${HUBER}-${WEBSITE}`, text: 'Projekt P-00012 Website: Das Abrechnen ist fehlgeschlagen.' },
    ])
  })

  it('wholePartFailedTest', () => {
    const outcomes = wholePartFailed([HUBER, MUSTER, HUBER], month(), 'Der Dienst antwortet nicht.')

    expect([...outcomes.keys()]).toEqual([`id:${HUBER}`, `id:${MUSTER}`])
    expect(texts(outcomes.get(`id:${MUSTER}`)?.outcome.failed)).toEqual(['Der Dienst antwortet nicht.'])
  })

  it('wholePartFailedWithoutCustomersTest', () => {
    expect(wholePartFailed([], month(), 'nein').size).toBe(0)
  })

  /** Two requests of one part: what both did for a customer stands together. */
  it('combineOutcomesTest', () => {
    const combined = combineOutcomes([
      wholePartFailed([HUBER], month(), 'kaputt'),
      deliveryNoteOutcomes(
        {
          written: [written(42, HUBER, 901)],
          skipped: [],
          failed: [],
        },
        month(),
      ),
    ])

    const huber = combined.get(`id:${HUBER}`)?.outcome
    expect(texts(huber?.failed)).toEqual(['kaputt'])
    expect(texts(huber?.written)).toEqual(['Lieferschein LS-00042'])
    expect(combineOutcomes([]).size).toBe(0)
  })

  /**
   * A part run again keeps what it wrote the first time: what comes back as billed already does
   * not replace it, and the other parts stay.
   */
  it('withPartOutcomeTest', () => {
    const about = mergePreviews({
      subscription: {
        ...SUBSCRIPTION_PREVIEW,
        contracts: [contract(), contract({ contractId: 9, contractNumber: 'V-00009' })],
      },
      deliveryNotes: DELIVERY_NOTE_PREVIEW,
    })
    const first = withPartOutcome(
      withPartOutcome(
        new Map(),
        'DELIVERY_NOTES',
        deliveryNoteOutcomes({ written: [written(42, HUBER, 901)], skipped: [], failed: [] }, month()),
      ),
      'SUBSCRIPTION',
      subscriptionOutcomes(
        {
          runId: 1,
          month: '2026-11',
          created: [created(5, 900)],
          skipped: [],
          failed: [{ contractId: 9, contractNumber: 'V-00009', customerName: 'Bäckerei Huber AG', message: 'kaputt' }],
          notices: [],
        },
        about,
      ),
    )
    const again = withPartOutcome(
      first,
      'SUBSCRIPTION',
      subscriptionOutcomes(
        {
          runId: 2,
          month: '2026-11',
          created: [created(9, 900, 'V-00009')],
          skipped: [
            {
              contractId: 5,
              contractNumber: 'V-00007',
              positionKey: 'k-1',
              title: 'SLA Basic',
              periodStart: '2026-11-01',
              periodEnd: '2026-11-30',
              reason: 'ALREADY_BILLED',
              message: 'Schon verrechnet.',
            },
          ],
          failed: [],
          notices: [],
        },
        about,
      ),
    )

    const huber = outcomeOf(again, `id:${HUBER}`)
    expect(texts(huber.parts.SUBSCRIPTION?.written)).toEqual(['Vertrag V-00007', 'Vertrag V-00009'])
    expect(huber.parts.SUBSCRIPTION?.skipped).toEqual([])
    expect(failedParts(huber)).toEqual([])
    expect(texts(huber.parts.DELIVERY_NOTES?.written)).toEqual(['Lieferschein LS-00042'])
    expect(failedParts(outcomeOf(first, `id:${HUBER}`))).toEqual(['SUBSCRIPTION'])
  })

  it('outcomeListsTest', () => {
    const part = (written: string[], skipped: string[], failed: string[]): PartOutcome => ({
      written: written.map((text) => ({ key: text, text })),
      skipped: skipped.map((text) => ({ key: text, text })),
      failed: failed.map((text) => ({ key: text, text })),
      drafts: [],
      awaitingRate: [],
    })
    const outcome: MonthlyRunOutcome = new Map([
      ['id:1', { partnerId: 1, customerName: 'Zeta', parts: { TIMES: part(['A'], ['B'], []) } }],
      ['id:2', { partnerId: 2, customerName: 'Alpha', parts: { SUBSCRIPTION: part(['A'], [], []) } }],
      ['id:3', { partnerId: 3, customerName: 'Beta', parts: { TIMES: part([], ['B'], []) } }],
      [
        'id:4',
        {
          partnerId: 4,
          customerName: 'Gamma',
          parts: { SUBSCRIPTION: part(['A'], [], []), TIMES: part([], [], ['C']) },
        },
      ],
    ])

    const lists = outcomeLists(outcome)

    expect(lists.written.map((row) => row.customerName)).toEqual(['Alpha', 'Zeta'])
    expect(lists.skipped.map((row) => row.customerName)).toEqual(['Beta'])
    expect(lists.failed.map((row) => row.customerName)).toEqual(['Gamma'])
    expect(outcomeText(lists)).toBe('2 Kunden mit Entwurf, 1 übersprungen, 1 fehlgeschlagen.')
  })

  it('outcomeListsEmptyTest', () => {
    const lists = outcomeLists(new Map())

    expect(lists).toEqual({ written: [], skipped: [], failed: [] })
    expect(outcomeText(lists)).toBe('0 Kunden mit Entwurf, 0 übersprungen, 0 fehlgeschlagen.')
  })

  it('issuableDraftsTest', () => {
    const outcome: MonthlyRunOutcome = new Map([
      ['id:1', customerWith(1, 'Muster AG', [901, 902])],
      ['id:2', customerWith(2, 'Huber AG', [900])],
    ])

    expect(issuableDrafts(outcome, new Set())).toEqual({
      documentIds: [900, 901, 902],
      heldBackIds: [],
      heldBack: 0,
    })
    expect(issuableDrafts(outcome, new Set([901]))).toEqual({
      documentIds: [900, 902],
      heldBackIds: [],
      heldBack: 0,
    })
  })

  it('issuableDraftsHoldsBackAnIncompleteMonthTest', () => {
    const broken = customerWith(3, 'Keller GmbH', [903])
    const outcome: MonthlyRunOutcome = new Map([
      ['id:2', customerWith(2, 'Huber AG', [900])],
      [
        'id:3',
        {
          ...broken,
          parts: { ...broken.parts, TIMES: { ...emptyPart(), failed: [{ key: 't', text: 'x' }] } },
        },
      ],
      [
        'id:4',
        {
          partnerId: 4,
          customerName: 'Lang SA',
          parts: {
            DELIVERY_NOTES: {
              ...emptyPart(),
              written: [{ key: 'd', text: 'LS-00042' }],
              drafts: [{ documentId: 904, currency: 'EUR', newDraft: true }],
            },
            SUBSCRIPTION: { ...emptyPart(), awaitingRate: ['EUR'] },
          },
        },
      ],
      [
        'id:5',
        {
          partnerId: 5,
          customerName: 'Vogel AG',
          parts: { TIMES: { ...emptyPart(), failed: [{ key: 't', text: 'x' }] } },
        },
      ],
    ])

    expect(issuableDrafts(outcome, new Set())).toEqual({
      documentIds: [900],
      heldBackIds: [904, 903],
      heldBack: 2,
    })
  })

  it('issuableDraftsOfAnEmptyOutcomeTest', () => {
    expect(issuableDrafts(new Map(), new Set())).toEqual({
      documentIds: [],
      heldBackIds: [],
      heldBack: 0,
    })
  })

  it('missingPartWarningsTest', () => {
    const rights = ['SUBSCRIPTION_READ', 'SUBSCRIPTION_RUN', 'INVOICE_READ', 'INVOICE_WRITE', 'TIME_BILL']
    const can = (permission: string) => rights.includes(permission)

    expect(missingPartWarnings([], can, () => true)).toEqual([])
    expect(missingPartWarnings(['TIMES', 'SUBSCRIPTION'], can, () => true)).toEqual([
      'Das Abo ist nicht dabei: seine Vorschau war beim Lauf nicht da. Was dort offen ist, kommt auf diese Rechnungen nicht mehr.',
      'Die Zeiten sind nicht dabei: ihre Vorschau war beim Lauf nicht da. Was dort offen ist, kommt auf diese Rechnungen nicht mehr.',
    ])
  })

  /** A right that is missing warns, a module that is off has nothing to bring and does not. */
  it('missingPartWarningsWithoutRightsTest', () => {
    const can = (permission: string) => permission !== 'TIME_BILL'

    expect(missingPartWarnings([], can, () => true)).toEqual([
      'Die Zeiten sind nicht dabei: dazu fehlt das Recht TIME_BILL. Was dort offen ist, kommt auf diese Rechnungen nicht mehr.',
    ])
    expect(missingPartWarnings([], can, (module) => module !== 'TIMETRACKING')).toEqual([])
    expect(missingPartWarnings([], () => false, () => true)[0]).toContain(
      'fehlen die Rechte SUBSCRIPTION_READ und SUBSCRIPTION_RUN',
    )
  })

  it('heldBackTextTest', () => {
    expect(heldBackText(0)).toBeNull()
    expect(heldBackText(1)).toBe(
      '1 Kunde wartet noch auf einen Teil; seine Entwürfe werden hier nicht ausgestellt.',
    )
    expect(heldBackText(3)).toBe(
      '3 Kunden warten noch auf einen Teil; ihre Entwürfe werden hier nicht ausgestellt.',
    )
  })

  it('draftsOfTest', () => {
    expect(
      draftsOf({
        partnerId: 1,
        customerName: 'A',
        parts: {
          SUBSCRIPTION: { ...emptyPart(), drafts: [{ documentId: 9, currency: 'CHF', newDraft: true }] },
          TIMES: {
            ...emptyPart(),
            drafts: [
              { documentId: 9, currency: 'CHF', newDraft: false },
              { documentId: 10, currency: 'EUR', newDraft: true },
            ],
          },
        },
      }),
    ).toEqual([
      { documentId: 9, currency: 'CHF', newDraft: true },
      { documentId: 10, currency: 'EUR', newDraft: true },
    ])
  })

  /** The subscription waits for euros; the Lieferscheine wrote the draft in euros: it can go again. */
  it('retryablePartsTest', () => {
    const waiting: CustomerOutcome = {
      partnerId: HUBER,
      customerName: 'Bäckerei Huber AG',
      parts: {
        SUBSCRIPTION: { ...emptyPart(), awaitingRate: ['EUR'] },
        DELIVERY_NOTES: {
          ...emptyPart(),
          written: [{ key: 'note:42', text: 'Lieferschein LS-00042' }],
          drafts: [{ documentId: 901, currency: 'EUR', newDraft: true }],
        },
        TIMES: { ...emptyPart(), failed: [{ key: 'request', text: 'kaputt' }] },
      },
    }

    expect(retryableParts(waiting)).toEqual(['SUBSCRIPTION', 'TIMES'])
    expect(rateReadyText(waiting)).toBe('Der Sammelentwurf in EUR ist jetzt da: das Abo lässt sich nachholen.')
  })

  /** Waiting for euros with no draft in euros written: nothing to run again. */
  it('retryablePartsWithoutADraftInTheCurrencyTest', () => {
    const waiting: CustomerOutcome = {
      partnerId: HUBER,
      customerName: 'Bäckerei Huber AG',
      parts: {
        SUBSCRIPTION: { ...emptyPart(), awaitingRate: ['EUR'] },
        TIMES: { ...emptyPart(), drafts: [{ documentId: 900, currency: 'CHF', newDraft: true }] },
      },
    }

    expect(retryableParts(waiting)).toEqual([])
    expect(rateReadyText(waiting)).toBeNull()
  })

  it('failedHintTextTest', () => {
    const part = (written: string[], failed: string[] = []): PartOutcome => ({
      ...emptyPart(),
      written: written.map((text) => ({ key: text, text })),
      failed: failed.map((text) => ({ key: text, text })),
    })

    expect(
      failedHintText({
        partnerId: 1,
        customerName: 'A',
        parts: { SUBSCRIPTION: part(['x']), DELIVERY_NOTES: part(['y']), TIMES: part([], ['z']) },
      }),
    ).toBe('Abo und Lieferscheine stehen schon im Entwurf.')
    expect(
      failedHintText({ partnerId: 1, customerName: 'A', parts: { SUBSCRIPTION: part(['x']), TIMES: part([], ['z']) } }),
    ).toBe('Abo steht schon im Entwurf.')
    expect(
      failedHintText({ partnerId: 1, customerName: 'A', parts: { TIMES: part([], ['z']) } }),
    ).toBe('Für diesen Kunden ist nichts geschrieben.')
  })

  it('retryLabelTest', () => {
    expect(retryLabel('TIMES')).toBe('Zeiten erneut abrechnen')
    expect(retryLabel('SUBSCRIPTION')).toBe('Abo erneut abrechnen')
    expect(retryLabel('DELIVERY_NOTES')).toBe('Lieferscheine erneut abrechnen')
  })

  it('runningTextTest', () => {
    expect(runningText('SUBSCRIPTION')).toBe('Abo läuft …')
    expect(runningText('DELIVERY_NOTES')).toBe('Lieferscheine laufen …')
    expect(runningText('TIMES')).toBe('Zeiten laufen …')
  })
})

describe('retryRequests', () => {
  const ALL_PARTS: MonthlyInvoicePart[] = ['SUBSCRIPTION', 'DELIVERY_NOTES', 'TIMES']
  const requests = () => monthlyRunRequests(HEAD, month(), new Set([HUBER, KELLER, MUSTER]), NONE, ALL_PARTS)

  /** Only the Lieferschein that failed goes again, not the one written. */
  it('retryRequestsTest', () => {
    const keller: CustomerOutcome = {
      partnerId: KELLER,
      customerName: 'Keller GmbH',
      parts: {
        DELIVERY_NOTES: {
          ...emptyPart(),
          written: [{ key: 'note:43', text: 'Lieferschein LS-00043' }],
          failed: [{ key: 'note:44', text: 'Lieferschein LS-00044: kaputt' }],
        },
      },
    }

    expect(retryRequests(requests(), KELLER, 'DELIVERY_NOTES', month(), keller)).toEqual({
      DELIVERY_NOTES: {
        month: '2026-11',
        until: '2026-11-30',
        from: '2025-12-01',
        partnerIds: [KELLER],
        deliveryNoteIds: [44],
        invoiceDate: '2026-12-01',
      },
    })
  })

  /** A request that failed as a whole names no Lieferschein: all of the customer go again. */
  it('retryRequestsAfterAWholeFailureTest', () => {
    const keller: CustomerOutcome = {
      partnerId: KELLER,
      customerName: 'Keller GmbH',
      parts: { DELIVERY_NOTES: { ...emptyPart(), failed: [{ key: 'request', text: 'kaputt' }] } },
    }

    expect(
      retryRequests(requests(), KELLER, 'DELIVERY_NOTES', month(), keller).DELIVERY_NOTES?.deliveryNoteIds,
    ).toEqual([43, 44])
  })

  /** The rows of time that failed, and only the part asked for. */
  it('retryRequestsOfTheTimeTest', () => {
    const huber: CustomerOutcome = {
      partnerId: HUBER,
      customerName: 'Bäckerei Huber AG',
      parts: { TIMES: { ...emptyPart(), failed: [{ key: `row:${HUBER}-${WEBSITE}`, text: 'kaputt' }] } },
    }

    const again = retryRequests(requests(), HUBER, 'TIMES', month(), huber)

    expect(Object.keys(again)).toEqual(['TIMES'])
    expect(again.TIMES?.targets).toEqual([{ partnerId: HUBER, projectId: WEBSITE }])
  })

  /** The subscription is named by customer; a part he has nothing in is no request. */
  it('retryRequestsOfTheSubscriptionTest', () => {
    expect(retryRequests(requests(), HUBER, 'SUBSCRIPTION', month(), undefined)).toEqual({
      SUBSCRIPTION: { month: '2026-11', collect: true, partnerIds: [HUBER], invoiceDate: '2026-12-01' },
    })
    expect(retryRequests(requests(), KELLER, 'SUBSCRIPTION', month(), undefined)).toEqual({})
  })
})

describe('words', () => {
  it('invoicesTextTest', () => {
    expect(invoicesText(['EUR', 'CHF'])).toBe('2 Rechnungen: CHF und EUR')
    expect(invoicesText(['USD', 'EUR', 'CHF', 'EUR'])).toBe('3 Rechnungen: CHF, EUR und USD')
  })

  it('countTextsTest', () => {
    expect(contractCountText(1)).toBe('1 Vertrag')
    expect(contractCountText(2)).toBe('2 Verträge')
    expect(deliveryNoteCountText(1)).toBe('1 Lieferschein')
    expect(deliveryNoteCountText(0)).toBe('0 Lieferscheine')
    expect(periodCountText(1)).toBe('1 Periode')
    expect(periodCountText(3)).toBe('3 Perioden')
  })

  it('skippedPeriodTextTest', () => {
    expect(
      skippedPeriodText({
        contractId: 5,
        contractNumber: 'V-00007',
        positionKey: 'k',
        title: 'Hosting',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        reason: 'ALREADY_BILLED',
        message: 'x',
      }),
    ).toBe('V-00007 Hosting 01.11.2026 – 30.11.2026: Bereits verrechnet')
  })

  it('olderDeliveryNotesTextTest', () => {
    expect(olderDeliveryNotesText(3, '2025-12-01')).toBe(
      '3 Lieferscheine vor dem 01.12.2025 sind nicht geprüft. «Lieferscheine ab» leeren, um sie einzubeziehen.',
    )
    expect(olderDeliveryNotesText(1, '2025-12-01')).toBe(
      '1 Lieferschein vor dem 01.12.2025 ist nicht geprüft. «Lieferscheine ab» leeren, um sie einzubeziehen.',
    )
  })
})

describe('invoiceDateWarning', () => {
  const TODAY = new Date(2026, 11, 1)

  it('invoiceDateWarningTest', () => {
    expect(invoiceDateWarning('2026-12-01', '2026-11', TODAY)).toBeNull()
    expect(invoiceDateWarning('2026-11-30', '2026-11', TODAY)).toBeNull()
  })

  /** 31 days either side say nothing, the 32nd does. */
  it('invoiceDateWarningAtTheEdgeTest', () => {
    expect(invoiceDateWarning('2027-01-01', '2026-11', TODAY)).toBeNull()
    expect(invoiceDateWarning('2027-01-02', '2026-11', TODAY)).toBe(
      'Das Rechnungsdatum 02.01.2027 liegt mehr als einen Monat in der Zukunft.',
    )
    expect(invoiceDateWarning('2026-10-31', '2026-10', TODAY)).toBeNull()
    expect(invoiceDateWarning('2026-10-30', '2026-10', TODAY)).toBe(
      'Das Rechnungsdatum 30.10.2026 liegt mehr als einen Monat zurück.',
    )
  })

  it('invoiceDateWarningBeforeTheMonthTest', () => {
    expect(invoiceDateWarning('2026-10-31', '2026-11', TODAY)).toBe(
      'Das Rechnungsdatum 31.10.2026 liegt vor dem Abrechnungsmonat.',
    )
  })

  it('invoiceDateWarningHalfTypedTest', () => {
    expect(invoiceDateWarning('', '2026-11', TODAY)).toBeNull()
    expect(invoiceDateWarning('2026-1', '2026-11', TODAY)).toBeNull()
  })
})

describe('requests on the wire', () => {
  function stubFetch(answer: (url: string, body: unknown) => unknown) {
    const calls: { url: string; method: string; body: unknown }[] = []
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
      calls.push({ url, method: init?.method ?? 'GET', body })
      const answered = answer(url, body)
      if (answered instanceof Response) return Promise.resolve(answered)
      return Promise.resolve(
        new Response(JSON.stringify(answered), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    })
    return calls
  }

  it('fetchDeliveryNotePartTest', async () => {
    const calls = stubFetch(() => DELIVERY_NOTE_PREVIEW)

    await fetchDeliveryNotePart(1, HEAD)
    await fetchDeliveryNotePart(1, { ...HEAD, from: '' })

    expect(calls.map((call) => call.url)).toEqual([
      '/api/tenants/1/delivery-note-billing/preview?month=2026-11&until=2026-11-30&from=2025-12-01',
      '/api/tenants/1/delivery-note-billing/preview?month=2026-11&until=2026-11-30',
    ])
  })

  it('fetchTimePartTest', async () => {
    const calls = stubFetch((url) => (url.includes('/worklist') ? TIME_PART.worklist : TIME_PART.lines))

    const part = await fetchTimePart(1, HEAD)

    expect(part.lines).toHaveLength(2)
    expect(calls[1].body).toEqual({
      until: '2026-11-30',
      collectMonth: '2026-11',
      targets: [
        { partnerId: HUBER, projectId: WEBSITE },
        { partnerId: MUSTER, projectId: null },
      ],
    })
  })

  /** An empty worklist asks no preview: the run takes no empty list of rows. */
  it('fetchTimePartWithoutRowsTest', async () => {
    const calls = stubFetch(() => [])

    expect(await fetchTimePart(1, HEAD)).toEqual({ worklist: [], lines: [] })
    expect(calls).toHaveLength(1)
  })

  /** Without a choice the subscription is one request for every customer with something due. */
  it('subscriptionPiecesTest', () => {
    expect(subscriptionPieces({ month: '2026-11', collect: true }, month())).toEqual([
      { request: { month: '2026-11', collect: true }, partnerIds: [HUBER, MUSTER] },
    ])
  })

  it('subscriptionPiecesOfMoreThanOneRequestTest', () => {
    const partnerIds = Array.from({ length: MAX_RUN_IDS + 1 }, (_, index) => index + 1)

    const pieces = subscriptionPieces({ month: '2026-11', collect: true, partnerIds }, month())

    expect(pieces.map((piece) => piece.partnerIds.length)).toEqual([MAX_RUN_IDS, 1])
    expect(pieces[1].request.partnerIds).toEqual([MAX_RUN_IDS + 1])
  })

  /** Each request of the Lieferscheine names the customers of its own Lieferscheine. */
  it('deliveryNotePiecesTest', () => {
    expect(
      deliveryNotePieces(
        { month: '2026-11', until: '2026-11-30', partnerIds: [HUBER, KELLER], deliveryNoteIds: [43, 44] },
        month(),
      ),
    ).toEqual([
      {
        request: { month: '2026-11', until: '2026-11-30', partnerIds: [KELLER], deliveryNoteIds: [43, 44] },
        partnerIds: [KELLER],
      },
    ])
  })

  it('timePiecesTest', () => {
    expect(
      timePieces({
        until: '2026-11-30',
        targets: [
          { partnerId: HUBER, projectId: WEBSITE },
          { partnerId: MUSTER, projectId: null },
        ],
      }).map((piece) => piece.partnerIds),
    ).toEqual([[HUBER, MUSTER]])
  })

  /** The run of a part goes to its address with the invoice date. */
  it('runPartTest', async () => {
    const calls = stubFetch(() => ({ created: [], skipped: [], failed: [] }))

    await runPart(1, 'TIMES', {
      TIMES: {
        until: '2026-11-30',
        collectMonth: '2026-11',
        targets: [{ partnerId: HUBER, projectId: WEBSITE }],
        invoiceDate: '2026-12-01',
      },
    }, month())

    expect(calls[0].url).toBe('/api/tenants/1/time-tracking/billing/batch')
    expect((calls[0].body as { invoiceDate: string }).invoiceDate).toBe('2026-12-01')
  })

  /**
   * The second of two requests fails: the customers of the first keep what it wrote, only those
   * of the second stand as failed.
   */
  it('runPartWithASecondRequestFailingTest', async () => {
    let call = 0
    stubFetch((_, body) => {
      call += 1
      if (call === 2) {
        return new Response(JSON.stringify({ detail: 'Der Dienst antwortet nicht.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/problem+json' },
        })
      }
      const ids = (body as { partnerIds: number[] }).partnerIds
      return {
        runId: 1,
        month: '2026-11',
        created: ids.includes(HUBER) ? [created(5, 900)] : [],
        skipped: [],
        failed: [],
        notices: [],
      }
    })
    const partnerIds = [HUBER, ...Array.from({ length: MAX_RUN_IDS }, (_, index) => 1000 + index)]

    const outcomes = await runPart(
      1,
      'SUBSCRIPTION',
      { SUBSCRIPTION: { month: '2026-11', collect: true, partnerIds } },
      month(),
    )

    expect(texts(outcomes.get(`id:${HUBER}`)?.outcome.written)).toEqual(['Vertrag V-00007'])
    expect(outcomes.get(`id:${HUBER}`)?.outcome.failed).toEqual([])
    expect(texts(outcomes.get(`id:${1000 + MAX_RUN_IDS - 1}`)?.outcome.failed)).toEqual([
      'Der Dienst antwortet nicht.',
    ])
  })

  /** A lost session is no failure of the part: it ends the run. */
  it('runPartWithoutASessionTest', async () => {
    stubFetch(() => new Response('', { status: 401 }))

    await expect(
      runPart(1, 'SUBSCRIPTION', { SUBSCRIPTION: { month: '2026-11', collect: true } }, month()),
    ).rejects.toBeInstanceOf(UnauthorizedError)
  })

  /** Nothing asked, nothing sent. */
  it('runPartWithoutARequestTest', async () => {
    const calls = stubFetch(() => ({}))

    expect((await runPart(1, 'TIMES', {}, month())).size).toBe(0)
    expect(calls).toHaveLength(0)
  })
})

const texts = (items: readonly OutcomeItem[] | undefined) => (items ?? []).map((item) => item.text)

function emptyPart(): PartOutcome {
  return { written: [], skipped: [], failed: [], drafts: [], awaitingRate: [] }
}

/** A customer whose Lieferscheine were written into the drafts. */
function customerWith(partnerId: number, customerName: string, documentIds: number[]): CustomerOutcome {
  return {
    partnerId,
    customerName,
    parts: {
      DELIVERY_NOTES: {
        ...emptyPart(),
        written: [{ key: 'd', text: 'Lieferschein LS-00042' }],
        drafts: documentIds.map((documentId) => ({ documentId, currency: 'CHF', newDraft: true })),
      },
    },
  }
}

/** Lieferschein `id` of a customer, written into a draft. */
function written(id: number, partnerId: number, documentId: number) {
  return {
    deliveryNoteId: id,
    deliveryNoteNumber: `LS-000${id}`,
    partnerId,
    documentId,
    newDraft: true,
    lineCount: 1,
    currency: 'EUR',
    totalGross: 86.48,
  }
}

/** A contract of Huber, written into a draft in francs. */
function created(contractId: number, documentId: number, contractNumber = 'V-00007') {
  return {
    contractId,
    contractNumber,
    customerName: 'Bäckerei Huber AG',
    documentId,
    versionNo: 1,
    lineCount: 1,
    currency: 'CHF',
    totalGross: 162.15,
    newDraft: true,
  }
}
