// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { at } from '../../dashboard/fixtures'
import type { Placement } from '../../dashboard/grid'
import type { DashboardLayout } from '../../lib/types'
import { DashboardPage } from '../DashboardPage'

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
      'AufträgeAnzahl Entwürfe',
      'NachfassenIhre fälligen Erinnerungen zu Offerten',
      'Letzte AufträgeDie neusten Aufträge mit Betrag und Status',
    ])

    await click('AufträgeAnzahl Entwürfe')

    // Into the first gap, and the keyboard goes on from there.
    expect(cells('orders')).toBe('4 / span 3 | 1 / span 2')
    expect(document.activeElement).toBe(frame('orders'))
    expect(announced()).toBe('Aufträge hinzugefügt: Spalte 4, Zeile 1, 3 breit, 2 hoch.')
  })

  it('addWithNothingLeftTest', async () => {
    stored = { widgets: [at('products', 0, 0), at('priceGroups', 3, 0)], lockVersion: 0 }
    await render(session(['PRODUCT_READ']))
    await click('Anpassen')

    await click('Widget hinzufügen')

    expect(text()).toContain('Alle Widgets, die Sie sehen dürfen, liegen schon auf der Übersicht.')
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
