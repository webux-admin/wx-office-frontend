// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomerRanking, CustomerRankingRow, RankingTotal } from '../../lib/types'
import {
  DEFAULT_RANGE,
  FIRST_PAGE,
  RANGE,
  RANGE_ALONE,
  json,
  mountStatistics,
  waitForTheSearch,
  type MountedStatistics,
} from './rankingTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CUSTOMERS = '/api/tenants/1/statistics/customers'
const SUMMARY = '/api/tenants/1/statistics/invoices/summary'

const FRANCS: RankingTotal = {
  currencyCode: 'CHF',
  revenue: { value: 12500, comparison: 9000, change: 3500, changePercent: 38.9 },
}

const EUROS: RankingTotal = {
  currencyCode: 'EUR',
  revenue: { value: 800, comparison: 0, change: 800 },
}

const MEIER: CustomerRankingRow = {
  partnerId: 42,
  partnerNumber: 'K-00042',
  name: 'Druckerei Meier AG',
  revenue: { value: 9012.5, comparison: 6000, change: 3012.5, changePercent: 50.2 },
  invoices: 7,
  share: 72.1,
}

/** New this year: a change in francs and no percentage. */
const HUBER: CustomerRankingRow = {
  partnerId: 43,
  partnerNumber: 'K-00043',
  name: 'Huber Treuhand AG',
  revenue: { value: 3487.5, comparison: 0, change: 3487.5 },
  invoices: 1,
  share: 27.9,
}

/** Had revenue a year ago and none now: the customer who fell away. */
const ZELLER: CustomerRankingRow = {
  partnerId: 44,
  name: 'Zeller Bau AG',
  revenue: { value: 0, comparison: 3000, change: -3000, changePercent: -100 },
  invoices: 0,
  share: 0,
}

const ROWS = [MEIER, HUBER, ZELLER]

/** One page of the ranking; the page count says whether there is a pager. */
function rankingOf(
  content: CustomerRankingRow[],
  more: Partial<Omit<CustomerRanking, 'customers'>> & {
    page?: number
    totalElements?: number
    totalPages?: number
  } = {},
): CustomerRanking {
  const { page, totalElements, totalPages, ...rest } = more
  return {
    range: RANGE,
    currencies: [FRANCS],
    currencyCode: 'CHF',
    customers: {
      content,
      page: page ?? 0,
      size: 50,
      totalElements: totalElements ?? content.length,
      totalPages: totalPages ?? (content.length === 0 ? 0 : 1),
      sort: '',
    },
    ...rest,
  }
}

/** A row as the server sends it without a comparison. */
function alone(row: CustomerRankingRow): CustomerRankingRow {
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
    if (url.startsWith(`${CUSTOMERS}?`)) return answer(url)
    // The register «Rechnungen», where a row leads: enough of an answer to stand on.
    if (url.startsWith(`${SUMMARY}?`)) return json({ range: RANGE, currencies: [] })
    return json({ detail: 'unbekannt' }, 404)
  })
  screen = mountStatistics()
})

afterEach(() => {
  screen.unmount()
  vi.unstubAllGlobals()
})

const render = (
  address = '/statistik/kunden',
  permissions = ['REPORT_VIEW', 'INVOICE_READ', 'PARTNER_READ'],
  modules = ['STATISTICS'],
) => screen.render(address, permissions, modules)

const requests = () => requested.filter((url) => url.startsWith(`${CUSTOMERS}?`))
const rowCells = (index: number) => screen.cellsOf(screen.bodyRows()[index])
const totalCells = () => screen.cellsOf(screen.summaryRow('TOTAL') as Element)

