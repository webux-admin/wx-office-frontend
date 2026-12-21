// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { optionalOriginOf } from '../../lib/origin'
import type {
  ComparedFigure,
  InvoiceList,
  InvoiceSummary,
  InvoiceSummaryInCurrency,
  PeriodInvoiceRow,
  StatisticsRange,
} from '../../lib/types'
import { StatisticsPage } from '../StatisticsPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SUMMARY = '/api/tenants/1/statistics/invoices/summary'
const LIST = '/api/tenants/1/statistics/invoices'

/** What both requests carry where the address names nothing. */
const DEFAULT_RANGE = 'period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR'
const FIRST_PAGE = 'page=0&size=50&sort=documentDate%2Cdesc'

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

const compared = (value: number, comparison: number, changePercent?: number): ComparedFigure => ({
  value,
  comparison,
  change: Math.round((value - comparison) * 100) / 100,
  changePercent,
})

/** Twelve invoices: seven paid, two partly paid, three open; four of the five owing are overdue. */
const FRANCS: InvoiceSummaryInCurrency = {
  currencyCode: 'CHF',
  invoices: compared(12, 9, 33.3),
  gross: compared(12500, 9000, 38.9),
  states: {
    paid: { invoices: compared(7, 9, -22.2), gross: compared(7000, 9000, -22.2) },
    partlyPaid: { invoices: compared(2, 0), gross: compared(2500, 0) },
    open: { invoices: compared(3, 0), gross: compared(3000, 0) },
  },
  settled: compared(8200, 9000, -8.9),
  settledByMoney: compared(8000, 8900, -10.1),
  credited: compared(150, 100, 50),
  writtenOff: compared(50, 0),
  open: compared(4300, 0),
  owingInvoices: compared(5, 0),
  overdue: compared(1300, 0),
  overdueInvoices: compared(4, 0),
  overpaid: compared(0, 0),
  overpaidInvoices: compared(0, 0),
  paymentDays: {
    invoices: compared(7, 9, -22.2),
    average: compared(23.5, 21, 11.9),
    median: compared(19, 20, -5),
    onTime: compared(5, 8, -37.5),
    onTimePercent: compared(71.4, 88.9, -19.7),
  },
}

const EUROS: InvoiceSummaryInCurrency = {
  ...FRANCS,
  currencyCode: 'EUR',
  invoices: compared(2, 0),
  gross: compared(940, 0),
  states: {
    paid: { invoices: compared(0, 0), gross: compared(0, 0) },
    partlyPaid: { invoices: compared(0, 0), gross: compared(0, 0) },
    open: { invoices: compared(2, 0), gross: compared(940, 0) },
  },
  settled: compared(0, 0),
  settledByMoney: compared(0, 0),
  credited: compared(0, 0),
  writtenOff: compared(0, 0),
  open: compared(940, 0),
  owingInvoices: compared(2, 0),
  overdue: compared(0, 0),
  overdueInvoices: compared(0, 0),
  paymentDays: {
    invoices: compared(0, 0),
    average: {},
    median: {},
    onTime: compared(0, 0),
    onTimePercent: {},
  },
}

const SUMMARY_ANSWER: InvoiceSummary = { range: RANGE, currencies: [FRANCS] }

const OPEN_INVOICE: PeriodInvoiceRow = {
  documentId: 71,
  documentNumber: 'RE-2026-0071',
  documentDate: '2026-12-01',
  partnerId: 42,
  partnerNumber: 'K-00042',
  partnerName: 'Druckerei Meier AG',
  dueDate: '2026-12-31',
  currencyCode: 'CHF',
  totalGross: 1250,
  settled: 0,
  open: 1250,
  state: 'OPEN',
  overdue: false,
}

const OVERDUE_INVOICE: PeriodInvoiceRow = {
  documentId: 64,
  documentNumber: 'RE-2026-0064',
  documentDate: '2026-10-05',
  partnerId: 43,
  partnerNumber: 'K-00043',
  partnerName: 'Bäckerei Frei',
  dueDate: '2026-11-04',
  currencyCode: 'CHF',
  totalGross: 2500,
  settled: 1000,
  open: 1500,
  state: 'PARTLY_PAID',
  overdue: true,
}

