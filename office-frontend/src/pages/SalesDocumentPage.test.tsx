// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { INVOICE_KIND, OFFER_KIND, ORDER_KIND } from '../lib/salesDocument'
import type {
  AdvanceDeductionCandidate,
  DocumentChainEntry,
  DunningNotice,
  IssueRateOutlook,
  OfferOutcome,
  OfferTracking,
  OutboxSummary,
  SalesDocument,
  StockCheck,
  StockReversalLine,
  TimeWorklistLine,
} from '../lib/types'
import { SalesDocumentPage } from './SalesDocumentPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1
const OFFER_BASE = `/api/tenants/${TENANT}/offers/42`

/** A session that may work on offers and write orders, which is all the mask asks of it. */
const PERMISSIONS = [
  'OFFER_READ',
  'OFFER_WRITE',
  'OFFER_FINALISE',
  'ORDER_READ',
  'ORDER_WRITE',
  // The stock sentences hang on these three: issuing books, reopening books back, the Storno
  // books back through its counter document.
  'ORDER_FINALISE',
  'ORDER_REOPEN',
  'ORDER_CANCEL',
  // The stock check answers with document data and stock data, so it takes both rights.
  'INVENTORY_READ',
]

/**
 * A session with the given rights and switchable modules.
 *
 * <p>The modules matter since the outbox became switchable: the send entry is drawn only where
 * the tenant runs it, and that is read off the session (backend ADR-0086).
 */
function sessionWith(permissions: string[], modules: string[] = []): AuthState {
  return {
    user: {
      userId: 1,
      username: 'muster',
      activeTenantId: TENANT,
      superuser: false,
      tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules }],
      permissions,
    },
    loading: false,
    signIn: () => Promise.reject(new Error('nicht gebraucht')),
    completeSecondFactor: () => Promise.reject(new Error('nicht gebraucht')),
    sendSecondFactorCode: () => Promise.resolve(),
    adoptSession: () => {},
    signOut: () => Promise.resolve(),
    switchTenant: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    can: (permission: string) => permissions.includes(permission),
  }
}

const SESSION: AuthState = sessionWith(PERMISSIONS)

/** The session the next render uses; a test about the outbox sets its own. */
let sessionState: AuthState

const CATALOGUES = {
  'document-status': [
    { code: 'DRAFT', name: 'Entwurf' },
    { code: 'FINALISED', name: 'Finalisiert' },
    { code: 'CANCELLED', name: 'Storniert' },
  ],
  'offer-outcome': [
    { code: 'OPEN', name: 'Offen' },
    { code: 'ACCEPTED', name: 'Angenommen' },
    { code: 'DECLINED', name: 'Abgelehnt' },
    // Display only: never stored as an outcome, worn by an open offer past its day.
    { code: 'EXPIRED', name: 'Abgelaufen' },
  ],
  'offer-decline-reason': [
    { code: 'PRICE', name: 'Preis' },
    { code: 'COMPETITOR', name: 'Konkurrenz' },
  ],
}

/** An issued document of the given category, with one charged line. */
function issued(category: 'OFFER' | 'ORDER'): SalesDocument {
  return {
    id: 42,
    documentTypeId: 1,
    category,
    status: 'FINALISED',
    documentNumber: category === 'OFFER' ? 'OF-2026-0001' : 'AU-2026-0001',
    documentDate: '2026-08-01',
    finalisedAt: '2026-08-01T10:00:00Z',
    partnerId: 3,
    recipient: { name: 'Muster AG' },
    currency: 'CHF',
    totalNet: 1000,
    totalVat: 81,
    totalGross: 1081,
    subtotalsIncludeVat: false,
    pricesIncludeVat: false,
    lines: [
      {
        lineNumber: 1,
        kind: 'ITEM',
        description: 'Wartung',
        quantity: 1,
        unitPrice: 1000,
        priceIncludesVat: false,
        lineNet: 1000,
        lineVat: 81,
        lineGross: 1081,
      },
    ],
  }
}

/** What the order endpoint answers; a test that cares about stock sets its own. */
let orderState: SalesDocument | null = null

/** An invoice draft of Muster AG, for «Zeiten übernehmen». */
function invoiceDraft(): SalesDocument {
  return {
    ...issued('ORDER'),
    category: 'INVOICE',
    status: 'DRAFT',
    documentNumber: undefined,
    finalisedAt: undefined,
  }
}

/** The invoice draft the endpoint answers with; a test about its lines sets its own. */
let invoiceState: SalesDocument | null = null

/** The reminders over the document; a test about a fee invoice sets its own. */
let dunningNoticesState: DunningNotice[] = []

/** What the worklist of the time billing answers for the customer of the draft. */
let worklistState: TimeWorklistLine[] = []

/** The advance invoices the draft could take off; a test about them sets its own. */
let candidatesState: AdvanceDeductionCandidate[] = []

/** What the reopen preview answers. */
let reversalState: StockReversalLine[] = []

/** What the stock check answers; a test that cares about it sets its own. */
let stockCheckState: StockCheck
/** The status the stock check answers with, for the test where it fails. */
let stockCheckStatus: number

/** What `…/issue-rate` answers, or the status it fails with. */
let issueRateState: { status: number; body: unknown }
/** Where set, `…/finalise` refuses with this problem and a 400. */
let finaliseRefusal: unknown

let container: HTMLDivElement
let root: Root
/** Every request the mask sent, in order. */
let sent: { url: string; method: string; body: unknown }[]
/** The follow-up state the stub holds, rewritten by the outcome endpoint like the backend. */
let trackingState: OfferTracking

/** The chain the mask reads; a test that cares about it sets its own. */
let chainState: DocumentChainEntry[]

/** The document itself, which every chain carries. */
const SELF_ENTRY: DocumentChainEntry = {
  id: 42,
  documentTypeCode: 'OF',
  documentTypeName: 'Offerte',
  category: 'OFFER',
  status: 'FINALISED',
  documentNumber: 'OF-2026-0042',
  documentDate: '2026-08-20',
  currencyCode: 'CHF',
  totalGross: 100,
  relation: 'SELF',
  distance: 0,
}

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/** What the send preview answers, or the status it fails with. */
let previewState: { status: number; body: unknown }

/** What already went out about the document, newest first. */
let dispatchedState: OutboxSummary[]

/** What the preview of a mail about this offer looks like. */
const PREVIEW = {
  documentNumber: 'OF-2026-0001',
  to: ['kunde@example.ch'],
  subject: 'Offerte OF-2026-0001',
  body: 'Guten Tag\n\nBeiliegend die Offerte.',
  senderAddress: 'offerte@webux.ch',
  fileName: 'Offerte_OF-2026-0001.pdf',
  byteCount: 20480,
}

