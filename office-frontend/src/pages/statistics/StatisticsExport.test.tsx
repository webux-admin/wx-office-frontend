// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ComparedFigure,
  CustomerRanking,
  InvoiceList,
  InvoiceSummary,
  InvoiceSummaryInCurrency,
  ProductRanking,
  RankingTotal,
  SalesInCurrency,
  SalesOverview,
} from '../../lib/types'
import { RANGE, json, mountStatistics, settle, type MountedStatistics } from './rankingTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const downloadFile = vi.hoisted(() => vi.fn<(file: { fileName: string; blob: Blob }) => void>())
vi.mock('../../lib/files', () => ({ downloadFile, showFile: vi.fn() }))

const BASE = '/api/tenants/1/statistics'
const EXPORT = 'Als CSV exportieren'

/** Everything the screen asks for, and the third right that takes it along as a file. */
const MAY_EXPORT = ['REPORT_VIEW', 'INVOICE_READ', 'PARTNER_READ', 'PRODUCT_READ', 'DATA_EXPORT']
const MAY_ONLY_LOOK = ['REPORT_VIEW', 'INVOICE_READ', 'PARTNER_READ', 'PRODUCT_READ']

const compared = (value: number, comparison: number): ComparedFigure => ({
  value,
  comparison,
  change: Math.round((value - comparison) * 100) / 100,
})

const SALES_IN_FRANCS: SalesInCurrency = {
  currencyCode: 'CHF',
  revenue: compared(1350, 900),
  invoices: compared(4, 2),
  averagePerInvoice: compared(412.5, 450),
  creditNotes: compared(1, 0),
  creditNoteAmount: compared(300, 0),
  vat: compared(109.35, 72.9),
  gross: compared(1459.35, 972.9),
  trend: [
    {
      section: { from: '2026-10-01', to: '2026-10-31', running: false, revenue: 1350, invoices: 4 },
      comparison: { from: '2025-10-01', to: '2025-10-31', running: false, revenue: 900, invoices: 2 },
    },
  ],
}

const OVERVIEW: SalesOverview = { range: RANGE, groupBy: 'MONTH', currencies: [SALES_IN_FRANCS] }

function summaryIn(currencyCode: string): InvoiceSummaryInCurrency {
  return {
    currencyCode,
    invoices: compared(2, 1),
    gross: compared(2702.5, 1081),
    states: {
      paid: { invoices: compared(1, 1), gross: compared(1351.25, 1081) },
      partlyPaid: { invoices: compared(0, 0), gross: compared(0, 0) },
      open: { invoices: compared(1, 0), gross: compared(1351.25, 0) },
    },
    settled: compared(1351.25, 1081),
    settledByMoney: compared(1351.25, 1081),
    credited: compared(0, 0),
    writtenOff: compared(0, 0),
    open: compared(1351.25, 0),
    owingInvoices: compared(1, 0),
    overdue: compared(0, 0),
    overdueInvoices: compared(0, 0),
    overpaid: compared(0, 0),
    overpaidInvoices: compared(0, 0),
    paymentDays: {
      invoices: compared(1, 1),
      average: compared(12, 20),
      median: compared(12, 20),
      onTime: compared(1, 1),
      onTimePercent: compared(100, 100),
    },
  }
}

const SUMMARY: InvoiceSummary = {
  range: RANGE,
  currencies: [summaryIn('CHF'), summaryIn('EUR')],
}

const INVOICES: InvoiceList = {
  range: RANGE,
  state: 'ALL',
  currencyCode: 'CHF',
  invoices: {
    content: [
      {
        documentId: 71,
        documentNumber: 'RE-2026-0071',
        documentDate: '2026-12-01',
        partnerId: 42,
        partnerNumber: 'K-00042',
        partnerName: 'Druckerei Meier AG',
        dueDate: '2026-12-31',
        currencyCode: 'CHF',
        totalGross: 1351.25,
        settled: 0,
        open: 1351.25,
        state: 'OPEN',
        overdue: false,
      },
    ],
    page: 0,
    size: 50,
    totalElements: 1,
    totalPages: 1,
    sort: 'documentDate,desc',
  },
}

const FRANCS: RankingTotal = { currencyCode: 'CHF', revenue: compared(12500, 9000) }
const EUROS: RankingTotal = { currencyCode: 'EUR', revenue: compared(800, 0) }

/** The ranking in the currency the request named, as the server answers it. */
function customersIn(currencyCode: string): CustomerRanking {
  return {
    range: RANGE,
    currencies: [FRANCS, EUROS],
    currencyCode,
    customers: {
      content: [
        {
          partnerId: 42,
          partnerNumber: 'K-00042',
          name: 'Druckerei Meier AG',
          revenue: compared(9012.5, 6000),
          invoices: 7,
          share: 72.1,
        },
      ],
      page: 0,
      size: 50,
      totalElements: 1,
      totalPages: 1,
      sort: '',
    },
  }
}

