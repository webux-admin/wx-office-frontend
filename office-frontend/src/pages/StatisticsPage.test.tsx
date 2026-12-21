// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { SalesInCurrency, SalesOverview, StatisticsRange } from '../lib/types'
import { StatisticsPage } from './StatisticsPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SALES = '/api/tenants/1/statistics/sales'

/** The fourth quarter up to 20 December 2026 against the same days of 2025. */
const RANGE: StatisticsRange = {
  period: 'THIS_QUARTER',
  from: '2026-10-01',
  to: '2026-12-20',
  compare: 'PREVIOUS_YEAR',
  compareFrom: '2025-10-01',
  compareTo: '2025-12-20',
  today: '2026-12-20',
}

const FRANCS: SalesInCurrency = {
  currencyCode: 'CHF',
  revenue: { value: 1350, comparison: 900, change: 450, changePercent: 50 },
  invoices: { value: 4, comparison: 2, change: 2, changePercent: 100 },
  averagePerInvoice: { value: 412.5, comparison: 450, change: -37.5, changePercent: -8.3 },
  creditNotes: { value: 1, comparison: 0, change: 1 },
  creditNoteAmount: { value: 300, comparison: 0, change: 300 },
  vat: { value: 109.35, comparison: 72.9, change: 36.45, changePercent: 50 },
  gross: { value: 1459.35, comparison: 972.9, change: 486.45, changePercent: 50 },
  trend: [
    {
      section: { from: '2026-10-01', to: '2026-10-31', running: false, revenue: 1250, invoices: 3 },
      comparison: { from: '2025-10-01', to: '2025-10-31', running: false, revenue: 900, invoices: 2 },
    },
    {
      section: { from: '2026-11-01', to: '2026-11-30', running: false, revenue: -300, invoices: 0 },
      comparison: { from: '2025-11-01', to: '2025-11-30', running: false, revenue: 0, invoices: 0 },
    },
    {
      section: { from: '2026-12-01', to: '2026-12-20', running: true, revenue: 400, invoices: 1 },
      comparison: { from: '2025-12-01', to: '2025-12-20', running: false, revenue: 0, invoices: 0 },
    },
  ],
}

const EUROS: SalesInCurrency = {
  ...FRANCS,
  currencyCode: 'EUR',
  revenue: { value: 80, comparison: 0, change: 80 },
  invoices: { value: 1, comparison: 0, change: 1 },
}

const OVERVIEW: SalesOverview = { range: RANGE, groupBy: 'MONTH', currencies: [FRANCS] }

/** The same figures without a comparison, as the server answers «Kein Vergleich». */
function alone(block: SalesInCurrency): SalesInCurrency {
  const figure = ({ value }: { value?: number }) => ({ value })
  return {
    ...block,
    revenue: figure(block.revenue),
    invoices: figure(block.invoices),
    averagePerInvoice: figure(block.averagePerInvoice),
    creditNotes: figure(block.creditNotes),
    creditNoteAmount: figure(block.creditNoteAmount),
    vat: figure(block.vat),
    gross: figure(block.gross),
    trend: block.trend.map(({ section }) => ({ section })),
  }
}

function session(permissions: string[], modules: string[]): AuthState {
  return {
    user: {
      userId: 3,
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
let requested: string[]
let answer: (url: string) => Promise<Response>

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' },
    }),
  )
}

