import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { optionalOriginOf } from '../../lib/origin'
import type { StatisticsRange } from '../../lib/types'
import { StatisticsPage } from '../StatisticsPage'

/**
 * What the tests of the two rankings share: the screen mounted in a router with a session, and
 * the ways to read and to drive it. Test code only — no screen imports it.
 */

/** The fourth quarter up to 20 December 2026 against the same days of 2025. */
export const RANGE: StatisticsRange = {
  period: 'THIS_QUARTER',
  from: '2026-10-01',
  to: '2026-12-20',
  compare: 'PREVIOUS_YEAR',
  compareFrom: '2025-10-01',
  compareTo: '2025-12-20',
  today: '2026-12-20',
}

/** The same quarter as the server names it without a comparison. */
export const RANGE_ALONE: StatisticsRange = {
  period: 'THIS_QUARTER',
  from: '2026-10-01',
  to: '2026-12-20',
  compare: 'NONE',
  today: '2026-12-20',
}

/** What a request carries where the address names nothing. */
export const DEFAULT_RANGE = 'period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR'

/** The first page in the order a ranking starts with. */
export const FIRST_PAGE = 'page=0&size=50&sort=revenue%2Cdesc'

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

/**
 * @param body what the server answers
 * @param status its status; a refusal is a problem document
 * @returns the answer as `fetch` hands it out
 */
export function json(body: unknown, status = 200): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' },
    }),
  )
}

/** Lets what is on its way arrive: the answers of the server and what the screen makes of them. */
export async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

/** Lets a typed term stand still for as long as the search waits before it asks. */
export async function waitForTheSearch() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 260))
  })
  await settle()
}

/**
 * The screen «Statistik» mounted in a container of its own.
 *
 * @returns the ways to read and to drive it, and `unmount` for the end of a test
 */
export function mountStatistics() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)

  /** The address the router stands on, to read what the screen wrote into it. */
  function Address() {
    const location = useLocation()
    return <p data-testid="address">{`${location.pathname}${location.search}`}</p>
  }

  /** Stands where a mask would, and says where it was opened from. */
  function Mask() {
    const origin = optionalOriginOf(useLocation().state)
    return <p data-testid="origin">{origin === undefined ? '' : `${origin.label}: ${origin.from}`}</p>
  }

  async function render(address: string, permissions: string[], modules = ['STATISTICS']) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[address]}>
          <AuthContext.Provider value={session(permissions, modules)}>
            <QueryClientProvider client={client}>
              <Routes>
                <Route path="/statistik" element={<StatisticsPage />} />
                <Route
                  path="/statistik/rechnungen"
                  element={<StatisticsPage register="invoices" />}
                />
                <Route path="/statistik/kunden" element={<StatisticsPage register="customers" />} />
                <Route
                  path="/statistik/produkte"
                  element={<StatisticsPage register="products" />}
                />
                <Route path="/kunden/:id" element={<Mask />} />
                <Route path="/produkte/:id" element={<Mask />} />
              </Routes>
              <Address />
            </QueryClientProvider>
          </AuthContext.Provider>
        </MemoryRouter>,
      )
    })
    await settle()
  }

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

  const cellsOf = (row: Element) => [...row.children].map((cell) => cell.textContent ?? '')
  const tables = () => [...container.querySelectorAll('table')]

  return {
    container,
    render,
    fieldOf,
    set,
    button,
    click,
    cellsOf,
    tables,
    text: () => container.textContent ?? '',
    address: () => container.querySelector('[data-testid="address"]')?.textContent ?? '',
    origin: () => container.querySelector('[data-testid="origin"]')?.textContent ?? '',
    /** The headings of the ranking: the first table of the screen. */
    headers: () => cellsOf(tables()[0].querySelector('thead tr') as Element),
    /** The rows of the ranking. */
    bodyRows: () => [...tables()[0].querySelectorAll('tbody tr')],
    /** A closing row under the list by its key, `TOTAL` for the total. */
    summaryRow: (key: string) => container.querySelector(`[data-summary-row="${key}"]`),
    /** The bar of the share in a row; `null` where none is drawn. */
    barOf: (row: Element) => row.querySelector<HTMLElement>('[data-share-bar]'),
    radios: () => [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
    /** The columns that carry a sort control, with the order in force. */
    sorted: () =>
      [...container.querySelectorAll('th[aria-sort]')]
        .filter((header) => header.getAttribute('aria-sort') !== 'none')
        .map((header) => `${header.textContent}: ${header.getAttribute('aria-sort')}`),
    unmount: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

/** The screen as a test holds it. */
export type MountedStatistics = ReturnType<typeof mountStatistics>