describe('CustomersRegister', () => {
  /** The plain address asks for the defaults, and the screen shows what came back. */
  it('customersRegisterTest', async () => {
    await render()

    expect(screen.container.querySelector('h1')?.textContent).toBe('Statistik')
    expect(requests()).toEqual([`${CUSTOMERS}?${DEFAULT_RANGE}&${FIRST_PAGE}`])
    // Both periods as the server named them.
    expect(screen.text()).toContain(
      '01.10.2026 – 20.12.2026, verglichen mit 01.10.2025 – 20.12.2025',
    )
    expect(screen.headers()).toEqual([
      'Kunde',
      'Umsatz CHF',
      'Anteil',
      'Vergleich CHF',
      'Abweichung',
      'Rechnungen',
    ])
    expect(screen.bodyRows()).toHaveLength(3)
    expect(rowCells(0)).toEqual([
      'Druckerei Meier AG K-00042',
      '9’012.50',
      '72.1 %',
      '6’000.00',
      'Mehr als im Vergleich: +3’012.50(+50.2 %)',
      '7',
    ])
  })

  /** A new customer has a deviation in francs and no percentage; one who fell away stands at 0.00. */
  it('customersRegisterShowsNewAndLostCustomersTest', async () => {
    await render()

    expect(rowCells(1)).toEqual([
      'Huber Treuhand AG K-00043',
      '3’487.50',
      '27.9 %',
      '0.00',
      'Mehr als im Vergleich: +3’487.50',
      '1',
    ])
    expect(rowCells(2)).toEqual([
      'Zeller Bau AG ',
      '0.00',
      '0.0 %',
      '3’000.00',
      'Weniger als im Vergleich: -3’000.00(-100.0 %)',
      '0',
    ])
    // The direction is an arrow and a word, never a colour alone.
    const lost = screen.bodyRows()[2]
    expect(lost.querySelector('svg')).not.toBeNull()
    expect(lost.querySelector('.sr-only')?.textContent).toBe('Weniger als im Vergleich: ')
  })

  /** The bar is as long as the share: none at 0 %, the whole track at 100 %. */
  it('customersRegisterDrawsTheShareAsABarTest', async () => {
    answer = () =>
      json(
        rankingOf([
          { ...MEIER, share: 100 },
          { ...HUBER, share: 72.1 },
          { ...ZELLER, share: 0 },
        ]),
      )
    await render()

    const rows = screen.bodyRows()
    expect(screen.barOf(rows[0])?.style.width).toBe('100%')
    expect(screen.barOf(rows[1])?.style.width).toBe('72.1%')
    expect(screen.barOf(rows[2])).toBeNull()
    expect(rowCells(0)[2]).toBe('100.0 %')
    expect(rowCells(2)[2]).toBe('0.0 %')
    // The track stays, so the numbers line up; it is decoration and hidden from a screen reader.
    expect(rows[2].querySelector('[data-share-track]')?.getAttribute('aria-hidden')).toBe('true')
  })

  /** A customer who got more back than they were invoiced: the minus is in the numbers, no bar. */
  it('customersRegisterShowsANegativeRowTest', async () => {
    answer = () =>
      json(
        rankingOf([
          { ...MEIER, share: 104.2 },
          {
            ...HUBER,
            revenue: { value: -525, comparison: 200, change: -725, changePercent: -362.5 },
            share: -4.2,
          },
        ]),
      )
    await render()

    expect(rowCells(1).slice(1, 5)).toEqual([
      '-525.00',
      '-4.2 %',
      '200.00',
      'Weniger als im Vergleich: -725.00(-362.5 %)',
    ])
    expect(screen.barOf(screen.bodyRows()[1])).toBeNull()
    // More than the whole fills the track and no more.
    expect(screen.barOf(screen.bodyRows()[0])?.style.width).toBe('100%')
    expect(rowCells(0)[2]).toBe('104.2 %')
  })

  /** Where the total is not above 0.00 the server sends no share: a hyphen, no bar, no 0 %. */
  it('customersRegisterWithoutAShareTest', async () => {
    answer = () =>
      json(
        rankingOf([{ ...MEIER, share: undefined }], {
          currencies: [
            { currencyCode: 'CHF', revenue: { value: -100, comparison: 0, change: -100 } },
          ],
        }),
      )
    await render()

    expect(rowCells(0)[2]).toBe('-')
    expect(screen.barOf(screen.bodyRows()[0])).toBeNull()
  })

  /** The total stands under the list and is the figure the server sent — the one of the overview. */
  it('customersRegisterShowsTheTotalUnderTheListTest', async () => {
    await render()

    expect(screen.tables()).toHaveLength(2)
    expect(totalCells()).toEqual([
      'Total aller Kunden',
      '12’500.00',
      '',
      '9’000.00',
      'Mehr als im Vergleich: +3’500.00(+38.9 %)',
    ])
    // Nothing is added up here: the three rows on screen come to 12'500.00 only by the server.
    expect(screen.text()).toContain('Das Total ist der Umsatz des Registers «Übersicht»')
  })

  /** Without a comparison there is no column for one, and no deviation. */
  it('customersRegisterWithoutAComparisonTest', async () => {
    answer = () =>
      json(
        rankingOf([alone(MEIER), alone(HUBER)], {
          range: RANGE_ALONE,
          currencies: [{ currencyCode: 'CHF', revenue: { value: 12500 } }],
        }),
      )
    await render('/statistik/kunden?vergleich=kein')

    expect(requests()).toEqual([`${CUSTOMERS}?period=THIS_FISCAL_YEAR&compare=NONE&${FIRST_PAGE}`])
    expect(screen.headers()).toEqual(['Kunde', 'Umsatz CHF', 'Anteil', 'Rechnungen'])
    expect(rowCells(0)).toEqual(['Druckerei Meier AG K-00042', '9’012.50', '72.1 %', '7'])
    expect(totalCells()).toEqual(['Total aller Kunden', '12’500.00', ''])
    expect(screen.text()).not.toContain('im Vergleich')
  })

  /** The name leads to the customer, and the mask knows where it was opened from. */
  it('customersRegisterLinksTheNameToTheCustomerTest', async () => {
    await render('/statistik/kunden?zeitraum=letzter-monat')

    const link = [...screen.bodyRows()[0].querySelectorAll('a')].find(
      (entry) => entry.textContent === 'Druckerei Meier AG',
    )
    expect(link?.getAttribute('href')).toBe('/kunden/42')

    await screen.click(link as HTMLElement)

    expect(screen.address()).toBe('/kunden/42')
    expect(screen.origin()).toBe('Statistik: /statistik/kunden?zeitraum=letzter-monat')
  })

  /** Without the right to read partners the name is a name and no link. */
  it('customersRegisterWithoutPartnerReadTest', async () => {
    await render('/statistik/kunden', ['REPORT_VIEW', 'INVOICE_READ'])

    expect(rowCells(0)[0]).toBe('Druckerei Meier AG K-00042')
    expect(
      [...screen.bodyRows()[0].querySelectorAll('a')].map((entry) => entry.getAttribute('href')),
    ).toEqual(['/statistik/rechnungen?kunde=42&waehrung=CHF'])
  })

  /** A click on the row opens the register «Rechnungen» with that customer and the same period. */
  it('customersRegisterOpensTheInvoicesOfACustomerTest', async () => {
    await render('/statistik/kunden?zeitraum=letzter-monat&vergleich=vorperiode&suche=AG&seite=2')

    await screen.click(screen.bodyRows()[1].children[1] as HTMLElement)

    expect(screen.address()).toBe(
      '/statistik/rechnungen?zeitraum=letzter-monat&vergleich=vorperiode&kunde=43&waehrung=CHF',
    )
    expect(requested.at(-1)).toBe(
      `${SUMMARY}?period=LAST_MONTH&compare=PREVIOUS_PERIOD&partnerId=43`,
    )
    // The register «Rechnungen» says whose invoices it shows.
    expect(screen.text()).toContain('Nur Rechnungen an')
  })

  /** The same way for the keyboard: the number of invoices is a link that says where it leads. */
  it('customersRegisterLinksTheInvoicesOfACustomerTest', async () => {
    await render('/statistik/kunden?zeitraum=letzter-monat')

    const link = screen.bodyRows()[0].querySelector<HTMLAnchorElement>('td:last-child a')
    expect(link?.getAttribute('href')).toBe(
      '/statistik/rechnungen?zeitraum=letzter-monat&kunde=42&waehrung=CHF',
    )
    expect(link?.getAttribute('aria-label')).toBe(
      '7 Rechnungen an Druckerei Meier AG im Zeitraum ansehen',
    )

    await screen.click(link as HTMLElement)

    expect(screen.address()).toBe(
      '/statistik/rechnungen?zeitraum=letzter-monat&kunde=42&waehrung=CHF',
    )
  })

  /** A term is asked of the server once it stands still, and goes into the address. */
  it('customersRegisterSearchesTest', async () => {
    answer = (url) =>
      json(url.includes('search=Meier') ? rankingOf([MEIER], { search: 'Meier' }) : rankingOf(ROWS))
    await render('/statistik/kunden?seite=3&sortierung=name-auf')

    await screen.set('Kunden suchen', ' Meier ')
    // Not yet: every keystroke would otherwise be a request.
    expect(requests()).toHaveLength(1)
    await waitForTheSearch()

    expect(screen.address()).toBe('/statistik/kunden?suche=Meier&sortierung=name-auf')
    expect(requests().at(-1)).toBe(
      `${CUSTOMERS}?${DEFAULT_RANGE}&search=Meier&page=0&size=50&sort=name%2Casc`,
    )
    expect(screen.bodyRows()).toHaveLength(1)
    // The total stays that of all customers, and says so.
    expect(totalCells().slice(0, 2)).toEqual([
      'Total aller Kunden, auch der nicht gefundenen',
      '12’500.00',
    ])
  })

  /** A term nobody matches: said in words, with the term, and the total still stands. */
  it('customersRegisterWithASearchWithoutAHitTest', async () => {
    answer = () => json(rankingOf([], { search: 'Xylophon' }))
    await render('/statistik/kunden?suche=Xylophon')

    expect(screen.fieldOf('Kunden suchen').value).toBe('Xylophon')
    expect(requests()).toEqual([`${CUSTOMERS}?${DEFAULT_RANGE}&search=Xylophon&${FIRST_PAGE}`])
    expect(screen.text()).toContain('Kein Kunde gefunden')
    expect(screen.text()).toContain(
      'Kein Kunde des Zeitraums trägt «Xylophon» im Namen oder in der Kundennummer.',
    )
    expect(screen.tables()).toHaveLength(1)
    expect(totalCells()[1]).toBe('12’500.00')
  })

  /** Emptying the field takes the term out of the address and asks for all again. */
  it('customersRegisterClearsTheSearchTest', async () => {
    await render('/statistik/kunden?suche=Meier')

    await screen.set('Kunden suchen', '')
    await waitForTheSearch()

    expect(screen.address()).toBe('/statistik/kunden')
    expect(requests().at(-1)).toBe(`${CUSTOMERS}?${DEFAULT_RANGE}&${FIRST_PAGE}`)
  })

  /**
   * The address changes without the field — the link of the register drops the term —, and the
   * field follows: it never shows a term the rows are not narrowed by, nor writes it back.
   */
  it('customersRegisterFollowsATermDroppedByALinkTest', async () => {
    await render('/statistik/kunden?suche=Meier')

    const strip = screen.container.querySelector('nav[aria-label="Statistik"]')
    await screen.click(strip?.querySelectorAll('a')[2] as HTMLElement)
    await waitForTheSearch()

    expect(screen.address()).toBe('/statistik/kunden')
    expect(screen.fieldOf('Kunden suchen').value).toBe('')
    expect(requests().at(-1)).toBe(`${CUSTOMERS}?${DEFAULT_RANGE}&${FIRST_PAGE}`)
  })

  /** The order is asked of the server, stands in the address and starts on the first page. */
  it('customersRegisterSortsTheListTest', async () => {
    await render('/statistik/kunden?seite=3')

    await screen.click(screen.button('Abweichung'))

    expect(screen.address()).toBe('/statistik/kunden?sortierung=abweichung-auf')
    expect(requests().at(-1)).toBe(`${CUSTOMERS}?${DEFAULT_RANGE}&page=0&size=50&sort=change%2Casc`)

    await screen.click(screen.button('Abweichung'))

    expect(screen.address()).toBe('/statistik/kunden?sortierung=abweichung-ab')
    expect(requests().at(-1)).toContain('sort=change%2Cdesc')

    await screen.click(screen.button('Rechnungen'))

    expect(screen.address()).toBe('/statistik/kunden?sortierung=rechnungen-auf')
    expect(requests().at(-1)).toContain('sort=invoices%2Casc')

    await screen.click(screen.button('Kunde'))

    expect(screen.address()).toBe('/statistik/kunden?sortierung=name-auf')
    expect(requests().at(-1)).toContain('sort=name%2Casc')
  })

  /** The order in force shows at its column; without a choice the largest revenue is first. */
  it('customersRegisterShowsTheOrderInForceTest', async () => {
    await render()

    expect(screen.sorted()).toEqual(['Umsatz CHF: descending'])
    // The share and the compared figure are no sort keys of the endpoint: no control there.
    expect(screen.container.querySelectorAll('th[aria-sort]')).toHaveLength(4)
  })

  /** The pages are the server's: the pager asks for the next one and the address says which. */
  it('customersRegisterTurnsThePageTest', async () => {
    answer = (url) =>
      json(
        url.includes('page=1&')
          ? rankingOf([ZELLER], { page: 1, totalElements: 51, totalPages: 2 })
          : rankingOf(ROWS, { page: 0, totalElements: 51, totalPages: 2 }),
      )
    await render()

    expect(screen.text()).toContain('1–3 von 51')
    expect(screen.text()).toContain('Seite 1 von 2')

    await screen.click(screen.button('Nächste Seite'))

    expect(screen.address()).toBe('/statistik/kunden?seite=2')
    expect(requests().at(-1)).toBe(
      `${CUSTOMERS}?${DEFAULT_RANGE}&page=1&size=50&sort=revenue%2Cdesc`,
    )
    expect(screen.bodyRows()).toHaveLength(1)
    // The total is that of all pages and stays.
    expect(totalCells()[1]).toBe('12’500.00')
  })

  /** Term, page, order and currency are read from the address: a link passes the question on. */
  it('customersRegisterReadsTheAddressTest', async () => {
    answer = () => json(rankingOf(ROWS, { currencies: [FRANCS, EUROS], currencyCode: 'EUR' }))
    await render(
      '/statistik/kunden?zeitraum=letzter-monat&vergleich=vorperiode&waehrung=EUR&suche=AG&sortierung=name-ab&seite=2',
    )

    expect(requests()).toEqual([
      `${CUSTOMERS}?period=LAST_MONTH&compare=PREVIOUS_PERIOD&currency=EUR&search=AG&page=1&size=50&sort=name%2Cdesc`,
    ])
    expect(screen.fieldOf('Zeitraum').value).toBe('LAST_MONTH')
    expect(screen.fieldOf('Kunden suchen').value).toBe('AG')
    expect(screen.headers()[1]).toBe('Umsatz EUR')
    expect(screen.sorted()).toEqual(['Kunde: descending'])
  })

  /** A new period keeps the term and the order, and starts on the first page. */
  it('customersRegisterChoosesAPeriodTest', async () => {
    await render('/statistik/kunden?suche=AG&sortierung=name-auf&seite=4')

    await screen.set('Zeitraum', 'LAST_MONTH')

    expect(screen.address()).toBe(
      '/statistik/kunden?zeitraum=letzter-monat&suche=AG&sortierung=name-auf',
    )
    expect(requests().at(-1)).toBe(
      `${CUSTOMERS}?period=LAST_MONTH&compare=PREVIOUS_YEAR&search=AG&page=0&size=50&sort=name%2Casc`,
    )
  })

  /** Two bookkeeping currencies are never ranked together: a switch names the other one. */
  it('customersRegisterSwitchesTheCurrencyTest', async () => {
    answer = (url) =>
      json(
        url.includes('currency=EUR')
          ? rankingOf([HUBER], { currencies: [FRANCS, EUROS], currencyCode: 'EUR' })
          : rankingOf(ROWS, { currencies: [FRANCS, EUROS] }),
      )
    await render('/statistik/kunden?seite=2')

    expect(screen.radios().map((radio) => radio.parentElement?.textContent)).toEqual(['CHF', 'EUR'])
    expect(screen.radios()[0].checked).toBe(true)

    await screen.click(screen.radios()[1])

    expect(screen.address()).toBe('/statistik/kunden?waehrung=EUR')
    expect(requests().at(-1)).toBe(`${CUSTOMERS}?${DEFAULT_RANGE}&currency=EUR&${FIRST_PAGE}`)
    expect(screen.radios()[1].checked).toBe(true)
    expect(screen.headers()[1]).toBe('Umsatz EUR')
    expect(totalCells()[1]).toBe('800.00')
  })

  /** One currency needs no switch. */
  it('customersRegisterWithOneCurrencyHasNoSwitchTest', async () => {
    await render()

    expect(screen.radios()).toEqual([])
  })

  /** The strip of registers marks «Kunden» and carries the period on, not the term. */
  it('customersRegisterShowsTheRegisterStripTest', async () => {
    await render('/statistik/kunden?zeitraum=letzter-monat&suche=AG')

    const strip = screen.container.querySelector('nav[aria-label="Statistik"]')
    const links = [...(strip?.querySelectorAll('a') ?? [])]
    expect(links.map((link) => link.textContent)).toEqual([
      'Übersicht',
      'Rechnungen',
      'Kunden',
      'Produkte',
    ])
    expect(links[2].getAttribute('aria-current')).toBe('page')
    expect(links[3].getAttribute('href')).toBe('/statistik/produkte?zeitraum=letzter-monat')
  })

  /** While the first answer is on its way the screen says so. */
  it('customersRegisterWhileLoadingTest', async () => {
    answer = () => new Promise<Response>(() => {})
    await render()

    expect(screen.text()).toContain('Kunden werden geladen')
    expect(screen.tables()).toEqual([])
  })

  /** A tenant that never issued an invoice: said in words, no empty table. */
  it('customersRegisterOfATenantThatNeverInvoicedTest', async () => {
    answer = () =>
      json({
        range: RANGE,
        currencies: [],
        customers: { content: [], page: 0, size: 50, totalElements: 0, totalPages: 0, sort: '' },
      })
    await render()

    expect(screen.text()).toContain('Noch keine Rechnung ausgestellt')
    expect(screen.tables()).toEqual([])
    expect(screen.radios()).toEqual([])
  })

  /** A period nothing was invoiced in: the currency with 0.00 as the total, and a sentence. */
  it('customersRegisterOfAnEmptyPeriodTest', async () => {
    answer = () =>
      json(
        rankingOf([], {
          currencies: [{ currencyCode: 'CHF', revenue: { value: 0, comparison: 0, change: 0 } }],
        }),
      )
    await render()

    expect(screen.text()).toContain('Im Zeitraum wurde nichts fakturiert')
    expect(screen.text()).toContain(
      'Im Zeitraum wurde in CHF nichts fakturiert, im Vergleich auch nicht.',
    )
    expect(totalCells().slice(0, 2)).toEqual(['Total aller Kunden', '0.00'])
  })

  /** A failure of the server is shown as one, not as an empty ranking. */
  it('customersRegisterWithAFailureTest', async () => {
    answer = () => json({ title: 'Interner Fehler', detail: 'Die Abfrage ist gescheitert.' }, 500)
    await render()

    expect(screen.text()).toContain('Die Abfrage ist gescheitert.')
    expect(screen.tables()).toEqual([])
    expect(screen.text()).not.toContain('Kein Kunde gefunden')
  })

  /** A refusal at a field of the period is shown at that field. */
  it('customersRegisterWithARefusedPeriodTest', async () => {
    answer = () =>
      json(
        {
          title: 'Ungültige Eingabe',
          detail: 'Der Zeitraum umfasst höchstens fünf Jahre.',
          errors: [{ field: 'to', message: 'Der Zeitraum umfasst höchstens fünf Jahre.' }],
        },
        400,
      )
    await render('/statistik/kunden?zeitraum=frei&von=2015-01-01&bis=2026-12-20')

    expect(screen.text()).toContain('Eingabe prüfen')
    expect(screen.text()).toContain('Der Zeitraum umfasst höchstens fünf Jahre.')
    expect(screen.tables()).toEqual([])
  })

  /** A day still missing asks nothing. */
  it('customersRegisterWithAnIncompletePeriodTest', async () => {
    await render('/statistik/kunden?zeitraum=frei&von=2026-03-10')

    expect(requests()).toEqual([])
    expect(screen.text()).toContain('Zeitraum unvollständig')
  })

  /** A tenant that does not run the statistics is told so, and nothing is asked. */
  it('customersRegisterWithTheModuleOffTest', async () => {
    await render('/statistik/kunden', ['REPORT_VIEW', 'INVOICE_READ'], [])

    expect(requests()).toEqual([])
    expect(screen.tables()).toEqual([])
  })

  /** Without the right to read invoices nothing is asked either. */
  it('customersRegisterWithoutInvoiceReadTest', async () => {
    await render('/statistik/kunden', ['REPORT_VIEW'])

    expect(requests()).toEqual([])
    expect(screen.tables()).toEqual([])
  })
})
