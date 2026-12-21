// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ProductRanking,
  ProductRankingRow,
  RankingTotal,
  RevenueWithoutProductRow,
} from '../../lib/types'
import {
  DEFAULT_RANGE,
  FIRST_PAGE,
  RANGE,
  RANGE_ALONE,
  json,
  mountStatistics,
  settle,
  waitForTheSearch,
  type MountedStatistics,
} from './rankingTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const PRODUCTS = '/api/tenants/1/statistics/products'

const FRANCS: RankingTotal = {
  currencyCode: 'CHF',
  revenue: { value: 12500, comparison: 9000, change: 3500, changePercent: 38.9 },
}

const EUROS: RankingTotal = {
  currencyCode: 'EUR',
  revenue: { value: 800, comparison: 0, change: 800 },
}

const HOSTING: ProductRankingRow = {
  productId: 7,
  productNumber: 'P-0007',
  name: 'Hosting Business',
  revenue: { value: 7200, comparison: 6000, change: 1200, changePercent: 20 },
  share: 57.6,
  quantity: 120,
  unitCode: 'PIECE',
  unitName: 'Stk.',
  averagePrice: 60,
}

/** Sold in hours, with half an hour in the quantity; new this year. */
const CONSULTING: ProductRankingRow = {
  productId: 8,
  productNumber: 'P-0008',
  name: 'Beratung',
  revenue: { value: 2625, comparison: 0, change: 2625 },
  share: 21,
  quantity: 17.5,
  unitCode: 'HOUR',
  unitName: 'Std.',
  averagePrice: 150,
}

/** Sold in two units in the period: no quantity and no average price. */
const CABLE: ProductRankingRow = {
  productId: 9,
  productNumber: 'P-0009',
  name: 'Netzwerkkabel',
  revenue: { value: 875, comparison: 1000, change: -125, changePercent: -12.5 },
  share: 7,
}

const ROWS = [HOSTING, CONSULTING, CABLE]

const FREE: RevenueWithoutProductRow = {
  kind: 'FREE_POSITIONS',
  revenue: { value: 1500, comparison: 1800, change: -300, changePercent: -16.7 },
  share: 12,
}

const MODULE: RevenueWithoutProductRow = {
  kind: 'MODULE_POSITIONS',
  revenue: { value: 900, comparison: 400, change: 500, changePercent: 125 },
  share: 7.2,
}

const ADVANCE: RevenueWithoutProductRow = {
  kind: 'ADVANCE_DEDUCTIONS',
  revenue: { value: -500, comparison: 0, change: -500 },
  share: -4,
}

const DISCOUNT: RevenueWithoutProductRow = {
  kind: 'DISCOUNT_AND_ROUNDING',
  revenue: { value: -100, comparison: -200, change: 100, changePercent: 50 },
  share: -0.8,
}

const WITHOUT = [FREE, MODULE, ADVANCE, DISCOUNT]

/** One page of the ranking; the page count says whether there is a pager. */
function rankingOf(
  content: ProductRankingRow[],
  more: Partial<Omit<ProductRanking, 'products'>> & {
    page?: number
    totalElements?: number
    totalPages?: number
  } = {},
): ProductRanking {
  const { page, totalElements, totalPages, ...rest } = more
  return {
    range: RANGE,
    currencies: [FRANCS],
    currencyCode: 'CHF',
    products: {
      content,
      page: page ?? 0,
      size: 50,
      totalElements: totalElements ?? content.length,
      totalPages: totalPages ?? (content.length === 0 ? 0 : 1),
      sort: '',
    },
    withoutProduct: WITHOUT,
    ...rest,
  }
}

/** A figure as the server sends it without a comparison. */
function alone<Row extends { revenue: { value?: number } }>(row: Row): Row {
  return { ...row, revenue: { value: row.revenue.value } }
}

let screen: MountedStatistics
let requested: string[]
let answer: (url: string) => Promise<Response>

beforeEach(() => {
  requested = []
  answer = () => json(rankingOf(ROWS))
  vi.stubGlobal('fetch', (url: string) => {
    requested.push(url)
    if (url.startsWith(`${PRODUCTS}?`)) return answer(url)
    return json({ detail: 'unbekannt' }, 404)
  })
  screen = mountStatistics()
})