const PRODUCTS: ProductRanking = {
  range: RANGE,
  currencies: [FRANCS],
  currencyCode: 'CHF',
  products: {
    content: [
      {
        productId: 7,
        productNumber: 'P-0007',
        name: 'Hosting Business',
        revenue: compared(7200, 6000),
        share: 57.6,
        quantity: 120,
        unitCode: 'PIECE',
        unitName: 'Stk.',
        averagePrice: 60,
      },
    ],
    page: 0,
    size: 50,
    totalElements: 1,
    totalPages: 1,
    sort: '',
  },
  withoutProduct: [],
}

/** A file as the backend hands it out: the bytes and the name it proposes. */
function csv(fileName: string): Promise<Response> {
  return Promise.resolve(
    new Response('\uFEFFVon;Bis\r\n', {
      status: 200,
      headers: {
        'Content-Type': 'text/csv;charset=UTF-8',
        'Content-Disposition': `attachment; filename="${fileName}"`,
      },
    }),
  )
}

/** The sentence of the backend for a file that would hold more than it takes. */
const TOO_LARGE =
  'Der Export umfasst 61’204 Zeilen, eine Datei nimmt höchstens 50’000. Bitte den Zeitraum einschränken.'

let screen: MountedStatistics
let requested: string[]
let exported: (url: string) => Promise<Response>

beforeEach(() => {
  requested = []
  downloadFile.mockClear()
  exported = (url) => csv(`statistik-${url.slice(BASE.length + 1, url.indexOf('.csv'))}.csv`)
  vi.stubGlobal('fetch', (url: string) => {
    requested.push(url)
    const path = url.split('?')[0]
    if (path.endsWith('.csv')) return exported(url)
    if (path === `${BASE}/sales`) return json(OVERVIEW)
    if (path === `${BASE}/invoices/summary`) return json(SUMMARY)
    if (path === `${BASE}/invoices`) return json(INVOICES)
    if (path === `${BASE}/customers`) {
      return json(customersIn(new URLSearchParams(url.split('?')[1]).get('currency') ?? 'CHF'))
    }
    if (path === `${BASE}/products`) return json(PRODUCTS)
    return json({ detail: 'unbekannt' }, 404)
  })
  screen = mountStatistics()
})

afterEach(() => {
  screen.unmount()
  vi.unstubAllGlobals()
})

/** The files asked for, in the order they were asked. */
const files = () => requested.filter((url) => url.split('?')[0].endsWith('.csv'))
/** What the screen says was downloaded; the spinner of a busy button is a status of its own. */
const status = () => screen.container.querySelector('p[role="status"]')?.textContent ?? ''
const alert = () => screen.container.querySelector('[role="alert"]')?.textContent ?? ''

