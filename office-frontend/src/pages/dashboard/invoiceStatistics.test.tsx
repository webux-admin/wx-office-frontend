// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import type {
  CustomersInCurrency,
  InvoicedRevenue as RevenueAnswer,
  RevenueByCustomer,
  RevenueInCurrency,
} from '../../lib/types'
import { CustomerRanking } from './CustomerRanking'
import { InvoicedRevenue } from './InvoicedRevenue'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1
const SMALL = { width: 4, height: 2 }
const LARGE = { width: 6, height: 4 }

let container: HTMLDivElement
let root: Root
let client: QueryClient
let asked: string[]
/** What the server answers, undefined while it takes its time. */
let answer: ((url: URL) => { status: number; body: unknown }) | undefined

beforeEach(() => {
  asked = []
  answer = undefined
  vi.stubGlobal('fetch', (path: string) => {
    asked.push(path)
    if (answer === undefined) return new Promise(() => {})
    const { status, body } = answer(new URL(path, 'http://localhost'))
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function render(widget: ReactNode, permissions = ['INVOICE_READ', 'PARTNER_READ']) {
  const auth = { can: (permission: string) => permissions.includes(permission) } as AuthState
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AuthContext.Provider value={auth}>
          <QueryClientProvider client={client}>{widget}</QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  for (let round = 0; round < 3; round += 1) {
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
  }
}

/** The thousands separator depends on the ICU version of the runtime; here it is always `'`. */
function plain(text: string | null): string {
  return (text ?? '').replaceAll('’', "'")
}

/** What a sighted user reads: without the table and the hints for the screen reader. */
function visible(): string {
  const copy = container.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.sr-only').forEach((element) => element.remove())
  return plain(copy.textContent)
}

function text(): string {
  return container.textContent ?? ''
}

function choose(currencyCode: string) {
  const option = [...container.querySelectorAll('label')].find(
    (label) => label.textContent === currencyCode,
  )
  act(() => option?.querySelector('input')?.click())
}

const inCurrency = (currencyCode: string, more: Partial<RevenueInCurrency> = {}) => ({
  currencyCode,
  yearToDate: 1234567,
  previousYearToDate: 1097394,
  changePercent: 12.5,
  months: Array.from({ length: 12 }, (_, index) => ({
    month: `2026-${String(index + 1).padStart(2, '0')}`,
    net: 1000 * (index + 1),
    invoices: index + 1,
    previousYearNet: 900,
  })),
  ...more,
})

function answerRevenue(...currencies: RevenueInCurrency[]) {
  const body: RevenueAnswer = { asOf: '2026-12-20', previousYearAsOf: '2025-12-20', currencies }
  answer = () => ({ status: 200, body })
}

const revenueWidget = (size = LARGE) => <InvoicedRevenue tenantId={TENANT} size={size} />

describe('InvoicedRevenue', () => {
  it('invoicedRevenueSmallTest', async () => {
    answerRevenue(inCurrency('CHF'))
    await render(revenueWidget(SMALL))

    expect(asked).toEqual([`/api/tenants/${TENANT}/invoice-statistics/revenue`])
    expect(visible()).toContain("CHF1'234'567.00")
    expect(visible()).toContain('01.01. bis 20.12.2026')
    expect(visible()).toContain('+12.5 %')
    expect(visible()).toContain("Vorjahr bis 20.12.2025: 1'097'394.00")
    // Small it is the figure and no chart, not even for the screen reader.
    expect(container.querySelector('table')).toBeNull()
  })

  it('invoicedRevenueLargeTest', async () => {
    answerRevenue(inCurrency('CHF'))
    await render(revenueWidget())

    expect(visible()).toContain("CHF1'234'567.00")
    expect(visible()).toContain('Letzte zwölf Monate')
    const rows = [...container.querySelectorAll('tbody tr')].map((row) =>
      [...row.children].map((cell) => plain(cell.textContent)),
    )
    expect(rows).toHaveLength(12)
    expect(rows[0]).toEqual(['Januar 2026', "CHF 1'000.00", 'CHF 900.00', '1 Rechnung'])
    expect(rows[11]).toEqual([
      'Dezember 2026',
      "CHF 12'000.00",
      'CHF 900.00',
      '12 Rechnungen, Laufender Monat',
    ])
  })

  /** A fall is told by an arrow and a sign; red would call late invoices a failure. */
  it('invoicedRevenueBelowTheYearBeforeTest', async () => {
    answerRevenue(inCurrency('CHF', { yearToDate: -50, changePercent: -104.6 }))
    await render(revenueWidget(SMALL))

    expect(visible()).toContain('CHF-50.00')
    expect(visible()).toContain('-104.6 %')
    expect(container.innerHTML).not.toMatch(/text-(danger|success|warning)/)
  })

  it('invoicedRevenueWithoutAYearBeforeTest', async () => {
    answerRevenue(inCurrency('CHF', { previousYearToDate: 0, changePercent: undefined }))
    await render(revenueWidget(SMALL))

    expect(visible()).not.toContain('%')
    expect(visible()).toContain('Vorjahr bis 20.12.2025: 0.00')
  })

  /** Not the income of the books, and the widget says so itself. */
  it('invoicedRevenueSaysWhatItCountsTest', async () => {
    answerRevenue(inCurrency('CHF'))
    await render(revenueWidget(SMALL))

    const hint = container.querySelector('[aria-label="Was «Fakturierter Umsatz» zählt"]')
    expect(hint).not.toBeNull()
    expect(document.body.textContent).toContain('nicht der Ertrag der Erfolgsrechnung')
  })

  it('invoicedRevenueInTwoCurrenciesTest', async () => {
    answerRevenue(inCurrency('EUR', { yearToDate: 10 }), inCurrency('CHF', { yearToDate: 20 }))
    await render(revenueWidget())

    expect(visible()).toContain('EUR10.00')
    expect(visible()).not.toContain('30.00')

    choose('CHF')
    expect(visible()).toContain('CHF20.00')
    expect(visible()).not.toContain('10.00')
    expect(container.querySelector('tbody td')?.textContent).toMatch(/^CHF/)
  })

  it('invoicedRevenueInOneCurrencyHasNoSwitchTest', async () => {
    answerRevenue(inCurrency('CHF'))
    await render(revenueWidget())

    expect(container.querySelector('fieldset')).toBeNull()
  })

  it('invoicedRevenueBeforeTheFirstInvoiceTest', async () => {
    answerRevenue()
    await render(revenueWidget())

    expect(visible()).toContain('Noch keine Rechnung ausgestellt.')
    expect(container.querySelector('table')).toBeNull()
  })

  it('invoicedRevenueWhileItLoadsTest', async () => {
    await render(revenueWidget())

    expect(text()).toContain('«Fakturierter Umsatz» wird geladen')
    expect(container.querySelector('section')?.getAttribute('aria-busy')).toBe('true')
  })

  it('invoicedRevenueThatFailsTest', async () => {
    answer = () => ({ status: 500, body: {} })
    await render(revenueWidget())
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Die Zahlen liessen sich nicht laden.',
    )

    answerRevenue(inCurrency('CHF'))
    await act(async () => {
      ;[...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Erneut versuchen')
        ?.click()
    })
    await render(revenueWidget())
    expect(visible()).toContain("CHF1'234'567.00")
  })
})

const CUSTOMERS = Array.from({ length: 12 }, (_, index) => ({
  partnerId: 100 + index,
  name: `Kunde ${index + 1}`,
  net: 1200 - index * 100,
}))

/** Ranks like the server: as many as asked for, the rest in one sum. */
function answerCustomers(...more: CustomersInCurrency[]) {
  answer = (url) => {
    const top = Number(url.searchParams.get('top'))
    const body: RevenueByCustomer = {
      from: '2026-01-01',
      to: '2026-12-31',
      currencies: [
        {
          currencyCode: 'CHF',
          total: 7800,
          customers: CUSTOMERS.slice(0, top),
          otherCustomers: CUSTOMERS.length - top,
          otherNet: CUSTOMERS.slice(top).reduce((sum, { net }) => sum + net, 0),
        },
        ...more,
      ],
    }
    return { status: 200, body }
  }
}

const rankingWidget = (height = 4) => <CustomerRanking tenantId={TENANT} height={height} />

const rankedNames = () =>
  [...container.querySelectorAll('ol li')].map((row) => row.querySelector('[title]')?.textContent)

describe('CustomerRanking', () => {
  it('customerRankingTest', async () => {
    answerCustomers()
    await render(rankingWidget())

    expect(asked).toEqual([`/api/tenants/${TENANT}/invoice-statistics/revenue/customers?top=5`])
    expect(rankedNames()).toEqual(['Kunde 1', 'Kunde 2', 'Kunde 3', 'Kunde 4', 'Kunde 5'])
    expect(visible()).toContain('Letzte zwölf Monate, in CHF')
    expect(visible()).toContain("7 übrige Kunden2'800.00")
    expect(visible()).toContain("Total7'800.00")
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/kunden/100')
  })

  it('customerRankingBarsTest', async () => {
    answerCustomers()
    await render(rankingWidget())

    const widths = [...container.querySelectorAll<HTMLElement>('ol [style]')].map(
      ({ style }) => parseFloat(style.width),
    )
    expect(widths[0]).toBe(100)
    expect(widths[3]).toBe(75)
  })

  /** The amounts belong to the invoices, the customer to whoever may read the partners. */
  it('customerRankingWithoutTheRightToTheCustomersTest', async () => {
    answerCustomers()
    await render(rankingWidget(), ['INVOICE_READ'])

    expect(rankedNames()).toHaveLength(5)
    expect(container.querySelector('a')).toBeNull()
  })

  it('customerRankingMadeHigherAsksForMoreTest', async () => {
    answerCustomers()
    await render(rankingWidget(3))
    expect(rankedNames()).toHaveLength(3)

    // Until the answer is here the rows stay, without a sum that would belong to other rows.
    answer = undefined
    await render(rankingWidget(6))
    expect(asked).toHaveLength(2)
    expect(asked[1]).toContain('top=10')
    expect(rankedNames()).toHaveLength(3)
    expect(visible()).not.toContain('übrige')
    expect(visible()).toContain("Total7'800.00")
  })

  it('customerRankingWithOneCustomerLeftOutTest', async () => {
    answer = () => ({
      status: 200,
      body: {
        from: '2026-01-01',
        to: '2026-12-31',
        currencies: [
          {
            currencyCode: 'CHF',
            total: 90,
            customers: [{ partnerId: 1, name: 'Muster AG', net: 100 }],
            otherCustomers: 1,
            otherNet: -10,
          },
        ],
      },
    })
    await render(rankingWidget())

    expect(visible()).toContain('1 übriger Kunde-10.00')
  })

  /** Who got more back than they were invoiced stands in the list, without a bar. */
  it('customerRankingBelowZeroTest', async () => {
    answer = () => ({
      status: 200,
      body: {
        from: '2026-01-01',
        to: '2026-12-31',
        currencies: [
          {
            currencyCode: 'CHF',
            total: -50,
            customers: [{ partnerId: 1, name: 'Muster AG', net: -50 }],
            otherCustomers: 0,
            otherNet: 0,
          },
        ],
      },
    })
    await render(rankingWidget())

    expect(visible()).toContain('Muster AG-50.00')
    expect(visible()).not.toContain('übrige')
    expect(container.querySelector('ol [style]')).toBeNull()
  })

  it('customerRankingInTwoCurrenciesTest', async () => {
    answerCustomers({
      currencyCode: 'EUR',
      total: 5,
      customers: [{ partnerId: 1, name: 'Euro GmbH', net: 5 }],
      otherCustomers: 0,
      otherNet: 0,
    })
    await render(rankingWidget())

    choose('EUR')
    expect(rankedNames()).toEqual(['Euro GmbH'])
    expect(visible()).toContain('in EUR')
    expect(visible()).toContain('Total5.00')
  })

  it('customerRankingOfTwelveEmptyMonthsTest', async () => {
    answer = () => ({
      status: 200,
      body: {
        from: '2026-01-01',
        to: '2026-12-31',
        currencies: [
          { currencyCode: 'CHF', total: 0, customers: [], otherCustomers: 0, otherNet: 0 },
        ],
      },
    })
    await render(rankingWidget())

    expect(visible()).toContain('In diesen zwölf Monaten wurde nichts fakturiert.')
  })

  it('customerRankingBeforeTheFirstInvoiceTest', async () => {
    answer = () => ({ status: 200, body: { from: '2026-01-01', to: '2026-12-31', currencies: [] } })
    await render(rankingWidget())

    expect(visible()).toContain('Noch keine Rechnung ausgestellt.')
  })

  it('customerRankingThatFailsTest', async () => {
    answer = () => ({ status: 500, body: {} })
    await render(rankingWidget())

    expect(container.querySelector('[role="alert"]')).not.toBeNull()
  })
})
