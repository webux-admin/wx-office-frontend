// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { INVOICE_KIND, ORDER_KIND, type SalesDocumentKind } from '../lib/salesDocument'
import type {
  DocumentStatus,
  DocumentSummary,
  InvoiceFinalisePreview,
  InvoiceFinaliseResult,
  InvoiceMailPreview,
} from '../lib/types'
import { SalesDocumentListPage } from './SalesDocumentListPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const RIGHTS = ['INVOICE_READ', 'INVOICE_FINALISE_RUN', 'OUTBOX_SEND', 'ORDER_READ']

function session(permissions: string[], modules: string[]): AuthState {
  return {
    user: {
      userId: 1,
      username: 'anna',
      activeTenantId: 1,
      superuser: false,
      tenants: [{ id: 1, code: 'WX', name: 'Webux', isDefault: true, modules }],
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

let container: HTMLDivElement
let root: Root
/** Every request, with its method, address and body. */
let requests: { method: string; url: string; body: unknown }[]
let preview: InvoiceFinalisePreview
let result: InvoiceFinaliseResult
/** When set, the run answers with a fault. */
let runFails: boolean

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

beforeEach(() => {
  requests = []
  runFails = false
  preview = {
    lines: [
      {
        documentId: 24,
        partnerId: 24,
        recipientName: 'Keller GmbH',
        documentDate: '2026-10-31',
        currency: 'CHF',
        totalGross: 108.1,
        outlook: 'ISSUE',
        notices: [],
      },
      {
        documentId: 23,
        partnerId: 23,
        recipientName: 'Ämtli GmbH',
        documentDate: '2026-11-30',
        currency: 'EUR',
        totalGross: 50,
        exchangeRate: 0.94,
        exchangeRateDate: '2026-11-07',
        outlook: 'ISSUE',
        notices: ['Rechnung in EUR zum Kurs 0.94 vom 07.11.2026 (Rechnungsdatum 30.11.2026).'],
      },
    ],
    totals: [
      { currency: 'CHF', count: 1, totalGross: 108.1 },
      { currency: 'EUR', count: 1, totalGross: 50 },
    ],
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
    failed: [{ documentId: 23, recipientName: 'Ämtli GmbH', message: 'Die Periode ist abgeschlossen.' }],
  }
  const mailPreview: InvoiceMailPreview = {
    lines: [
      {
        documentId: 24,
        documentNumber: 'RE-2026-0007',
        recipientName: 'Keller GmbH',
        outlook: 'NO_ADDRESS',
        reason: 'Für Rechnung RE-2026-0007 ist keine E-Mail-Adresse hinterlegt; zum Drucken',
      },
    ],
  }
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    requests.push({ method, url, body })
    if (url.endsWith('/invoice-finalise-run/preview')) return json(preview)
    if (url.endsWith('/invoice-finalise-run')) {
      return runFails ? json({ detail: 'Der Server ist nicht erreichbar.' }, 503) : json(result)
    }
    if (url.endsWith('/outbox/invoice-batch/preview')) return json(mailPreview)
    if (/\/(invoices|orders)\?/.test(url)) {
      return json({ content: ROWS, page: 0, size: 50, totalElements: ROWS.length, totalPages: 1 })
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
  kind: SalesDocumentKind = INVOICE_KIND,
  modules = ['OUTBOX'],
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/liste']}>
        <AuthContext.Provider value={session(permissions, modules)}>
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

function buttonNamed(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}

const hasButton = (start: string) =>
  [...document.querySelectorAll('button')].some((entry) =>
    (entry.textContent ?? '').trim().startsWith(start),
  )

const boxes = () => [...container.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')]
const dialogText = () => document.querySelector('[role="dialog"]')?.textContent ?? ''
const writes = () =>
  requests.filter((request) => request.method === 'POST' && !request.url.endsWith('/preview'))

async function clickOn(element: HTMLElement) {
  await act(async () => {
    element.click()
  })
  await settle()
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

  /** The three lists, the refused draft stays ticked, and sending says who is printed. */
  it('salesDocumentListPageShowsTheResultAndSendsTest', async () => {
    await render()
    await clickOn(boxes()[1])
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (2)'))

    await clickOn(buttonNamed('2 Rechnungen ausstellen'))

    expect(writes()).toMatchObject([
      { url: '/api/tenants/1/invoice-finalise-run', body: { documentIds: [24, 23] } },
    ])
    expect(dialogText()).toContain('1 Rechnung ausgestellt, 1 fehlgeschlagen.')
    expect(dialogText()).toContain('Die Periode ist abgeschlossen.')
    expect(hasButton('Ausstellen (1)')).toBe(true)

    await clickOn(buttonNamed('Versenden …'))
    expect(dialogText()).toContain('Ohne E-Mail-Adresse, zum Drucken')
    expect(buttonNamed('Nichts zu senden').disabled).toBe(true)
  })

  /** A request that breaks issues maybe, so the preview is asked for again and nothing is lost. */
  it('salesDocumentListPageAsksAgainAfterABrokenRunTest', async () => {
    runFails = true
    await render()
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (1)'))
    const asked = () =>
      requests.filter((request) => request.url.endsWith('/invoice-finalise-run/preview')).length
    expect(asked()).toBe(1)

    await clickOn(buttonNamed('2 Rechnungen ausstellen'))

    expect(dialogText()).toContain('Der Server ist nicht erreichbar.')
    expect(asked()).toBe(2)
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

  it('salesDocumentListPageWithoutTheRightTest', async () => {
    await render(['INVOICE_READ', 'INVOICE_FINALISE'])

    expect(boxes()).toHaveLength(0)
    expect(hasButton('Ausstellen')).toBe(false)
  })

  /** The run issues invoices; the list of another kind offers nothing of it. */
  it('salesDocumentListPageOfAnotherKindTest', async () => {
    await render(RIGHTS, ORDER_KIND)

    expect(boxes()).toHaveLength(0)
    expect(hasButton('Ausstellen')).toBe(false)
  })

  /** Issued, but the tenant does not run the outbox: no way to the sending. */
  it('salesDocumentListPageWithoutTheOutboxTest', async () => {
    await render(RIGHTS, INVOICE_KIND, [])
    await clickOn(boxes()[2])
    await clickOn(buttonNamed('Ausstellen (1)'))
    await clickOn(buttonNamed('2 Rechnungen ausstellen'))

    expect(dialogText()).toContain('RE-2026-0007')
    expect(hasButton('Versenden')).toBe(false)
  })
})
