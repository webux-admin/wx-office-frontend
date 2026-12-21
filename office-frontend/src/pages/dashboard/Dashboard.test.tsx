// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { at } from '../../dashboard/fixtures'
import { MAX_WIDGETS, type Placement } from '../../dashboard/grid'
import type { DashboardLayout } from '../../lib/types'
import { DashboardPage } from '../DashboardPage'
import { LOGO, mineOf } from '../ticket/ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1
const DASHBOARD = `/api/tenants/${TENANT}/dashboard`

/** Every right a widget of the overview asks for. */
const ALL_RIGHTS = [
  'OFFER_READ',
  'ORDER_READ',
  'DELIVERY_NOTE_READ',
  'INVOICE_READ',
  'PARTNER_READ',
  'PRODUCT_READ',
  'INVENTORY_READ',
  'TIME_READ',
]

const ALL_TILES = [
  'offers',
  'orders',
  'deliveryNotes',
  'invoices',
  'customers',
  'suppliers',
  'products',
  'priceGroups',
  'inventory',
]

/** The statistics of the overview, and what each of them asks. */
const STATISTICS = [
  at('invoicedRevenue', 0, 2, 6, 4),
  at('revenueByCustomer', 6, 2, 6, 4),
  at('openItems', 0, 6, 6, 4),
  at('offerStatistics', 6, 6, 6, 4),
  at('workedHours', 0, 10, 6, 4),
]
const STATISTICS_ASK = [
  '/invoice-statistics/revenue',
  '/invoice-statistics/revenue/customers',
  '/open-items/aging',
  '/offers/statistics',
  '/time-entries/totals/by/week',
]

type Sent = { method: string; url: string; body?: { widgets: Placement[]; lockVersion?: number } }

let container: HTMLDivElement
let root: Root
let sent: Sent[]
/** What the server holds for this user, undefined while they arranged nothing. */
let stored: DashboardLayout | undefined
/** What a write answers instead of storing, or a read instead of the arrangement. */
let refuse: { method: string; status: number; detail: string } | undefined
/** How many records every list of the server holds. */
let records: number

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/** The arrangement on the server, the way the backend keeps it. */
function dashboardAnswer({ method, body }: Sent) {
  if (refuse?.method === method) return json({ detail: refuse.detail }, refuse.status)
  if (method === 'DELETE') {
    stored = undefined
    return Promise.resolve(new Response(null, { status: 204 }))
  }
  if (method === 'PUT') {
    const version = stored === undefined ? 0 : stored.lockVersion + 1
    stored = { widgets: body?.widgets ?? [], lockVersion: version }
    return json(stored)
  }
  return json(stored === undefined ? {} : { layout: stored })
}

function stubFetch() {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const request: Sent = {
      method: init?.method ?? 'GET',
      url,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    }
    sent.push(request)
    if (url === DASHBOARD) return dashboardAnswer(request)
    if (url.includes('/catalogues')) return json({})
    if (url.includes('/price-groups')) return json([{ id: 1 }, { id: 2 }])
    if (url.includes('/revenue/customers')) {
      return json({ from: '2026-01-01', to: '2026-12-31', currencies: [] })
    }
    if (url.includes('/invoice-statistics/')) {
      return json({ asOf: '2026-12-20', previousYearAsOf: '2025-12-20', currencies: [] })
    }
    if (url.includes('/open-items/aging')) return json({ asOf: '2026-12-20', currencies: [] })
    if (url.includes('/offers/statistics')) {
      const outcomes = { from: '2026-01-01', accepted: 0, declined: 0, decided: 0, months: [] }
      return json({ asOf: '2026-12-20', open: [], outcomes })
    }
    if (url.includes('/time-entries/totals/by/week')) return json([])
    if (url.includes('/reminders/due')) {
      return json(
        Array.from({ length: records }, (_, index) => ({
          reminderId: index,
          documentId: index,
          documentNumber: `OF-${index}`,
          dueAt: '2026-08-20T07:00:00Z',
        })),
      )
    }
    const size = Number(new URL(url, 'http://localhost').searchParams.get('size'))
    if (url.includes('/tickets/mine')) {
      const content = Array.from({ length: Math.min(records, size) }, (_, index) =>
        mineOf({ ...LOGO, id: index }),
      )
      return json({ content, page: 0, size, totalElements: records, totalPages: 1, sort: '' })
    }
    const content = Array.from({ length: Math.min(records, size) }, (_, index) => ({
      id: index,
      name: `Partner ${index}`,
      partnerName: `Empfänger ${index}`,
      status: 'DRAFT',
      totalGross: 10,
      isCustomer: true,
    }))
    return json({ content, page: 0, size, totalElements: records, totalPages: 1, sort: '' })
  })
}

