// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import {
  DELIVERY_NOTE_PREVIEW,
  HUBER,
  KELLER,
  MUSTER,
  SUBSCRIPTION_PREVIEW,
  TIME_PART,
  WEBSITE,
  contract,
  subscriptionDraft,
} from '../lib/monthlyInvoicesTesting'
import type {
  DeliveryNoteBillingResult,
  InvoiceFinalisePreview,
  InvoiceFinaliseResult,
  InvoiceMailPreview,
  InvoiceMailResult,
  SubscriptionPreview,
  SubscriptionRunResult,
  TimeBillingRunResult,
} from '../lib/types'
import { MonthlyInvoicesPage } from './MonthlyInvoicesPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ALL_RIGHTS = [
  'SUBSCRIPTION_READ',
  'SUBSCRIPTION_RUN',
  'INVOICE_READ',
  'INVOICE_WRITE',
  'TIME_BILL',
]
const ALL_MODULES = ['SUBSCRIPTION', 'TIMETRACKING', 'CONTRACT', 'PROJECT']

const SUBSCRIPTION_RESULT: SubscriptionRunResult = {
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
    {
      contractId: 6,
      contractNumber: 'V-00008',
      customerName: 'Muster AG',
      documentId: 902,
      versionNo: 1,
      lineCount: 1,
      currency: 'CHF',
      totalGross: 108.1,
      newDraft: true,
    },
  ],
  skipped: [],
  failed: [],
  notices: [],
}

const DELIVERY_RESULT: DeliveryNoteBillingResult = {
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
  skipped: [],
  failed: [],
}

/** The time of Huber breaks, the time of Muster goes under his contract. */
const TIME_RESULT: TimeBillingRunResult = {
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
  failed: [
    {
      partnerId: HUBER,
      projectId: WEBSITE,
      message: 'Das Abrechnen ist fehlgeschlagen; die Einträge bleiben offen.',
    },
  ],
}

const TIME_RETRIED: TimeBillingRunResult = {
  created: [
    {
      partnerId: HUBER,
      projectId: WEBSITE,
      documentId: 900,
      newDraft: false,
      lines: 2,
      entries: 2,
      skipped: 0,
      totalNet: 262.5,
      currency: 'CHF',
    },
  ],
  skipped: [],
  failed: [],
}

/** Keller in francs and Muster in francs, his time over a change of the VAT rate. */
const FINALISE_PREVIEW: InvoiceFinalisePreview = {
  lines: [
    {
      documentId: 903,
      partnerId: KELLER,
      recipientName: 'Keller GmbH',
      documentDate: '2026-12-01',
      currency: 'CHF',
      totalGross: 270.25,
      outlook: 'ISSUE',
      notices: [],
      warnings: [],
      cancelled: false,
    },
    {
      documentId: 902,
      partnerId: MUSTER,
      recipientName: 'Muster AG',
      documentDate: '2026-12-01',
      currency: 'CHF',
      totalGross: 540.5,
      outlook: 'REFUSE',
      reason: 'Die Position 2 läuft über einen Satzwechsel.',
      notices: [],
      warnings: [],
      cancelled: false,
    },
  ],
  totals: [{ currency: 'CHF', count: 1, totalGross: 270.25 }],
  rates: [],
}

const FINALISE_RESULT: InvoiceFinaliseResult = {
  issued: [
    {
      documentId: 903,
      documentNumber: 'RE-2026-0042',
      partnerId: KELLER,
      recipientName: 'Keller GmbH',
      documentDate: '2026-12-01',
      currency: 'CHF',
      totalGross: 270.25,
    },
  ],
  skipped: [],
  failed: [],
}

const MAIL_PREVIEW: InvoiceMailPreview = {
  lines: [
    {
      documentId: 903,
      documentNumber: 'RE-2026-0042',
      recipientName: 'Keller GmbH',
      recipientEmail: 'keller@example.ch',
      language: 'de',
      outlook: 'MAIL',
    },
  ],
}