afterEach(() => {
  screen.unmount()
  // A tooltip a test opened hangs on the body, outside the container.
  document.body.querySelectorAll('[aria-hidden].fixed').forEach((bubble) => bubble.remove())
  vi.unstubAllGlobals()
})

const render = (
  address = '/statistik/produkte',
  permissions = ['REPORT_VIEW', 'INVOICE_READ', 'PRODUCT_READ'],
  modules = ['STATISTICS'],
) => screen.render(address, permissions, modules)

const requests = () => requested.filter((url) => url.startsWith(`${PRODUCTS}?`))
const rowCells = (index: number) => screen.cellsOf(screen.bodyRows()[index])
/** The cells of a closing row as they are read on screen: without the text a tooltip holds back. */
function summaryCells(key: string) {
  const row = (screen.summaryRow(key) as Element).cloneNode(true) as Element
  row.querySelectorAll('[hidden]').forEach((held) => held.remove())
  return screen.cellsOf(row)
}
/** The keys of the closing rows in the order they stand in. */
const summaryKeys = () =>
  [...screen.container.querySelectorAll('[data-summary-row]')].map((row) =>
    row.getAttribute('data-summary-row'),
  )

describe('ProductsRegister', () => {
  /** The plain address asks for the defaults, and the screen shows what came back. */
  it('productsRegisterTest', async () => {
    await render()

    expect(screen.container.querySelector('h1')?.textContent).toBe('Statistik')
    expect(requests()).toEqual([`${PRODUCTS}?${DEFAULT_RANGE}&${FIRST_PAGE}`])
    // Both periods as the server named them.
    expect(screen.text()).toContain(
      '01.10.2026 – 20.12.2026, verglichen mit 01.10.2025 – 20.12.2025',
    )
    expect(screen.headers()).toEqual([
      'Produkt',
      'Nummer',
      'Menge',
      'Ø Preis CHF',
      'Umsatz CHF',
      'Anteil',
      'Vergleich CHF',
      'Abweichung',
    ])
    expect(screen.bodyRows()).toHaveLength(3)
    expect(rowCells(0)).toEqual([
      'Hosting Business',
      'P-0007',
      '120 Stk.',
      '60.00',
      '7’200.00',
      '57.6 %',
      '6’000.00',
      'Mehr als im Vergleich: +1’200.00(+20.0 %)',
    ])
  })

  /** Quantity with its unit and the average price; a new product has no percentage. */
  it('productsRegisterShowsQuantityAndAveragePriceTest', async () => {
    await render()

    expect(rowCells(1)).toEqual([
      'Beratung',
      'P-0008',
      '17.5 Std.',
      '150.00',
      '2’625.00',
      '21.0 %',
      '0.00',
      'Mehr als im Vergleich: +2’625.00',
    ])
  })

  /** A product sold in two units has no quantity and no average price — a hyphen, not a sum. */
  it('productsRegisterWithAProductInTwoUnitsTest', async () => {
    await render()

    expect(rowCells(2)).toEqual([
      'Netzwerkkabel',
      'P-0009',
      '-',
      '-',
      '875.00',
      '7.0 %',
      '1’000.00',
      'Weniger als im Vergleich: -125.00(-12.5 %)',
    ])
    expect(screen.bodyRows()[2].querySelector('[title]')?.getAttribute('title')).toBe(
      'Mehrere Einheiten im Zeitraum',
    )
  })

  /** The bar is as long as the share: none at 0 %, the whole track at 100 %. */
  it('productsRegisterDrawsTheShareAsABarTest', async () => {
    answer = () =>
      json(
        rankingOf(
          [
            { ...HOSTING, share: 100 },
            { ...CONSULTING, share: 21 },
            { ...CABLE, revenue: { value: 0, comparison: 1000, change: -1000 }, share: 0 },
          ],
          { withoutProduct: [] },
        ),
      )
    await render()

    const rows = screen.bodyRows()
    expect(screen.barOf(rows[0])?.style.width).toBe('100%')
    expect(screen.barOf(rows[1])?.style.width).toBe('21%')
    expect(screen.barOf(rows[2])).toBeNull()
    expect(rowCells(0)[5]).toBe('100.0 %')
    expect(rowCells(2)[5]).toBe('0.0 %')
    expect(rows[2].querySelector('[data-share-track]')?.getAttribute('aria-hidden')).toBe('true')
  })

  /** More credited than invoiced: the minus is in quantity, revenue and share, and no bar. */
  it('productsRegisterShowsANegativeRowTest', async () => {
    answer = () =>
      json(
        rankingOf([
          HOSTING,
          {
            ...CONSULTING,
            revenue: { value: -300, comparison: 450, change: -750, changePercent: -166.7 },
            share: -2.4,
            quantity: -2,
            averagePrice: 150,
          },
        ]),
      )
    await render()

    expect(rowCells(1).slice(2)).toEqual([
      '-2 Std.',
      '150.00',
      '-300.00',
      '-2.4 %',
      '450.00',
      'Weniger als im Vergleich: -750.00(-166.7 %)',
    ])
    expect(screen.barOf(screen.bodyRows()[1])).toBeNull()
  })

  /** What belongs to no product stands under the list, each by its name, and then the total. */
  it('productsRegisterShowsTheRowsWithoutProductTest', async () => {
    await render()

    expect(screen.tables()).toHaveLength(2)
    expect(screen.text()).toContain('Ohne Produkt')
    expect(summaryKeys()).toEqual([
      'FREE_POSITIONS',
      'MODULE_POSITIONS',
      'ADVANCE_DEDUCTIONS',
      'DISCOUNT_AND_ROUNDING',
      'TOTAL',
    ])
    expect(summaryCells('FREE_POSITIONS')).toEqual([
      'Freie Positionen',
      '1’500.00',
      '12.0 %',
      '1’800.00',
      'Weniger als im Vergleich: -300.00(-16.7 %)',
    ])
    expect(summaryCells('MODULE_POSITIONS').slice(0, 3)).toEqual([
      'Abo- und Zeitpositionen',
      '900.00',
      '7.2 %',
    ])
    expect(summaryCells('ADVANCE_DEDUCTIONS').slice(0, 3)).toEqual([
      'Verrechnete Akontorechnungen',
      '-500.00',
      '-4.0 %',
    ])
    expect(summaryCells('DISCOUNT_AND_ROUNDING')).toEqual([
      'Belegrabatt und Rundung',
      '-100.00',
      '-0.8 %',
      '-200.00',
      'Mehr als im Vergleich: +100.00(+50.0 %)',
    ])
    // Each shows its share of the total like a product; a negative one draws no bar.
    expect(screen.barOf(screen.summaryRow('FREE_POSITIONS') as Element)?.style.width).toBe('12%')
    expect(screen.barOf(screen.summaryRow('DISCOUNT_AND_ROUNDING') as Element)).toBeNull()
    expect(screen.barOf(screen.summaryRow('TOTAL') as Element)).toBeNull()
  })

  /** The total closes the list and is the figure the server sent — the one of the overview. */
  it('productsRegisterShowsTheTotalUnderTheListTest', async () => {
    await render()

    expect(summaryCells('TOTAL')).toEqual([
      'Total: alle Produkte und was kein Produkt hat',
      '12’500.00',
      '',
      '9’000.00',
      'Mehr als im Vergleich: +3’500.00(+38.9 %)',
    ])
    expect(screen.text()).toContain('Das Total ist der Umsatz des Registers «Übersicht»')
  })

  /** A row without a product leads nowhere: no link, and no row to click or to tab to. */
  it('productsRegisterRowsWithoutProductAreNoLinksTest', async () => {
    await render()

    for (const key of summaryKeys()) {
      const row = screen.summaryRow(key as string) as HTMLElement
      expect(row.querySelector('a')).toBeNull()
      expect(row.getAttribute('role')).toBeNull()
      expect(row.getAttribute('tabindex')).toBeNull()
      expect(row.className).not.toContain('cursor-pointer')
    }

    await screen.click(screen.summaryRow('FREE_POSITIONS') as HTMLElement)

    expect(screen.address()).toBe('/statistik/produkte')
  })

  /** A tooltip says what «Belegrabatt und Rundung» is — to a screen reader too. */
  it('productsRegisterExplainsDiscountAndRoundingTest', async () => {
    await render()

    const row = screen.summaryRow('DISCOUNT_AND_ROUNDING') as HTMLElement
    const help = row.querySelector('button') as HTMLButtonElement
    expect(help.getAttribute('aria-label')).toBe('Was «Belegrabatt und Rundung» enthält')
    const described = document.getElementById(help.getAttribute('aria-describedby') ?? '')
    expect(described?.textContent).toContain('Rabatt auf dem ganzen Beleg')
    expect(described?.textContent).toContain('auf kein Produkt verteilt')

    // A click shows the bubble: the only way to it on a touch screen.
    await act(async () => {
      help.click()
    })
    await settle()

    expect(document.body.textContent).toContain('auf kein Produkt verteilt')
    // The click explained and led nowhere.
    expect(screen.address()).toBe('/statistik/produkte')
  })

  /** Every row without a product says what it holds. */
  it('productsRegisterExplainsEveryRowWithoutProductTest', async () => {
    await render()

    const labels = ['FREE_POSITIONS', 'MODULE_POSITIONS', 'ADVANCE_DEDUCTIONS'].map((key) =>
      (screen.summaryRow(key) as HTMLElement).querySelector('button')?.getAttribute('aria-label'),
    )
    expect(labels).toEqual([
      'Was «Freie Positionen» enthält',
      'Was «Abo- und Zeitpositionen» enthält',
      'Was «Verrechnete Akontorechnungen» enthält',
    ])
    // The total needs none.
    expect((screen.summaryRow('TOTAL') as HTMLElement).querySelector('button')).toBeNull()
  })

  /** Only products in the period: no heading «Ohne Produkt», just the total. */
  it('productsRegisterWithoutRowsWithoutProductTest', async () => {
    answer = () => json(rankingOf(ROWS, { withoutProduct: [] }))
    await render()

    expect(summaryKeys()).toEqual(['TOTAL'])
    expect(summaryCells('TOTAL')[0]).toBe('Total aller Produkte')
    expect(screen.text()).not.toContain('Ohne Produkt')
  })

  /** Revenue without any product: the rows without product stand, and a sentence says why. */
  it('productsRegisterWithRevenueWithoutAnyProductTest', async () => {
    answer = () => json(rankingOf([], { withoutProduct: [MODULE] }))
    await render()

    expect(screen.text()).toContain('Kein Umsatz mit Produkten')
    expect(screen.tables()).toHaveLength(1)
    expect(summaryKeys()).toEqual(['MODULE_POSITIONS', 'TOTAL'])
    expect(summaryCells('TOTAL')[1]).toBe('12’500.00')
  })

  /** Without a comparison there is no column for one, in the list and under it. */
  it('productsRegisterWithoutAComparisonTest', async () => {
    answer = () =>
      json(
        rankingOf([alone(HOSTING)], {
          range: RANGE_ALONE,
          currencies: [{ currencyCode: 'CHF', revenue: { value: 12500 } }],
          withoutProduct: [alone(DISCOUNT)],
        }),
      )
    await render('/statistik/produkte?vergleich=kein')

    expect(requests()).toEqual([`${PRODUCTS}?period=THIS_FISCAL_YEAR&compare=NONE&${FIRST_PAGE}`])
    expect(screen.headers()).toEqual([
      'Produkt',
      'Nummer',
      'Menge',
      'Ø Preis CHF',
      'Umsatz CHF',
      'Anteil',
    ])
    expect(summaryCells('DISCOUNT_AND_ROUNDING')).toEqual([
      'Belegrabatt und Rundung',
      '-100.00',
      '-0.8 %',
    ])
    expect(summaryCells('TOTAL')).toEqual([
      'Total: alle Produkte und was kein Produkt hat',
      '12’500.00',
      '',
    ])
    expect(screen.text()).not.toContain('im Vergleich')
  })

  /** A product leads to its mask — by the name and by the row —, and the mask knows from where. */
  it('productsRegisterOpensTheProductTest', async () => {
    await render('/statistik/produkte?zeitraum=letzter-monat')

    const link = screen.bodyRows()[0].querySelector('a')
    expect(link?.textContent).toBe('Hosting Business')
    expect(link?.getAttribute('href')).toBe('/produkte/7')

    await screen.click(screen.bodyRows()[1].children[4] as HTMLElement)

    expect(screen.address()).toBe('/produkte/8')
    expect(screen.origin()).toBe('Statistik: /statistik/produkte?zeitraum=letzter-monat')
  })

  /** Without the right to read products a row is a row: no link, and a click leads nowhere. */
  it('productsRegisterWithoutProductReadTest', async () => {
    await render('/statistik/produkte', ['REPORT_VIEW', 'INVOICE_READ'])

    expect(rowCells(0)[0]).toBe('Hosting Business')
    expect(screen.bodyRows()[0].querySelector('a')).toBeNull()

    await screen.click(screen.bodyRows()[0].children[4] as HTMLElement)

    expect(screen.address()).toBe('/statistik/produkte')
  })

  /** A term is asked of the server once it stands still, and goes into the address. */
  it('productsRegisterSearchesTest', async () => {
    answer = (url) =>
      json(
        url.includes('search=Hosting')
          ? rankingOf([HOSTING], { search: 'Hosting' })
          : rankingOf(ROWS),
      )
    await render('/statistik/produkte?seite=3&sortierung=menge-ab')

    await screen.set('Produkte suchen', 'Hosting')
    expect(requests()).toHaveLength(1)
    await waitForTheSearch()

    expect(screen.address()).toBe('/statistik/produkte?suche=Hosting&sortierung=menge-ab')
    expect(requests().at(-1)).toBe(
      `${PRODUCTS}?${DEFAULT_RANGE}&search=Hosting&page=0&size=50&sort=quantity%2Cdesc`,
    )
    expect(screen.bodyRows()).toHaveLength(1)
    // What has no product and the total stay as they are: the search narrows the products only.
    expect(summaryKeys()).toHaveLength(5)
    expect(summaryCells('TOTAL')[1]).toBe('12’500.00')
  })

  /** A term no product matches: said in words, and the closing rows still stand. */
  it('productsRegisterWithASearchWithoutAHitTest', async () => {
    answer = () => json(rankingOf([], { search: 'Xylophon' }))
    await render('/statistik/produkte?suche=Xylophon')

    expect(screen.fieldOf('Produkte suchen').value).toBe('Xylophon')
    expect(screen.text()).toContain('Kein Produkt gefunden')
    expect(screen.text()).toContain(
      'Kein Produkt des Zeitraums trägt «Xylophon» in der Bezeichnung oder in der Produktnummer.',
    )
    expect(summaryKeys()).toHaveLength(5)
  })

  /** The order is asked of the server, stands in the address and starts on the first page. */
  it('productsRegisterSortsTheListTest', async () => {
    await render('/statistik/produkte?seite=3')

    await screen.click(screen.button('Menge'))

    expect(screen.address()).toBe('/statistik/produkte?sortierung=menge-auf')
    expect(requests().at(-1)).toBe(
      `${PRODUCTS}?${DEFAULT_RANGE}&page=0&size=50&sort=quantity%2Casc`,
    )

    await screen.click(screen.button('Menge'))

    expect(screen.address()).toBe('/statistik/produkte?sortierung=menge-ab')

    await screen.click(screen.button('Nummer'))

    expect(screen.address()).toBe('/statistik/produkte?sortierung=nummer-auf')
    expect(requests().at(-1)).toContain('sort=productNumber%2Casc')

    await screen.click(screen.button('Produkt'))

    expect(requests().at(-1)).toContain('sort=name%2Casc')

    await screen.click(screen.button('Abweichung'))

    expect(screen.address()).toBe('/statistik/produkte?sortierung=abweichung-auf')
    expect(requests().at(-1)).toContain('sort=change%2Casc')
  })

  /** The order in force shows at its column; without a choice the largest revenue is first. */
  it('productsRegisterShowsTheOrderInForceTest', async () => {
    await render()

    expect(screen.sorted()).toEqual(['Umsatz CHF: descending'])
    // Average price, share and compared figure are no sort keys of the endpoint.
    expect(screen.container.querySelectorAll('th[aria-sort]')).toHaveLength(5)
  })

  /** The pages are the server's; the rows without product are the same on every page. */
  it('productsRegisterTurnsThePageTest', async () => {
    answer = (url) =>
      json(
        url.includes('page=1&')
          ? rankingOf([CABLE], { page: 1, totalElements: 51, totalPages: 2 })
          : rankingOf(ROWS, { page: 0, totalElements: 51, totalPages: 2 }),
      )
    await render()

    expect(screen.text()).toContain('Seite 1 von 2')

    await screen.click(screen.button('Nächste Seite'))

    expect(screen.address()).toBe('/statistik/produkte?seite=2')
    expect(requests().at(-1)).toBe(
      `${PRODUCTS}?${DEFAULT_RANGE}&page=1&size=50&sort=revenue%2Cdesc`,
    )
    expect(screen.bodyRows()).toHaveLength(1)
    expect(summaryKeys()).toHaveLength(5)
    expect(summaryCells('TOTAL')[1]).toBe('12’500.00')
  })

  /** Term, page, order and currency are read from the address: a link passes the question on. */
  it('productsRegisterReadsTheAddressTest', async () => {
    answer = () => json(rankingOf(ROWS, { currencies: [FRANCS, EUROS], currencyCode: 'EUR' }))
    await render(
      '/statistik/produkte?zeitraum=letzter-monat&vergleich=vorperiode&waehrung=EUR&suche=Host&sortierung=nummer-ab&seite=2',
    )

    expect(requests()).toEqual([
      `${PRODUCTS}?period=LAST_MONTH&compare=PREVIOUS_PERIOD&currency=EUR&search=Host&page=1&size=50&sort=productNumber%2Cdesc`,
    ])
    expect(screen.fieldOf('Produkte suchen').value).toBe('Host')
    expect(screen.headers().slice(3, 5)).toEqual(['Ø Preis EUR', 'Umsatz EUR'])
    expect(screen.sorted()).toEqual(['Nummer: descending'])
  })

  /** A sort key of the customers is not one of the products: the default, and no refusal. */
  it('productsRegisterWithASortKeyOfAnotherRegisterTest', async () => {
    await render('/statistik/produkte?sortierung=rechnungen-ab')

    expect(requests()).toEqual([`${PRODUCTS}?${DEFAULT_RANGE}&${FIRST_PAGE}`])
  })

  /** A new period keeps the term and the order, and starts on the first page. */
  it('productsRegisterChoosesAPeriodTest', async () => {
    await render('/statistik/produkte?suche=Host&sortierung=name-auf&seite=4')

    await screen.set('Vergleichen mit', 'NONE')

    expect(screen.address()).toBe(
      '/statistik/produkte?vergleich=kein&suche=Host&sortierung=name-auf',
    )
    expect(requests().at(-1)).toBe(
      `${PRODUCTS}?period=THIS_FISCAL_YEAR&compare=NONE&search=Host&page=0&size=50&sort=name%2Casc`,
    )
  })

  /** Two bookkeeping currencies are never ranked together: a switch names the other one. */
  it('productsRegisterSwitchesTheCurrencyTest', async () => {
    answer = (url) =>
      json(
        url.includes('currency=EUR')
          ? rankingOf([CONSULTING], {
              currencies: [FRANCS, EUROS],
              currencyCode: 'EUR',
              withoutProduct: [],
            })
          : rankingOf(ROWS, { currencies: [FRANCS, EUROS] }),
      )
    await render('/statistik/produkte?seite=2')

    expect(screen.radios().map((radio) => radio.parentElement?.textContent)).toEqual(['CHF', 'EUR'])

    await screen.click(screen.radios()[1])

    expect(screen.address()).toBe('/statistik/produkte?waehrung=EUR')
    expect(requests().at(-1)).toBe(`${PRODUCTS}?${DEFAULT_RANGE}&currency=EUR&${FIRST_PAGE}`)
    expect(screen.headers()[4]).toBe('Umsatz EUR')
    expect(summaryCells('TOTAL')[1]).toBe('800.00')
  })

  /** The strip of registers marks «Produkte» and carries the period on. */
  it('productsRegisterShowsTheRegisterStripTest', async () => {
    await render('/statistik/produkte?zeitraum=letzter-monat&sortierung=menge-ab')

    const strip = screen.container.querySelector('nav[aria-label="Statistik"]')
    const links = [...(strip?.querySelectorAll('a') ?? [])]
    expect(links[3].textContent).toBe('Produkte')
    expect(links[3].getAttribute('aria-current')).toBe('page')
    expect(links[2].getAttribute('href')).toBe('/statistik/kunden?zeitraum=letzter-monat')
  })

  /** While the first answer is on its way the screen says so. */
  it('productsRegisterWhileLoadingTest', async () => {
    answer = () => new Promise<Response>(() => {})
    await render()

    expect(screen.text()).toContain('Produkte werden geladen')
    expect(screen.tables()).toEqual([])
  })

  /** A tenant that never issued an invoice: said in words, no empty table. */
  it('productsRegisterOfATenantThatNeverInvoicedTest', async () => {
    answer = () =>
      json({
        range: RANGE,
        currencies: [],
        products: { content: [], page: 0, size: 50, totalElements: 0, totalPages: 0, sort: '' },
        withoutProduct: [],
      })
    await render()

    expect(screen.text()).toContain('Noch keine Rechnung ausgestellt')
    expect(screen.tables()).toEqual([])
  })

  /** A period nothing was invoiced in: a sentence, and the total of 0.00. */
  it('productsRegisterOfAnEmptyPeriodTest', async () => {
    answer = () =>
      json(
        rankingOf([], {
          currencies: [{ currencyCode: 'CHF', revenue: { value: 0, comparison: 0, change: 0 } }],
          withoutProduct: [],
        }),
      )
    await render()

    expect(screen.text()).toContain('Im Zeitraum wurde nichts fakturiert')
    expect(summaryKeys()).toEqual(['TOTAL'])
    expect(summaryCells('TOTAL').slice(0, 2)).toEqual(['Total aller Produkte', '0.00'])
  })

  /** A failure of the server is shown as one, not as an empty ranking. */
  it('productsRegisterWithAFailureTest', async () => {
    answer = () => json({ title: 'Interner Fehler', detail: 'Die Abfrage ist gescheitert.' }, 500)
    await render()

    expect(screen.text()).toContain('Die Abfrage ist gescheitert.')
    expect(screen.tables()).toEqual([])
    expect(screen.text()).not.toContain('Kein Produkt gefunden')
  })

  /** A refusal no field of the period can show stands in the server's words, not as an empty list. */
  it('productsRegisterWithARefusalTest', async () => {
    answer = () =>
      json(
        {
          title: 'Ungültige Eingabe',
          detail: 'Nach «preis» lässt sich die Rangliste nicht sortieren.',
          errors: [
            { field: 'sort', message: 'Nach «preis» lässt sich die Rangliste nicht sortieren.' },
          ],
        },
        400,
      )
    await render()

    expect(screen.text()).toContain('Nach «preis» lässt sich die Rangliste nicht sortieren.')
    expect(screen.tables()).toEqual([])
    expect(screen.text()).not.toContain('Kein Produkt gefunden')
  })

  /**
   * A currency from a link the tenant has nothing in: the server lists it empty, and the switch
   * stands even with one currency — the way back to the one that has revenue.
   */
  it('productsRegisterWithACurrencyWithoutRevenueTest', async () => {
    answer = (url) =>
      json(
        url.includes('currency=USD')
          ? rankingOf([], { currencyCode: 'USD', withoutProduct: [] })
          : rankingOf(ROWS),
      )
    await render('/statistik/produkte?waehrung=USD')

    expect(requests()).toEqual([`${PRODUCTS}?${DEFAULT_RANGE}&currency=USD&${FIRST_PAGE}`])
    expect(screen.text()).toContain('Im Zeitraum wurde in USD nichts fakturiert')
    expect(summaryKeys()).toEqual([])
    expect(screen.radios().map((radio) => radio.parentElement?.textContent)).toEqual(['CHF'])
    expect(screen.radios()[0].checked).toBe(false)

    await screen.click(screen.radios()[0])

    expect(screen.address()).toBe('/statistik/produkte?waehrung=CHF')
    expect(screen.bodyRows()).toHaveLength(3)
  })

  /** A day still missing asks nothing. */
  it('productsRegisterWithAnIncompletePeriodTest', async () => {
    await render('/statistik/produkte?zeitraum=frei&bis=2026-03-10')

    expect(requests()).toEqual([])
    expect(screen.text()).toContain('Zeitraum unvollständig')
  })

  /** Without the module or the right to read invoices nothing is asked. */
  it('productsRegisterWithoutAccessTest', async () => {
    await render('/statistik/produkte', ['REPORT_VIEW', 'INVOICE_READ', 'PRODUCT_READ'], [])

    expect(requests()).toEqual([])
    expect(screen.tables()).toEqual([])
  })

  it('productsRegisterWithoutInvoiceReadTest', async () => {
    await render('/statistik/produkte', ['REPORT_VIEW', 'PRODUCT_READ'])

    expect(requests()).toEqual([])
    expect(screen.tables()).toEqual([])
  })
})