function stubFetch() {
  sent = []
  trackingState = { outcome: 'OPEN', expired: false }
  chainState = [SELF_ENTRY]
  orderState = null
  invoiceState = null
  dunningNoticesState = []
  reversalState = []
  stockCheckState = { shortfalls: [] }
  stockCheckStatus = 200
  issueRateState = { status: 200, body: {} }
  finaliseRefusal = null
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET'
    const body = options?.body === undefined ? undefined : JSON.parse(String(options.body))
    sent.push({ url, method, body })

    if (url.includes('/outbox/') && url.endsWith('/preview')) {
      return json(previewState.body, previewState.status)
    }
    if (url.includes('/outbox/') && url.endsWith('/messages')) return json(dispatchedState)
    if (url.includes('/outbox/') && method === 'POST') return json({ id: 9 })

    if (url.endsWith('/tracking/outcome') && method === 'PUT') {
      const asked = body as { outcome: OfferOutcome; reasonCode?: string; note?: string }
      // Only an open offer can be expired, so a mark clears the flag the way the backend
      // computes it; taking the mark back leaves the calendar where it was.
      trackingState =
        asked.outcome === 'OPEN'
          ? { outcome: 'OPEN', expired: trackingState.expired }
          : {
              outcome: asked.outcome,
              expired: false,
              outcomeAt: '2026-08-23T10:00:00Z',
              outcomeBy: 'muster',
              winProbability: asked.outcome === 'ACCEPTED' ? 100 : 0,
              declinedReasonCode: asked.reasonCode,
              declinedNote: asked.note,
            }
      return json(trackingState)
    }
    if (url.endsWith('/tracking')) return json(trackingState)
    if (url.includes('/reminders')) return json([])
    if (url.includes('/status-trail')) return json([])
    if (url.includes('/related')) return json(chainState)
    if (url.includes('/printouts') || url.includes('/printers')) return json([])
    if (url.includes('/catalogues')) return json(CATALOGUES)
    if (url.includes('/stock-reversal')) return json(reversalState)
    if (url.includes('/stock-check')) {
      return json(
        stockCheckStatus === 200 ? stockCheckState : { detail: 'Kein Zugriff' },
        stockCheckStatus,
      )
    }
    if (url.endsWith('/issue-rate')) return json(issueRateState.body, issueRateState.status)
    if (url.includes('/finalise')) {
      return finaliseRefusal === null
        ? json(orderState ?? issued('ORDER'))
        : json(finaliseRefusal, 400)
    }
    if (url.includes('/offers/42')) return json(issued('OFFER'))
    if (url.includes('/orders/42')) return json(orderState ?? issued('ORDER'))
    if (url.endsWith('/advance-deductions/candidates')) return json(candidatesState)
    if (url.includes('/invoices/42')) return json(invoiceState ?? invoiceDraft())
    if (url.includes('/time-tracking/billing/worklist')) return json(worklistState)
    if (url.includes('/dunning/notices')) return json(dunningNoticesState)
    return json([])
  })
}

