// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  MAX_RUN_IDS,
  availableParts,
  contractCountText,
  customerNotices,
  customerTotals,
  customersOfRequest,
  defaultHead,
  deliveryNoteCountText,
  deliveryNoteOutcomes,
  deliveryNotesFromOf,
  draftsOf,
  existingDraftIds,
  failedHintText,
  failedParts,
  fetchDeliveryNotePart,
  fetchTimePart,
  headForMonth,
  includedText,
  invoicesText,
  isBillable,
  lastDayOfMonth,
  mergePreviews,
  monthlyRunRequests,
  olderDeliveryNotesText,
  outcomeLists,
  outcomeText,
  partMissingReason,
  periodCountText,
  previousMonth,
  requestsFor,
  retryLabel,
  runDeliveryNotePart,
  runSubscriptionPart,
  runTimePart,
  skippedPeriodText,
  subscriptionOutcomes,
  timeHoursText,
  timeMinutes,
  timeOutcomes,
  timeTargetChunks,
  wholePartFailed,
  withPartOutcome,
  type MonthlyCustomer,
  type MonthlyInvoiceHead,
  type MonthlyRunOutcome,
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
import type { TimeBillingRunTarget } from './types'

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

  /** A Lieferschein taken off, a refused one and a draft without rate count for nothing. */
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
    expect(isBillable(customers[0], new Set([42]))).toBe(false)
    expect(isBillable(customers[0], NONE)).toBe(true)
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

  /** One request per part, each naming its customers, the invoice date in all three. */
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
        partnerIds: [HUBER, MUSTER],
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
            message: 'Ein Beleg in Fremdwährung braucht einen Kurs.',
          },
        ],
        notices: [],
      },
      month(),
    )

    expect(outcomes.get(`id:${HUBER}`)?.outcome).toEqual({
      written: ['Vertrag V-00007'],
      skipped: [],
      failed: [],
      drafts: [{ documentId: 900, currency: 'CHF', newDraft: true }],
    })
    expect(outcomes.get(`id:${MUSTER}`)?.outcome.failed).toEqual([
      'Vertrag V-00008: Ein Beleg in Fremdwährung braucht einen Kurs.',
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
        skipped: [{ deliveryNoteId: 42, deliveryNoteNumber: 'LS-00042', partnerId: HUBER, message: 'Schon verrechnet.' }],
        failed: [{ partnerId: null, message: 'Lieferschein 7 gibt es nicht' }],
      },
      month(),
    )

    const keller = outcomes.get(`id:${KELLER}`)?.outcome
    expect(keller?.written).toEqual(['Lieferschein LS-00043', 'Lieferschein LS-00044'])
    expect(keller?.drafts).toEqual([{ documentId: 903, currency: 'CHF', newDraft: true }])
    expect(outcomes.get(`id:${HUBER}`)?.outcome.skipped).toEqual(['Schon verrechnet.'])
    expect(outcomes.get('name:Ohne Kunde')?.outcome.failed).toEqual(['Lieferschein 7 gibt es nicht'])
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

    expect(outcomes.get(`id:${MUSTER}`)?.outcome.written).toEqual(['Weitere Leistungen'])
    expect(outcomes.get(`id:${HUBER}`)?.outcome.failed).toEqual([
      'Projekt P-00012 Website: Das Abrechnen ist fehlgeschlagen.',
    ])
  })

  it('wholePartFailedTest', () => {
    const outcomes = wholePartFailed([HUBER, MUSTER, HUBER], month(), 'Der Dienst antwortet nicht.')

    expect([...outcomes.keys()]).toEqual([`id:${HUBER}`, `id:${MUSTER}`])
    expect(outcomes.get(`id:${MUSTER}`)?.outcome.failed).toEqual(['Der Dienst antwortet nicht.'])
  })

  it('wholePartFailedWithoutCustomersTest', () => {
    expect(wholePartFailed([], month(), 'nein').size).toBe(0)
  })

  it('customersOfRequestTest', () => {
    expect(customersOfRequest({ month: '2026-11', partnerIds: [HUBER, MUSTER] })).toEqual([HUBER, MUSTER])
    expect(
      customersOfRequest({
        until: '2026-11-30',
        targets: [
          { partnerId: HUBER, projectId: 1 },
          { partnerId: HUBER, projectId: null },
        ],
      }),
    ).toEqual([HUBER])
    expect(customersOfRequest({ month: '2026-11' })).toEqual([])
  })

  /** A part run again replaces what it did for the customer; his other parts stay. */
  it('withPartOutcomeTest', () => {
    const failed = wholePartFailed([HUBER], month(), 'kaputt')
    const written = deliveryNoteOutcomes(
      {
        written: [
          {
            deliveryNoteId: 42,
            deliveryNoteNumber: 'LS-00042',
            partnerId: HUBER,
            documentId: 901,
            newDraft: true,
            lineCount: 1,
            currency: 'EUR',
            totalGross: 86.48,
          },
        ],
        skipped: [],
        failed: [],
      },
      month(),
    )
    const first = withPartOutcome(withPartOutcome(new Map(), 'DELIVERY_NOTES', written), 'TIMES', failed)
    const again = withPartOutcome(first, 'TIMES', timeOutcomes({ created: [], skipped: [], failed: [] }, month()))
    const retried = withPartOutcome(
      first,
      'TIMES',
      timeOutcomes(
        {
          created: [
            {
              partnerId: HUBER,
              projectId: WEBSITE,
              documentId: 901,
              newDraft: false,
              lines: 2,
              entries: 2,
              skipped: 0,
              totalNet: 112.5,
              currency: 'CHF',
            },
          ],
          skipped: [],
          failed: [],
        },
        month(),
      ),
    )

    expect(failedParts(outcomeOf(first, `id:${HUBER}`))).toEqual(['TIMES'])
    expect(again.get(`id:${HUBER}`)?.parts.TIMES?.failed).toEqual(['kaputt'])
    expect(failedParts(outcomeOf(retried, `id:${HUBER}`))).toEqual([])
    expect(retried.get(`id:${HUBER}`)?.parts.DELIVERY_NOTES?.written).toEqual(['Lieferschein LS-00042'])
    expect(first.get(`id:${HUBER}`)?.parts.TIMES?.failed).toEqual(['kaputt'])
  })

  it('outcomeListsTest', () => {
    const outcome: MonthlyRunOutcome = new Map([
      ['id:1', { partnerId: 1, customerName: 'Zeta', parts: { TIMES: { written: ['A'], skipped: ['B'], failed: [], drafts: [] } } }],
      ['id:2', { partnerId: 2, customerName: 'Alpha', parts: { SUBSCRIPTION: { written: ['A'], skipped: [], failed: [], drafts: [] } } }],
      ['id:3', { partnerId: 3, customerName: 'Beta', parts: { TIMES: { written: [], skipped: ['B'], failed: [], drafts: [] } } }],
      [
        'id:4',
        {
          partnerId: 4,
          customerName: 'Gamma',
          parts: {
            SUBSCRIPTION: { written: ['A'], skipped: [], failed: [], drafts: [] },
            TIMES: { written: [], skipped: [], failed: ['C'], drafts: [] },
          },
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

  it('draftsOfTest', () => {
    expect(
      draftsOf({
        partnerId: 1,
        customerName: 'A',
        parts: {
          SUBSCRIPTION: { written: ['x'], skipped: [], failed: [], drafts: [{ documentId: 9, currency: 'CHF', newDraft: true }] },
          TIMES: {
            written: ['y'],
            skipped: [],
            failed: [],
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

  it('failedHintTextTest', () => {
    const part = (written: string[], failed: string[] = []) => ({ written, skipped: [], failed, drafts: [] })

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

describe('requests on the wire', () => {
  function stubFetch(answer: (url: string, body: unknown) => unknown) {
    const calls: { url: string; method: string; body: unknown }[] = []
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
      calls.push({ url, method: init?.method ?? 'GET', body })
      return Promise.resolve(
        new Response(JSON.stringify(answer(url, body)), {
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

  /** More customers than one request takes go in two, and the lists are put together. */
  it('runSubscriptionPartInPiecesTest', async () => {
    const calls = stubFetch((_, body) => ({
      runId: 3,
      month: '2026-11',
      created: [],
      skipped: [],
      failed: [{ contractId: (body as { partnerIds: number[] }).partnerIds[0], contractNumber: 'V', customerName: 'X', message: 'm' }],
      notices: [],
    }))
    const partnerIds = Array.from({ length: MAX_RUN_IDS + 1 }, (_, index) => index + 1)

    const result = await runSubscriptionPart(1, { month: '2026-11', collect: true, partnerIds, invoiceDate: '2026-12-01' })

    expect(calls.map((call) => (call.body as { partnerIds: number[] }).partnerIds.length)).toEqual([MAX_RUN_IDS, 1])
    expect((calls[0].body as { invoiceDate: string }).invoiceDate).toBe('2026-12-01')
    expect(result.failed.map((failed) => failed.contractId)).toEqual([1, MAX_RUN_IDS + 1])
  })

  /** Each request of the Lieferscheine names the customers of its own Lieferscheine. */
  it('runDeliveryNotePartTest', async () => {
    const calls = stubFetch(() => ({ written: [], skipped: [], failed: [] }))

    await runDeliveryNotePart(
      1,
      { month: '2026-11', until: '2026-11-30', partnerIds: [HUBER, KELLER], deliveryNoteIds: [43, 44], invoiceDate: '2026-12-01' },
      month(),
    )

    expect(calls).toHaveLength(1)
    expect(calls[0].body).toEqual({
      month: '2026-11',
      until: '2026-11-30',
      partnerIds: [KELLER],
      deliveryNoteIds: [43, 44],
      invoiceDate: '2026-12-01',
    })
  })

  it('runTimePartTest', async () => {
    const calls = stubFetch(() => ({ created: [], skipped: [], failed: [] }))

    await runTimePart(1, {
      until: '2026-11-30',
      collectMonth: '2026-11',
      targets: [{ partnerId: HUBER, projectId: WEBSITE }],
      invoiceDate: '2026-12-01',
    })

    expect(calls[0].url).toBe('/api/tenants/1/time-tracking/billing/batch')
    expect((calls[0].body as { invoiceDate: string }).invoiceDate).toBe('2026-12-01')
  })

  /** Nothing named, nothing sent. */
  it('runSubscriptionPartWithoutCustomersTest', async () => {
    const calls = stubFetch(() => ({}))

    const result = await runSubscriptionPart(1, { month: '2026-11', collect: true, partnerIds: [] })

    expect(calls).toHaveLength(0)
    expect(result.created).toEqual([])
  })
})
