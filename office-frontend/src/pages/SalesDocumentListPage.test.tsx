// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { invoiceRunMemoryKey, type InvoiceRunMemory } from '../lib/invoiceRun'
import {
  INVOICE_KIND,
  OFFER_KIND,
  ORDER_KIND,
  type ListedSalesDocumentKind,
} from '../lib/salesDocument'
import type {
  DocumentStatus,
  DocumentSummary,
  InvoiceFinaliseOutlook,
  InvoiceFinalisePreview,
  InvoiceFinalisePreviewLine,
  InvoiceFinaliseRateGroup,
  InvoiceFinaliseResult,
  InvoiceMailPreview,
  InvoiceMailResult,
  ListLayouts,
} from '../lib/types'
import { SalesDocumentListPage } from './SalesDocumentListPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const RIGHTS = ['INVOICE_READ', 'INVOICE_FINALISE_RUN', 'OUTBOX_SEND', 'ORDER_READ']

function session(permissions: string[], modules: string[], tenantId = 1): AuthState {
  return {
    user: {
      userId: 1,
      username: 'anna',
      activeTenantId: tenantId,
      superuser: false,
      tenants: [{ id: tenantId, code: 'WX', name: 'Webux', isDefault: true, modules }],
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

function summary(id: number, status: DocumentStatus, partnerName: string, date: string): DocumentSummary {
  return {
    id,
    documentTypeId: 3,
    category: 'INVOICE',
    status,
    documentNumber: status === 'DRAFT' ? undefined : `RE-2026-00${id}`,
    documentDate: date,
    partnerId: id,
    partnerName,
    currency: 'CHF',
    totalNet: 100,
    totalGross: 108.1,
  }
}

const ROWS = [
  summary(21, 'DRAFT', 'Zürcher AG', '2026-11-30'),
  summary(22, 'FINALISED', 'Muster AG', '2026-11-30'),
  summary(23, 'DRAFT', 'Ämtli GmbH', '2026-11-30'),
  summary(24, 'DRAFT', 'Keller GmbH', '2026-10-31'),
]
/** The second page: one more draft, older than the ones on the first. */
const SECOND_PAGE = [summary(25, 'DRAFT', 'Vogel AG', '2026-09-30')]

/** The columns the Rechnungen list shows where nobody chose, as the server's catalogue names them. */
const INVOICE_DEFAULT_COLUMNS = [
  'documentNumber',
  'documentDate',
  'partnerName',
  'status',
  'totalNet',
  'totalGross',
  'open',
]

/** A term no document carries; the stub answers it with an empty page. */
const UNKNOWN_TERM = 'xqz'

function line(
  documentId: number,
  recipientName: string,
  outlook: InvoiceFinaliseOutlook = 'ISSUE',
): InvoiceFinalisePreviewLine {
  return {
    documentId,
    partnerId: documentId,
    recipientName,
    documentDate: '2026-11-30',
    currency: 'CHF',
    totalGross: 108.1,
    outlook,
    notices: [],
    warnings: [],
    cancelled: false,
  }
}

let container: HTMLDivElement
let root: Root
/** Every request, with its method, address and body. */
let requests: { method: string; url: string; body: unknown }[]
let rowsOfPage: DocumentSummary[][]
let preview: InvoiceFinalisePreview
let result: InvoiceFinaliseResult
let mailPreview: InvoiceMailPreview | { detail: string }
let mailResult: InvoiceMailResult
/** When set, the run answers with a fault. */
let runFails: boolean
/** When set, the sending answers with a fault. */
let mailFails: boolean
/** The stored choice of columns the server answers with. */
let layouts: ListLayouts
/** What the server answers when the stored choice is read. */
let layoutStatus: number
let client: QueryClient

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

beforeEach(() => {
  requests = []
  runFails = false
  mailFails = false
  layouts = {}
  layoutStatus = 200
  rowsOfPage = [ROWS, SECOND_PAGE]
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  preview = {
    lines: [
      { ...line(24, 'Keller GmbH'), documentDate: '2026-10-31' },
      {
        ...line(23, 'Ämtli GmbH'),
        currency: 'EUR',
        totalGross: 50,
        exchangeRate: 0.94,
        exchangeRateDate: '2026-11-07',
        notices: ['Rechnung in EUR zum Kurs 0.94 vom 07.11.2026 (Rechnungsdatum 30.11.2026).'],
      },
    ],
    totals: [
      { currency: 'CHF', count: 1, totalGross: 108.1 },
      { currency: 'EUR', count: 1, totalGross: 50 },
    ],
    rates: [],
  }
  result = {
    issued: [
      {
        documentId: 24,
        documentNumber: 'RE-2026-0007',
        partnerId: 24,
        recipientName: 'Keller GmbH',
        documentDate: '2026-10-31',
        currency: 'CHF',
        totalGross: 108.1,
      },
    ],
    skipped: [],
    failed: [
      {
        documentId: 23,
        recipientName: 'Ämtli GmbH',
        message: 'Die Periode ist abgeschlossen.',
        cancelled: false,
      },
    ],
  }
  mailPreview = {
    lines: [
      {
        documentId: 24,
        documentNumber: 'RE-2026-0007',
        recipientName: 'Keller GmbH',
        recipientEmail: 'keller@example.ch',
        language: 'de',
        outlook: 'MAIL',
      },
    ],
  }
  mailResult = {
    queued: [
      {
        documentId: 24,
        documentNumber: 'RE-2026-0007',
        recipientName: 'Keller GmbH',
        recipient: 'keller@example.ch',
        messageId: 5,
      },
    ],
    withoutAddress: [],
    skipped: [],
    failed: [],
  }
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    requests.push({ method, url, body })
    if (url.includes('/list-layouts/')) {
      return layoutStatus === 200 ? json(layouts) : json({ detail: 'Abgewiesen' }, layoutStatus)
    }
    if (url.endsWith('/invoice-finalise-run/preview')) return json(preview)
    if (url.endsWith('/invoice-finalise-run')) {
      return runFails ? json({ detail: 'Der Server ist nicht erreichbar.' }, 503) : json(result)
    }
    if (url.endsWith('/outbox/invoice-batch/preview')) {
      return json(mailPreview, 'detail' in mailPreview ? 409 : 200)
    }
    if (url.endsWith('/outbox/invoice-batch')) {
      return mailFails ? json({ detail: 'Der Server ist nicht erreichbar.' }, 503) : json(mailResult)
    }
    if (/\/(invoices|orders|offers)\?/.test(url)) {
      const page = Number(/[?&]page=(\d+)/.exec(url)?.[1] ?? '0')
      const found = searchedFor(url) === UNKNOWN_TERM ? [] : (rowsOfPage[page] ?? [])
      return json({
        content: found,
        page,
        size: 50,
        totalElements: 51,
        totalPages: 2,
      })
    }
    return json([])
  })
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
  for (let round = 0; round < 6; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(
  permissions = RIGHTS,
  kind: ListedSalesDocumentKind = INVOICE_KIND,
  modules = ['OUTBOX'],
  tenantId = 1,
) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/liste']}>
        <AuthContext.Provider value={session(permissions, modules, tenantId)}>
          <QueryClientProvider client={client}>
            <Routes>
              <Route path="/liste" element={<SalesDocumentListPage kind={kind} />} />
            </Routes>
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

/** Leaves the screen and comes back, with the cache of the session. */
async function leaveAndReturn() {
  act(() => root.unmount())
  root = createRoot(container)
  await render()
}

/** The buttons somebody can reach: a box that fades out is inert. */
const buttons = () =>
  [...document.querySelectorAll('button')].filter((entry) => entry.closest('[inert]') === null)

function buttonNamed(name: string): HTMLButtonElement {
  const found = buttons().find((entry) => entry.textContent?.trim() === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}

const hasButton = (start: string) =>
  buttons().some((entry) => (entry.textContent ?? '').trim().startsWith(start))

const boxes = () => [...container.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')]
const dialog = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find(
    (entry) => entry.closest('[inert]') === null,
  )
const dialogText = () => dialog()?.textContent ?? ''
const writes = () =>
  requests.filter((request) => request.method === 'POST' && !request.url.endsWith('/preview'))
const previewsAsked = () =>
  requests.filter((request) => request.url.endsWith('/invoice-finalise-run/preview')).length

async function clickOn(element: HTMLElement) {
  await act(async () => {
    element.click()
  })
  await settle()
}

/** The term a request searched for, `null` without one. */
function searchedFor(url: string): string | null {
  return new URL(url, 'http://localhost').searchParams.get('search')
}

/** The columns a request asked with, in their order. */
function columnsOf(url: string): string[] {
  return new URL(url, 'http://localhost').searchParams.getAll('columns')
}

/** The requests for a page of documents, in order. */
const listsAsked = () =>
  requests.filter((request) => /\/(invoices|orders|offers)\?/.test(request.url))

/** The headings of the columns, without the one holding the box that ticks a whole page. */
const headings = () =>
  [...container.querySelectorAll('thead th')]
    .filter((cell) => cell.querySelector('input') === null)
    .map((cell) => cell.textContent ?? '')

/** The rows of the column chooser, top to bottom. */
const chooserRows = () =>
  [...(dialog()?.querySelectorAll('li label') ?? [])].map((label) => label.textContent ?? '')

/** Types into the quick search and lets its debounce and the answer run out. */
async function searchFor(term: string) {
  const field = container.querySelector<HTMLInputElement>('input[placeholder="Sichtbare Spalten"]')
  if (field === null) throw new Error('no search field')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, term)
  act(() => {
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300))
  })
  await settle()
}

/** The euro draft of Ämtli of 30.11.2026, at the rate of its Lieferschein (backend ADR-0189). */
const EURO_GROUP: InvoiceFinaliseRateGroup = {
  currency: 'EUR',
  exchangeRateKind: 'DAILY_RATE',
  rateDate: '2026-11-30',
  count: 1,
  needingRate: 1,
  draftRate: 0.94,
  exchangeRate: null,
  suggestedRate: 0.94,
  suggestionOrigin: 'aus dem Entwurf, vom 07.11.2026',
}

/** The rate the tests confirm for that group, as the block sends it. */
const EURO_RATE = {
  currency: 'EUR',
  exchangeRateKind: 'DAILY_RATE',
  rateDate: '2026-11-30',
  exchangeRate: 0.9387,
}

/** The preview before a rate is given: Ämtli is refused for the day of its rate. */
function withoutRate(): InvoiceFinalisePreview {
  return {
    lines: [
      { ...line(24, 'Keller GmbH'), documentDate: '2026-10-31' },
      {
        ...line(23, 'Ämtli GmbH', 'REFUSE'),
        currency: 'EUR',
        totalGross: 50,
        exchangeRate: 0.94,
        exchangeRateDate: '2026-11-07',
        reason:
          'Die Rechnung in EUR braucht den Tageskurs der ESTV vom 30.11.2026 (Rechnungsdatum); im Entwurf steht 0.94 vom 07.11.2026. Den Kurs beim Ausstellen bestätigen.',
      },
    ],
    totals: [{ currency: 'CHF', count: 1, totalGross: 108.1 }],
    rates: [EURO_GROUP],
  }
}

/** The preview with a rate for the group: Ämtli is issued at it. */
function withRate(rate: number): InvoiceFinalisePreview {
  return {
    lines: [
      { ...line(24, 'Keller GmbH'), documentDate: '2026-10-31' },
      {
        ...line(23, 'Ämtli GmbH'),
        currency: 'EUR',
        totalGross: 50,
        exchangeRate: 0.94,
        exchangeRateDate: '2026-11-07',
        notices: [`EUR zum Tageskurs der ESTV vom 30.11.2026: ${rate}`],
      },
    ],
    totals: [
      { currency: 'CHF', count: 1, totalGross: 108.1 },
      { currency: 'EUR', count: 1, totalGross: 50 },
    ],
    rates: [{ ...EURO_GROUP, exchangeRate: rate }],
  }
}

/** The field of the euro group: its label is for a screen reader, the column head names it. */
function rateField(): HTMLInputElement {
  const label = [...document.querySelectorAll('label')].find(
    (entry) => entry.textContent === 'Kurs EUR, Tageskurs der ESTV (Devisen Verkauf) vom 30.11.2026',
  )
  const control = label?.htmlFor ? document.getElementById(label.htmlFor) : null
  if (!(control instanceof HTMLInputElement)) throw new Error('no rate field')
  return control
}

function typeRate(value: string) {
  const field = rateField()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
  act(() => {
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Lets a typed rate stand still, and the preview be asked again and answer. */
async function letTheRateSettle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 450))
  })
  await settle()
}

const previewBodies = () =>
  requests
    .filter((request) => request.url.endsWith('/invoice-finalise-run/preview'))
    .map((request) => request.body)

/** Ticks Keller and Ämtli and opens the box that issues them. */
async function openBoth() {
  await clickOn(boxes()[1])
  await clickOn(boxes()[2])
  await clickOn(buttonNamed('Ausstellen (2)'))
}

/** Ticks Keller and Ämtli and issues both: Keller is issued, Ämtli refused. */
async function issueBoth() {
  await clickOn(boxes()[1])
  await clickOn(boxes()[2])
  await clickOn(buttonNamed('Ausstellen (2)'))
  await clickOn(buttonNamed('2 Rechnungen ausstellen'))
}

describe('SalesDocumentListPage', () => {
  /** Only drafts carry a box, and the numbers follow date and customer, not the order of ticking. */
  it('salesDocumentListPageIssuesTheTickedDraftsTest', async () => {
    await render()
    expect(boxes()).toHaveLength(3)
    expect(buttonNamed('Ausstellen').disabled).toBe(true)

    // Zürcher, then Ämtli, then Keller, who has the oldest date.
    for (const box of boxes()) await clickOn(box)
    await clickOn(boxes()[0])
    await clickOn(buttonNamed('Ausstellen (2)'))

    expect(requests.at(-1)).toMatchObject({
      url: '/api/tenants/1/invoice-finalise-run/preview',
      body: { documentIds: [24, 23] },
    })
    expect(dialogText()).toContain('2 Rechnungen, zusammen 108.10 CHF · 50.00 EUR mit MWST.')
    expect(dialogText()).toContain('Ausgestellte Rechnungen sind unveränderlich.')
    expect(dialogText()).toContain('zum Kurs 0.94 vom 07.11.2026')
    expect(writes()).toHaveLength(0)
  })

  /** A rate typed in the block «Kurse» asks for the preview again, and the run issues at it. */
  it('salesDocumentListPageAsksForTheRateOfEachGroupTest', async () => {
    preview = withoutRate()
    await render()
    await openBoth()

    expect(dialogText()).toContain('Kurse')
    expect(dialogText()).toContain('Tageskurs der ESTV (Devisen Verkauf) vom 30.11.2026')
    expect(dialogText()).toContain('1 Entwurf, 1 mit einem Kurs eines anderen Tages')
    expect(dialogText()).toContain('In den Entwürfen 0.94')
    expect(dialogText()).toContain('Ohne Kurs wird 1 Entwurf nicht ausgestellt.')
    expect(dialogText()).toContain(
      'Wird nicht ausgestellt: Die Rechnung in EUR braucht den Tageskurs der ESTV vom 30.11.2026',
    )

    preview = withRate(0.9387)
    typeRate('0.9387')
    // Still typing: the preview does not hold the rate yet, so nothing is issued.
    expect(buttonNamed('1 Rechnung ausstellen').disabled).toBe(true)
    await letTheRateSettle()

    expect(previewBodies()).toEqual([
      { documentIds: [24, 23] },
      { documentIds: [24, 23], rates: [EURO_RATE] },
    ])
    expect(dialogText()).toContain('EUR zum Tageskurs der ESTV vom 30.11.2026: 0.9387')
    expect(dialogText()).not.toContain('Ohne Kurs wird')
    await clickOn(buttonNamed('2 Rechnungen ausstellen'))

    expect(writes()).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/invoice-finalise-run',
        body: { documentIds: [24, 23], rates: [EURO_RATE] },
      },
    ])
  })

  /** The suggestion is one click away and never filled in beforehand. */
  it('salesDocumentListPageTakesTheSuggestedRateTest', async () => {
    preview = withoutRate()
    await render()
    await openBoth()
    expect(rateField().value).toBe('')

    preview = withRate(0.94)
    await clickOn(buttonNamed('Vorschlag 0.94 übernehmen (aus dem Entwurf, vom 07.11.2026)'))
    await letTheRateSettle()

    expect(rateField().value).toBe('0.94')
    expect(previewBodies().at(-1)).toEqual({
      documentIds: [24, 23],
      rates: [{ ...EURO_RATE, exchangeRate: 0.94 }],
    })
    expect(hasButton('Vorschlag 0.94')).toBe(false)
  })

  /** A rate the backend would refuse stands at its field and is not sent. */
  it('salesDocumentListPageKeepsAWrongRateAtItsFieldTest', async () => {
    preview = withoutRate()
    await render()
    await openBoth()

    typeRate('0')
    await letTheRateSettle()

    expect(dialogText()).toContain('Der Kurs muss grösser als null sein.')
    expect(dialogText()).toContain('Ohne Kurs wird 1 Entwurf nicht ausgestellt.')
    expect(previewBodies()).toEqual([{ documentIds: [24, 23] }])
  })

  /** What is ticked stays ticked over pages and another sorting; the oldest date goes first. */
  it('salesDocumentListPageKeepsTheTicksOverPagesAndSortingTest', async () => {
    await render()
    await clickOn(boxes()[0])
    const next = container.querySelector<HTMLButtonElement>('[aria-label="Nächste Seite"]')
    if (next === null) throw new Error('no next page')
    await clickOn(next)
    await clickOn(boxes()[0])
    expect(hasButton('Ausstellen (2)')).toBe(true)
    await clickOn(buttonNamed('Empfänger'))
    expect(hasButton('Ausstellen (2)')).toBe(true)

    await clickOn(buttonNamed('Ausstellen (2)'))

    expect(requests.at(-1)).toMatchObject({ body: { documentIds: [25, 21] } })
  })

  /** The lists, the refused draft stays ticked, and the issued one is sent to the address shown. */
  it('salesDocumentListPageShowsTheResultAndSendsTest', async () => {
    await render()
    await issueBoth()

    expect(writes()).toMatchObject([
      { url: '/api/tenants/1/invoice-finalise-run', body: { documentIds: [24, 23] } },
    ])
    expect(dialogText()).toContain('1 Rechnung ausgestellt, 1 fehlgeschlagen.')
    expect(dialogText()).toContain('Die Periode ist abgeschlossen.')
    expect(hasButton('Ausstellen (1)')).toBe(true)

    await clickOn(buttonNamed('Versenden …'))
    expect(dialogText()).toContain('keller@example.ch')
    await clickOn(buttonNamed('1 Rechnung per Mail senden'))

    expect(writes().at(-1)).toMatchObject({
      url: '/api/tenants/1/outbox/invoice-batch',
      body: { documentIds: [24] },
    })
    expect(dialogText()).toContain('1 Rechnung eingereiht.')
    await clickOn(buttonNamed('Schliessen'))
    expect(hasButton('Versenden (')).toBe(false)
  })

  /** Every link out of the boxes opens a tab: what stands in the box stays. */
  it('salesDocumentListPageOpensTheLinksInANewTabTest', async () => {
    await render()
    await issueBoth()

    const links = [...(dialog()?.querySelectorAll('a') ?? [])]
    expect(links.length).toBeGreaterThan(0)
    expect(links.every((link) => link.target === '_blank')).toBe(true)
  })

  /** Away from the screen and back: what is issued and not sent yet is still there to be sent. */
  it('salesDocumentListPageRemembersWhatIsNotSentTest', async () => {
    await render()
    await issueBoth()
    await clickOn(buttonNamed('Schliessen'))
    expect(hasButton('Versenden (1)')).toBe(true)

    await leaveAndReturn()

    await clickOn(buttonNamed('Versenden (1)'))
    expect(requests.at(-1)).toMatchObject({
      url: '/api/tenants/1/outbox/invoice-batch/preview',
      body: { documentIds: [24] },
    })
  })

  /** A wrong address is taken out, nothing is sent to it, and the invoice keeps waiting. */
  it('salesDocumentListPageLeavesOutAWrongAddressTest', async () => {
    await render()
    await issueBoth()
    await clickOn(buttonNamed('Versenden …'))
    const box = dialog()?.querySelector<HTMLInputElement>('input[type="checkbox"]')
    if (box == null) throw new Error('no box')

    await clickOn(box)

    expect(buttonNamed('Nichts zu senden').disabled).toBe(true)
    expect(writes().some((request) => request.url.includes('/outbox/'))).toBe(false)
    await clickOn(buttonNamed('Abbrechen'))
    expect(hasButton('Versenden (1)')).toBe(true)
  })

  /**
   * Nothing of it goes by mail — no address, in the outbox already, not to be sent: the box says so
   * once, and «Versenden» does not wait for what no run will ever take.
   */
  it.each(['NO_ADDRESS', 'SKIP', 'REFUSE'] as const)(
    'salesDocumentListPageDropsWhatDoesNotGoByMailTest %s',
    async (outlook) => {
      mailPreview = {
        lines: [{ documentId: 24, documentNumber: 'RE-2026-0007', outlook, reason: 'Grund' }],
      }
      await render()
      await issueBoth()
      await clickOn(buttonNamed('Schliessen'))
      await clickOn(buttonNamed('Versenden (1)'))
      expect(dialogText()).toContain('Grund')
      expect(buttonNamed('Nichts zu senden').disabled).toBe(true)

      await clickOn(buttonNamed('Abbrechen'))

      expect(hasButton('Versenden (')).toBe(false)
    },
  )

  /** The request broke although the server queued everything: the new preview says so. */
  it('salesDocumentListPageDropsWhatABrokenRequestSentTest', async () => {
    mailFails = true
    await render()
    await issueBoth()
    await clickOn(buttonNamed('Versenden …'))
    mailPreview = {
      lines: [
        {
          documentId: 24,
          documentNumber: 'RE-2026-0007',
          outlook: 'SKIP',
          reason: 'Rechnung RE-2026-0007 liegt im Postausgang',
        },
      ],
    }
    await clickOn(buttonNamed('1 Rechnung per Mail senden'))
    expect(dialogText()).toContain('Der Server ist nicht erreichbar.')
    expect(dialogText()).toContain('liegt im Postausgang')

    await clickOn(buttonNamed('Abbrechen'))

    expect(hasButton('Versenden (')).toBe(false)
  })

  /** Reversed meanwhile: nothing to issue any more, and nothing to send. */
  it('salesDocumentListPageOffersNoSendingOfAReversedInvoiceTest', async () => {
    runFails = true
    await render()
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (1)'))
    preview = {
      lines: [
        {
          ...line(24, 'Keller GmbH', 'SKIP'),
          documentNumber: 'RE-2026-0007',
          reason: 'Rechnung RE-2026-0007 ist storniert',
          cancelled: true,
        },
      ],
      totals: [],
      rates: [],
    }

    await clickOn(buttonNamed('2 Rechnungen ausstellen'))

    expect(dialogText()).toContain('Wird übersprungen: Rechnung RE-2026-0007 ist storniert')
    expect(hasButton('Versenden')).toBe(false)
    await clickOn(buttonNamed('Abbrechen'))
    expect(hasButton('Versenden')).toBe(false)
    expect(buttonNamed('Ausstellen').disabled).toBe(true)
  })

  /** What the outbox refused waits for another try. */
  it('salesDocumentListPageKeepsWhatFailedToSendTest', async () => {
    mailResult = {
      queued: [],
      withoutAddress: [],
      skipped: [],
      failed: [{ documentId: 24, documentNumber: 'RE-2026-0007', message: 'Nicht erreichbar.' }],
    }
    await render()
    await issueBoth()
    await clickOn(buttonNamed('Versenden …'))
    await clickOn(buttonNamed('1 Rechnung per Mail senden'))
    expect(dialogText()).toContain('0 Rechnungen eingereiht, 1 fehlgeschlagen.')

    await clickOn(buttonNamed('Schliessen'))

    expect(hasButton('Versenden (1)')).toBe(true)
  })

  /** 409 of an outbox switched off meanwhile: its sentence, and nothing to press. */
  it('salesDocumentListPageWithTheOutboxSwitchedOffMeanwhileTest', async () => {
    mailPreview = { detail: 'Der Postausgang ist für diesen Mandanten nicht eingeschaltet.' }
    await render()
    await issueBoth()
    await clickOn(buttonNamed('Versenden …'))

    expect(dialogText()).toContain('Der Postausgang ist für diesen Mandanten nicht eingeschaltet.')
    expect(buttonNamed('Senden').disabled).toBe(true)
  })

  /**
   * The first request broke: the preview is asked for again, what it finds issued is offered for
   * sending, and the name is the customer's.
   */
  it('salesDocumentListPageAfterABrokenRunTest', async () => {
    runFails = true
    await render()
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (1)'))
    expect(previewsAsked()).toBe(1)
    preview = {
      lines: [
        {
          ...line(24, 'Keller GmbH', 'SKIP'),
          documentNumber: 'RE-2026-0007',
          reason: 'Rechnung RE-2026-0007 ist schon ausgestellt',
        },
      ],
      totals: [],
      rates: [],
    }

    await clickOn(buttonNamed('2 Rechnungen ausstellen'))

    expect(dialogText()).toContain('Der Server ist nicht erreichbar.')
    expect(previewsAsked()).toBe(2)
    expect(dialogText()).toContain('Wird übersprungen: Rechnung RE-2026-0007 ist schon ausgestellt')
    expect(buttonNamed('Nichts auszustellen').disabled).toBe(true)
    expect(hasButton('Versenden …')).toBe(true)

    await clickOn(buttonNamed('Abbrechen'))
    expect(hasButton('Versenden (1)')).toBe(true)
    expect(buttonNamed('Ausstellen').disabled).toBe(true)
  })

  /** Positions of a reversed Lieferschein: said above the table and at the draft, and not blocked. */
  it('salesDocumentListPageWarnsOfAReversedPredecessorTest', async () => {
    preview = {
      lines: [
        {
          ...line(24, 'Keller GmbH'),
          warnings: ['LS-00042 wurde storniert, nachdem Positionen daraus übernommen wurden. Positionen prüfen.'],
        },
      ],
      totals: [{ currency: 'CHF', count: 1, totalGross: 108.1 }],
      rates: [],
    }
    await render()
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (1)'))

    expect(dialogText()).toContain('1 Entwurf enthält Positionen eines stornierten Belegs.')
    expect(dialogText()).toContain('LS-00042 wurde storniert')
    expect(buttonNamed('1 Rechnung ausstellen').disabled).toBe(false)
  })

  /** A draft the monthly invoices hold back, ticked here: the box says so. */
  it('salesDocumentListPageWarnsOfAHeldBackDraftTest', async () => {
    client.setQueryData<InvoiceRunMemory>(invoiceRunMemoryKey(1, 1), {
      issued: [],
      unsent: [],
      heldBack: [24],
    })
    await render()
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (1)'))

    expect(dialogText()).toContain('1 Entwurf wartet in den Monatsrechnungen noch auf einen Teil.')
  })

  /** A document of another kind comes back with nothing but its id, and nothing is invented. */
  it('salesDocumentListPageShowsNothingOfAnotherCategoryTest', async () => {
    preview = {
      lines: [
        {
          documentId: 24,
          outlook: 'SKIP',
          reason: 'Beleg 24 gibt es nicht (mehr)',
          notices: [],
          warnings: [],
          cancelled: false,
        },
      ],
      totals: [],
      rates: [],
    }
    await render()
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (1)'))

    expect(dialogText()).toContain('Wird übersprungen: Beleg 24 gibt es nicht (mehr)')
    expect(dialog()?.querySelector('tbody')?.textContent).not.toContain('Keller')
    expect(buttonNamed('Nichts auszustellen').disabled).toBe(true)
    expect(hasButton('Versenden')).toBe(false)
  })

  /** Changed between the preview and the click: the amount confirmed stands beside the new one. */
  it('salesDocumentListPageMarksAChangedDraftTest', async () => {
    result = { ...result, issued: [{ ...result.issued[0], totalGross: 216.2 }] }
    await render()
    await issueBoth()

    expect(dialogText()).toContain('216.20 CHF')
    expect(dialogText()).toContain('Seit der Vorschau geändert, bestätigt waren 108.10 CHF.')
  })

  /** Issued by somebody else while it was ticked: the next answer of the list drops it. */
  it('salesDocumentListPageDropsADraftIssuedElsewhereTest', async () => {
    await render()
    await clickOn(boxes()[0])
    await clickOn(boxes()[1])
    expect(hasButton('Ausstellen (2)')).toBe(true)

    rowsOfPage = [[summary(21, 'FINALISED', 'Zürcher AG', '2026-11-30'), ...ROWS.slice(1)], []]
    await act(async () => {
      await client.invalidateQueries()
    })
    await settle()

    expect(hasButton('Ausstellen (1)')).toBe(true)
  })

  /** Another filter shows other rows: what is out of sight is not ticked any more. */
  it('salesDocumentListPageForgetsTheTicksOnAnotherFilterTest', async () => {
    await render()
    await clickOn(boxes()[0])
    expect(hasButton('Ausstellen (1)')).toBe(true)

    await clickOn(buttonNamed('Entwürfe'))

    expect(buttonNamed('Ausstellen').disabled).toBe(true)
  })

  /** Ticked and issued belongs to the tenant: another one starts with nothing. */
  it('salesDocumentListPageOfAnotherTenantTest', async () => {
    await render()
    await issueBoth()
    await clickOn(buttonNamed('Schliessen'))
    expect(hasButton('Ausstellen (1)')).toBe(true)
    expect(hasButton('Versenden (1)')).toBe(true)

    await render(RIGHTS, INVOICE_KIND, ['OUTBOX'], 2)

    expect(buttonNamed('Ausstellen').disabled).toBe(true)
    expect(hasButton('Versenden (')).toBe(false)
  })

  /** The button that opened the box is off afterwards, so the focus goes to the list. */
  it('salesDocumentListPageKeepsTheFocusTest', async () => {
    result = { ...result, failed: [] }
    await render()
    await clickOn(boxes()[2])
    const opener = buttonNamed('Ausstellen (1)')
    opener.focus()
    await clickOn(opener)
    await clickOn(buttonNamed('2 Rechnungen ausstellen'))
    expect(document.activeElement?.textContent).toBe('Versenden …')
    expect(dialog()?.querySelector('[aria-live="polite"]')?.textContent).toBe(
      '1 Rechnung ausgestellt.',
    )

    await clickOn(buttonNamed('Schliessen'))

    expect(document.activeElement?.tagName).toBe('DIV')
    expect(document.activeElement?.contains(container.querySelector('table'))).toBe(true)
  })

  it('salesDocumentListPageWithoutTheRightTest', async () => {
    await render(['INVOICE_READ', 'INVOICE_FINALISE'])

    expect(boxes()).toHaveLength(0)
    expect(hasButton('Ausstellen')).toBe(false)
  })

  /** The run issues invoices; the list of another kind offers nothing of it. */
  it('salesDocumentListPageOfAnotherKindTest', async () => {
    client.setQueryData<InvoiceRunMemory>(invoiceRunMemoryKey(1, 1), {
      issued: [],
      unsent: [24],
      heldBack: [],
    })
    await render(RIGHTS, ORDER_KIND)

    expect(boxes()).toHaveLength(0)
    expect(hasButton('Ausstellen')).toBe(false)
    expect(hasButton('Versenden')).toBe(false)
  })

  /** Issued, but the tenant does not run the outbox: no way to the sending. */
  it('salesDocumentListPageWithoutTheOutboxTest', async () => {
    await render(RIGHTS, INVOICE_KIND, [])
    await issueBoth()

    expect(dialogText()).toContain('RE-2026-0007')
    expect(hasButton('Versenden')).toBe(false)
  })

  // --- the columns and the search (backend ADR-0187) ---------------------------------------

  /** Asked once, with the columns it shows, and not first with others while the choice was read. */
  it('salesDocumentListPageAsksWithTheVisibleColumnsTest', async () => {
    await render()

    expect(listsAsked().map((request) => columnsOf(request.url))).toEqual([
      INVOICE_DEFAULT_COLUMNS,
    ])
    expect(headings()).toEqual(['Nummer', 'Datum', 'Empfänger', 'Status', 'Netto', 'Brutto', 'Offen'])
  })

  /** The Rechnungen offer «Fällig» and «Offen», but no validity. */
  it('salesDocumentListPageOffersTheColumnsOfTheInvoicesTest', async () => {
    await render()

    await clickOn(buttonNamed('Spalten'))

    expect(chooserRows()).toEqual([
      'Nummer',
      'Datum',
      'Empfänger',
      'Status',
      'Netto',
      'Brutto',
      'Offen',
      'Referenz',
      'Fällig',
    ])
  })

  /** The Offerten offer «Gültig bis», and nothing that is owed: the server would refuse it. */
  it('salesDocumentListPageOffersTheColumnsOfTheOffersTest', async () => {
    await render([...RIGHTS, 'OFFER_READ'], OFFER_KIND)

    await clickOn(buttonNamed('Spalten'))

    expect(chooserRows()).toEqual([
      'Nummer',
      'Datum',
      'Empfänger',
      'Status',
      'Netto',
      'Brutto',
      'Referenz',
      'Gültig bis',
    ])
    expect(listsAsked().map((request) => columnsOf(request.url))).toEqual([
      ['documentNumber', 'documentDate', 'partnerName', 'status', 'totalNet', 'totalGross'],
    ])
  })

  /** An Auftrag neither stands until a day nor falls due. */
  it('salesDocumentListPageOffersTheColumnsOfTheOrdersTest', async () => {
    await render(RIGHTS, ORDER_KIND)

    await clickOn(buttonNamed('Spalten'))

    expect(chooserRows()).toEqual([
      'Nummer',
      'Datum',
      'Empfänger',
      'Status',
      'Netto',
      'Brutto',
      'Referenz',
    ])
  })

  /** The own choice decides the columns, and the list asks with them. */
  it('salesDocumentListPageShowsTheOwnChoiceTest', async () => {
    rowsOfPage = [
      [{ ...ROWS[1], reference: 'Bestellung 4711', dueDate: '2026-12-30' }, ...ROWS.slice(2)],
    ]
    layouts = { own: { columns: ['documentNumber', 'reference', 'dueDate', 'open'], lockVersion: 0 } }
    await render()

    expect(headings()).toEqual(['Nummer', 'Referenz', 'Fällig', 'Offen'])
    expect(listsAsked().map((request) => columnsOf(request.url))).toEqual([
      ['documentNumber', 'reference', 'dueDate', 'open'],
    ])
    const issued = container.querySelector('tbody tr:first-child')?.textContent ?? ''
    expect(issued).toContain('Bestellung 4711')
    expect(issued).toContain('30.12.2026')
  })

  /** A choice that cannot be read counts as none: the list opens with the columns it always had. */
  it('salesDocumentListPageWithUnreadableChoiceTest', async () => {
    layoutStatus = 500
    await render()

    expect(listsAsked().map((request) => columnsOf(request.url))).toEqual([
      INVOICE_DEFAULT_COLUMNS,
    ])
    expect(boxes()).toHaveLength(3)
  })

  /** The term goes to the server together with the columns on screen, from the first page. */
  it('salesDocumentListPageSearchesTheVisibleColumnsTest', async () => {
    await render()
    const next = container.querySelector<HTMLButtonElement>('[aria-label="Nächste Seite"]')
    if (next === null) throw new Error('no next page')
    await clickOn(next)

    await searchFor('Meier')

    const asked = listsAsked().at(-1)?.url ?? ''
    expect(searchedFor(asked)).toBe('Meier')
    expect(columnsOf(asked)).toEqual(INVOICE_DEFAULT_COLUMNS)
    expect(asked).toContain('page=0')
  })

  /** A search is a filter too: what is ticked may not be among the rows it finds. */
  it('salesDocumentListPageForgetsTheTicksOnASearchTest', async () => {
    await render()
    await clickOn(boxes()[0])
    expect(hasButton('Ausstellen (1)')).toBe(true)

    await searchFor('Zürcher')

    expect(buttonNamed('Ausstellen').disabled).toBe(true)
  })

  /**
   * The four routes render one component. Sorted by «Gültig bis» among the Offerten, the
   * Rechnungen start with their own order: their server knows no validity and would answer 400.
   */
  it('salesDocumentListPageStartsAfreshOnAnotherKindTest', async () => {
    // One choice for both lists: the Rechnungen keep only what they offer of it.
    layouts = { own: { columns: ['documentNumber', 'validUntil'], lockVersion: 0 } }
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/offerten']}>
          <AuthContext.Provider value={session([...RIGHTS, 'OFFER_READ'], ['OUTBOX'])}>
            <QueryClientProvider client={client}>
              <Link to="/rechnungen">Zu den Rechnungen</Link>
              <Routes>
                <Route path="/offerten" element={<SalesDocumentListPage kind={OFFER_KIND} />} />
                <Route
                  path="/rechnungen"
                  element={<SalesDocumentListPage kind={INVOICE_KIND} />}
                />
              </Routes>
            </QueryClientProvider>
          </AuthContext.Provider>
        </MemoryRouter>,
      )
    })
    await settle()
    await clickOn(buttonNamed('Gültig bis'))
    expect(listsAsked().at(-1)?.url).toContain('/offers?')
    expect(listsAsked().at(-1)?.url).toContain('sort=validUntil')
    await searchFor('Meier')

    const link = container.querySelector<HTMLAnchorElement>('a[href="/rechnungen"]')
    if (link === null) throw new Error('no link to the Rechnungen')
    await clickOn(link)

    const asked = listsAsked().at(-1)?.url ?? ''
    expect(asked).toContain('/invoices?')
    expect(asked).toContain('sort=documentDate%2Cdesc')
    expect(searchedFor(asked)).toBeNull()
  })

  /** Nothing found says what was looked for, and does not offer to write a document. */
  it('salesDocumentListPageFindsNothingTest', async () => {
    await render([...RIGHTS, 'INVOICE_WRITE'])

    await searchFor(UNKNOWN_TERM)

    expect(container.textContent).toContain('Nichts gefunden')
    expect(container.textContent).toContain(
      `Für «${UNKNOWN_TERM}» gibt es in den sichtbaren Spalten keinen Treffer.`,
    )
    // The header still offers a new Rechnung; the empty table does not, a search found nothing.
    expect(hasButton('Rechnung erfassen')).toBe(true)
    const links = [...container.querySelectorAll('a')].map((link) => link.textContent ?? '')
    expect(links.some((text) => text.includes('erfassen'))).toBe(false)
  })
})