describe('StatisticsExport', () => {
  /** The overview: the file takes the period, the comparison and the grouping on screen. */
  it('statisticsExportOfTheOverviewTest', async () => {
    await screen.render('/statistik?zeitraum=letzter-monat&vergleich=vorperiode&einteilung=woche', MAY_EXPORT)

    await screen.click(screen.button(EXPORT))

    expect(files()).toEqual([
      `${BASE}/sales.csv?period=LAST_MONTH&compare=PREVIOUS_PERIOD&groupBy=WEEK`,
    ])
    expect(downloadFile).toHaveBeenCalledTimes(1)
    expect(downloadFile.mock.calls[0][0].fileName).toBe('statistik-sales.csv')
    expect(status()).toContain('Heruntergeladen: statistik-sales.csv')
  })

  /** Where the address names nothing, the file asks for the defaults and lets the server group. */
  it('statisticsExportOfTheOverviewWithTheDefaultsTest', async () => {
    await screen.render('/statistik', MAY_EXPORT)

    await screen.click(screen.button(EXPORT))

    expect(files()).toEqual([`${BASE}/sales.csv?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR`])
  })

  /** «Rechnungen»: the state, the currency and the order of the list, and no page. */
  it('statisticsExportOfTheInvoicesTest', async () => {
    await screen.render(
      '/statistik/rechnungen?zeitraum=letzter-monat&vergleich=vorperiode&waehrung=EUR&zustand=offen&sortierung=betrag-ab&seite=2',
      MAY_EXPORT,
    )

    await screen.click(screen.button(EXPORT))

    expect(files()).toEqual([
      `${BASE}/invoices.csv?period=LAST_MONTH&compare=PREVIOUS_PERIOD&state=OPEN&currency=EUR&sort=totalGross%2Cdesc`,
    ])
    expect(downloadFile.mock.calls[0][0].fileName).toBe('statistik-invoices.csv')
  })

  /** «Rechnungen» narrowed to one customer: the file is narrowed like the list. */
  it('statisticsExportOfTheInvoicesOfOneCustomerTest', async () => {
    await screen.render('/statistik/rechnungen?kunde=42', MAY_EXPORT)

    await screen.click(screen.button(EXPORT))

    expect(files()).toEqual([
      `${BASE}/invoices.csv?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR&state=ALL&partnerId=42&currency=CHF&sort=documentDate%2Cdesc`,
    ])
  })

  /** «Kunden»: the term and the order of the ranking, in the currency the screen lists. */
  it('statisticsExportOfTheCustomersTest', async () => {
    await screen.render(
      '/statistik/kunden?zeitraum=letzter-monat&vergleich=vorperiode&waehrung=EUR&suche=AG&sortierung=name-ab&seite=2',
      MAY_EXPORT,
    )

    await screen.click(screen.button(EXPORT))

    expect(files()).toEqual([
      `${BASE}/customers.csv?period=LAST_MONTH&compare=PREVIOUS_PERIOD&currency=EUR&search=AG&sort=name%2Cdesc`,
    ])
    expect(downloadFile.mock.calls[0][0].fileName).toBe('statistik-customers.csv')
  })

  /** «Produkte» without a term: no search in the address of the file. */
  it('statisticsExportOfTheProductsTest', async () => {
    await screen.render('/statistik/produkte', MAY_EXPORT)

    await screen.click(screen.button(EXPORT))

    expect(files()).toEqual([
      `${BASE}/products.csv?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR&currency=CHF&sort=revenue%2Cdesc`,
    ])
    expect(downloadFile.mock.calls[0][0].fileName).toBe('statistik-products.csv')
  })

  /** Without `DATA_EXPORT` the figures stand and the button is missing, in every register. */
  it('statisticsExportWithoutTheRightTest', async () => {
    for (const address of [
      '/statistik',
      '/statistik/rechnungen',
      '/statistik/kunden',
      '/statistik/produkte',
    ]) {
      await screen.render(address, MAY_ONLY_LOOK)

      expect(screen.container.querySelector('h1')?.textContent).toBe('Statistik')
      expect(screen.tables().length).toBeGreaterThan(0)
      expect(() => screen.button(EXPORT)).toThrow()
    }
    expect(files()).toEqual([])
  })

  /** While the file is on its way the button is busy and takes no second click. */
  it('statisticsExportWhileLoadingTest', async () => {
    let arrive: (response: Response) => void = () => {}
    exported = () =>
      new Promise<Response>((resolve) => {
        arrive = resolve
      })
    await screen.render('/statistik/kunden', MAY_EXPORT)

    // Held before the click: a busy button carries the wording of its spinner beside its own.
    const button = screen.button(EXPORT)
    await screen.click(button)

    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.disabled).toBe(true)
    expect(status()).toBe('')

    await act(async () => {
      arrive(await csv('statistik-kunden-2026-10-01-2026-12-20.csv'))
    })
    await settle()

    expect(screen.button(EXPORT).disabled).toBe(false)
    expect(status()).toContain('Heruntergeladen: statistik-kunden-2026-10-01-2026-12-20.csv')
    expect(files()).toHaveLength(1)
  })

  /** More than a file takes: the backend's sentence, and nothing saved. */
  it('statisticsExportWithTooManyRowsTest', async () => {
    exported = () => json({ detail: TOO_LARGE, rows: 61204, maximum: 50000 }, 422)
    await screen.render('/statistik/rechnungen', MAY_EXPORT)

    await screen.click(screen.button(EXPORT))

    expect(alert()).toContain(TOO_LARGE)
    expect(downloadFile).not.toHaveBeenCalled()
    expect(status()).toBe('')
  })

  /** An answer belongs to its question: a shorter period takes the sentence about the longer one away. */
  it('statisticsExportForgetsTheAnswerOfAnotherQuestionTest', async () => {
    exported = () => json({ detail: TOO_LARGE, rows: 61204, maximum: 50000 }, 422)
    await screen.render('/statistik/kunden', MAY_EXPORT)
    await screen.click(screen.button(EXPORT))
    expect(alert()).toContain(TOO_LARGE)

    await screen.set('Zeitraum', 'LAST_MONTH')

    expect(alert()).toBe('')

    // The shorter period is a file again, and its name stands only as long as its question.
    exported = () => csv('statistik-kunden-2026-11-01-2026-11-30.csv')
    await screen.click(screen.button(EXPORT))
    expect(status()).toContain('Heruntergeladen: statistik-kunden-2026-11-01-2026-11-30.csv')
    expect(files().at(-1)).toBe(
      `${BASE}/customers.csv?period=LAST_MONTH&compare=PREVIOUS_YEAR&currency=CHF&sort=revenue%2Cdesc`,
    )

    await screen.click(screen.button('Kunde'))

    expect(status()).toBe('')
  })

  /** A module switched off between the screen and the click: the refusal is shown, not swallowed. */
  it('statisticsExportWithTheModuleSwitchedOffTest', async () => {
    exported = () => json({ detail: 'Das Modul «Statistik» ist für diesen Mandanten abgeschaltet.' }, 409)
    await screen.render('/statistik/produkte', MAY_EXPORT)

    await screen.click(screen.button(EXPORT))

    expect(alert()).toContain('Das Modul «Statistik» ist für diesen Mandanten abgeschaltet.')
    expect(downloadFile).not.toHaveBeenCalled()
  })
})