beforeEach(() => {
  requested = []
  answer = () => json(OVERVIEW)
  vi.stubGlobal('fetch', (url: string) => {
    requested.push(url)
    if (url.startsWith(`${SALES}?`)) return answer(url)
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
})

/** The address the router stands on, to read what the screen wrote into it. */
function Address() {
  const location = useLocation()
  return <p data-testid="address">{`${location.pathname}${location.search}`}</p>
}

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(
  address = '/statistik',
  permissions = ['REPORT_VIEW', 'INVOICE_READ'],
  modules = ['STATISTICS'],
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[address]}>
        <AuthContext.Provider value={session(permissions, modules)}>
          <QueryClientProvider client={client}>
            <Routes>
              <Route path="/statistik" element={<StatisticsPage />} />
            </Routes>
            <Address />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

const text = () => container.textContent ?? ''
const address = () => container.querySelector('[data-testid="address"]')?.textContent ?? ''
const lastRequest = () => requested.at(-1)

function fieldOf(label: string): HTMLInputElement | HTMLSelectElement {
  const caption = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent?.trim() === label,
  )
  const field = document.getElementById(caption?.htmlFor ?? '')
  if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLSelectElement)) {
    throw new Error(`no field ${label}`)
  }
  return field
}

function errorAt(label: string): string | undefined {
  return document.getElementById(`${fieldOf(label).id}-hint`)?.textContent ?? undefined
}

async function set(label: string, value: string) {
  await act(async () => {
    const field = fieldOf(label)
    const select = field instanceof HTMLSelectElement
    const prototype = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }))
  })
  await settle()
}

/** A tile by its heading, as the text it reads. */
function tile(title: string): string {
  const heading = [...container.querySelectorAll('h3')].find((entry) => entry.textContent === title)
  if (heading?.parentElement == null) throw new Error(`no tile ${title}`)
  return heading.parentElement.textContent ?? ''
}

/** The table of the trend: the one with a total, not the one the chart reads out. */
function trendTable(): HTMLTableElement {
  const table = [...container.querySelectorAll('table')].find(
    (entry) => entry.querySelector('tfoot') !== null,
  )
  if (table === undefined) throw new Error('no trend table')
  return table
}

const cellsOf = (row: Element) => [...row.children].map((cell) => cell.textContent ?? '')
const headers = () => cellsOf(trendTable().querySelector('thead tr') as Element)
const bodyRows = () => [...trendTable().querySelectorAll('tbody tr')].map(cellsOf)
const totalRow = () => cellsOf(trendTable().querySelector('tfoot tr') as Element)