const PAID_INVOICE: PeriodInvoiceRow = {
  documentId: 60,
  documentNumber: 'RE-2026-0060',
  documentDate: '2026-10-01',
  partnerId: 42,
  partnerNumber: 'K-00042',
  partnerName: 'Druckerei Meier AG',
  dueDate: '2026-10-31',
  currencyCode: 'CHF',
  totalGross: 1081,
  settled: 1081,
  open: 0,
  state: 'PAID',
  overdue: false,
  paidOn: '2026-10-13',
  daysToPayment: 12,
}

const ROWS = [OPEN_INVOICE, OVERDUE_INVOICE, PAID_INVOICE]

/** One page of the list; the page count says whether there is a pager. */
function listOf(
  content: PeriodInvoiceRow[],
  paging: { page?: number; totalElements?: number; totalPages?: number } = {},
): InvoiceList {
  return {
    range: RANGE,
    state: 'ALL',
    currencyCode: 'CHF',
    invoices: {
      content,
      page: paging.page ?? 0,
      size: 50,
      totalElements: paging.totalElements ?? content.length,
      totalPages: paging.totalPages ?? (content.length === 0 ? 0 : 1),
      sort: 'documentDate,desc',
    },
  }
}

/** The same figures without a comparison, as the server answers «Kein Vergleich». */
function alone(block: InvoiceSummaryInCurrency): InvoiceSummaryInCurrency {
  const strip = (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) return value
    if ('value' in value || Object.keys(value).length === 0) {
      return 'value' in value ? { value: value.value } : {}
    }
    return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, strip(part)]))
  }
  return strip(block) as InvoiceSummaryInCurrency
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
let answerSummary: (url: string) => Promise<Response>
let answerList: (url: string) => Promise<Response>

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
  answerSummary = () => json(SUMMARY_ANSWER)
  answerList = () => json(listOf(ROWS))
  vi.stubGlobal('fetch', (url: string) => {
    requested.push(url)
    if (url.startsWith(`${SUMMARY}?`)) return answerSummary(url)
    if (url.startsWith(`${LIST}?`)) return answerList(url)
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

/** Stands where the invoice mask would, and says where it was opened from. */
function InvoiceMask() {
  const origin = optionalOriginOf(useLocation().state)
  return <p data-testid="origin">{origin === undefined ? '' : `${origin.label}: ${origin.from}`}</p>
}

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(
  address = '/statistik/rechnungen',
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
              <Route path="/statistik/rechnungen" element={<StatisticsPage register="invoices" />} />
              <Route path="/rechnungen/:id" element={<InvoiceMask />} />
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
const summaryRequests = () => requested.filter((url) => url.startsWith(`${SUMMARY}?`))
const listRequests = () => requested.filter((url) => url.startsWith(`${LIST}?`))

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

const tabs = () => [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const chosenTab = () => tabs().find((tab) => tab.getAttribute('aria-selected') === 'true')

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === label || entry.getAttribute('aria-label') === label,
  )
  if (found === undefined) throw new Error(`no button ${label}`)
  return found
}

async function click(element: HTMLElement) {
  await act(async () => {
    element.click()
  })
  await settle()
}

const clickTab = (label: string) =>
  click(tabs().find((tab) => tab.textContent?.startsWith(label)) as HTMLButtonElement)

const cellsOf = (row: Element) => [...row.children].map((cell) => cell.textContent ?? '')
const headers = () => cellsOf(container.querySelector('thead tr') as Element)
const bodyRows = () => [...container.querySelectorAll('tbody tr')]

describe('InvoicesRegister', () => {
  /** The plain address asks for the defaults, and the screen shows what came back. */
  it('invoicesRegisterTest', async () => {
    await render()

    expect(container.querySelector('h1')?.textContent).toBe('Statistik')
    expect(summaryRequests()).toEqual([`${SUMMARY}?${DEFAULT_RANGE}`])
    // The list holds the currency of the block on screen, so its rows are what the tiles count.
    expect(listRequests()).toEqual([`${LIST}?${DEFAULT_RANGE}&state=ALL&currency=CHF&${FIRST_PAGE}`])
    // Both periods as the server named them.
    expect(text()).toContain('01.10.2026 – 20.12.2026, verglichen mit 01.10.2025 – 20.12.2025')

    expect(tile('Fakturiert')).toContain('CHF12’500.00')
    expect(tile('Fakturiert')).toContain('+3’500.00(+38.9 %)')
    expect(tile('Fakturiert')).toContain('Vergleich: CHF 9’000.00')
    expect(tile('Fakturiert')).toContain('12 Rechnungen, im Vergleich 9 (+3)')
    expect(tile('Bezahlt')).toContain('CHF8’200.00')
    expect(tile('Bezahlt')).toContain('-800.00(-8.9 %)')
    expect(tile('Bezahlt')).toContain('7 Rechnungen ganz bezahlt, im Vergleich 9 (-2), dazu 2 teilbezahlt')
    expect(tile('Offen')).toContain('CHF4’300.00')
    expect(tile('Offen')).toContain('5 Rechnungen, im Vergleich 0 (+5)')
    expect(tile('Überfällig')).toContain('CHF1’300.00')
    expect(tile('Überfällig')).toContain('4 Rechnungen, im Vergleich 0 (+4)')
  })

  /** Against 0.00 there is no percentage: the tile shows the amount of the change alone. */
  it('invoicesRegisterShowsATileWithoutAPercentageTest', async () => {
    await render()

    expect(tile('Offen')).toContain('+4’300.00')
    expect(tile('Offen')).not.toContain('%')
    expect(tile('Offen')).toContain('Vergleich: CHF 0.00')
  })

  /** What settled the invoices: money, credit notes and write-offs, as the server split them. */
  it('invoicesRegisterShowsWhatSettledTheInvoicesTest', async () => {
    await render()

    expect(tile('Bezahlt')).toContain(
      'Zahlung, Gutschein und Guthaben 8’000.00 · gutgeschrieben 150.00 · ausgebucht 50.00',
    )
  })

  /** The payment duration: average with its deviation, median and the share paid in time. */
  it('invoicesRegisterShowsThePaymentDurationTest', async () => {
    await render()

    const duration = tile('Zahlungsdauer im Durchschnitt')
    expect(duration).toContain('23.5 Tage')
    expect(duration).toContain('+2.5(+11.9 %)')
    expect(duration).toContain('Vergleich: 21.0 Tage')
    expect(duration).toContain('Median 19.0 Tage, aus 7 Rechnungen')
    expect(duration).toContain('71.4 % bis zur Fälligkeit bezahlt, im Vergleich 88.9 %')
  })

  /** Without a paid invoice there is no duration — the tile says so and shows no 0 days. */
  it('invoicesRegisterWithoutAPaidInvoiceTest', async () => {
    answerSummary = () => json({ range: RANGE, currencies: [EUROS] })
    await render()

    const duration = tile('Zahlungsdauer im Durchschnitt')
    expect(duration).toContain('Keine bezahlte Rechnung')
    expect(duration).not.toContain('Tage')
    expect(duration).not.toContain('Median')
    expect(duration).not.toContain('%')
  })

  /** The state is today's, and the screen says so with the day the server named. */
  it('invoicesRegisterSaysTheStateIsOfTodayTest', async () => {
    await render()

    expect(text()).toContain('Zustand von heute:')
    expect(text()).toContain(
      'Bezahlt, offen und überfällig gelten am 20.12.2026 — auch für den Vergleichszeitraum.',
    )
    expect(text()).toContain('Beträge in CHF, inklusive MWST, nach Belegdatum.')
  })

  /** «Kein Vergleich»: the figures stand alone, and the hint names no second period. */
  it('invoicesRegisterWithoutAComparisonTest', async () => {
    answerSummary = () =>
      json({
        range: { ...RANGE, compare: 'NONE', compareFrom: undefined, compareTo: undefined },
        currencies: [alone(FRANCS)],
      })
    await render('/statistik/rechnungen?zeitraum=dieses-quartal&vergleich=kein')

    expect(summaryRequests()).toEqual([`${SUMMARY}?period=THIS_QUARTER&compare=NONE`])
    expect(tile('Fakturiert')).toContain('CHF12’500.00')
    expect(tile('Fakturiert')).toContain('12 Rechnungen')
    expect(tile('Fakturiert')).not.toContain('Vergleich')
    expect(tile('Zahlungsdauer im Durchschnitt')).not.toContain('Vergleich')
    expect(text()).toContain('gelten am 20.12.2026. Wer denselben Zeitraum später ansieht')
    expect(text()).not.toContain('Vergleichszeitraum')
  })

  /** What was paid above the total stands apart, as an amount of its own. */
  it('invoicesRegisterShowsWhatIsOverpaidTest', async () => {
    answerSummary = () =>
      json({
        range: RANGE,
        currencies: [
          { ...FRANCS, overpaid: compared(-12.5, 0), overpaidInvoices: compared(1, 0) },
        ],
      })
    await render()

    expect(tile('Offen')).toContain('Überzahlt CHF 12.50 auf 1 Rechnung, nicht verrechnet.')
  })

  it('invoicesRegisterWithNothingOverpaidTest', async () => {
    await render()

    expect(tile('Offen')).not.toContain('Überzahlt')
  })

  /** The register strip: this one is open, and the way back keeps the period only. */
  it('invoicesRegisterShowsTheRegisterStripTest', async () => {
    await render('/statistik/rechnungen?zeitraum=letzter-monat&zustand=offen&seite=2')

    const strip = container.querySelector('nav[aria-label="Statistik"]')
    const links = [...(strip?.querySelectorAll('a') ?? [])]
    expect(links.map((link) => link.textContent)).toEqual([
      'Übersicht',
      'Rechnungen',
      'Kunden',
      'Produkte',
    ])
    expect(links[0].getAttribute('href')).toBe('/statistik?zeitraum=letzter-monat')
    expect(links[0].getAttribute('aria-current')).toBeNull()
    expect(links[1].getAttribute('href')).toBe('/statistik/rechnungen?zeitraum=letzter-monat')
    expect(links[1].getAttribute('aria-current')).toBe('page')
  })

  /** The selection of the state, each with the count of the server beside it. */
  it('invoicesRegisterShowsTheStatesWithTheirCountTest', async () => {
    await render()

    expect(tabs().map((tab) => tab.textContent)).toEqual([
      'Alle12',
      'Offen3',
      'Teilbezahlt2',
      'Überfällig4',
      'Bezahlt7',
    ])
    expect(chosenTab()?.textContent).toBe('Alle12')
  })

  /** A state is asked of the server, stands in the address and starts on the first page. */
  it('invoicesRegisterChoosesAStateTest', async () => {
    answerList = (url) =>
      json(url.includes('state=OVERDUE') ? listOf([OVERDUE_INVOICE]) : listOf(ROWS))
    await render('/statistik/rechnungen?seite=2')

    await clickTab('Überfällig')

    expect(address()).toBe('/statistik/rechnungen?zustand=ueberfaellig')
    expect(listRequests().at(-1)).toBe(
      `${LIST}?${DEFAULT_RANGE}&state=OVERDUE&currency=CHF&${FIRST_PAGE}`,
    )
    expect(chosenTab()?.textContent).toBe('Überfällig4')
    expect(bodyRows()).toHaveLength(1)
    // The figures are those of the period, not of the state: they are not asked again.
    expect(summaryRequests()).toHaveLength(1)
  })

  /** Every state of the selection goes out under the name the endpoint knows. */
  it('invoicesRegisterAsksForEveryStateTest', async () => {
    await render()

    for (const [label, state, word] of [
      ['Offen', 'OPEN', 'offen'],
      ['Teilbezahlt', 'PARTLY_PAID', 'teilbezahlt'],
      ['Bezahlt', 'PAID', 'bezahlt'],
    ]) {
      await clickTab(label)
      expect(listRequests().at(-1)).toContain(`&state=${state}&`)
      expect(address()).toBe(`/statistik/rechnungen?zustand=${word}`)
    }

    await clickTab('Alle')
    expect(address()).toBe('/statistik/rechnungen')
  })

  /** The list: one row per invoice, with the currency once in the heading. */
  it('invoicesRegisterListsTheInvoicesTest', async () => {
    await render()

    expect(headers()).toEqual([
      'Nummer',
      'Datum',
      'Kunde',
      'Fällig',
      'Betrag CHF',
      'Offen CHF',
      'Zustand',
      'Bezahlt am',
    ])
    expect(bodyRows().map(cellsOf)).toEqual([
      ['RE-2026-0071', '01.12.2026', 'Druckerei Meier AG K-00042', '31.12.2026', '1’250.00', '1’250.00', 'Offen', '-'],
      ['RE-2026-0064', '05.10.2026', 'Bäckerei Frei K-00043', '04.11.2026', '2’500.00', '1’500.00', 'TeilbezahltÜberfällig', '-'],
      ['RE-2026-0060', '01.10.2026', 'Druckerei Meier AG K-00042', '31.10.2026', '1’081.00', '0.00', 'Bezahlt', '13.10.2026nach 12 Tagen'],
    ])
  })

  /** A state is a word and a symbol — never a colour alone. */
  it('invoicesRegisterShowsTheStateAsWordAndSymbolTest', async () => {
    await render()

    for (const row of bodyRows()) {
      const state = row.children[6]
      const marks = [...state.querySelectorAll('span')].filter(
        (mark) => mark.querySelector(':scope > svg') !== null,
      )
      expect(marks.length).toBeGreaterThan(0)
      for (const mark of marks) {
        expect(mark.textContent?.trim()).not.toBe('')
        expect(mark.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
      }
    }
    // Overdue stands beside the state, as a second word with a symbol of its own.
    expect(bodyRows()[1].children[6].querySelectorAll('svg')).toHaveLength(2)
  })

  /** An invoice without a due day shows none. */
  it('invoicesRegisterListsAnInvoiceWithoutADueDayTest', async () => {
    answerList = () => json(listOf([{ ...OPEN_INVOICE, dueDate: undefined }]))
    await render()

    expect(cellsOf(bodyRows()[0])[3]).toBe('-')
  })

  /** The number is a link to the invoice, for the keyboard and the middle mouse button. */
  it('invoicesRegisterLinksTheNumberToTheInvoiceTest', async () => {
    await render()

    const link = bodyRows()[0].querySelector('a')
    expect(link?.textContent).toBe('RE-2026-0071')
    expect(link?.getAttribute('href')).toBe('/rechnungen/71')
  })

  /** A click on the row opens the invoice, and the mask knows the question it came from. */
  it('invoicesRegisterOpensTheInvoiceTest', async () => {
    await render('/statistik/rechnungen?zeitraum=letzter-monat&zustand=offen')

    await click(bodyRows()[2] as HTMLElement)

    expect(address()).toBe('/rechnungen/60')
    expect(container.querySelector('[data-testid="origin"]')?.textContent).toBe(
      'Statistik: /statistik/rechnungen?zeitraum=letzter-monat&zustand=offen',
    )
  })

  /** More rows than a page: the pager turns, and the page stands in the address from 1. */
  it('invoicesRegisterTurnsThePageTest', async () => {
    answerList = (url) =>
      json(
        url.includes('page=1&')
          ? listOf([PAID_INVOICE], { page: 1, totalElements: 51, totalPages: 2 })
          : listOf(ROWS, { page: 0, totalElements: 51, totalPages: 2 }),
      )
    await render()

    expect(text()).toContain('1–3 von 51')
    expect(text()).toContain('Seite 1 von 2')
    expect(button('Vorherige Seite').disabled).toBe(true)

    await click(button('Nächste Seite'))

    expect(address()).toBe('/statistik/rechnungen?seite=2')
    expect(listRequests().at(-1)).toBe(
      `${LIST}?${DEFAULT_RANGE}&state=ALL&currency=CHF&page=1&size=50&sort=documentDate%2Cdesc`,
    )
    expect(text()).toContain('Seite 2 von 2')
    expect(button('Nächste Seite').disabled).toBe(true)
    expect(bodyRows()).toHaveLength(1)

    await click(button('Vorherige Seite'))

    expect(address()).toBe('/statistik/rechnungen')
  })

  /** One page needs no pager. */
  it('invoicesRegisterWithOnePageHasNoPagerTest', async () => {
    await render()

    expect(container.querySelector('nav[aria-label="Seiten"]')).toBeNull()
  })

  /** The order is asked of the server, stands in the address and starts on the first page. */
  it('invoicesRegisterSortsTheListTest', async () => {
    await render('/statistik/rechnungen?seite=3')

    await click(button('Offen CHF'))

    expect(address()).toBe('/statistik/rechnungen?sortierung=offen-auf')
    expect(listRequests().at(-1)).toBe(
      `${LIST}?${DEFAULT_RANGE}&state=ALL&currency=CHF&page=0&size=50&sort=openAmount%2Casc`,
    )

    await click(button('Offen CHF'))

    expect(address()).toBe('/statistik/rechnungen?sortierung=offen-ab')
    expect(listRequests().at(-1)).toContain('sort=openAmount%2Cdesc')
  })

  /** The order in force shows at its column; without a choice the newest invoice is first. */
  it('invoicesRegisterShowsTheOrderInForceTest', async () => {
    await render()

    const sorted = () =>
      [...container.querySelectorAll('th[aria-sort]')]
        .filter((header) => header.getAttribute('aria-sort') !== 'none')
        .map((header) => `${header.textContent}: ${header.getAttribute('aria-sort')}`)
    expect(sorted()).toEqual(['Datum: descending'])
    // What the endpoint cannot sort by offers no control.
    expect(container.querySelectorAll('th[aria-sort]')).toHaveLength(6)
  })

  /** State, page, order and currency are read from the address: a link passes the question on. */
  it('invoicesRegisterReadsTheAddressTest', async () => {
    answerSummary = () => json({ range: RANGE, currencies: [FRANCS, EUROS] })
    await render(
      '/statistik/rechnungen?zeitraum=letzter-monat&vergleich=vorperiode&waehrung=EUR&zustand=offen&sortierung=betrag-ab&seite=2',
    )

    expect(summaryRequests()).toEqual([`${SUMMARY}?period=LAST_MONTH&compare=PREVIOUS_PERIOD`])
    expect(listRequests()).toEqual([
      `${LIST}?period=LAST_MONTH&compare=PREVIOUS_PERIOD&state=OPEN&currency=EUR&page=1&size=50&sort=totalGross%2Cdesc`,
    ])
    expect(chosenTab()?.textContent).toBe('Offen2')
    expect(fieldOf('Zeitraum').value).toBe('LAST_MONTH')
  })

  /** A new period keeps the state and the order, and starts on the first page. */
  it('invoicesRegisterChoosesAPeriodTest', async () => {
    await render('/statistik/rechnungen?zustand=offen&sortierung=faellig-auf&seite=4')

    await set('Zeitraum', 'LAST_MONTH')

    expect(address()).toBe(
      '/statistik/rechnungen?zeitraum=letzter-monat&zustand=offen&sortierung=faellig-auf',
    )
    expect(summaryRequests().at(-1)).toBe(`${SUMMARY}?period=LAST_MONTH&compare=PREVIOUS_YEAR`)
    expect(listRequests().at(-1)).toBe(
      `${LIST}?period=LAST_MONTH&compare=PREVIOUS_YEAR&state=OPEN&currency=CHF&page=0&size=50&sort=dueDate%2Casc`,
    )
  })

  /** A day still missing asks nothing. */
  it('invoicesRegisterWaitsForAMissingDayTest', async () => {
    await render('/statistik/rechnungen?zeitraum=frei&von=2026-03-10')

    expect(requested).toEqual([])
    expect(text()).toContain('Zeitraum unvollständig')
  })

  /** Several currencies are several blocks with a switch, and the list follows the chosen one. */
  it('invoicesRegisterSwitchesBetweenTwoCurrenciesTest', async () => {
    answerSummary = () => json({ range: RANGE, currencies: [FRANCS, EUROS] })
    answerList = (url) =>
      json(
        url.includes('currency=EUR')
          ? listOf([{ ...OPEN_INVOICE, documentId: 80, documentNumber: 'RE-2026-0080', currencyCode: 'EUR', totalGross: 470, open: 470 }])
          : listOf(ROWS),
      )
    await render('/statistik/rechnungen?zustand=offen&seite=2')

    const radios = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios.map((radio) => radio.parentElement?.textContent)).toEqual(['CHF', 'EUR'])
    expect(radios[0].checked).toBe(true)
    expect(tile('Fakturiert')).toContain('CHF12’500.00')
    // Never one sum of two currencies.
    expect(text()).not.toContain('13’440.00')
    expect(listRequests().at(-1)).toContain('currency=CHF')

    await click(radios[1])

    expect(address()).toBe('/statistik/rechnungen?waehrung=EUR&zustand=offen')
    expect(tile('Fakturiert')).toContain('EUR940.00')
    expect(tile('Offen')).toContain('EUR940.00')
    expect(tabs().map((tab) => tab.textContent)).toEqual([
      'Alle2',
      'Offen2',
      'Teilbezahlt0',
      'Überfällig0',
      'Bezahlt0',
    ])
    expect(listRequests().at(-1)).toBe(
      `${LIST}?${DEFAULT_RANGE}&state=OPEN&currency=EUR&${FIRST_PAGE}`,
    )
    expect(headers().slice(4, 6)).toEqual(['Betrag EUR', 'Offen EUR'])
    expect(bodyRows().map((row) => cellsOf(row)[0])).toEqual(['RE-2026-0080'])
    expect(text()).toContain('Beträge in EUR, inklusive MWST')
    // The figures hold every currency already: the switch asks for the list only.
    expect(summaryRequests()).toHaveLength(1)
  })

  /** One currency, no switch. */
  it('invoicesRegisterWithOneCurrencyHasNoSwitchTest', async () => {
    await render()

    expect(container.querySelector('input[type="radio"]')).toBeNull()
  })

  /** A currency in the address the period does not hold falls back to the first block. */
  it('invoicesRegisterWithACurrencyThePeriodDoesNotHoldTest', async () => {
    await render('/statistik/rechnungen?waehrung=USD')

    expect(tile('Fakturiert')).toContain('CHF12’500.00')
    expect(listRequests()).toEqual([`${LIST}?${DEFAULT_RANGE}&state=ALL&currency=CHF&${FIRST_PAGE}`])
  })

  /** No invoice in the period and none in the comparison: one sentence, and no list is asked. */
  it('invoicesRegisterWithoutAnInvoiceTest', async () => {
    answerSummary = () => json({ range: RANGE, currencies: [] })
    await render()

    expect(text()).toContain('Im Zeitraum wurde keine Rechnung ausgestellt')
    expect(text()).toContain('Entwürfe und stornierte Rechnungen zählen nicht.')
    expect(container.querySelector('table')).toBeNull()
    expect(container.querySelector('[role="tab"]')).toBeNull()
    expect(listRequests()).toEqual([])
    // The period is still named: an empty answer has a range too.
    expect(text()).toContain('01.10.2026 – 20.12.2026')
  })

  /** Nothing in the period but something in the comparison: the tiles stay, the list is empty. */
  it('invoicesRegisterWithAnInvoiceInTheComparisonOnlyTest', async () => {
    answerSummary = () =>
      json({
        range: RANGE,
        currencies: [
          {
            ...EUROS,
            currencyCode: 'CHF',
            invoices: compared(0, 9),
            gross: compared(0, 9000),
            states: { ...EUROS.states, open: { invoices: compared(0, 0), gross: compared(0, 0) } },
            open: compared(0, 0),
            owingInvoices: compared(0, 0),
          },
        ],
      })
    answerList = () => json(listOf([]))
    await render()

    expect(text()).toContain(
      'Im Zeitraum wurde keine Rechnung in CHF ausgestellt. Die Zahlen des Vergleichs stehen daneben.',
    )
    expect(tile('Fakturiert')).toContain('Vergleich: CHF 9’000.00')
    expect(tile('Fakturiert')).toContain('Keine Rechnung, im Vergleich 9 (-9)')
    expect(container.querySelector('table')).toBeNull()
    expect(tabs()[0].textContent).toBe('Alle0')
  })

  /** A state no invoice is in says so in its own words, with the selection still there. */
  it('invoicesRegisterWithAnEmptyStateTest', async () => {
    answerList = (url) => json(url.includes('state=OVERDUE') ? listOf([]) : listOf(ROWS))
    await render('/statistik/rechnungen?zustand=ueberfaellig')

    expect(text()).toContain('Keine Rechnung des Zeitraums ist überfällig')
    expect(container.querySelector('table')).toBeNull()
    expect(tabs()).toHaveLength(5)
    expect(tile('Fakturiert')).toContain('CHF12’500.00')
  })

  /** A customer in the address narrows both requests and is named above the figures. */
  it('invoicesRegisterForOneCustomerTest', async () => {
    answerSummary = () =>
      json({ ...SUMMARY_ANSWER, partner: { id: 42, name: 'Druckerei Meier AG' } })
    await render('/statistik/rechnungen?kunde=42')

    expect(summaryRequests()).toEqual([`${SUMMARY}?${DEFAULT_RANGE}&partnerId=42`])
    expect(listRequests()).toEqual([
      `${LIST}?${DEFAULT_RANGE}&state=ALL&partnerId=42&currency=CHF&${FIRST_PAGE}`,
    ])
    expect(text()).toContain('Nur Rechnungen an Druckerei Meier AG')
  })

  /** The customer is taken out again with one click, and the other choices stay. */
  it('invoicesRegisterRemovesTheCustomerTest', async () => {
    answerSummary = (url) =>
      json(
        url.includes('partnerId=42')
          ? { ...SUMMARY_ANSWER, partner: { id: 42, name: 'Druckerei Meier AG' } }
          : SUMMARY_ANSWER,
      )
    await render('/statistik/rechnungen?kunde=42&zustand=offen&seite=2')

    await click(button('Kundenfilter entfernen'))

    expect(address()).toBe('/statistik/rechnungen?zustand=offen')
    expect(summaryRequests().at(-1)).toBe(`${SUMMARY}?${DEFAULT_RANGE}`)
    expect(listRequests().at(-1)).toBe(`${LIST}?${DEFAULT_RANGE}&state=OPEN&currency=CHF&${FIRST_PAGE}`)
    expect(text()).not.toContain('Nur Rechnungen an')
  })

  /** A customer the tenant never invoiced has no name to show, and the filter still stands. */
  it('invoicesRegisterForACustomerWithoutAnInvoiceTest', async () => {
    answerSummary = () => json({ range: RANGE, partner: { id: 99 }, currencies: [] })
    await render('/statistik/rechnungen?kunde=99')

    expect(text()).toContain('Nur Rechnungen an einen Kunden ohne Rechnung')
    expect(text()).toContain('An diesen Kunden wurde im Zeitraum keine Rechnung ausgestellt.')
    expect(button('Kundenfilter entfernen')).toBeDefined()
    expect(listRequests()).toEqual([])
  })

  /** Without a customer in the address there is no filter to remove. */
  it('invoicesRegisterWithoutACustomerTest', async () => {
    await render()

    expect(text()).not.toContain('Nur Rechnungen an')
    expect(summaryRequests()[0]).not.toContain('partnerId')
    expect(listRequests()[0]).not.toContain('partnerId')
  })

  it('invoicesRegisterWhileLoadingTest', async () => {
    answerSummary = () => new Promise<Response>(() => {})
    await render()

    expect(text()).toContain('Rechnungen werden geladen')
    expect(text()).toContain('Der Zeitraum steht hier, sobald die Zahlen da sind.')
    // The list waits for the figures: they say which currency it holds.
    expect(listRequests()).toEqual([])
  })

  /** The figures are there before the list: the tiles stand, the table says it is loading. */
  it('invoicesRegisterWhileTheListIsLoadingTest', async () => {
    answerList = () => new Promise<Response>(() => {})
    await render()

    expect(tile('Fakturiert')).toContain('CHF12’500.00')
    expect(tabs()).toHaveLength(5)
    expect(text()).toContain('Wird geladen')
    expect(container.querySelector('table')).toBeNull()
  })

  /** A refusal of the backend stands at the field of its parameter, in its words. */
  it('invoicesRegisterShowsARefusalAtItsFieldTest', async () => {
    answerSummary = () =>
      json(
        {
          detail: 'Die Eingabe ist ungültig.',
          errors: [{ field: 'to', message: 'Ein Zeitraum umfasst höchstens 5 Jahre.' }],
        },
        400,
      )
    await render('/statistik/rechnungen?zeitraum=frei&von=2019-01-01&bis=2026-03-09')

    const hint = document.getElementById(`${fieldOf('Bis').id}-hint`)
    expect(hint?.textContent).toBe('Ein Zeitraum umfasst höchstens 5 Jahre.')
    expect(text()).toContain('Eingabe prüfen')
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(listRequests()).toEqual([])
  })

  it('invoicesRegisterShowsAnErrorTest', async () => {
    answerSummary = () => json({ detail: 'Die Statistik ist nicht erreichbar.' }, 500)
    await render()

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Die Statistik ist nicht erreichbar.',
    )
    expect(container.querySelector('h3')).toBeNull()
  })

  /** The list fails alone: the figures stay, and the error stands where the rows would. */
  it('invoicesRegisterShowsAnErrorOfTheListTest', async () => {
    answerList = () => json({ detail: 'Die Liste ist nicht erreichbar.' }, 500)
    await render()

    expect(tile('Fakturiert')).toContain('CHF12’500.00')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Die Liste ist nicht erreichbar.',
    )
    expect(container.querySelector('table')).toBeNull()
  })

  /** Switched off for the tenant: the screen says so and asks the server nothing. */
  it('invoicesRegisterWithoutTheModuleTest', async () => {
    await render('/statistik/rechnungen', ['REPORT_VIEW', 'INVOICE_READ'], [])

    expect(requested).toEqual([])
    expect(container.querySelector('h3')).toBeNull()
  })

  /** Both rights, as at the endpoint: one of them alone opens nothing. */
  it('invoicesRegisterWithoutOneOfTheRightsTest', async () => {
    await render('/statistik/rechnungen', ['REPORT_VIEW'])
    expect(requested).toEqual([])

    act(() => root.unmount())
    root = createRoot(container)
    await render('/statistik/rechnungen', ['INVOICE_READ'])
    expect(requested).toEqual([])
  })
})
