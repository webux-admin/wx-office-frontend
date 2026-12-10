// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type {
  CollectedConsideration,
  ReceivablesByRate,
  VatAccountingBasis,
  VatRatePeriod,
} from '../lib/types'
import { VatPage } from './VatPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

/** A timeline with history, the running period and one announced change per category. */
const PERIODS: VatRatePeriod[] = [
  { id: 1, category: 'STANDARD', validFrom: '2018-01-01', validTo: '2023-12-31', rate: 7.7 },
  { id: 2, category: 'STANDARD', validFrom: '2024-01-01', validTo: '2089-12-31', rate: 8.1 },
  { id: 3, category: 'STANDARD', validFrom: '2090-01-01', rate: 8.5 },
  { id: 4, category: 'REDUCED', validFrom: '2024-01-01', rate: 2.6 },
]

/** What may read products and maintain the rates, and nothing else. */
const RATES_ONLY = ['PRODUCT_READ', 'VAT_RATE_WRITE']

/** A session holding exactly these permissions. */
function sessionWith(permissions: string[]): AuthState {
  return {
    user: {
      userId: 1,
      username: 'muster',
      activeTenantId: TENANT,
      superuser: false,
      tenants: [],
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

/** The issue's invoice, half paid in the third quarter: 1'081.00 at 8.1 % and 513.00 at 2.6 %. */
const COLLECTED: CollectedConsideration = {
  from: '2026-01-01',
  to: '2026-12-31',
  period: 'QUARTER',
  rows: [
    {
      periodStart: '2026-07-01',
      periodEnd: '2026-09-30',
      currencyCode: 'CHF',
      vatCategory: 'STANDARD',
      vatRate: 8.1,
      collectedGross: 540.5,
      collectedNet: 500,
      collectedVat: 40.5,
      keptGross: 0.5,
      keptNet: 0.46,
      keptVat: 0.04,
      releasedGross: 0,
      releasedNet: 0,
      releasedVat: 0,
      totalGross: 541,
      totalVat: 40.54,
    },
    {
      // The rest of an overpayment released in the fourth quarter: an increase at the rate of
      // the invoice it came from (backend ADR-0198).
      periodStart: '2026-10-01',
      periodEnd: '2026-12-31',
      currencyCode: 'CHF',
      vatCategory: 'STANDARD',
      vatRate: 8.1,
      collectedGross: 0,
      collectedNet: 0,
      collectedVat: 0,
      keptGross: 0,
      keptNet: 0,
      keptVat: 0,
      releasedGross: 50,
      releasedNet: 46.25,
      releasedVat: 3.75,
      totalGross: 50,
      totalVat: 3.75,
    },
  ],
}

/** The other half, still owed at the end of September. */
const RECEIVABLES: ReceivablesByRate = {
  on: '2026-09-30',
  rows: [
    {
      currencyCode: 'CHF',
      vatCategory: 'REDUCED',
      vatRate: 2.6,
      gross: 256.5,
      net: 250,
      vat: 6.5,
      invoices: 1,
    },
  ],
}

let container: HTMLDivElement
let root: Root
/** Every write the page sent: method and body per request. */
let written: { url: string; method: string; body: unknown }[]
/** Every read the page sent, in order. */
let requested: string[]
/** How the stubbed tenant settles its VAT. */
let basis: VatAccountingBasis

function stubFetch() {
  written = []
  requested = []
  basis = 'AGREED_CONSIDERATION'
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method === 'GET') requested.push(url)
    if (method !== 'GET') {
      written.push({
        url,
        method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      })
    }
    const body = url.includes('/vat-rates/periods')
      ? PERIODS
      : url.includes('/vat-rates')
        ? { STANDARD: 8.1, REDUCED: 2.6, ACCOMMODATION: 3.8 }
        : url.includes('/vat/collected')
          ? COLLECTED
          : url.includes('/vat/receivables')
            ? RECEIVABLES
            : url.endsWith(`/api/tenants/${TENANT}`)
              ? {
                  id: TENANT,
                  uid: 'CHE-116.281.710',
                  vat: {
                    vatLiable: true,
                    vatMethod: 'EFFECTIVE',
                    vatAccountingBasis: basis,
                    vatAccountingBasisFrom: '2026-01-01',
                  },
                }
              : {}
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
}

beforeEach(() => {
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

async function render(permissions: string[] = RATES_ONLY) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AuthContext.Provider value={sessionWith(permissions)}>
          <QueryClientProvider client={client}>
            <VatPage />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Settles until the condition holds: a full run keeps the event loop busy for longer. */
async function settleUntil(condition: () => boolean) {
  for (let attempt = 0; attempt < 50 && !condition(); attempt++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

/** Opens the register and waits until both reports are on screen. */
async function openCollected() {
  click(buttonByText('Vereinnahmte Entgelte'))
  await settleUntil(
    () =>
      container.textContent?.includes('540.50') === true &&
      container.textContent?.includes('256.50') === true,
  )
}

const buttons = () => [...container.querySelectorAll('button')]
const buttonByText = (text: string) =>
  buttons().find((button) => button.textContent?.includes(text))

function click(button: HTMLButtonElement | undefined) {
  expect(button).toBeDefined()
  act(() => {
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

function fill(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
  act(() => {
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function choose(select: HTMLSelectElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value)
  act(() => {
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

/** The input under a visible label. */
function inputLabelled(text: string): HTMLInputElement {
  const label = [...container.querySelectorAll('label')].find(
    (candidate) => candidate.textContent?.trim().startsWith(text),
  )
  expect(label).toBeDefined()
  return document.getElementById(label?.htmlFor ?? '') as HTMLInputElement
}

const HINT = 'Konto 2200 zeigt die Steuer auf den fakturierten Entgelten'

describe('VatPage', () => {
  it('vatPageListsTheRateTimelineTest', async () => {
    await render()

    expect(container.textContent).toContain('Satzänderungen')
    expect(container.textContent).toContain('01.01.2018')
    expect(container.textContent).toContain('31.12.2023')
    expect(container.textContent).toContain('7.7 %')
    expect(container.textContent).toContain('8.5 %')
  })

  it('vatPageOffersCorrectionOnlyForFutureChangesTest', async () => {
    await render()

    // Three STANDARD periods and one REDUCED are on screen, but only the announced 2090
    // change may still be corrected: everything else has started and is history.
    expect(buttons().filter((button) => button.textContent === 'Bearbeiten')).toHaveLength(1)
    expect(buttons().filter((button) => button.textContent === 'Zurücknehmen')).toHaveLength(1)
  })

  it('vatPageRecordsANewRateChangeTest', async () => {
    await render()

    click(buttonByText('Satzänderung') as HTMLButtonElement)
    const dialog = container.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog).not.toBeNull()

    const [validFrom, rate] = [...dialog.querySelectorAll('input')]
    fill(validFrom, '2090-01-01')
    fill(rate, '8.5')
    click(buttonByText('Speichern') as HTMLButtonElement)
    await settle()

    expect(written).toHaveLength(1)
    expect(written[0].method).toBe('POST')
    expect(written[0].url).toContain('/vat-rates/periods')
    expect(written[0].body).toEqual({ category: 'STANDARD', validFrom: '2090-01-01', rate: 8.5 })
  })

  it('vatPageTakesAnAnnouncedChangeBackTest', async () => {
    await render()

    click(buttonByText('Zurücknehmen') as HTMLButtonElement)
    await settle()

    expect(written).toHaveLength(1)
    expect(written[0].method).toBe('DELETE')
    expect(written[0].url).toContain('/vat-rates/periods/3')
  })

  it('vatPageShowsTheAccountingBasisTest', async () => {
    await render([...RATES_ONLY, 'TENANT_READ'])

    expect(container.textContent).toContain('Abrechnungsart')
    expect(container.textContent).toContain('Abrechnungsart gilt ab')
    expect(container.textContent).not.toContain(HINT)
  })

  it('vatPageWarnsUnderCollectedConsiderationTest', async () => {
    basis = 'COLLECTED_CONSIDERATION'

    await render([...RATES_ONLY, 'TENANT_READ'])

    expect(container.textContent).toContain(HINT)
    expect(container.textContent).toContain('Deklariert wird aus dem Register «Vereinnahmte Entgelte»')
  })

  it('vatPageWithoutInvoiceReadHasNoCollectedRegisterTest', async () => {
    await render()

    expect(container.querySelector('[role="tablist"]')).toBeNull()
    expect(requested.some((url) => url.includes('/vat/'))).toBe(false)
  })

  it('vatPageListsTheCollectedConsiderationTest', async () => {
    await render([...RATES_ONLY, 'INVOICE_READ'])

    await openCollected()

    const year = new Date().getFullYear()
    expect(requested).toContain(
      `/api/tenants/${TENANT}/vat/collected?from=${year}-01-01&to=${year}-12-31&period=QUARTER`,
    )
    expect(requested.some((url) => url.includes('/vat/receivables?on='))).toBe(true)
    expect(container.textContent).toContain('01.07.2026 – 30.09.2026')
    expect(container.textContent).toContain('540.50')
    expect(container.textContent).toContain('40.54')
    expect(container.textContent).toContain('256.50')
    expect(container.textContent).not.toContain('Satzänderungen')
  })

  it('vatPageListsAReleasedCreditTest', async () => {
    await render([...RATES_ONLY, 'INVOICE_READ'])

    await openCollected()

    expect(container.textContent).toContain('Aufgelöst')
    expect(container.textContent).toContain('01.10.2026 – 31.12.2026')
    expect(container.textContent).toContain('3.75')
  })

  it('vatPageAsksForAnotherPeriodTest', async () => {
    await render([...RATES_ONLY, 'INVOICE_READ'])
    await openCollected()

    choose(container.querySelector('select') as HTMLSelectElement, 'MONTH')
    await settleUntil(() => requested.some((url) => url.includes('period=MONTH')))

    expect(requested.at(-1)).toContain('period=MONTH')
  })

  it('vatPageRefusesARangeTurnedRoundTest', async () => {
    await render([...RATES_ONLY, 'INVOICE_READ'])
    await openCollected()
    const before = requested.length

    fill(inputLabelled('Von'), '2026-10-01')
    fill(inputLabelled('Bis'), '2026-09-30')
    await settleUntil(() => container.textContent?.includes('Der letzte Tag liegt vor dem ersten') === true)

    expect(container.textContent).toContain('Der letzte Tag liegt vor dem ersten')
    expect(requested.slice(before).some((url) => url.includes('to=2026-09-30'))).toBe(false)
  })
})