describe('StatisticsPage', () => {
  /** The plain address asks for nothing but the defaults, and the screen shows what came back. */
  it('statisticsPageTest', async () => {
    await render()

    expect(container.querySelector('h1')?.textContent).toBe('Statistik')
    expect(requested).toEqual([`${SALES}?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR`])
    expect(fieldOf('Zeitraum').value).toBe('THIS_FISCAL_YEAR')
    expect(fieldOf('Vergleichen mit').value).toBe('PREVIOUS_YEAR')
    // Both periods as the server named them — not what the selection would suggest.
    expect(text()).toContain('01.10.2026 – 20.12.2026, verglichen mit 01.10.2025 – 20.12.2025')
    expect(tile('Umsatz')).toContain('CHF1’350.00')
    expect(tile('Umsatz')).toContain('+450.00(+50.0 %)')
    expect(tile('Umsatz')).toContain('Vergleich: CHF 900.00')
    expect(tile('Umsatz')).toContain('Inkl. MWST CHF 1’459.35, davon MWST 109.35')
    expect(tile('Anzahl Rechnungen')).toContain('4')
    expect(tile('Anzahl Rechnungen')).toContain('+2(+100.0 %)')
    expect(tile('Durchschnitt je Rechnung')).toContain('412.50')
    expect(tile('Durchschnitt je Rechnung')).toContain('-37.50(-8.3 %)')
    expect(tile('Gutschriften')).toContain('300.00')
    expect(tile('Gutschriften')).toContain('1 Gutschrift, im Vergleich 0')
  })

  /** The registers as links that keep the period — and leave the size of a section behind. */
  it('statisticsPageShowsTheRegisterStripTest', async () => {
    await render('/statistik?zeitraum=letzter-monat&einteilung=woche')

    const strip = container.querySelector('nav[aria-label="Statistik"]')
    const links = [...(strip?.querySelectorAll('a') ?? [])]
    expect(links.map((link) => link.textContent)).toEqual([
      'Übersicht',
      'Rechnungen',
      'Kunden',
      'Produkte',
    ])
    expect(links[0].getAttribute('href')).toBe('/statistik?zeitraum=letzter-monat')
    expect(links[0].getAttribute('aria-current')).toBe('page')
    expect(links[1].getAttribute('href')).toBe('/statistik/rechnungen?zeitraum=letzter-monat')
    expect(links[1].getAttribute('aria-current')).toBeNull()
    expect(links[2].getAttribute('href')).toBe('/statistik/kunden?zeitraum=letzter-monat')
    expect(links[3].getAttribute('href')).toBe('/statistik/produkte?zeitraum=letzter-monat')
  })

  /** What «fakturierter Umsatz» means stands on the screen, in the words of the widget. */
  it('statisticsPageExplainsTheRevenueTest', async () => {
    await render()

    expect(text()).toContain(
      'Ausgestellte Rechnungen abzüglich Gutschriften, ohne MWST, nach Belegdatum.',
    )
    expect(text()).toContain('Das ist nicht der Ertrag der Erfolgsrechnung.')
  })

  /** Against 0.00 there is no percentage: the tile shows the amount of the change alone. */
  it('statisticsPageShowsATileWithoutAPercentageTest', async () => {
    await render()

    expect(tile('Gutschriften')).toContain('+300.00')
    expect(tile('Gutschriften')).not.toContain('%')
    expect(tile('Gutschriften')).toContain('Vergleich: CHF 0.00')
  })

  /** The trend as a table: every section with its comparison beside it, and the total of the tiles. */
  it('statisticsPageShowsTheTrendWithItsComparisonTest', async () => {
    await render()

    expect(text()).toContain('Verlauf je Monat')
    expect(headers()).toEqual([
      'Monat',
      'Umsatz CHF',
      'Rechnungen',
      'Vergleich',
      'Vergleich CHF',
      'Rechnungen Vergleich',
    ])
    expect(bodyRows()).toEqual([
      ['Oktober 202601.10.2026 – 31.10.2026', '1’250.00', '3', 'Oktober 202501.10.2025 – 31.10.2025', '900.00', '2'],
      ['November 202601.11.2026 – 30.11.2026', '-300.00', '0', 'November 202501.11.2025 – 30.11.2025', '0.00', '0'],
      [
        'Dezember 202601.12.2026 – 20.12.2026laufend',
        '400.00',
        '1',
        'Dezember 202501.12.2025 – 20.12.2025',
        '0.00',
        '0',
      ],
    ])
    // The figures of the server, not a sum of the rows.
    expect(totalRow()).toEqual(['Total', '1’350.00', '4', '01.10.2025 – 20.12.2025', '900.00', '2'])
  })

  /** «Kein Vergleich»: the tiles stand alone and the table has three columns. */
  it('statisticsPageShowsTheTrendWithoutAComparisonTest', async () => {
    answer = () =>
      json({
        range: { ...RANGE, compare: 'NONE', compareFrom: undefined, compareTo: undefined },
        groupBy: 'MONTH',
        currencies: [alone(FRANCS)],
      })
    await render('/statistik?zeitraum=dieses-quartal&vergleich=kein')

    expect(lastRequest()).toBe(`${SALES}?period=THIS_QUARTER&compare=NONE`)
    expect(fieldOf('Vergleichen mit').value).toBe('NONE')
    expect(text()).toContain('Gezählt wird 01.10.2026 – 20.12.2026')
    expect(text()).not.toContain('verglichen mit')
    expect(tile('Umsatz')).not.toContain('Vergleich')
    expect(headers()).toEqual(['Monat', 'Umsatz CHF', 'Rechnungen'])
    expect(totalRow()).toEqual(['Total', '1’350.00', '4'])
  })

  /** A comparison with fewer sections leaves its side empty; one with more gets a row of its own. */
  it('statisticsPageShowsATrendOfUnequalLengthTest', async () => {
    answer = () =>
      json({
        ...OVERVIEW,
        currencies: [
          {
            ...FRANCS,
            trend: [
              FRANCS.trend[0],
              { section: FRANCS.trend[1].section },
              { comparison: FRANCS.trend[2].comparison },
            ],
          },
        ],
      })
    await render()

    expect(bodyRows()[1].slice(3)).toEqual(['Kein Abschnitt', 'Kein Wert', ''])
    expect(bodyRows()[2].slice(0, 4)).toEqual([
      'Kein Abschnitt',
      '',
      '',
      'Dezember 202501.12.2025 – 20.12.2025',
    ])
  })

  /** Every preset of the selection is asked by its name and stands in the address. */
  it('statisticsPageAsksForEveryPresetTest', async () => {
    await render()
    const presets = [
      ['THIS_MONTH', 'dieser-monat'],
      ['LAST_MONTH', 'letzter-monat'],
      ['THIS_QUARTER', 'dieses-quartal'],
      ['LAST_QUARTER', 'letztes-quartal'],
      ['LAST_FISCAL_YEAR', 'letztes-geschaeftsjahr'],
      ['LAST_12_MONTHS', 'letzte-12-monate'],
    ]

    for (const [period, word] of presets) {
      await set('Zeitraum', period)

      expect(lastRequest()).toBe(`${SALES}?period=${period}&compare=PREVIOUS_YEAR`)
      expect(address()).toBe(`/statistik?zeitraum=${word}`)
    }
    await set('Zeitraum', 'THIS_FISCAL_YEAR')
    expect(address()).toBe('/statistik')
  })

  /** «Frei» starts from the days on screen, asks with them and writes them into the address. */
  it('statisticsPageAsksForNamedDaysTest', async () => {
    await render()

    await set('Zeitraum', 'CUSTOM')
    expect(fieldOf('Von').value).toBe('2026-10-01')
    expect(fieldOf('Bis').value).toBe('2026-12-20')
    expect(lastRequest()).toBe(
      `${SALES}?period=CUSTOM&from=2026-10-01&to=2026-12-20&compare=PREVIOUS_YEAR`,
    )

    await set('Bis', '2026-11-30')
    expect(lastRequest()).toBe(
      `${SALES}?period=CUSTOM&from=2026-10-01&to=2026-11-30&compare=PREVIOUS_YEAR`,
    )
    expect(address()).toBe('/statistik?zeitraum=frei&von=2026-10-01&bis=2026-11-30')
  })

  /** A day that is cleared asks nothing: the screen says what is missing instead of old figures. */
  it('statisticsPageWaitsForAMissingDayTest', async () => {
    await render('/statistik?zeitraum=frei&von=2026-10-01&bis=2026-11-30')
    const asked = requested.length

    await set('Bis', '')

    expect(requested).toHaveLength(asked)
    expect(errorAt('Bis')).toBe('Einen Tag wählen.')
    expect(text()).toContain('Zeitraum unvollständig')
    expect(text()).not.toContain('1’350.00')
    expect(text()).toContain('Der Zeitraum steht hier, sobald die Zahlen da sind.')
  })

  /** A link carries the whole question: period, comparison and the size of a section. */
  it('statisticsPageReadsTheAddressTest', async () => {
    await render(
      '/statistik?zeitraum=frei&von=2026-03-10&bis=2026-03-24&vergleich=frei' +
        '&vergleichVon=2025-03-10&einteilung=woche',
    )

    expect(requested).toEqual([
      `${SALES}?period=CUSTOM&from=2026-03-10&to=2026-03-24&compare=CUSTOM` +
        '&compareFrom=2025-03-10&groupBy=WEEK',
    ])
    expect(fieldOf('Zeitraum').value).toBe('CUSTOM')
    expect(fieldOf('Von').value).toBe('2026-03-10')
    expect(fieldOf('Vergleich von').value).toBe('2025-03-10')
    expect(fieldOf('Vergleich bis').value).toBe('')
    expect(fieldOf('Einteilung des Verlaufs').value).toBe('WEEK')
  })

  /** The comparison is chosen like the period, and keeps the size of a section. */
  it('statisticsPageChoosesTheComparisonAndTheGroupingTest', async () => {
    await render()
    expect(fieldOf('Einteilung des Verlaufs').value).toBe('')
    expect(fieldOf('Einteilung des Verlaufs').querySelector('option')?.textContent).toBe(
      'Automatisch (Monat)',
    )

    await set('Einteilung des Verlaufs', 'QUARTER')
    expect(lastRequest()).toBe(`${SALES}?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR&groupBy=QUARTER`)
    expect(address()).toBe('/statistik?einteilung=quartal')

    await set('Vergleichen mit', 'PREVIOUS_PERIOD')
    expect(lastRequest()).toBe(
      `${SALES}?period=THIS_FISCAL_YEAR&compare=PREVIOUS_PERIOD&groupBy=QUARTER`,
    )
    expect(address()).toBe('/statistik?vergleich=vorperiode&einteilung=quartal')

    // Another period lets the server choose the size again.
    await set('Zeitraum', 'LAST_MONTH')
    expect(lastRequest()).toBe(`${SALES}?period=LAST_MONTH&compare=PREVIOUS_PERIOD`)
    expect(address()).toBe('/statistik?zeitraum=letzter-monat&vergleich=vorperiode')
  })

  /** Two bookkeeping currencies are two blocks with a switch, never one sum. */
  it('statisticsPageSwitchesBetweenTwoCurrenciesTest', async () => {
    answer = () => json({ ...OVERVIEW, currencies: [FRANCS, EUROS] })
    await render()

    const radios = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios.map((radio) => radio.parentElement?.textContent)).toEqual(['CHF', 'EUR'])
    expect(radios[0].checked).toBe(true)
    expect(tile('Umsatz')).toContain('CHF1’350.00')
    expect(text()).not.toContain('1’430.00')

    await act(async () => {
      radios[1].click()
    })
    await settle()

    expect(tile('Umsatz')).toContain('EUR80.00')
    expect(tile('Umsatz')).not.toContain('%')
    expect(headers()[1]).toBe('Umsatz EUR')
  })

  /** One currency, no switch. */
  it('statisticsPageWithOneCurrencyHasNoSwitchTest', async () => {
    await render()

    expect(container.querySelector('input[type="radio"]')).toBeNull()
  })

  it('statisticsPageBeforeTheFirstInvoiceTest', async () => {
    answer = () => json({ ...OVERVIEW, currencies: [] })
    await render()

    expect(text()).toContain('Noch keine Rechnung ausgestellt')
    expect(text()).toContain('01.10.2026 – 20.12.2026')
    expect(container.querySelector('h3')).toBeNull()
  })

  /** Invoiced before, but not in this period and not in the comparison: said so, without tiles of zeros. */
  it('statisticsPageWithNothingInThePeriodTest', async () => {
    const none = { value: 0, comparison: 0, change: 0 }
    answer = () =>
      json({
        ...OVERVIEW,
        currencies: [
          {
            ...FRANCS,
            revenue: none,
            invoices: none,
            averagePerInvoice: {},
            creditNotes: none,
            creditNoteAmount: none,
            vat: none,
            gross: none,
          },
        ],
      })
    await render()

    expect(text()).toContain('Im Zeitraum wurde nichts fakturiert')
    expect(text()).not.toContain('Noch keine Rechnung ausgestellt')
    expect(text()).toContain('Auch im Vergleichszeitraum steht kein Beleg in CHF.')
    expect(container.querySelector('h3')).toBeNull()
  })

  /** Nothing in the period but something in the comparison: the tiles stay, that is the news. */
  it('statisticsPageWithNothingInThePeriodButAComparisonTest', async () => {
    answer = () =>
      json({
        ...OVERVIEW,
        currencies: [
          {
            ...FRANCS,
            revenue: { value: 0, comparison: 900, change: -900, changePercent: -100 },
            invoices: { value: 0, comparison: 2, change: -2, changePercent: -100 },
            averagePerInvoice: { comparison: 450 },
            creditNotes: { value: 0, comparison: 0, change: 0 },
            creditNoteAmount: { value: 0, comparison: 0, change: 0 },
          },
        ],
      })
    await render()

    expect(text()).toContain('Im Zeitraum wurde nichts fakturiert.')
    expect(tile('Umsatz')).toContain('-900.00(-100.0 %)')
    expect(tile('Durchschnitt je Rechnung')).toContain('Keine Rechnung')
    expect(tile('Durchschnitt je Rechnung')).toContain('Vergleich: CHF 450.00')
  })

  it('statisticsPageWhileLoadingTest', async () => {
    answer = () => new Promise<Response>(() => {})
    await render()

    expect(text()).toContain('Statistik wird geladen')
    expect(text()).toContain('Der Zeitraum steht hier, sobald die Zahlen da sind.')
  })

  /** A refusal of the backend stands at the field of its parameter, in its words. */
  it('statisticsPageShowsARefusalAtItsFieldTest', async () => {
    answer = (url) =>
      url.includes('to=2026-03-09')
        ? json(
            {
              status: 400,
              detail: 'Bis liegt vor Von.',
              errors: [{ field: 'to', message: 'Bis liegt vor Von.' }],
            },
            400,
          )
        : json(OVERVIEW)
    await render('/statistik?zeitraum=frei&von=2026-03-10&bis=2026-03-09')

    expect(errorAt('Bis')).toBe('Bis liegt vor Von.')
    expect(text()).toContain('Eingabe prüfen')
    expect(text()).not.toContain('1’350.00')

    await set('Bis', '2026-03-24')
    expect(errorAt('Bis')).toBeUndefined()
    expect(tile('Umsatz')).toContain('1’350.00')
  })

  /** Too many sections: the sentence of the server stands at «Einteilung». */
  it('statisticsPageShowsTooManySectionsAtTheGroupingTest', async () => {
    const sentence = 'Das sind mehr als 120 Abschnitte. Eine gröbere Einteilung oder einen kürzeren Zeitraum wählen.'
    answer = (url) =>
      url.includes('groupBy=DAY')
        ? json({ status: 400, detail: sentence, errors: [{ field: 'groupBy', message: sentence }] }, 400)
        : json(OVERVIEW)
    await render('/statistik?einteilung=tag')

    expect(errorAt('Einteilung des Verlaufs')).toBe(sentence)
    expect(text()).toContain('Eingabe prüfen')
  })

  /** Any other failure is said in the words of the server, not hidden behind an empty screen. */
  it('statisticsPageShowsAnErrorTest', async () => {
    answer = () => json({ status: 500, detail: 'Die Datenbank antwortet nicht.' }, 500)
    await render()

    expect(text()).toContain('Die Datenbank antwortet nicht.')
    expect(container.querySelector('h3')).toBeNull()
  })

  /** The module is asked first: a tenant that does not run the statistics is told so. */
  it('statisticsPageWithoutTheModuleTest', async () => {
    await render('/statistik', ['REPORT_VIEW', 'INVOICE_READ'], ['TIMETRACKING'])

    expect(requested).toEqual([])
    expect(text()).toContain('Statistik')
    expect(text()).toContain('Module')
    expect(container.querySelector('h1')).toBeNull()
  })

  /** Both rights are needed, as the backend asks for both. */
  it('statisticsPageWithoutOneOfTheRightsTest', async () => {
    await render('/statistik', ['INVOICE_READ'])
    expect(requested).toEqual([])
    expect(text()).toContain('REPORT_VIEW')
    expect(container.querySelector('h1')).toBeNull()

    act(() => root.unmount())
    root = createRoot(container)
    await render('/statistik', ['REPORT_VIEW'])
    expect(requested).toEqual([])
    expect(text()).toContain('INVOICE_READ')
    expect(container.querySelector('h1')).toBeNull()
  })
})