const MAIL_RESULT: InvoiceMailResult = {
  queued: [
    {
      documentId: 903,
      documentNumber: 'RE-2026-0042',
      recipientName: 'Keller GmbH',
      recipient: 'keller@example.ch',
      language: 'de',
      messageId: 5,
    },
  ],
  withoutAddress: [],
  skipped: [],
  failed: [],
}

function session(permissions: string[], modules = ALL_MODULES): AuthState {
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

let container: HTMLDivElement
let root: Root
/** Every request, with its method, address and body. */
let requests: { method: string; url: string; body: unknown }[]
let timeRuns: number
let subscriptionPreview: SubscriptionPreview
let subscriptionResult: SubscriptionRunResult
/** When set, the preview of the subscription answers with a fault from then on. */
let subscriptionPreviewFails: boolean

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 1, 9, 0))
  requests = []
  timeRuns = 0
  subscriptionPreview = SUBSCRIPTION_PREVIEW
  subscriptionResult = SUBSCRIPTION_RESULT
  subscriptionPreviewFails = false
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    requests.push({ method, url, body })
    if (url.includes('/subscription-runs/preview')) {
      return subscriptionPreviewFails
        ? json({ detail: 'Die Vorschau ist nicht erreichbar.' }, 500)
        : json(subscriptionPreview)
    }
    if (url.includes('/delivery-note-billing/preview')) return json(DELIVERY_NOTE_PREVIEW)
    if (url.includes('/billing/worklist')) return json(TIME_PART.worklist)
    if (url.endsWith('/billing/batch/preview')) return json(TIME_PART.lines)
    if (method === 'POST' && url.endsWith('/subscription-runs')) return json(subscriptionResult)
    if (method === 'POST' && url.endsWith('/delivery-note-billing')) return json(DELIVERY_RESULT)
    if (method === 'POST' && url.endsWith('/billing/batch')) {
      timeRuns += 1
      return json(timeRuns === 1 ? TIME_RESULT : TIME_RETRIED)
    }
    if (url.endsWith('/invoice-finalise-run/preview')) return json(FINALISE_PREVIEW)
    if (url.endsWith('/invoice-finalise-run')) return json(FINALISE_RESULT)
    if (url.endsWith('/outbox/invoice-batch/preview')) return json(MAIL_PREVIEW)
    if (url.endsWith('/outbox/invoice-batch')) return json(MAIL_RESULT)
    return json({ detail: 'unbekannt' }, 404)
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function settle() {
  for (let round = 0; round < 6; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(
  permissions = ALL_RIGHTS,
  modules = ALL_MODULES,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/monatsrechnungen']}>
        <AuthContext.Provider value={session(permissions, modules)}>
          <QueryClientProvider client={client}>
            <Routes>
              <Route path="/monatsrechnungen" element={<MonthlyInvoicesPage />} />
            </Routes>
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

const text = () => document.body.textContent ?? ''
const rows = () => [...container.querySelectorAll('tbody tr')] as HTMLElement[]
const rowOf = (name: string) => {
  const found = rows().find((row) => row.textContent?.includes(name))
  if (found === undefined) throw new Error(`no row ${name}`)
  return found
}

function fieldLabelled(label: string): HTMLInputElement {
  const caption = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent?.trim() === label,
  )
  const field = document.getElementById(caption?.htmlFor ?? '')
  if (!(field instanceof HTMLInputElement)) throw new Error(`no field ${label}`)
  return field
}

function buttonNamed(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find(
    (entry) => entry.closest('[inert]') === null && entry.textContent?.trim() === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}

async function clickOn(element: HTMLElement) {
  await act(async () => {
    element.click()
  })
  await settle()
}

const writes = () => requests.filter((request) => request.method === 'POST' && !request.url.endsWith('/preview'))

/** Opens the run and confirms it. */
async function runTheMonth(count = 3) {
  await clickOn(buttonNamed(`Entwürfe schreiben (${count})`))
  const dialog = document.querySelector('[role="dialog"]')
  const confirm = [...(dialog?.querySelectorAll('button') ?? [])].find(
    (button) => button.textContent?.trim() === 'Entwürfe schreiben',
  )
  if (confirm === undefined) throw new Error('no confirm button')
  await clickOn(confirm)
}

const ISSUING_RIGHTS = [...ALL_RIGHTS, 'INVOICE_FINALISE_RUN', 'OUTBOX_SEND']
const ISSUING_MODULES = [...ALL_MODULES, 'OUTBOX']
// The one somebody can reach: a box that fades out is inert.
const dialogText = () =>
  [...document.querySelectorAll('[role="dialog"]')].find((entry) => entry.closest('[inert]') === null)
    ?.textContent ?? ''
const hasButton = (start: string) =>
  [...document.querySelectorAll('button')].some(
    (entry) =>
      entry.closest('[inert]') === null && (entry.textContent ?? '').trim().startsWith(start),
  )

describe('MonthlyInvoicesPage', () => {
  /**
   * After the run: the drafts of the customers with a complete month, by customer, with preview,
   * count, sum and warning; what the preview refused is not sent and stands under «Fehlgeschlagen».
   */
  it('monthlyInvoicesPageIssuesTheDraftsTest', async () => {
    await render(ISSUING_RIGHTS, ISSUING_MODULES)
    expect(hasButton('Entwürfe ausstellen')).toBe(false)
    await runTheMonth()

    expect(text()).toContain('1 Kunde wartet noch auf einen Teil')
    await clickOn(buttonNamed('Entwürfe ausstellen (2)'))

    expect(requests.at(-1)).toMatchObject({
      url: '/api/tenants/1/invoice-finalise-run/preview',
      body: { documentIds: [903, 902] },
    })
    expect(dialogText()).toContain('1 Rechnung, zusammen 270.25 CHF mit MWST.')
    expect(dialogText()).toContain('Ausgestellte Rechnungen sind unveränderlich.')
    expect(dialogText()).toContain('Wird nicht ausgestellt: Die Position 2 läuft')
    expect(writes().some((request) => request.url.endsWith('/invoice-finalise-run'))).toBe(false)

    await clickOn(buttonNamed('1 Rechnung ausstellen'))

    expect(writes().at(-1)).toMatchObject({
      url: '/api/tenants/1/invoice-finalise-run',
      body: { documentIds: [903] },
    })
    expect(dialogText()).toContain('1 Rechnung ausgestellt, 1 fehlgeschlagen.')
    expect(dialogText()).toContain('RE-2026-0042')
    expect(dialogText()).toContain('Die Position 2 läuft über einen Satzwechsel.')

    await clickOn(buttonNamed('Schliessen'))
    expect(text()).toContain('RE-2026-0042 öffnen')
    expect(hasButton('Entwürfe ausstellen (1)')).toBe(true)
    expect(hasButton('Versenden (1)')).toBe(true)
  })

  /** Issued, then sent: first who goes by mail, then what lies in the outbox. */
  it('monthlyInvoicesPageSendsWhatIsIssuedTest', async () => {
    await render(ISSUING_RIGHTS, ISSUING_MODULES)
    await runTheMonth()
    await clickOn(buttonNamed('Entwürfe ausstellen (2)'))
    await clickOn(buttonNamed('1 Rechnung ausstellen'))

    await clickOn(buttonNamed('Versenden …'))

    expect(dialogText()).toContain('keller@example.ch')
    expect(requests.at(-1)).toMatchObject({
      url: '/api/tenants/1/outbox/invoice-batch/preview',
      body: { documentIds: [903] },
    })
    await clickOn(buttonNamed('1 Rechnung per Mail senden'))
    expect(dialogText()).toContain('1 Rechnung eingereiht.')
    expect(writes().at(-1)?.url).toBe('/api/tenants/1/outbox/invoice-batch')

    await clickOn(buttonNamed('Schliessen'))
    expect(hasButton('Versenden (')).toBe(false)
  })

  /** Without the right of the run there is no button, with it but without the outbox no sending. */
  it('monthlyInvoicesPageIssuesOnlyWithTheRightTest', async () => {
    await render([...ALL_RIGHTS, 'INVOICE_FINALISE', 'OUTBOX_SEND'], ISSUING_MODULES)
    await runTheMonth()

    expect(hasButton('Entwürfe ausstellen')).toBe(false)
    expect(text()).not.toContain('wartet noch auf einen Teil')
  })

  it('monthlyInvoicesPageSendsOnlyWithTheOutboxTest', async () => {
    await render(ISSUING_RIGHTS, ALL_MODULES)
    await runTheMonth()
    await clickOn(buttonNamed('Entwürfe ausstellen (2)'))
    await clickOn(buttonNamed('1 Rechnung ausstellen'))

    expect(hasButton('Versenden')).toBe(false)
    await clickOn(buttonNamed('Schliessen'))
    expect(hasButton('Versenden')).toBe(false)
  })

  /** The screen left by a link and opened again: what is issued still waits to be sent. */
  it('monthlyInvoicesPageRemembersWhatIsNotSentTest', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await render(ISSUING_RIGHTS, ISSUING_MODULES, client)
    await runTheMonth()
    await clickOn(buttonNamed('Entwürfe ausstellen (2)'))
    await clickOn(buttonNamed('1 Rechnung ausstellen'))
    await clickOn(buttonNamed('Schliessen'))

    act(() => root.unmount())
    root = createRoot(container)
    await render(ISSUING_RIGHTS, ISSUING_MODULES, client)

    await clickOn(buttonNamed('Versenden (1)'))
    expect(requests.at(-1)).toMatchObject({ body: { documentIds: [903] } })
  })

  /** A part whose preview was not there when the run started: the box that issues says so. */
  it('monthlyInvoicesPageWarnsOfAPartThatDidNotRunTest', async () => {
    subscriptionPreviewFails = true
    await render(ISSUING_RIGHTS, ISSUING_MODULES)
    await runTheMonth()
    await clickOn(buttonNamed('Entwürfe ausstellen (2)'))

    expect(dialogText()).toContain(
      'Das Abo ist nicht dabei: seine Vorschau war beim Lauf nicht da.',
    )
  })

  /** A part this session may not run is not in the drafts either; a module that is off has none. */
  it('monthlyInvoicesPageWarnsOfAPartWithoutItsRightsTest', async () => {
    await render(
      ['INVOICE_READ', 'INVOICE_WRITE', 'INVOICE_FINALISE_RUN'],
      ['SUBSCRIPTION', 'OUTBOX'],
    )
    await runTheMonth(2)
    await clickOn(buttonNamed('Entwürfe ausstellen (2)'))

    expect(dialogText()).toContain(
      'Das Abo ist nicht dabei: dazu fehlen die Rechte SUBSCRIPTION_READ und SUBSCRIPTION_RUN.',
    )
    expect(dialogText()).not.toContain('Die Zeiten sind nicht dabei')
  })

  /** The part made up for, the customer is complete and his drafts come along. */
  it('monthlyInvoicesPageIssuesAfterTheRetryTest', async () => {
    await render(ISSUING_RIGHTS, ISSUING_MODULES)
    await runTheMonth()
    const retry = [...document.querySelectorAll('button')].find((entry) =>
      (entry.textContent ?? '').startsWith('Zeiten erneut abrechnen'),
    )
    if (retry === undefined) throw new Error('no retry button')
    await clickOn(retry)

    await clickOn(buttonNamed('Entwürfe ausstellen (4)'))

    expect(requests.at(-1)).toMatchObject({ body: { documentIds: [900, 901, 903, 902] } })
    expect(text()).not.toContain('wartet noch auf einen Teil')
  })

  /** The month before, its last day and today, and the three previews asked for that month. */
  it('monthlyInvoicesPageOpensWithItsDefaultsTest', async () => {
    await render()

    expect(fieldLabelled('Abrechnungsmonat').value).toBe('2026-11')
    expect(fieldLabelled('Stichtag').value).toBe('2026-11-30')
    expect(fieldLabelled('Rechnungsdatum').value).toBe('2026-12-01')
    expect(fieldLabelled('Lieferscheine ab').value).toBe('2025-12-01')
    expect(requests.map((request) => request.url)).toEqual(
      expect.arrayContaining([
        '/api/tenants/1/subscription-runs/preview?month=2026-11&collect=true',
        '/api/tenants/1/delivery-note-billing/preview?month=2026-11&until=2026-11-30&from=2025-12-01',
        '/api/tenants/1/time-tracking/billing/worklist?until=2026-11-30',
      ]),
    )
  })

  /** Three customers, one row each: contract, Lieferscheine and time side by side, with a sum. */
  it('monthlyInvoicesPageMergesThePreviewsTest', async () => {
    await render()

    expect(
      rows().map((row) => row.querySelector('td:nth-child(3) span.font-medium')?.textContent),
    ).toEqual(['Bäckerei Huber AG', 'Keller GmbH', 'Muster AG'])
    const huber = rowOf('Bäckerei Huber AG').textContent ?? ''
    expect(huber).toContain('1 Vertrag')
    expect(huber).toContain('150.00 CHF')
    expect(huber).toContain('1 Lieferschein')
    expect(huber).toContain('80.00 EUR')
    expect(huber).toContain('1:15 Std.')
    expect(huber).toContain('davon 0:30 im Vertrag')
    expect(huber).toContain('262.50 CHF')
    expect(huber).toContain('2 Rechnungen: CHF und EUR')
    const keller = rowOf('Keller GmbH').textContent ?? ''
    expect(keller).toContain('2 Lieferscheine')
    expect(keller).toContain('250.00 CHF')
    expect(rowOf('Muster AG').textContent).toContain('400.00 CHF')
  })

  /** Below `sm` only the customer stays, with the sums under the name; above, they have a column. */
  it('monthlyInvoicesPageStacksTheSumOnAPhoneTest', async () => {
    await render()
    const [customer, ...others] = [...rowOf('Bäckerei Huber AG').querySelectorAll('td')].slice(2)

    const sums = [...customer.querySelectorAll('span[class~="sm:hidden"]')]
    expect(sums.map((sum) => sum.textContent)).toEqual(['Netto 262.50 CHF', 'Netto 80.00 EUR'])
    expect(customer.className).not.toContain('hidden')
    expect(others.every((cell) => cell.className.includes('hidden sm:table-cell'))).toBe(true)
  })

  /** Opened, a row shows the included time of the contract and each Lieferschein. */
  it('monthlyInvoicesPageShowsTheDetailsTest', async () => {
    await render()

    const opener = rowOf('Bäckerei Huber AG').querySelector('button[aria-expanded]')
    if (!(opener instanceof HTMLButtonElement)) throw new Error('no opener')
    await clickOn(opener)

    expect(text()).toContain('0:30 von 0:30 Support im Vertrag V-00007 enthalten, 0:45 verrechnet')
    expect(text()).toContain('LS-00042 vom 07.11.2026')
    expect(text()).toContain('Projekt P-00012 Website')
  })

  /** A customer not ticked appears in no run; the parts run in order. */
  it('monthlyInvoicesPageLeavesOutACustomerNotTickedTest', async () => {
    await render()

    const tick = rowOf('Bäckerei Huber AG').querySelector('input[type="checkbox"]')
    if (!(tick instanceof HTMLInputElement)) throw new Error('no tick')
    await clickOn(tick)
    await clickOn(buttonNamed('Entwürfe schreiben (2)'))
    const dialog = document.querySelector('[role="dialog"]')
    const confirm = [...(dialog?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Entwürfe schreiben',
    )
    if (confirm === undefined) throw new Error('no confirm button')
    await clickOn(confirm)

    expect(writes().map((write) => write.url)).toEqual([
      '/api/tenants/1/subscription-runs',
      '/api/tenants/1/delivery-note-billing',
      '/api/tenants/1/time-tracking/billing/batch',
    ])
    expect(writes()[0].body).toEqual({
      month: '2026-11',
      collect: true,
      partnerIds: [MUSTER],
      invoiceDate: '2026-12-01',
    })
    expect(writes()[1].body).toEqual({
      month: '2026-11',
      until: '2026-11-30',
      from: '2025-12-01',
      partnerIds: [KELLER],
      deliveryNoteIds: [43, 44],
      invoiceDate: '2026-12-01',
    })
    expect(writes()[2].body).toEqual({
      until: '2026-11-30',
      collectMonth: '2026-11',
      targets: [{ partnerId: MUSTER, projectId: null }],
      invoiceDate: '2026-12-01',
    })
  })

  /** Only the subscription run: no time and no Lieferscheine, in the preview or in the run. */
  it('monthlyInvoicesPageWithTheSubscriptionRunOnlyTest', async () => {
    await render(['SUBSCRIPTION_READ', 'SUBSCRIPTION_RUN'])

    expect(requests.map((request) => request.url)).toEqual([
      '/api/tenants/1/subscription-runs/preview?month=2026-11&collect=true',
    ])
    expect(container.querySelector('thead')?.textContent).not.toContain('Zeiten')
    expect(container.querySelector('thead')?.textContent).not.toContain('Lieferscheine')
    expect(text()).toContain('Die Zeiten fehlen: dazu fehlen die Rechte TIME_BILL und INVOICE_WRITE.')
    expect(() => fieldLabelled('Lieferscheine ab')).toThrow()

    await clickOn(buttonNamed('Entwürfe schreiben (2)'))
    const dialog = document.querySelector('[role="dialog"]')
    const confirm = [...(dialog?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Entwürfe schreiben',
    )
    if (confirm === undefined) throw new Error('no confirm button')
    await clickOn(confirm)

    expect(writes().map((write) => write.url)).toEqual(['/api/tenants/1/subscription-runs'])
  })

  /** Only the time: no subscription asked, and the screen says why. */
  it('monthlyInvoicesPageWithTimeBillingOnlyTest', async () => {
    await render(['TIME_BILL', 'INVOICE_WRITE'])

    expect(requests.some((request) => request.url.includes('subscription-runs'))).toBe(false)
    expect(requests.some((request) => request.url.includes('delivery-note-billing'))).toBe(false)
    expect(container.querySelector('thead')?.textContent).not.toContain('Abo')
    expect(text()).toContain('Das Abo fehlt: dazu fehlen die Rechte SUBSCRIPTION_READ und SUBSCRIPTION_RUN.')
    expect(rows()).toHaveLength(2)
  })

  /** The module of the subscription run is off: its part is missing, and the sentence says so. */
  it('monthlyInvoicesPageWithTheSubscriptionModuleOffTest', async () => {
    await render(ALL_RIGHTS, ['TIMETRACKING'])

    expect(text()).toContain('Das Abo fehlt: Abo-Lauf ist für diesen Mandanten nicht eingeschaltet.')
    expect(requests.some((request) => request.url.includes('subscription-runs'))).toBe(false)
  })

  /** Without any part the screen says what is missing and asks nothing. */
  it('monthlyInvoicesPageWithoutAnyPartTest', async () => {
    await render(['INVOICE_READ'], [])

    expect(text()).toContain('Keine Monatsrechnungen')
    expect(text()).toContain('Die Lieferscheine fehlen: dazu fehlt das Recht INVOICE_WRITE.')
    expect(requests).toEqual([])
  })

  /**
   * The time of Huber breaks after his contract and Lieferschein are written: his row stands
   * under «Fehlgeschlagen», says what is in the draft, and runs only the time again.
   */
  it('monthlyInvoicesPageRunsAgainOnlyThePartThatFailedTest', async () => {
    await render()

    await runTheMonth()

    expect(text()).toContain('2 Kunden mit Entwurf, 0 übersprungen, 1 fehlgeschlagen.')
    const failed = [...document.querySelectorAll('section')].find((section) =>
      section.querySelector('h3')?.textContent?.startsWith('Fehlgeschlagen'),
    )
    expect(failed?.textContent).toContain('Bäckerei Huber AG')
    expect(failed?.textContent).toContain('Abo und Lieferscheine stehen schon im Entwurf.')
    expect(failed?.textContent).toContain(
      'Zeiten fehlgeschlagen: Projekt P-00012 Website: Das Abrechnen ist fehlgeschlagen; die Einträge bleiben offen.',
    )
    const draftLinks = [...document.querySelectorAll('a')]
      .map((link) => link.getAttribute('href'))
      .filter((href) => href?.startsWith('/rechnungen/'))
    expect(draftLinks).toEqual(expect.arrayContaining(['/rechnungen/900', '/rechnungen/901', '/rechnungen/903']))
    const before = writes().length

    const again = [...document.querySelectorAll('button')].find((button) =>
      button.textContent?.startsWith('Zeiten erneut abrechnen'),
    )
    if (again === undefined) throw new Error('no retry button')
    await clickOn(again)

    expect(writes().slice(before)).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/time-tracking/billing/batch',
        body: {
          until: '2026-11-30',
          collectMonth: '2026-11',
          targets: [{ partnerId: HUBER, projectId: WEBSITE }],
          invoiceDate: '2026-12-01',
        },
      },
    ])
    expect(text()).toContain('3 Kunden mit Entwurf, 0 übersprungen, 0 fehlgeschlagen.')
  })

  /** A Lieferschein taken off in the opened row goes neither into the sum nor into the run. */
  it('monthlyInvoicesPageTakesOffALieferscheinTest', async () => {
    await render()

    const opener = rowOf('Keller GmbH').querySelector('button[aria-expanded]')
    if (!(opener instanceof HTMLButtonElement)) throw new Error('no opener')
    await clickOn(opener)
    const caption = [...container.querySelectorAll('label')].find((label) =>
      label.textContent?.startsWith('LS-00044'),
    )
    const tick = document.getElementById(caption?.htmlFor ?? '')
    if (!(tick instanceof HTMLInputElement)) throw new Error('no tick of LS-00044')
    await clickOn(tick)

    expect(rowOf('Keller GmbH').textContent).toContain('200.00 CHF')
    await runTheMonth()
    const delivery = writes().find((write) => write.url.endsWith('/delivery-note-billing'))
    expect((delivery?.body as { deliveryNoteIds: number[] }).deliveryNoteIds).toEqual([42, 43])
  })

  /** Another month asks anew, with its last day as the cut-off; the invoice date stays. */
  it('monthlyInvoicesPageAsksForAnotherMonthTest', async () => {
    await render()

    await act(async () => {
      const field = fieldLabelled('Abrechnungsmonat')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, '2026-10')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await settle()

    expect(fieldLabelled('Stichtag').value).toBe('2026-10-31')
    expect(fieldLabelled('Rechnungsdatum').value).toBe('2026-12-01')
    expect(requests.map((request) => request.url)).toContain(
      '/api/tenants/1/time-tracking/billing/worklist?until=2026-10-31',
    )
  })

  /** Held back stays held back after the run: the next click must not bill it. */
  it('monthlyInvoicesPageKeepsTheDeselectionAfterARunTest', async () => {
    await render()
    const tick = rowOf('Keller GmbH').querySelector('input[type="checkbox"]')
    if (!(tick instanceof HTMLInputElement)) throw new Error('no tick')
    await clickOn(tick)

    await runTheMonth(2)

    expect(buttonNamed('Entwürfe schreiben (2)')).toBeDefined()
    const after = rowOf('Keller GmbH').querySelector('input[type="checkbox"]')
    expect(after instanceof HTMLInputElement && after.checked).toBe(false)
  })

  /**
   * The preview of the subscription fails on its refresh after a run: the part is out, the
   * answer from before notwithstanding, and the next run does not send it.
   */
  it('monthlyInvoicesPageLeavesOutAPartWhoseRefreshFailedTest', async () => {
    await render()
    subscriptionPreviewFails = true

    await runTheMonth()
    const before = writes().length
    expect(text()).toContain('Abo: Die Vorschau fehlt, dieser Teil läuft nicht mit.')
    expect(rowOf('Muster AG').textContent).not.toContain('1 Vertrag')
    await runTheMonth()

    expect(writes().slice(before).map((write) => write.url)).toEqual([
      '/api/tenants/1/delivery-note-billing',
      '/api/tenants/1/time-tracking/billing/batch',
    ])
  })

  /**
   * Huber's contract in euros waits for a rate: it is skipped with the remedy, the Lieferschein
   * in euros writes the draft, and «Abo erneut abrechnen» lets the contract follow.
   */
  it('monthlyInvoicesPageOffersTheSubscriptionAgainOnceTheRateIsThereTest', async () => {
    subscriptionPreview = {
      ...SUBSCRIPTION_PREVIEW,
      contracts: [contract({ currency: 'EUR' })],
      drafts: [
        subscriptionDraft({
          currency: 'EUR',
          needsExchangeRate: true,
          notices: ['Kein Sammelentwurf in EUR für diesen Monat, und ohne Kurs legt der Lauf keinen an.'],
        }),
      ],
    }
    subscriptionResult = {
      ...SUBSCRIPTION_RESULT,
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
          message: 'Kein Sammelentwurf in EUR für diesen Monat: die Periode bleibt fällig.',
        },
      ],
    }
    await render()
    expect(rowOf('Bäckerei Huber AG').textContent).toContain('Kurs fehlt')

    await runTheMonth()

    expect(text()).toContain('Abo übersprungen: V-00007 SLA Basic 01.11.2026 – 30.11.2026: Kurs fehlt.')
    expect(text()).toContain('Der Sammelentwurf in EUR ist jetzt da: das Abo lässt sich nachholen.')
    const before = writes().length
    const again = [...document.querySelectorAll('button')].find((button) =>
      button.textContent?.startsWith('Abo erneut abrechnen'),
    )
    if (again === undefined) throw new Error('no retry of the subscription')
    await clickOn(again)

    expect(writes().slice(before)).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/subscription-runs',
        body: { month: '2026-11', collect: true, partnerIds: [HUBER], invoiceDate: '2026-12-01' },
      },
    ])
  })

  /** An invoice date far from today is allowed, and the screen says so. */
  it('monthlyInvoicesPageWarnsOfAFarInvoiceDateTest', async () => {
    await render()
    expect(text()).not.toContain('liegt mehr als einen Monat')

    await act(async () => {
      const field = fieldLabelled('Rechnungsdatum')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, '2027-03-01')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await settle()

    expect(text()).toContain('Das Rechnungsdatum 01.03.2027 liegt mehr als einen Monat in der Zukunft.')
    expect(buttonNamed('Entwürfe schreiben (3)').disabled).toBe(false)
  })

  /**
   * The live region is there before anything is run and says only the sentence of the result;
   * the result keeps the month it ran for when another one is chosen.
   */
  it('monthlyInvoicesPageAnnouncesTheResultTest', async () => {
    await render()
    const region = container.querySelector('p.sr-only[aria-live="polite"]')
    expect(region?.textContent).toBe('')

    await runTheMonth()
    expect(region?.textContent).toBe('2 Kunden mit Entwurf, 0 übersprungen, 1 fehlgeschlagen.')
    await act(async () => {
      const field = fieldLabelled('Abrechnungsmonat')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, '2026-10')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await settle()

    expect(text()).toContain('Ergebnis November 2026')
  })
})