function session(permissions: string[], modules: string[] = ['INVENTORY']): AuthState {
  return {
    user: {
      userId: 1,
      username: 'muster',
      activeTenantId: TENANT,
      superuser: false,
      tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules }],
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

beforeEach(() => {
  sent = []
  stored = undefined
  refuse = undefined
  records = 2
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

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(auth: AuthState = session(ALL_RIGHTS)): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AuthContext.Provider value={auth}>
          <QueryClientProvider client={client}>
            <DashboardPage />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

function text(): string {
  return document.body.textContent ?? ''
}

function frame(key: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-widget="${key}"]`)
  if (found === null) throw new Error(`Widget ${key} liegt nicht auf der Übersicht`)
  return found
}

/** The keys on screen, in the order of the page. */
function keys(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-widget]')].map(
    (element) => element.dataset.widget ?? '',
  )
}

/** The cells of a widget, as the stylesheet gets them: «Spalten | Zeilen», counted from 1. */
function cells(key: string): string {
  const { style } = frame(key)
  return `${style.getPropertyValue('--widget-columns')} | ${style.getPropertyValue('--widget-rows')}`
}

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find(
    (entry) => entry.textContent === name || entry.getAttribute('aria-label') === name,
  )
  if (found === undefined) throw new Error(`Kein Knopf «${name}»`)
  return found
}

async function click(name: string): Promise<void> {
  await act(async () => button(name).click())
  await settle()
}

/** Presses a key where the focus is, as a keyboard does. */
async function press(key: string, shiftKey = false): Promise<void> {
  await act(async () => {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  })
}

/** Types into the search of the dialog. */
async function search(term: string): Promise<void> {
  const field = document.querySelector<HTMLInputElement>('[role="dialog"] input')
  if (field === null) throw new Error('Kein Suchfeld')
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(field, term)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** What the dialog offers. */
function offeredNames(): string[] {
  return [...document.querySelectorAll('[role="dialog"] li')].map(
    (entry) => entry.textContent ?? '',
  )
}

function announced(): string {
  return document.querySelector('[aria-live="polite"].sr-only')?.textContent ?? ''
}

function requested(part: string): boolean {
  return sent.some(({ url }) => url.includes(part))
}

function writes(): Sent[] {
  return sent.filter(({ method }) => method !== 'GET')
}

describe('Dashboard without an arrangement', () => {
  /** What the overview has always shown: four tiles abreast, then two lists abreast. */
  it('dashboardShowsTheStandardTest', async () => {
    await render()

    expect(keys()).toEqual([...ALL_TILES, 'dueReminders', 'recentPartners', 'recentOrders'])
    // A statistic is there for whoever adds it.
    expect(sent.filter(({ url }) => STATISTICS_ASK.some((part) => url.includes(part)))).toEqual([])
    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(cells('invoices')).toBe('10 / span 3 | 1 / span 2')
    expect(cells('customers')).toBe('1 / span 3 | 3 / span 2')
    expect(cells('inventory')).toBe('1 / span 3 | 5 / span 2')
    expect(cells('dueReminders')).toBe('1 / span 6 | 7 / span 4')
    expect(cells('recentPartners')).toBe('7 / span 6 | 7 / span 4')
    expect(cells('recentOrders')).toBe('1 / span 6 | 11 / span 4')
    expect(frame('offers').textContent).toBe('Offerten2 Entwürfe')
    expect(frame('priceGroups').textContent).toBe('Preisgruppen2 Gruppen')
  })

  it('dashboardWithoutSomeRightsLeavesNoGapTest', async () => {
    await render(session(['INVOICE_READ', 'PRODUCT_READ', 'ORDER_READ']))

    expect(keys()).toEqual(['orders', 'invoices', 'products', 'priceGroups', 'recentOrders'])
    expect(cells('orders')).toBe('1 / span 3 | 1 / span 2')
    expect(cells('priceGroups')).toBe('10 / span 3 | 1 / span 2')
    expect(cells('recentOrders')).toBe('1 / span 6 | 3 / span 4')
  })

  it('dashboardAsksNothingForAWidgetWithoutItsRightOrModuleTest', async () => {
    await render(session(['INVOICE_READ', 'INVENTORY_READ'], []))

    expect(keys()).toEqual(['invoices'])
    expect(sent.map(({ url }) => url)).toEqual([
      DASHBOARD,
      `/api/tenants/${TENANT}/invoices?status=DRAFT&size=1`,
    ])
  })

  it('dashboardLeavesOutAnEmptyListTest', async () => {
    records = 0
    await render()

    expect(keys()).toEqual(ALL_TILES)
  })

  /** Whoever works on tickets finds their own before the other lists, without adding anything. */
  it('dashboardShowsOnesOwnTicketsTest', async () => {
    await render(session(['TICKET_READ', 'PARTNER_READ'], ['TICKET']))

    expect(keys()).toEqual(['customers', 'suppliers', 'myTickets', 'recentPartners'])
    expect(cells('myTickets')).toBe('1 / span 6 | 3 / span 4')
    expect(frame('myTickets').querySelectorAll('li')).toHaveLength(2)
    // The standard and the list ask the same question, so its answer serves both.
    const asked = sent.map(({ url }) => url).filter((url) => url.includes('/tickets/'))
    expect([...new Set(asked)]).toEqual([`/api/tenants/${TENANT}/tickets/mine?page=0&size=6`])
  })

  it('dashboardWithoutATicketLeavesThemOutTest', async () => {
    records = 0
    await render(session(['TICKET_READ', 'PARTNER_READ'], ['TICKET']))
    expect(keys()).toEqual(['customers', 'suppliers'])

    // Adjusting begins with everything, or the first ticket would never show up.
    await click('Anpassen')
    expect(keys()).toEqual(['customers', 'suppliers', 'myTickets', 'recentPartners'])
  })

  it('dashboardWithoutTheRightOrTheModuleAsksForNoTicketsTest', async () => {
    await render(session(['PARTNER_READ'], ['TICKET']))
    expect(keys()).not.toContain('myTickets')

    act(() => root.unmount())
    root = createRoot(container)
    await render(session(['TICKET_READ', 'PARTNER_READ'], []))
    expect(keys()).not.toContain('myTickets')
    expect(requested('/tickets/')).toBe(false)
  })

  /** Every due reminder is shown, as before: the list is as high as it has to be. */
  it('dashboardGrowsTheRemindersWithWhatIsDueTest', async () => {
    records = 10
    await render()

    expect(cells('dueReminders')).toBe('1 / span 6 | 7 / span 6')
    expect(cells('recentOrders')).toBe('1 / span 6 | 13 / span 4')
    expect(frame('dueReminders').querySelectorAll('li')).toHaveLength(10)
  })

  it('dashboardWithoutAnyRightTest', async () => {
    await render(session([]))

    expect(text()).toContain('Hier gibt es für Sie nichts zu zeigen')
    expect(text()).not.toContain('Anpassen')
  })

  it('dashboardThatCannotReadTheArrangementShowsTheStandardTest', async () => {
    refuse = { method: 'GET', status: 500, detail: 'kaputt' }
    await render()

    expect(keys()).toContain('offers')
    expect(text()).toContain('Ihre eigene Anordnung liess sich nicht laden')
    expect(button('Anpassen').disabled).toBe(true)

    refuse = undefined
    stored = { widgets: [at('orders', 0, 0)], lockVersion: 0 }
    await click('Erneut versuchen')

    expect(keys()).toEqual(['orders'])
    expect(button('Anpassen').disabled).toBe(false)
  })
})

describe('Dashboard with an arrangement', () => {
  it('dashboardShowsTheStoredArrangementTest', async () => {
    stored = {
      widgets: [at('offers', 6, 3, 2, 1), at('invoices', 0, 0, 6, 4)],
      lockVersion: 2,
    }
    await render()

    expect(keys()).toEqual(['invoices', 'offers'])
    expect(cells('invoices')).toBe('1 / span 6 | 1 / span 4')
    expect(cells('offers')).toBe('7 / span 2 | 4 / span 1')
    // Nothing is asked for a widget that does not lie there.
    expect(requested('/partners')).toBe(false)
    expect(requested('/reminders/due')).toBe(false)
  })

  /**
   * One row high a tile is a line: name and number, and what is counted in the tooltip and for the
   * screen reader. On a narrow window it is the square of every other tile.
   */
  it('dashboardDrawsASmallTileAsOneLineTest', async () => {
    stored = { widgets: [at('offers', 0, 0, 3, 1), at('orders', 3, 0)], lockVersion: 0 }
    await render()

    const line = frame('offers').querySelector('[title="Offerten: 2 Entwürfe"]')
    expect(line?.querySelector('h2')?.textContent).toBe('Offerten')
    expect(line?.querySelector('span[aria-hidden="true"]')?.textContent).toBe('2')
    expect(line?.querySelector('.sr-only')?.textContent).toBe('2 Entwürfe')
    expect(line?.closest('.max-lg\\:hidden')).not.toBeNull()
    expect(frame('offers').querySelector('.lg\\:hidden')?.textContent).toBe('Offerten2 Entwürfe')
    expect(frame('orders').querySelector('[title]')).toBeNull()
  })

  /** A list asks for as many rows as fit into its height. */
  it('dashboardFillsAListToItsHeightTest', async () => {
    records = 30
    stored = {
      widgets: [at('recentPartners', 0, 0, 6, 2), at('dueReminders', 6, 0, 6, 12)],
      lockVersion: 0,
    }
    await render()

    expect(requested('/partners?activeOnly=true&sort=createdAt%2Cdesc&size=2')).toBe(true)
    expect(frame('recentPartners').querySelectorAll('li')).toHaveLength(2)
    expect(frame('dueReminders').querySelectorAll('li')).toHaveLength(24)
    expect(frame('dueReminders').textContent).toContain('24 von 30')
  })

  it('dashboardKeepsThePlaceOfAnEmptyListTest', async () => {
    records = 0
    stored = { widgets: [at('dueReminders', 0, 0, 6, 4)], lockVersion: 0 }
    await render()

    expect(frame('dueReminders').textContent).toContain('Zurzeit ist nichts nachzufassen.')
  })

  it('dashboardPassesOverWhatItMayNotOrCannotShowTest', async () => {
    stored = {
      widgets: [at('invoices', 0, 0), at('inventory', 3, 0), at('weather', 6, 0)],
      lockVersion: 0,
    }
    await render(session(ALL_RIGHTS, []))

    expect(keys()).toEqual(['invoices'])
    expect(requested('/inventory')).toBe(false)
  })

  it('dashboardShowsTheStatisticsTest', async () => {
    stored = { widgets: STATISTICS, lockVersion: 0 }
    await render(session(ALL_RIGHTS, ['TIMETRACKING']))

    expect(keys()).toEqual(STATISTICS.map(({ key }) => key))
    for (const part of STATISTICS_ASK) expect(requested(part)).toBe(true)
    expect(sent).toHaveLength(1 + STATISTICS.length)
  })

  /** Stored while the right was there: without it nothing is drawn and nothing is asked. */
  it('dashboardPassesOverAStatisticWithoutItsRightTest', async () => {
    stored = { widgets: [at('products', 0, 0), ...STATISTICS], lockVersion: 0 }
    await render(session(['PRODUCT_READ', 'PARTNER_READ', 'TIME_TRACK'], ['TIMETRACKING']))

    expect(keys()).toEqual(['products'])
    for (const part of STATISTICS_ASK) expect(requested(part)).toBe(false)
  })

  it('dashboardPassesOverTheHoursWithoutTheirModuleTest', async () => {
    stored = { widgets: STATISTICS, lockVersion: 0 }
    await render(session(ALL_RIGHTS, []))

    expect(keys()).toEqual(['invoicedRevenue', 'revenueByCustomer', 'openItems', 'offerStatistics'])
    expect(requested('/time-entries')).toBe(false)
  })

  /**
   * A module whose right or switch is gone is hidden, neither greyed out nor a link to a refusal,
   * and it is back where it was with the right (frontend ADR-0119).
   */
  it('dashboardHidesAModuleWithoutItsRightOrSwitchTest', async () => {
    stored = {
      widgets: [at('projects', 0, 0), at('journal', 3, 0), at('invoices', 6, 0)],
      lockVersion: 0,
    }

    await render(session(['INVOICE_READ', 'PROJECT_READ'], ['ACCOUNTING']))
    expect(keys()).toEqual(['invoices'])
    expect(text()).not.toContain('Projekte')
    expect(cells('invoices')).toBe('7 / span 3 | 1 / span 2')

    await render(session(['INVOICE_READ', 'PROJECT_READ', 'ACCOUNTING_READ'], ['PROJECT', 'ACCOUNTING']))
    expect(keys()).toEqual(['projects', 'journal', 'invoices'])
  })

  /** Rights to screens only, none of which is part of the standard. */
  it('dashboardWithoutAStandardTest', async () => {
    await render(session(['ACCOUNTING_READ'], ['ACCOUNTING']))

    expect(keys()).toEqual([])
    expect(text()).toContain('Mit «Anpassen» wählen Sie, welche Module hier stehen.')
    // Below 1024 px there is no such button, and the page says why.
    expect(text()).toContain('Dafür ist dieses Fenster zu schmal')
  })

  it('dashboardWithoutWidgetsTest', async () => {
    stored = { widgets: [], lockVersion: 0 }
    await render()

    expect(keys()).toEqual([])
    expect(text()).toContain('Ihre Übersicht ist leer')
  })
})

describe('adjusting the dashboard', () => {
  it('adjustMutesTheLinksAndStartsOnTheFirstWidgetTest', async () => {
    await render()
    expect(frame('offers').querySelector('[inert]')).toBeNull()

    await click('Anpassen')

    for (const key of keys()) {
      for (const link of frame(key).querySelectorAll('a')) {
        expect(link.closest('[inert]')).not.toBeNull()
      }
    }
    expect(document.activeElement).toBe(frame('offers'))
    expect(frame('offers').getAttribute('aria-label')).toBe(
      'Offerten, Spalte 1, Zeile 1, 3 breit, 2 hoch',
    )
  })

  /** A whole card leads to its list, and while it is arranged it leads nowhere. */
  it('adjustMutesTheCardsOfTheStatisticsTest', async () => {
    const linked = ['openItems', 'offerStatistics', 'workedHours']
    stored = { widgets: STATISTICS, lockVersion: 0 }
    await render(session(ALL_RIGHTS, ['TIMETRACKING']))
    for (const key of linked) {
      expect(frame(key).querySelector('h2 a')?.closest('[inert]')).toBeNull()
    }

    await click('Anpassen')

    for (const key of linked) {
      expect(frame(key).querySelector('h2 a')?.closest('[inert]')).not.toBeNull()
    }
  })

  /** A moved element starts its animation again, so the tiles would blink at every step. */
  it('adjustEndsTheEntranceOfTheTilesTest', async () => {
    const entering = () => document.querySelectorAll('.dashboard-enter').length
    await render()
    expect(entering()).toBe(ALL_TILES.length)

    await click('Anpassen')
    expect(entering()).toBe(0)

    await click('Abbrechen')
    expect(entering()).toBe(0)
  })

  /** A list that is empty today would otherwise be missing for good once this is stored. */
  it('adjustShowsTheEmptyListsAsWellTest', async () => {
    records = 0
    await render()

    await click('Anpassen')

    expect(keys()).toEqual([...ALL_TILES, 'dueReminders', 'recentPartners', 'recentOrders'])
  })

  it('adjustMovesWithTheArrowKeysTest', async () => {
    stored = { widgets: [at('offers', 0, 0), at('orders', 3, 0)], lockVersion: 4 }
    await render()
    await click('Anpassen')

    await press('ArrowRight')

    expect(cells('offers')).toBe('2 / span 3 | 1 / span 2')
    expect(cells('orders')).toBe('4 / span 3 | 3 / span 2')
    expect(document.activeElement).toBe(frame('offers'))
    expect(announced()).toBe(
      'Offerten: Spalte 2, Zeile 1, 3 breit, 2 hoch. Ein anderes Widget ist verschoben.',
    )

    await click('Fertig')

    expect(writes()).toEqual([
      {
        method: 'PUT',
        url: DASHBOARD,
        body: { widgets: [at('offers', 1, 0), at('orders', 3, 2)], lockVersion: 4 },
      },
    ])
    expect(keys()).toEqual(['offers', 'orders'])
    expect(cells('offers')).toBe('2 / span 3 | 1 / span 2')
    expect(document.activeElement).toBe(button('Anpassen'))
  })

  it('adjustResizesWithShiftAndTheArrowKeysTest', async () => {
    stored = { widgets: [at('offers', 0, 0)], lockVersion: 0 }
    await render()
    await click('Anpassen')

    await press('ArrowRight', true)
    await press('ArrowUp', true)
    expect(cells('offers')).toBe('1 / span 4 | 1 / span 1')

    // One row is the smallest a tile can be.
    await press('ArrowUp', true)
    expect(cells('offers')).toBe('1 / span 4 | 1 / span 1')
    expect(announced()).toBe('Offerten bleibt: weiter geht es nicht.')
  })

  it('adjustWithTheMenuTest', async () => {
    stored = { widgets: [at('offers', 0, 0)], lockVersion: 0 }
    await render()
    await click('Anpassen')

    await click('Offerten anordnen')
    expect(button('Nach links').getAttribute('aria-disabled')).toBe('true')
    await click('Nach links')
    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    await click('Nach unten')
    await click('Nach unten')
    await click('Breiter')

    // The menu stays for the next step, and its greyed out entries keep the focus.
    expect(cells('offers')).toBe('1 / span 4 | 3 / span 2')
    expect(document.activeElement).toBe(button('Breiter'))
  })

  it('escapeClosesTheMenuAndNothingElseTest', async () => {
    stored = { widgets: [at('offers', 0, 0)], lockVersion: 0 }
    await render()
    await click('Anpassen')
    await click('Offerten anordnen')
    await press('ArrowDown')
    expect(document.activeElement).toBe(button('Nach rechts'))

    await press('Escape')

    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.activeElement).toBe(button('Offerten anordnen'))
    expect(text()).toContain('Fertig')
  })

  it('removeLeavesTheGapAndGoesOnWithTheNextWidgetTest', async () => {
    stored = {
      widgets: [at('offers', 0, 0), at('orders', 3, 0), at('invoices', 6, 0)],
      lockVersion: 0,
    }
    await render()
    await click('Anpassen')
    await click('Aufträge anordnen')

    await click('Entfernen')

    expect(keys()).toEqual(['offers', 'invoices'])
    expect(cells('invoices')).toBe('7 / span 3 | 1 / span 2')
    expect(document.activeElement).toBe(frame('invoices'))
    expect(announced()).toBe('Aufträge entfernt.')
  })

  it('removeTheLastWidgetTest', async () => {
    stored = { widgets: [at('offers', 0, 0)], lockVersion: 0 }
    await render()
    await click('Anpassen')
    await click('Offerten anordnen')

    await click('Entfernen')
    expect(document.activeElement).toBe(button('Widget hinzufügen'))
    await click('Fertig')

    expect(stored.widgets).toEqual([])
    expect(text()).toContain('Ihre Übersicht ist leer')
  })

  it('addOffersWhatIsAllowedAndNotThereTest', async () => {
    stored = { widgets: [at('offers', 0, 0), at('invoices', 6, 0)], lockVersion: 0 }
    await render(session(['OFFER_READ', 'INVOICE_READ', 'ORDER_READ', 'INVENTORY_READ'], []))
    await click('Anpassen')

    await click('Widget hinzufügen')
    const offered = [...document.querySelectorAll('[role="dialog"] li')].map(
      (entry) => entry.textContent,
    )
    expect(offered).toEqual([
      'Fakturierter UmsatzLaufendes Jahr und zwölf Monate, neben dem Vorjahr',
      'Umsatz nach KundeDie grössten Kunden der letzten zwölf Monate',
      'Offene PostenWas Kunden schulden, davon überfällig, und nach Alter',
      'Offene OffertenOffene Summe, angenommen und abgelehnt, Erfolgsquote',
      'NachfassenIhre fälligen Erinnerungen zu Offerten',
      'Letzte AufträgeDie neusten Aufträge mit Betrag und Status',
      'AufträgeAnzahl Entwürfe',
      'ZahlungseingängeZahlungen',
      'GuthabenZahlungen',
      'Offene Posten (Verkauf)',
      'KleindifferenzenOffene Posten',
    ])

    await click('AufträgeAnzahl Entwürfe')

    // Into the first gap, and the keyboard goes on from there.
    expect(cells('orders')).toBe('4 / span 3 | 1 / span 2')
    expect(document.activeElement).toBe(frame('orders'))
    expect(announced()).toBe('Aufträge hinzugefügt: Spalte 4, Zeile 1, 3 breit, 2 hoch.')
  })

  it('addAStatisticTest', async () => {
    stored = { widgets: [at('invoices', 0, 0)], lockVersion: 0 }
    await render(session(['INVOICE_READ']))
    expect(requested('/invoice-statistics')).toBe(false)
    await click('Anpassen')

    await click('Widget hinzufügen')
    await click('Fakturierter UmsatzLaufendes Jahr und zwölf Monate, neben dem Vorjahr')
    expect(cells('invoicedRevenue')).toBe('4 / span 6 | 1 / span 4')
    expect(frame('invoicedRevenue').textContent).toContain('Noch keine Rechnung ausgestellt.')

    await click('Fertig')
    expect(stored.widgets).toContainEqual(at('invoicedRevenue', 3, 0, 6, 4))
  })

  it('addTheHoursTest', async () => {
    stored = { widgets: [], lockVersion: 0 }
    await render(session(['TIME_READ'], ['TIMETRACKING']))
    await click('Anpassen')

    await click('Widget hinzufügen')
    await click('Geleistete StundenLaufende Woche und zwölf Wochen, alle zusammen')
    await click('Fertig')

    expect(stored.widgets).toEqual([at('workedHours', 0, 0, 6, 4)])
    expect(requested('/time-entries/totals/by/week')).toBe(true)
  })

  /** A screen without a number of its own: the tile leads there and asks the server nothing. */
  it('addAModuleTest', async () => {
    stored = { widgets: [], lockVersion: 0 }
    await render(session(['PROJECT_READ'], ['PROJECT']))
    await click('Anpassen')
    const before = sent.length

    await click('Widget hinzufügen')
    await click('Projekte')

    expect(cells('projects')).toBe('1 / span 3 | 1 / span 2')
    expect(frame('projects').querySelector('a')?.getAttribute('href')).toBe('/projekte')
    expect(announced()).toBe('Projekte hinzugefügt: Spalte 1, Zeile 1, 3 breit, 2 hoch.')
    expect(sent).toHaveLength(before)

    await click('Fertig')
    expect(stored.widgets).toEqual([at('projects', 0, 0)])
  })

  it('addWithTheSearchTest', async () => {
    stored = { widgets: [], lockVersion: 0 }
    await render(session(['ACCOUNTING_READ', 'INVOICE_READ'], ['ACCOUNTING']))
    await click('Anpassen')
    await click('Widget hinzufügen')

    await search('bilanz')
    expect(offeredNames()).toEqual(['Bilanz'])

    await search('raumfahrt')
    expect(offeredNames()).toEqual([])
    expect(text()).toContain('Nichts gefunden zu «raumfahrt».')
  })

  it('addWithNothingLeftTest', async () => {
    stored = { widgets: [at('projects', 0, 0)], lockVersion: 0 }
    await render(session(['PROJECT_READ'], ['PROJECT']))
    await click('Anpassen')

    await click('Widget hinzufügen')

    expect(text()).toContain('Alles, was Sie sehen dürfen, liegt schon auf der Übersicht.')
  })

  /** The widgets nobody sees count as well: they are stored with the others. */
  it('addOnAFullOverviewTest', async () => {
    stored = {
      widgets: Array.from({ length: MAX_WIDGETS }, (_, index) => at(`old${index}`, 0, index, 1, 1)),
      lockVersion: 0,
    }
    await render(session(['PROJECT_READ'], ['PROJECT']))
    await click('Anpassen')

    await click('Widget hinzufügen')

    expect(text()).toContain('Die Übersicht ist voll.')
    expect(offeredNames()).toEqual([])
  })

  it('doneWithoutAChangeStoresNothingTest', async () => {
    await render()
    await click('Anpassen')
    await press('ArrowRight')
    await press('ArrowLeft')

    await click('Fertig')

    expect(writes()).toEqual([])
    expect(text()).toContain('Anpassen')
  })

  it('cancelWithoutAChangeLeavesAtOnceTest', async () => {
    await render()
    await click('Anpassen')

    await press('Escape')

    expect(text()).not.toContain('Änderungen verwerfen?')
    expect(document.activeElement).toBe(button('Anpassen'))
  })

  it('cancelAsksAndThrowsTheChangeAwayTest', async () => {
    stored = { widgets: [at('offers', 0, 0)], lockVersion: 0 }
    await render()
    await click('Anpassen')
    await press('ArrowRight')

    await click('Abbrechen')
    expect(text()).toContain('Änderungen verwerfen?')
    await click('Verwerfen')

    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(writes()).toEqual([])
  })

  /** The work is kept, and the next try is made on the state that is there now. */
  it('doneOnAnOldStateTest', async () => {
    stored = { widgets: [at('offers', 0, 0)], lockVersion: 1 }
    await render()
    await click('Anpassen')
    await press('ArrowRight')
    stored = { widgets: [at('offers', 9, 0)], lockVersion: 2 }
    refuse = { method: 'PUT', status: 409, detail: 'Ihre Übersicht wurde inzwischen geändert.' }

    await click('Fertig')
    expect(text()).toContain('Ihre Übersicht wurde inzwischen geändert.')
    expect(cells('offers')).toBe('2 / span 3 | 1 / span 2')

    refuse = undefined
    await click('Fertig')

    expect(writes().map(({ body }) => body?.lockVersion)).toEqual([1, 2])
    expect(stored.widgets).toEqual([at('offers', 1, 0)])
    expect(text()).not.toContain('inzwischen geändert')
  })

  it('resetBringsTheStandardBackTest', async () => {
    stored = { widgets: [at('invoices', 4, 4)], lockVersion: 3 }
    await render()
    await click('Anpassen')

    await click('Auf Standard zurücksetzen')
    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(writes()).toEqual([])
    await click('Fertig')

    expect(writes()).toEqual([{ method: 'DELETE', url: DASHBOARD, body: undefined }])
    expect(keys()).toEqual([...ALL_TILES, 'dueReminders', 'recentPartners', 'recentOrders'])
  })

  it('resetWithoutAnArrangementStoresNothingTest', async () => {
    await render()
    await click('Anpassen')
    await click('Auf Standard zurücksetzen')

    await click('Fertig')

    expect(writes()).toEqual([])
  })

  /** What the user cannot see is not lost by arranging the rest. */
  it('doneKeepsTheWidgetsThatAreNotShownTest', async () => {
    stored = { widgets: [at('offers', 0, 0), at('inventory', 3, 0)], lockVersion: 0 }
    await render(session(ALL_RIGHTS, []))
    await click('Anpassen')
    await press('ArrowRight')

    await click('Fertig')

    expect(stored.widgets).toEqual([at('offers', 1, 0), at('inventory', 3, 2)])
  })
})

describe('dragging on the dashboard', () => {
  /** A cell every 100 pixels to the right and every 88 down, as on a wide window. */
  const CELL = { width: 84, height: 72, gap: 16 }
  let columns: number

  /** First cell and how many, as the stylesheet gets them; the grid itself begins at 0. */
  function cellsIn({ style }: HTMLElement, name: string): [number, number] {
    const [, first, span] = /^(\d+) \/ span (\d+)$/.exec(style.getPropertyValue(name)) ?? []
    return first === undefined ? [0, 0] : [Number(first) - 1, Number(span)]
  }

  /** The grid as a browser would lay it out; jsdom lays out nothing. */
  function layOut() {
    const styleOf = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) =>
      element.querySelector(':scope > [data-widget]') === null
        ? styleOf(element)
        : // The three values the grid is asked for; the other hundreds are never read.
          ({
            gridTemplateColumns: Array.from({ length: columns }, () => `${CELL.width}px`).join(' '),
            gridAutoRows: `${CELL.height}px`,
            columnGap: `${CELL.gap}px`,
          } as CSSStyleDeclaration),
    )
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const [column, width] = cellsIn(this, '--widget-columns')
      const [row, height] = cellsIn(this, '--widget-rows')
      return new DOMRect(
        column * 100,
        row * 88,
        Math.max(0, width * 100 - CELL.gap),
        Math.max(0, height * 88 - CELL.gap),
      )
    })
  }

  beforeEach(() => {
    columns = 12
    layOut()
    stored = { widgets: [at('offers', 0, 0), at('orders', 3, 0)], lockVersion: 4 }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function point(
    type: string,
    on: Element,
    [clientX, clientY]: [number, number],
    rest: PointerEventInit = {},
  ): Promise<void> {
    await act(async () => {
      const event = new PointerEvent(type, {
        pointerId: 1,
        isPrimary: true,
        button: type === 'pointermove' ? -1 : 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX,
        clientY,
        bubbles: true,
        cancelable: true,
        ...rest,
      })
      on.dispatchEvent(event)
    })
  }

  /** Takes something and pulls it along, without letting go. */
  async function pull(on: Element, ...way: [number, number][]): Promise<void> {
    await point('pointerdown', on, [500, 300])
    for (const [right, down] of way) {
      await point('pointermove', on, [500 + right, 300 + down])
    }
  }

  async function letGo(on: Element): Promise<void> {
    await point('pointerup', on, [500, 300])
  }

  function grip(key: string, name: string): Element {
    const found = frame(key).querySelector(`[data-grip="${name}"]`)
    if (found === null) throw new Error(`Kein Griff «${name}» an ${key}`)
    return found
  }

  /** Where the held widget would land, undefined while none is being moved. */
  function landing(): string | undefined {
    const found = document.querySelector<HTMLElement>('[data-landing]')
    if (found === null) return undefined
    const { style } = found
    return `${style.getPropertyValue('--widget-columns')} | ${style.getPropertyValue('--widget-rows')}`
  }

  it('dragMovesAWidgetAndDoneStoresItTest', async () => {
    await render()
    await click('Anpassen')

    await pull(frame('offers'), [120, 10], [290, 30])

    // It follows the pointer by itself, what is in its way has gone, and nothing is said yet.
    expect(frame('offers').style.position).toBe('fixed')
    expect(frame('offers').style.translate).toBe('290px 30px')
    expect(landing()).toBe('4 / span 3 | 1 / span 2')
    expect(cells('orders')).toBe('4 / span 3 | 3 / span 2')
    expect(announced()).toBe('Die Übersicht wird angepasst.')

    await letGo(frame('offers'))

    expect(landing()).toBeUndefined()
    expect(frame('offers').style.position).toBe('')
    expect(frame('offers').style.translate).toBe('')
    expect(cells('offers')).toBe('4 / span 3 | 1 / span 2')
    expect(document.activeElement).toBe(frame('offers'))
    expect(announced()).toBe(
      'Offerten: Spalte 4, Zeile 1, 3 breit, 2 hoch. Ein anderes Widget ist verschoben.',
    )

    await click('Fertig')

    expect(writes().map(({ body }) => body)).toEqual([
      { widgets: [at('offers', 3, 0), at('orders', 3, 2)], lockVersion: 4 },
    ])
  })

  /** The tree keeps its order as long as something is held, and Tab has the new one after it. */
  it('dragOrdersTheWidgetsOnceItIsOverTest', async () => {
    await render()
    await click('Anpassen')

    await pull(frame('orders'), [-310, 0])
    expect(cells('offers')).toBe('1 / span 3 | 3 / span 2')
    expect(keys()).toEqual(['offers', 'orders'])
    await letGo(frame('orders'))

    expect(keys()).toEqual(['orders', 'offers'])
  })

  it('dragThereAndBackChangesNothingTest', async () => {
    await render()
    await click('Anpassen')

    await pull(frame('offers'), [300, 0], [600, 200], [20, 30])
    expect(cells('orders')).toBe('4 / span 3 | 1 / span 2')
    await letGo(frame('offers'))

    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(announced()).toBe('Die Übersicht wird angepasst.')
    await click('Abbrechen')
    expect(text()).not.toContain('Änderungen verwerfen?')
  })

  it('escapeEndsTheDragAndNothingElseTest', async () => {
    await render()
    await click('Anpassen')
    await pull(frame('offers'), [300, 0])

    await press('Escape')

    expect(landing()).toBeUndefined()
    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(cells('orders')).toBe('4 / span 3 | 1 / span 2')
    expect(frame('offers').style.translate).toBe('')
    expect(text()).toContain('Fertig')

    // What follows of the same press does nothing more, and nothing is left to ask about.
    await point('pointermove', frame('offers'), [900, 300])
    await letGo(frame('offers'))
    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    await press('Escape')
    expect(text()).not.toContain('Änderungen verwerfen?')
    expect(document.activeElement).toBe(button('Anpassen'))
  })

  it('dragTakenAwayByTheBrowserTest', async () => {
    await render()
    await click('Anpassen')
    await pull(frame('offers'), [300, 0])

    await point('pointercancel', frame('offers'), [800, 300])

    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(cells('orders')).toBe('4 / span 3 | 1 / span 2')
  })

  it('clickWithoutAMovementMovesNothingTest', async () => {
    await render()
    await click('Anpassen')

    await pull(frame('offers'), [2, 2])
    expect(landing()).toBeUndefined()
    await letGo(frame('offers'))

    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
  })

  it('dragOutsideOfAdjustingTest', async () => {
    await render()

    await pull(frame('offers'), [300, 0])
    await letGo(frame('offers'))

    expect(landing()).toBeUndefined()
    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(frame('offers').querySelector('[data-grip]')).toBeNull()
    expect(frame('offers').querySelector('a')?.closest('[inert]')).toBeNull()
  })

  it('dragInANarrowWindowTest', async () => {
    await render()
    await click('Anpassen')
    columns = 2

    await pull(frame('offers'), [300, 0])

    expect(landing()).toBeUndefined()
  })

  it('dragOnlyWithThePrimaryButtonAndTheFirstFingerTest', async () => {
    await render()
    await click('Anpassen')

    for (const other of [{ button: 2 }, { button: 1 }, { isPrimary: false }]) {
      await point('pointerdown', frame('offers'), [500, 300], other)
      await point('pointermove', frame('offers'), [800, 300])
      expect(landing()).toBeUndefined()
    }

    await pull(frame('offers'), [600, 0])
    await point('pointerdown', frame('orders'), [500, 300], { pointerId: 2 })
    await point('pointermove', frame('orders'), [500, 600], { pointerId: 2 })
    expect(landing()).toBe('7 / span 3 | 1 / span 2')
  })

  it('menuButtonDoesNotDragTest', async () => {
    await render()
    await click('Anpassen')

    await pull(button('Offerten anordnen'), [300, 0])

    expect(landing()).toBeUndefined()
  })

  /** Otherwise a step in the middle of a drag, or a save, would be lost with the release. */
  it('keysWaitForTheEndOfTheDragTest', async () => {
    await render()
    await click('Anpassen')
    await pull(frame('offers'), [600, 0])

    await press('ArrowDown')
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }),
      )
    })
    await settle()
    expect(writes()).toEqual([])
    await letGo(frame('offers'))

    expect(cells('offers')).toBe('7 / span 3 | 1 / span 2')
    await press('ArrowDown')
    expect(cells('offers')).toBe('7 / span 3 | 2 / span 2')
  })

  it('gripsChangeTheSizeCellByCellTest', async () => {
    await render()
    await click('Anpassen')

    await pull(grip('offers', 'corner'), [110, 80])
    // It stays in its cells and grows there, so there is no other place to show.
    expect(landing()).toBeUndefined()
    expect(frame('offers').style.position).toBe('')
    expect(cells('offers')).toBe('1 / span 4 | 1 / span 3')
    expect(cells('orders')).toBe('4 / span 3 | 4 / span 2')
    await letGo(grip('offers', 'corner'))
    expect(announced()).toBe(
      'Offerten: Spalte 1, Zeile 1, 4 breit, 3 hoch. Ein anderes Widget ist verschoben.',
    )

    await pull(grip('offers', 'right'), [-200, 170])
    await letGo(grip('offers', 'right'))
    expect(cells('offers')).toBe('1 / span 2 | 1 / span 3')
    expect(cells('orders')).toBe('4 / span 3 | 1 / span 2')

    // The smallest and the biggest a tile can be.
    await pull(grip('offers', 'bottom'), [400, -900])
    await letGo(grip('offers', 'bottom'))
    expect(cells('offers')).toBe('1 / span 2 | 1 / span 1')
    await pull(grip('offers', 'corner'), [2000, 2000])
    await letGo(grip('offers', 'corner'))
    expect(cells('offers')).toBe('1 / span 6 | 1 / span 4')
  })

  it('escapeGivesBackTheSizeTest', async () => {
    await render()
    await click('Anpassen')
    await pull(grip('offers', 'corner'), [110, 80])

    await press('Escape')

    expect(cells('offers')).toBe('1 / span 3 | 1 / span 2')
    expect(cells('orders')).toBe('4 / span 3 | 1 / span 2')
  })
})