beforeEach(() => {
  sessionState = SESSION
  previewState = { status: 200, body: PREVIEW }
  dispatchedState = []
  worklistState = []
  candidatesState = []
  stubFetch()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(
  path: string,
  state?: unknown,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
): Promise<void> {
  await act(async () => {
    root.render(
      <MemoryRouter
        initialEntries={[state === undefined ? path : { pathname: path, state }]}
      >
        <AuthContext.Provider value={sessionState}>
          <QueryClientProvider client={client}>
            <Routes>
              <Route path="/offerten/:id" element={<SalesDocumentPage kind={OFFER_KIND} />} />
              <Route path="/auftraege/:id" element={<SalesDocumentPage kind={ORDER_KIND} />} />
              <Route path="/rechnungen/:id" element={<SalesDocumentPage kind={INVOICE_KIND} />} />
            </Routes>
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

function text(): string {
  return document.body.textContent ?? ''
}

function buttonNamed(label: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === label,
  )
  if (found === undefined) throw new Error(`no button named ${label}`)
  return found as HTMLButtonElement
}

async function press(label: string) {
  await act(async () => {
    buttonNamed(label).dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await settle()
}

function byLabel<T extends HTMLElement>(label: string): T {
  const found = [...document.querySelectorAll('label')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  const control = found?.htmlFor ? document.getElementById(found.htmlFor) : null
  if (!control) throw new Error(`Kein Feld mit der Beschriftung "${label}"`)
  return control as T
}

/** Types into a field the way a browser does: set the value, then fire the native event. */
function type(control: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setValue?.call(control, value)
  act(() => {
    control.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function choose(control: HTMLSelectElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
  setValue?.call(control, value)
  act(() => {
    control.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

function outcomeWrites(): { url: string; method: string; body: unknown }[] {
  return sent.filter(
    (call) => call.method === 'PUT' && call.url === `${OFFER_BASE}/tracking/outcome`,
  )
}

describe('SalesDocumentPage', () => {
  it('salesDocumentPageMarksAnOfferAcceptedWithOneClickTest', async () => {
    await render('/offerten/42')
    expect(text()).toContain('Offen')

    await press('Angenommen')

    expect(outcomeWrites()).toHaveLength(1)
    expect(outcomeWrites()[0].body).toEqual({ outcome: 'ACCEPTED' })
    // The mask reads the state again and shows the answer: the badge wears the outcome, the
    // one-click buttons give way to undoing the mark and writing the order.
    expect(text()).toContain('Angenommen')
    expect(buttonNamed('Markierung aufheben')).toBeDefined()
    expect(buttonNamed('Auftrag erstellen…')).toBeDefined()
    expect(() => buttonNamed('Angenommen')).toThrow()
  })

  it('salesDocumentPageDeclinesAnOfferWithReasonAndNoteTest', async () => {
    await render('/offerten/42')

    await press('Abgelehnt')
    choose(byLabel<HTMLSelectElement>('Grund'), 'PRICE')
    type(byLabel<HTMLInputElement>('Notiz'), 'Preis zu hoch')
    await press('Als abgelehnt markieren')

    expect(outcomeWrites()).toHaveLength(1)
    expect(outcomeWrites()[0].body).toEqual({
      outcome: 'DECLINED',
      reasonCode: 'PRICE',
      note: 'Preis zu hoch',
    })
    expect(text()).toContain('Abgelehnt')
    expect(buttonNamed('Markierung aufheben')).toBeDefined()
  })

  it('salesDocumentPageShowsTheFollowUpRegisterForOffersTest', async () => {
    await render('/offerten/42')

    expect(document.querySelector('[role="tablist"]')).not.toBeNull()
    expect(text()).toContain('Nachfassen')
  })

  it('salesDocumentPageShowsNoFollowUpRegisterOnTheOrderMaskTest', async () => {
    await render('/auftraege/42')

    // The chain register is there for every kind; only the follow-up belongs to the offer.
    expect(document.querySelector('[role="tablist"]')).not.toBeNull()
    expect(text()).toContain('Zusammenhänge')
    expect(text()).not.toContain('Nachfassen')
    // The order mask never asks for a follow-up state that does not exist for it.
    expect(sent.some((call) => call.url.includes('/orders/42/tracking'))).toBe(false)
  })

  it('salesDocumentPageOpensTheFollowUpRegisterFromTheLinkStateTest', async () => {
    await render('/offerten/42', { tab: 'nachfassen' })

    expect(text()).toContain('Verfolgung')
    expect(text()).toContain('Erinnerungen')
    expect(text()).toContain('Gewinnwahrscheinlichkeit')
  })

  it('salesDocumentPageSwitchesToTheFollowUpRegisterTest', async () => {
    await render('/offerten/42')
    expect(text()).not.toContain('Verfolgung')

    await press('Nachfassen')

    expect(text()).toContain('Verfolgung')
    expect(text()).toContain('Erinnerungen')
  })

  it('salesDocumentPageShowsAnExpiredOpenOfferAsExpiredTest', async () => {
    trackingState = { outcome: 'OPEN', expired: true }

    await render('/offerten/42')

    // The badge wears «Abgelaufen» instead of «Offen» — the flag comes from the server,
    // the browser never compares dates itself.
    expect(text()).toContain('Abgelaufen')
    expect(text()).not.toContain('Offen')
    // Expired is information, not a lock: the offer can still be answered.
    expect(buttonNamed('Angenommen')).toBeDefined()
    expect(buttonNamed('Abgelehnt')).toBeDefined()
  })

  it('salesDocumentPageShowsAnAcceptedOfferAsAcceptedEvenWhenExpiredTest', async () => {
    // The backend never claims this pair, but the mark has to win in the mask regardless.
    trackingState = {
      outcome: 'ACCEPTED',
      expired: true,
      outcomeAt: '2026-08-23T10:00:00Z',
      outcomeBy: 'muster',
      winProbability: 100,
    }

    await render('/offerten/42')

    expect(text()).toContain('Angenommen')
    expect(text()).not.toContain('Abgelaufen')
  })

  /** The one fact the mask hid until now: that somebody already wrote on from this offer. */
  it('salesDocumentPageWarnsAboutASuccessorTest', async () => {
    chainState = [
      SELF_ENTRY,
      {
        ...SELF_ENTRY,
        id: 43,
        documentTypeCode: 'AU',
        documentTypeName: 'Auftrag',
        category: 'ORDER',
        documentNumber: 'AU-2026-0007',
        relation: 'SUCCESSOR',
        distance: 1,
      },
    ]

    await render('/offerten/42')

    expect(text()).toContain('Aus diesem Beleg wurde AU-2026-0007 geschrieben.')
  })

  /** A collecting invoice names the Lieferscheine its positions came out of (backend ADR-0175). */
  it('salesDocumentPageNamesThePredecessorsOfACollectingInvoiceTest', async () => {
    chainState = [
      SELF_ENTRY,
      ...['LS-2026-0001', 'LS-2026-0002'].map((documentNumber, index) => ({
        ...SELF_ENTRY,
        id: 50 + index,
        documentTypeCode: 'LS',
        documentTypeName: 'Lieferschein',
        category: 'DELIVERY_NOTE' as const,
        documentNumber,
        relation: 'PREDECESSOR' as const,
        distance: -1,
      })),
    ]

    await render('/offerten/42')

    expect(text()).toContain('Übernommen aus LS-2026-0001 und LS-2026-0002.')
  })

  /** A draft whose predecessor was reversed after the takeover says so (backend ADR-0175). */
  it('salesDocumentPageWarnsAboutACancelledPredecessorTest', async () => {
    orderState = { ...issued('ORDER'), status: 'DRAFT', documentNumber: undefined }
    chainState = [
      SELF_ENTRY,
      {
        ...SELF_ENTRY,
        id: 41,
        documentNumber: 'AN-2026-0006',
        relation: 'PREDECESSOR',
        status: 'CANCELLED',
        distance: -1,
      },
    ]

    await render('/auftraege/42')

    expect(text()).toContain(
      'AN-2026-0006 wurde storniert, nachdem Positionen daraus übernommen wurden.',
    )
  })

  it('salesDocumentPageSaysNothingAboutACancelledPredecessorOfAnIssuedDocumentTest', async () => {
    chainState = [
      SELF_ENTRY,
      {
        ...SELF_ENTRY,
        id: 41,
        documentNumber: 'AN-2026-0006',
        relation: 'PREDECESSOR',
        status: 'CANCELLED',
        distance: -1,
      },
    ]

    await render('/auftraege/42')

    expect(text()).not.toContain('wurde storniert, nachdem')
  })

  it('salesDocumentPageSaysNothingAboutASinglePredecessorTest', async () => {
    chainState = [
      SELF_ENTRY,
      {
        ...SELF_ENTRY,
        id: 41,
        documentNumber: 'AU-2026-0006',
        relation: 'PREDECESSOR',
        distance: -1,
      },
    ]

    await render('/offerten/42')

    expect(text()).not.toContain('Übernommen aus')
  })

  it('salesDocumentPageSaysNothingWithoutASuccessorTest', async () => {
    await render('/offerten/42')

    expect(text()).not.toContain('Aus diesem Beleg')
  })

  it('salesDocumentPageShowsTheChainRegisterTest', async () => {
    chainState = [
      SELF_ENTRY,
      {
        ...SELF_ENTRY,
        id: 43,
        documentTypeName: 'Auftrag',
        category: 'ORDER',
        documentNumber: 'AU-2026-0007',
        relation: 'SUCCESSOR',
        distance: 1,
      },
    ]

    await render('/offerten/42')
    await press('Zusammenhänge')

    expect(text()).toContain('Nachfolgebeleg')
    expect(text()).toContain('AU-2026-0007')
  })

  /** The register stands open while the document is issued, and must not go on calling it a draft. */
  it('salesDocumentPageRereadsTheChainAfterIssuingTest', async () => {
    const offer: DocumentChainEntry = { ...SELF_ENTRY, id: 41, relation: 'PREDECESSOR', distance: 1 }
    const order: DocumentChainEntry = { ...SELF_ENTRY, documentTypeName: 'Auftrag', category: 'ORDER' }
    orderState = { ...issued('ORDER'), status: 'DRAFT', documentNumber: undefined }
    chainState = [offer, { ...order, status: 'DRAFT', documentNumber: undefined }]
    await render('/auftraege/42')
    await press('Zusammenhänge')
    expect(text()).toContain('Entwurf 42 · Auftrag')

    chainState = [offer, { ...order, documentNumber: 'AU-2026-0007' }]
    await press('Ausstellen')

    expect(text()).toContain('AU-2026-0007 · Auftrag')
    expect(text()).not.toContain('Entwurf 42 · Auftrag')
  })

  /** A successor is written on another mask, so coming back within the stale time asks again. */
  it('salesDocumentPageRereadsTheChainWhenOpenedAgainTest', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    })
    await render('/offerten/42', undefined, client)
    expect(text()).not.toContain('AU-2026-0007')

    act(() => root.unmount())
    root = createRoot(container)
    chainState = [
      SELF_ENTRY,
      {
        ...SELF_ENTRY,
        id: 43,
        documentTypeName: 'Auftrag',
        category: 'ORDER',
        documentNumber: 'AU-2026-0007',
        relation: 'SUCCESSOR',
        distance: 1,
      },
    ]
    await render('/offerten/42', undefined, client)

    expect(text()).toContain('AU-2026-0007')
  })

  // --- what the mask says about stock (ADR-0064 of the backend) --------------

  it('salesDocumentPageNamesTheStockEffectOfIssuingTest', async () => {
    orderState = {
      ...issued('ORDER'),
      status: 'DRAFT',
      documentNumber: undefined,
      finalisedAt: undefined,
      stockEffect: 'ISSUE',
      stockLocationName: 'Hauptlager',
    }

    await render('/auftraege/42')

    expect(text()).toContain('Ausstellen bucht den Bestand im Hauptlager ab.')
  })

  it('salesDocumentPageSaysNothingAboutStockWithoutAnEffectTest', async () => {
    // The invisible rule is the biggest mistake such a mask can make; a permanent hint with
    // no content is the second biggest.
    orderState = {
      ...issued('ORDER'),
      status: 'DRAFT',
      documentNumber: undefined,
      finalisedAt: undefined,
    }

    await render('/auftraege/42')

    expect(text()).not.toContain('bucht den Bestand')
  })

  it('salesDocumentPageShowsTheStockConflictOfIssuingTest', async () => {
    orderState = {
      ...issued('ORDER'),
      status: 'DRAFT',
      documentNumber: undefined,
      finalisedAt: undefined,
      stockEffect: 'ISSUE',
      stockLocationName: 'Hauptlager',
    }
    await render('/auftraege/42')
    // The location blocks a stock below zero, so the backend refuses with 409 and the plain
    // sentence in `detail`. No new error path in the mask reads it.
    vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
      const method = options?.method ?? 'GET'
      sent.push({ url, method, body: undefined })
      if (url.includes('/finalise')) {
        return json({ detail: 'Hauptlager: 2 verfügbar, 5 gebucht' }, 409)
      }
      return json(orderState)
    })

    await press('Ausstellen')

    expect(text()).toContain('Hauptlager: 2 verfügbar, 5 gebucht')
  })

  // --- the check before issuing (Issue wx-office#19) -------------------------

  /** A draft that books stock when it is issued, which is what the check is asked about. */
  function draftOrder(): SalesDocument {
    return {
      ...issued('ORDER'),
      status: 'DRAFT',
      documentNumber: undefined,
      finalisedAt: undefined,
      stockEffect: 'ISSUE',
      stockLocationName: 'Hauptlager',
    }
  }

  /** One product that is not covered, and warns rather than blocking. */
  const SHORTFALL = {
    lineNumbers: [1],
    productId: 7,
    locationName: 'Hauptlager',
    required: 5,
    onHand: 7,
    reserved: 4,
    available: 3,
    heldBy: [{ documentNumber: 'AU-2026-0142', quantity: 4 }],
    blocking: false,
  }

  function finaliseCalls() {
    return sent.filter((call) => call.method === 'POST' && call.url.includes('/finalise'))
  }

  function stockCheckCalls() {
    return sent.filter((call) => call.url.includes('/stock-check'))
  }

  it('salesDocumentPageAsksBeforeIssuingWithAShortfallTest', async () => {
    orderState = draftOrder()
    stockCheckState = { shortfalls: [SHORTFALL] }
    await render('/auftraege/42')

    await press('Ausstellen')

    // Asked, not issued: the question carries the sentence with the figures in it.
    expect(finaliseCalls()).toHaveLength(0)
    expect(text()).toContain('1 Position ist nicht gedeckt. Trotzdem ausstellen?')
    expect(text()).toContain(
      'Hauptlager: 3 verfügbar, 5 gebraucht — 4 sind für AU-2026-0142 reserviert',
    )

    await press('Trotzdem ausstellen')
    expect(finaliseCalls()).toHaveLength(1)
  })

  it('salesDocumentPageIssuesWithoutADialogWhenCoveredTest', async () => {
    orderState = draftOrder()
    await render('/auftraege/42')

    await press('Ausstellen')

    expect(finaliseCalls()).toHaveLength(1)
    expect(text()).not.toContain('Trotzdem ausstellen?')
  })

  /**
   * The rule the whole flow rests on: a failed pre-check holds nobody up. Binding is the
   * check the backend runs while issuing, and there is no flag anywhere that skips it.
   */
  it('salesDocumentPageIssuesWhenTheStockCheckFailsTest', async () => {
    orderState = draftOrder()
    stockCheckStatus = 403
    await render('/auftraege/42')

    await press('Ausstellen')

    expect(finaliseCalls()).toHaveLength(1)
    expect(text()).not.toContain('Trotzdem ausstellen?')
  })

  /** Somebody else may have delivered in the meantime, so the figures are read afresh. */
  it('salesDocumentPageRereadsTheStockCheckOnIssueTest', async () => {
    orderState = draftOrder()
    await render('/auftraege/42')
    const before = stockCheckCalls().length

    await press('Ausstellen')

    // Read again before the document goes out, not after: what counts is that the figures the
    // decision rests on are the ones of this moment.
    const issuedAt = sent.findIndex(
      (call) => call.method === 'POST' && call.url.includes('/finalise'),
    )
    const readBeforeIssuing = sent
      .slice(0, issuedAt)
      .filter((call) => call.url.includes('/stock-check'))
    expect(readBeforeIssuing).toHaveLength(before + 1)
  })

  /** A blocking shortfall is not asked about: the backend refuses, and its message is shown. */
  it('salesDocumentPageIssuesBlockingShortfallsWithoutADialogTest', async () => {
    orderState = draftOrder()
    stockCheckState = { shortfalls: [{ ...SHORTFALL, blocking: true }] }
    await render('/auftraege/42')

    await press('Ausstellen')

    expect(finaliseCalls()).toHaveLength(1)
    expect(text()).not.toContain('Trotzdem ausstellen?')
  })

  /** react-query keeps the answer of a query it has switched off; the strip must not. */
  it('salesDocumentPageShowsNoShortfallStripOnAnIssuedDocumentTest', async () => {
    orderState = { ...issued('ORDER'), stockEffect: 'ISSUE' }
    stockCheckState = { shortfalls: [SHORTFALL] }

    await render('/auftraege/42')

    expect(text()).not.toContain('nicht gedeckt')
  })

  // --- the rate of an invoice in a foreign currency (backend ADR-0189) ---------------------------

  /** The rights to work on invoices, beside what the mask asks of every session. */
  const INVOICE_RIGHTS = [...PERMISSIONS, 'INVOICE_READ', 'INVOICE_WRITE', 'INVOICE_FINALISE']

  /** The rate of the ESTV the dialog confirms by default: the suggestion of the backend. */
  const CONFIRMED = { exchangeRate: 0.9387, exchangeRateKind: 'DAILY_RATE', rateDate: '2026-11-30' }

  /** An invoice draft of 30.11.2026 in EUR, at the rate of the Lieferschein of 07.11.2026. */
  function euroInvoice(): SalesDocument {
    return {
      ...invoiceDraft(),
      documentDate: '2026-11-30',
      currency: 'EUR',
      baseCurrency: 'CHF',
      exchangeRate: 0.9412,
      exchangeRateDate: '2026-11-07',
    }
  }

  /** What issuing it asks: the daily rate of 30.11.2026, suggested from an issued invoice. */
  function rateOutlook(overrides: Partial<IssueRateOutlook> = {}): IssueRateOutlook {
    return {
      required: true,
      fits: false,
      currency: 'EUR',
      method: 'DAILY_RATE',
      draftRate: 0.9412,
      draftRateDate: '2026-11-07',
      choices: [
        {
          exchangeRateKind: 'DAILY_RATE',
          rateDate: '2026-11-30',
          suggestedRate: 0.9387,
          suggestionOrigin: 'wie RE-2026-0412',
        },
      ],
      ...overrides,
    }
  }

  async function renderEuroInvoice(outlook: IssueRateOutlook) {
    sessionState = sessionWith(INVOICE_RIGHTS)
    invoiceState = euroInvoice()
    issueRateState = { status: 200, body: outlook }
    await render('/rechnungen/42')
  }

  function issueRateCalls() {
    return sent.filter((call) => call.url.endsWith('/issue-rate'))
  }

  /** Presses a button inside the dialog on top: the page has its own «Ausstellen». */
  async function pressInDialog(label: string) {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')]
    const button = dialogs
      .flatMap((entry) => [...entry.querySelectorAll('button')])
      .find((entry) => entry.textContent?.trim() === label)
    if (button === undefined) throw new Error(`no button named ${label} in a dialog`)
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await settle()
  }

  /** A rate of the date of the invoice issues as before: no question, no body. */
  it('salesDocumentPageIssuesAForeignInvoiceAtAFittingRateTest', async () => {
    await renderEuroInvoice(rateOutlook({ fits: true }))

    await press('Ausstellen')

    expect(issueRateCalls()).toHaveLength(1)
    expect(text()).not.toContain('Kurs bestätigen')
    expect(finaliseCalls()).toHaveLength(1)
    expect(finaliseCalls()[0].body).toBeUndefined()
  })

  /** A rate of another day is asked for, with the rate it has to be and the suggestion. */
  it('salesDocumentPageAsksForTheRateOfAForeignInvoiceTest', async () => {
    await renderEuroInvoice(rateOutlook())

    await press('Ausstellen')

    expect(finaliseCalls()).toHaveLength(0)
    expect(text()).toContain('Kurs bestätigen')
    expect(text()).toContain('Tageskurs der ESTV (Devisen Verkauf) vom 30.11.2026')
    expect(byLabel<HTMLInputElement>('Kurs').value).toBe('0.9387')
    expect(text()).toContain('Wie viel CHF ein EUR wert ist. Vorschlag 0.9387, wie RE-2026-0412.')
    expect(text()).toContain('Im Entwurf steht 0.9412 vom 07.11.2026.')

    await pressInDialog('Ausstellen')

    expect(finaliseCalls()).toHaveLength(1)
    expect(finaliseCalls()[0].body).toEqual(CONFIRMED)
    // Closed: a box that fades out is inert until it is gone.
    const open = [...document.querySelectorAll('[role="dialog"]')].filter(
      (entry) => entry.closest('[inert]') === null,
    )
    expect(open).toHaveLength(0)
  })

  /** A typed rate goes out as typed, with the comma of a Swiss keyboard. */
  it('salesDocumentPageIssuesAtATypedRateTest', async () => {
    await renderEuroInvoice(rateOutlook())
    await press('Ausstellen')

    type(byLabel<HTMLInputElement>('Kurs'), '0,9391')
    await pressInDialog('Ausstellen')

    expect(finaliseCalls()[0].body).toEqual({ ...CONFIRMED, exchangeRate: 0.9391 })
  })

  /** Before a change of method nobody knows the kind: it is chosen, and takes its suggestion. */
  it('salesDocumentPageLetsTheKindBeChosenBeforeAChangeOfMethodTest', async () => {
    await renderEuroInvoice(
      rateOutlook({
        method: null,
        choices: [
          {
            exchangeRateKind: 'DAILY_RATE',
            rateDate: '2026-11-30',
            suggestedRate: 0.9412,
            suggestionOrigin: 'aus dem Entwurf, vom 07.11.2026',
          },
          {
            exchangeRateKind: 'MONTHLY_AVERAGE',
            rateDate: '2026-11-01',
            suggestedRate: 0.9401,
            suggestionOrigin: 'wie RE-2026-0415',
          },
        ],
      }),
    )
    await press('Ausstellen')
    expect(text()).toContain('Für dieses Rechnungsdatum ist die Umrechnungsmethode nicht gespeichert.')
    expect(text()).toContain('Monatsmittelkurs der ESTV für November 2026')
    expect(byLabel<HTMLInputElement>('Kurs').value).toBe('')

    await pressInDialog('Ausstellen')
    expect(text()).toContain('Die Kursart wählen.')
    expect(finaliseCalls()).toHaveLength(0)

    const monthly = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')][1]
    await act(async () => {
      monthly.click()
    })
    await settle()
    expect(byLabel<HTMLInputElement>('Kurs').value).toBe('0.9401')
    await pressInDialog('Ausstellen')

    expect(finaliseCalls()[0].body).toEqual({
      exchangeRate: 0.9401,
      exchangeRateKind: 'MONTHLY_AVERAGE',
      rateDate: '2026-11-01',
    })
  })

  /** A rate the backend would refuse is refused at the field, and nothing is issued. */
  it('salesDocumentPageRefusesAWrongRateBeforeIssuingTest', async () => {
    await renderEuroInvoice(rateOutlook())
    await press('Ausstellen')

    type(byLabel<HTMLInputElement>('Kurs'), '0')
    await pressInDialog('Ausstellen')
    expect(text()).toContain('Der Kurs muss grösser als null sein.')

    type(byLabel<HTMLInputElement>('Kurs'), '0.1234567')
    await pressInDialog('Ausstellen')
    expect(text()).toContain('Ein Kurs hat höchstens sechs Nachkommastellen.')
    expect(finaliseCalls()).toHaveLength(0)
  })

  /** An invoice in francs converts nothing, so nothing is read. */
  it('salesDocumentPageReadsNoRateForAnInvoiceInFrancsTest', async () => {
    sessionState = sessionWith(INVOICE_RIGHTS)
    invoiceState = { ...invoiceDraft(), baseCurrency: 'CHF' }
    await render('/rechnungen/42')

    await press('Ausstellen')

    expect(issueRateCalls()).toHaveLength(0)
    expect(finaliseCalls()).toHaveLength(1)
  })

  /** A failed reading holds nobody up: the backend checks the rate while issuing. */
  it('salesDocumentPageIssuesWhenTheRateCannotBeReadTest', async () => {
    sessionState = sessionWith(INVOICE_RIGHTS)
    invoiceState = euroInvoice()
    issueRateState = { status: 500, body: { detail: 'Nicht erreichbar' } }
    await render('/rechnungen/42')

    await press('Ausstellen')

    expect(text()).not.toContain('Kurs bestätigen')
    expect(finaliseCalls()).toHaveLength(1)
    expect(finaliseCalls()[0].body).toBeUndefined()
  })

  /** The question about the stock follows the rate, and issuing keeps the rate confirmed. */
  it('salesDocumentPageAsksAboutTheStockAfterTheRateTest', async () => {
    stockCheckState = { shortfalls: [SHORTFALL] }
    await renderEuroInvoice(rateOutlook())
    await press('Ausstellen')

    await pressInDialog('Ausstellen')

    expect(finaliseCalls()).toHaveLength(0)
    expect(text()).toContain('1 Position ist nicht gedeckt. Trotzdem ausstellen?')
    await press('Trotzdem ausstellen')
    expect(finaliseCalls()).toHaveLength(1)
    expect(finaliseCalls()[0].body).toEqual(CONFIRMED)
  })

  /** A refusal of the backend — here the invoice date moved meanwhile — stands in the dialog. */
  it('salesDocumentPageShowsARefusedRateInTheDialogTest', async () => {
    await renderEuroInvoice(rateOutlook())
    finaliseRefusal = {
      detail:
        'Der Kurs wurde für den 30.11.2026 bestätigt; die Rechnung vom 01.12.2026 braucht den Tageskurs der ESTV vom 01.12.2026. Den Kurs neu bestätigen.',
      errors: [
        {
          field: 'rateDate',
          message:
            'Der Kurs wurde für den 30.11.2026 bestätigt; die Rechnung vom 01.12.2026 braucht den Tageskurs der ESTV vom 01.12.2026. Den Kurs neu bestätigen.',
        },
      ],
    }
    await press('Ausstellen')

    await pressInDialog('Ausstellen')

    expect(finaliseCalls()).toHaveLength(1)
    expect(text()).toContain('Kurs bestätigen')
    expect(text()).toContain('Den Kurs neu bestätigen.')
  })

  /** With a known method the kind is no field: a refusal of it — changed meanwhile — still shows. */
  it('salesDocumentPageShowsARefusedKindInTheDialogTest', async () => {
    await renderEuroInvoice(rateOutlook())
    const changed =
      'Für eine Rechnung vom 30.11.2026 gilt die Umrechnungsmethode des Mandanten: der ' +
      'Monatsmittelkurs der ESTV.'
    finaliseRefusal = { detail: changed, errors: [{ field: 'exchangeRateKind', message: changed }] }
    await press('Ausstellen')

    await pressInDialog('Ausstellen')

    expect(text()).toContain('Kurs bestätigen')
    expect(text()).toContain('gilt die Umrechnungsmethode des Mandanten')
  })

  it('salesDocumentPageShowsWhatComesBackWhenReopeningTest', async () => {
    orderState = { ...issued('ORDER'), stockEffect: 'ISSUE', stockLocationName: 'Hauptlager' }
    reversalState = [
      {
        productNumber: 'P-100',
        productName: 'Schraube M4',
        quantity: 12,
        unitShortName: 'Stk',
        locationName: 'Hauptlager',
      },
    ]
    await render('/auftraege/42')

    await press('Zurückstellen')

    // Numbers, not a general warning: quantity, unit, product and location.
    expect(text()).toContain('12 Stk P-100 Schraube M4')
    expect(text()).toContain('Hauptlager')
    expect(text()).toContain('mehr Bestand, als im Regal liegt')
  })

  it('salesDocumentPageSaysTheStornoBooksStockBackTest', async () => {
    orderState = { ...issued('ORDER'), stockEffect: 'ISSUE', stockLocationName: 'Hauptlager' }
    await render('/auftraege/42')

    await press('Stornieren')

    expect(text()).toContain('Der Storno bucht den Bestand zurück')
  })

  // --- sending -------------------------------------------------------------

  /** A session that runs the outbox and may send through it. */
  const SENDER = sessionWith([...PERMISSIONS, 'OUTBOX_SEND'], ['OUTBOX'])

  /** The arrow of the printing button, absent while there is no second way out. */
  function menuToggle(): HTMLButtonElement | undefined {
    return [...document.querySelectorAll('button')].find(
      (entry) => entry.getAttribute('aria-haspopup') === 'menu',
    ) as HTMLButtonElement | undefined
  }

  /** Opens the menu behind the printing button. Its entries exist only while it is open. */
  async function openMenu() {
    await act(async () => {
      menuToggle()?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await settle()
  }

  async function openSendDialog() {
    await openMenu()
    await press('Als E-Mail senden')
  }

  /**
   * Sending is the second way to hand the same document out, so it sits behind the arrow of
   * the printing button. A sixth button in that row would make life hard for the five that
   * are already there (ADR-0020).
   */
  it('salesDocumentPageOffersSendingBesideThePrintingTest', async () => {
    sessionState = SENDER
    await render('/offerten/42')

    expect(menuToggle()).toBeDefined()
    expect(text()).toContain('Drucken')

    await openMenu()

    expect(text()).toContain('Als E-Mail senden')
  })

  /**
   * Without the module the entry is gone, not greyed out: a switched-off outbox is a setting
   * of the tenant, not a state of this document, and this mask cannot answer «why not?».
   */
  it('salesDocumentPageHidesSendingWithoutTheModuleTest', async () => {
    sessionState = sessionWith([...PERMISSIONS, 'OUTBOX_SEND'], [])
    await render('/offerten/42')

    expect(menuToggle()).toBeUndefined()
    expect(text()).toContain('Drucken')
  })

  it('salesDocumentPageHidesSendingWithoutTheRightTest', async () => {
    sessionState = sessionWith(PERMISSIONS, ['OUTBOX'])
    await render('/offerten/42')

    expect(menuToggle()).toBeUndefined()
  })

  /** Greyed out with the reason. A button that disappears explains nothing. */
  it('salesDocumentPageGreysOutSendingOnADraftTest', async () => {
    sessionState = SENDER
    orderState = { ...issued('ORDER'), status: 'DRAFT', documentNumber: undefined }
    await render('/auftraege/42')

    await act(async () => {
      ;[...document.querySelectorAll('button')]
        .find((entry) => entry.getAttribute('aria-haspopup') === 'menu')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await settle()

    expect(buttonNamed('Als E-Mail sendenEin Entwurf kann nicht versendet werden').disabled)
      .toBe(true)
  })

  it('salesDocumentPageShowsWhatWouldGoOutTest', async () => {
    sessionState = SENDER
    await render('/offerten/42')

    await openSendDialog()

    expect(byLabel<HTMLInputElement>('An').value).toBe('kunde@example.ch')
    expect(byLabel<HTMLInputElement>('Betreff').value).toBe('Offerte OF-2026-0001')
    expect(text()).toContain('Beiliegend die Offerte.')
    expect(text()).toContain('Offerte_OF-2026-0001.pdf')
    expect(text()).toContain('20 KB')
  })

  it('salesDocumentPageSendsWhatTheDialogShowsTest', async () => {
    sessionState = SENDER
    await render('/offerten/42')
    await openSendDialog()

    type(byLabel<HTMLInputElement>('An'), 'neu@example.ch, zweite@example.ch')
    await settle()
    await press('Senden')

    const posted = sent.find(
      (entry) => entry.method === 'POST' && entry.url.includes('/outbox/offers/42'),
    )
    expect(posted?.body).toMatchObject({
      to: ['neu@example.ch', 'zweite@example.ch'],
      subject: 'Offerte OF-2026-0001',
      copyToSender: false,
    })
  })

  /** Queued, not sent: the runner sends afterwards, and a message claiming more is wrong. */
  it('salesDocumentPageSaysTheMailWasQueuedTest', async () => {
    sessionState = SENDER
    await render('/offerten/42')
    await openSendDialog()

    await press('Senden')

    expect(text()).toContain('in den Postausgang gelegt')
    expect(text()).not.toContain('wurde gesendet')
  })

  it('salesDocumentPageRefusesToSendWithoutARecipientTest', async () => {
    sessionState = SENDER
    previewState = { status: 200, body: { ...PREVIEW, to: [] } }
    await render('/offerten/42')

    await openSendDialog()

    expect(text()).toContain('Am Kunden ist keine E-Mail-Adresse hinterlegt')
    expect(buttonNamed('Senden').disabled).toBe(true)
  })

  /** But it can be typed in, and that changes the mail rather than the document. */
  it('salesDocumentPageSendsToATypedAddressTest', async () => {
    sessionState = SENDER
    previewState = { status: 200, body: { ...PREVIEW, to: [] } }
    await render('/offerten/42')
    await openSendDialog()

    type(byLabel<HTMLInputElement>('An'), 'nachgetragen@example.ch')
    await settle()

    expect(buttonNamed('Senden').disabled).toBe(false)
  })

  it('salesDocumentPageLinksToTheAccountWithoutOneTest', async () => {
    sessionState = sessionWith(
      [...PERMISSIONS, 'OUTBOX_SEND', 'OUTBOX_CONFIGURE'],
      ['OUTBOX'],
    )
    previewState = {
      status: 400,
      body: { detail: 'Für diesen Mandanten ist kein Mailkonto eingerichtet' },
    }
    await render('/offerten/42')

    await openSendDialog()

    expect(text()).toContain('Systemeinstellungen → Postausgang')
  })

  // --- what already went out ------------------------------------------------

  /** A session that runs the outbox and may read it, but may not send. */
  const READER = sessionWith([...PERMISSIONS, 'OUTBOX_READ'], ['OUTBOX'])

  function sentMessage(overrides: Partial<OutboxSummary> = {}): OutboxSummary {
    return {
      id: 9,
      status: 'SENT',
      recipients: 'kunde@example.ch',
      subject: 'Offerte OF-2026-0001',
      attempts: 1,
      sentAt: '2026-08-28T09:05:00Z',
      createdAt: '2026-08-28T09:00:00Z',
      ...overrides,
    }
  }

  /**
   * The question a mask is opened with the second time: is this one out of the house? Read
   * from the outbox, never from a column on the document.
   */
  it('salesDocumentPageSaysWhenItWentAndToWhomTest', async () => {
    sessionState = READER
    dispatchedState = [sentMessage()]
    await render('/offerten/42')

    expect(text()).toContain('Gesendet am 28.08.2026 an kunde@example.ch')
  })

  /** Most documents are never mailed. A permanent «noch nicht gesendet» would be noise. */
  it('salesDocumentPageSaysNothingWithoutADispatchTest', async () => {
    sessionState = READER
    await render('/offerten/42')

    expect(text()).not.toContain('Gesendet am')
    expect(text()).not.toContain('Wartet im Postausgang')
  })

  it('salesDocumentPageShowsAFailedDispatchTest', async () => {
    sessionState = READER
    dispatchedState = [sentMessage({ status: 'FAILED', sentAt: undefined })]
    await render('/offerten/42')

    expect(text()).toContain('Versand fehlgeschlagen')
  })

  /** Without the right the mask does not ask — and the backend would refuse anyway. */
  it('salesDocumentPageDoesNotAskWithoutTheReadingRightTest', async () => {
    sessionState = sessionWith(PERMISSIONS, ['OUTBOX'])
    dispatchedState = [sentMessage()]
    await render('/offerten/42')

    expect(sent.some((entry) => entry.url.endsWith('/messages'))).toBe(false)
    expect(text()).not.toContain('Gesendet am')
  })

  it('salesDocumentPageDoesNotAskWithoutTheModuleTest', async () => {
    sessionState = sessionWith([...PERMISSIONS, 'OUTBOX_READ'], [])
    dispatchedState = [sentMessage()]
    await render('/offerten/42')

    expect(sent.some((entry) => entry.url.endsWith('/messages'))).toBe(false)
  })

  /** A draft cannot have been sent, so the mask does not ask about it. */
  it('salesDocumentPageDoesNotAskForADraftTest', async () => {
    sessionState = READER
    orderState = { ...issued('ORDER'), status: 'DRAFT', documentNumber: undefined }
    await render('/auftraege/42')

    expect(sent.some((entry) => entry.url.endsWith('/messages'))).toBe(false)
  })

  /** Whoever cannot set the account up is sent to somebody who can, not to a dead link. */
  it('salesDocumentPageNamesTheAdministrationWithoutTheRightTest', async () => {
    sessionState = SENDER
    previewState = {
      status: 400,
      body: { detail: 'Für diesen Mandanten ist kein Mailkonto eingerichtet' },
    }
    await render('/offerten/42')

    await openSendDialog()

    expect(text()).toContain('Bitte an die Administration wenden')
    expect(text()).not.toContain('Systemeinstellungen → Postausgang')
  })

  // --- «Zeiten übernehmen» on an invoice draft (#127, frontend ADR-0085) -----------

  /** With the module, TIME_BILL and INVOICE_WRITE the draft offers the open time of its customer. */
  it('salesDocumentPageOffersTimesOnAnInvoiceDraftTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_WRITE', 'TIME_BILL'], ['TIMETRACKING'])
    worklistState = [
      {
        partnerId: 3,
        customerName: 'Muster AG',
        openEntries: 3,
        openMinutes: 750,
        billedMinutes: 750,
        estimatedAmount: 2000,
        currency: 'CHF',
        oldestWorkDate: '2026-11-03',
      },
    ]

    await render('/rechnungen/42')

    expect(sent.some((entry) => entry.url.includes('/time-tracking/billing/worklist?') && entry.url.includes('partnerId=3'))).toBe(true)
    expect(buttonNamed('Zeiten übernehmen (12:30 Std.)')).toBeDefined()
  })

  /** Without TIME_BILL nothing is asked, and the positions offer their three ways only. */
  it('salesDocumentPageOffersNoTimesWithoutTheBillRightTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_WRITE'], ['TIMETRACKING'])

    await render('/rechnungen/42')

    expect(text()).toContain('Aus Katalog')
    expect(text()).not.toContain('Zeiten übernehmen')
    expect(sent.some((entry) => entry.url.includes('/time-tracking/'))).toBe(false)
  })

  /** The switch of a section asks the backend and changes nothing else (backend ADR-0177). */
  it('salesDocumentPagePrintsASectionCollapsedTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_WRITE'])
    invoiceState = {
      ...invoiceDraft(),
      lines: [
        {
          lineNumber: 1,
          kind: 'COMMENT',
          description: 'Projekt P-00012 Website',
          priceIncludesVat: false,
          lineNet: 0,
          lineVat: 0,
          lineGross: 0,
          startsSection: true,
          printCollapsed: false,
          sectionPrint: [
            { text: 'Projekt P-00012 Website (Beratung), 12:30 Std', vatRate: 8.1, amount: 1000 },
          ],
        },
        ...(invoiceDraft().lines ?? []).map((line) => ({ ...line, lineNumber: 2 })),
      ],
    }

    await render('/rechnungen/42')
    await act(async () => {
      byLabel<HTMLInputElement>('Zusammengefasst drucken').click()
    })
    await settle()

    expect(sent).toContainEqual({
      url: `/api/tenants/${TENANT}/invoices/42/structure-lines/1/print`,
      method: 'PUT',
      body: { collapsed: true },
    })
  })

  /** Another kind of document takes no time, even with every right. */
  it('salesDocumentPageOffersNoTimesOnAnOrderTest', async () => {
    sessionState = sessionWith([...PERMISSIONS, 'TIME_BILL', 'INVOICE_WRITE'], ['TIMETRACKING'])
    orderState = { ...issued('ORDER'), status: 'DRAFT', documentNumber: undefined }

    await render('/auftraege/42')

    expect(sent.some((entry) => entry.url.includes('/time-tracking/'))).toBe(false)
  })

  // --- «Akontorechnung verrechnen» on an invoice draft (#165, frontend ADR-0107) ----------

  /** Vector 1 of issue #165: an advance of 20'000.00 at 8.1 %, without VAT. */
  const ADVANCE: AdvanceDeductionCandidate = {
    invoiceId: 41,
    documentNumber: 'RE-2026-0041',
    documentDate: '2026-03-02',
    currency: 'CHF',
    totalGross: 21620,
    net: 20000,
    gross: 21620,
    shares: [{ vatCategory: 'STANDARD', vatRate: 8.1, net: 20000, vat: 1620 }],
  }

  /** The draft offers the advance, names what comes off per rate and sends only the choice. */
  it('salesDocumentPageTakesAnAdvanceInvoiceOffTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_WRITE'])
    candidatesState = [ADVANCE]

    await render('/rechnungen/42')
    await press('Akontorechnung verrechnen')

    expect(text()).toContain('RE-2026-0041 vom 02.03.2026')
    expect(text()).toContain('CHF ohne MWST zu 8.1 %')
    expect(text()).toContain('MWSTG Art. 27 Abs. 2')

    await press('Verrechnen')

    expect(sent).toContainEqual({
      url: `/api/tenants/${TENANT}/invoices/42/advance-deductions`,
      method: 'POST',
      body: { advanceInvoiceId: 41 },
    })
  })

  /** With nothing to take off the button stays away, as the time button does. */
  it('salesDocumentPageOffersNoAdvanceWithoutCandidatesTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_WRITE'])

    await render('/rechnungen/42')

    expect(sent.some((entry) => entry.url.endsWith('/advance-deductions/candidates'))).toBe(true)
    expect(text()).not.toContain('Akontorechnung verrechnen')
  })

  /** Without the right to change the draft nothing is asked. */
  it('salesDocumentPageAsksNoAdvancesWithoutTheWriteRightTest', async () => {
    sessionState = sessionWith(['INVOICE_READ'])
    candidatesState = [ADVANCE]

    await render('/rechnungen/42')

    expect(sent.some((entry) => entry.url.includes('/advance-deductions'))).toBe(false)
    expect(text()).not.toContain('Akontorechnung verrechnen')
  })

  /** An order takes no advance invoice off: only a final invoice does. */
  it('salesDocumentPageAsksNoAdvancesOnAnOrderTest', async () => {
    sessionState = sessionWith([...PERMISSIONS, 'INVOICE_WRITE'])
    orderState = { ...issued('ORDER'), status: 'DRAFT', documentNumber: undefined }

    await render('/auftraege/42')

    expect(sent.some((entry) => entry.url.includes('/advance-deductions'))).toBe(false)
  })

  // --- the fee invoice a reversal leaves standing (backend ADR-0183) ---------------

  /** An issued invoice of Muster AG, which the reversal dialog is opened on. */
  function issuedInvoice(): SalesDocument {
    return { ...issued('ORDER'), category: 'INVOICE', documentNumber: 'RE-2026-0001' }
  }

  /** A reminder over invoice 42 that charged a fee invoice. */
  const FEE_NOTICE: DunningNotice = {
    id: 5,
    noticeNumber: 'MA-2026-0001',
    fiscalYear: 2026,
    issuedAt: '2026-09-01T08:00:00Z',
    issuedOn: '2026-09-01',
    payableUntil: '2026-09-11',
    partnerId: 3,
    recipientName: 'Muster AG',
    languageCode: 'de',
    currency: 'CHF',
    levelNo: 2,
    levelName: '1. Mahnung',
    levelTitle: '1. Mahnung',
    feeAmount: 20,
    feeInvoiceDocumentId: 88,
    feeInvoiceNumber: 'MG-2026-00007',
    feeCurrency: 'CHF',
    totalOpenAmount: 1081,
    channel: 'PRINT',
    lines: [],
  }

  /**
   * The reversal leaves the fee invoice standing, and nothing decides for the user whether the
   * fee is still owed: the dialog names it before anything is reversed.
   */
  it('salesDocumentPageNamesTheFeeInvoiceWhenCancellingTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_CANCEL', 'DUNNING_READ'])
    invoiceState = issuedInvoice()
    dunningNoticesState = [FEE_NOTICE]

    await render('/rechnungen/42')
    await press('Stornieren')

    expect(
      sent.some(
        (entry) => entry.url === `/api/tenants/${TENANT}/dunning/notices?documentId=42`,
      ),
    ).toBe(true)
    expect(text()).toContain('Gebührenrechnung prüfen.')
    expect(text()).toContain('MG-2026-00007 (Mahnung MA-2026-0001)')
  })

  /** A withdrawn reminder took its fee invoice with it: there is nothing left to check. */
  it('salesDocumentPageSkipsAWithdrawnReminderWhenCancellingTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_CANCEL', 'DUNNING_READ'])
    invoiceState = issuedInvoice()
    dunningNoticesState = [{ ...FEE_NOTICE, withdrawnAt: '2026-09-05T09:00:00Z' }]

    await render('/rechnungen/42')
    await press('Stornieren')

    expect(text()).not.toContain('Gebührenrechnung prüfen')
  })

  /** Without the right to read reminders none are asked for, and no warning stands. */
  it('salesDocumentPageAsksNoRemindersWithoutTheRightTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_CANCEL'])
    invoiceState = issuedInvoice()
    dunningNoticesState = [FEE_NOTICE]

    await render('/rechnungen/42')
    await press('Stornieren')

    expect(sent.some((entry) => entry.url.includes('/dunning/notices'))).toBe(false)
    expect(text()).not.toContain('Gebührenrechnung prüfen')
  })

  // --- starting a document by its address ------------------------------------------

  /** With the right to write, `/neu` opens the mask that starts one. */
  it('salesDocumentPageOpensTheNewMaskWithTheRightToWriteTest', async () => {
    sessionState = sessionWith(['INVOICE_READ', 'INVOICE_WRITE'])

    await render('/rechnungen/neu')

    expect(text()).not.toContain('Keine Berechtigung')
    expect(sent.some((entry) => entry.url.includes('/document-types'))).toBe(true)
  })

  /**
   * Without it the address leads to a refusal that names the right, not to a mask the backend
   * would turn down on «Erstellen».
   */
  it('salesDocumentPageRefusesTheNewMaskWithoutTheRightToWriteTest', async () => {
    sessionState = sessionWith(['INVOICE_READ'])

    await render('/rechnungen/neu')

    expect(text()).toContain('Keine Berechtigung')
    expect(text()).toContain('INVOICE_WRITE')
    expect(sent.some((entry) => entry.url.includes('/document-types'))).toBe(false)
  })

  // --- the register «Mahnungen» with the module switched on and off (backend ADR-0092) ---

  const DUNNING_ALL = ['INVOICE_READ', 'DUNNING_READ', 'DUNNING_RUN', 'DUNNING_WITHDRAW',
    'DUNNING_WRITE']

  /** Where the tenant runs the dunning, the level is asked for and every action is offered. */
  it('salesDocumentPageAsksTheDunningLevelWhereTheModuleRunsTest', async () => {
    sessionState = sessionWith(DUNNING_ALL, ['DUNNING'])
    invoiceState = issuedInvoice()
    dunningNoticesState = [FEE_NOTICE]

    await render('/rechnungen/42')
    await press('Mahnungen')

    expect(sent.some((entry) => entry.url.includes('/dunning/states?documentId=42'))).toBe(true)
    expect(sent.some((entry) => entry.url.includes('/dunning/blocks?'))).toBe(true)
    expect(buttonNamed('Jetzt mahnen')).toBeDefined()
    expect(buttonNamed('Diese Rechnung')).toBeDefined()
    expect(buttonNamed('Zurückziehen')).toBeDefined()
  })

  /**
   * Switched off, the backend answers level and stops with 409: neither is asked for, and
   * nothing is offered that it would refuse. The reminders that went out stay readable.
   */
  it('salesDocumentPageShowsOnlyIssuedRemindersWhereTheModuleIsOffTest', async () => {
    sessionState = sessionWith(DUNNING_ALL)
    invoiceState = issuedInvoice()
    dunningNoticesState = [FEE_NOTICE]

    await render('/rechnungen/42')
    await press('Mahnungen')

    expect(sent.some((entry) => entry.url.includes('/dunning/states'))).toBe(false)
    expect(sent.some((entry) => entry.url.includes('/dunning/blocks'))).toBe(false)
    expect(text()).toContain('MA-2026-0001')
    expect(text()).toContain('Das Mahnwesen ist für diesen Mandanten abgeschaltet')
    expect(text()).not.toContain('Kein Mahnstopp')
    for (const label of ['Jetzt mahnen', 'Diese Rechnung', 'Ganzer Kunde', 'Zurückziehen']) {
      expect(() => buttonNamed(label)).toThrow()
    }
  })
})
