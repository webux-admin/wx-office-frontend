// @vitest-environment jsdom
import { act, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { AppShell } from './AppShell'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

const SESSION: AuthState = {
  user: {
    userId: 1,
    username: 'muster',
    activeTenantId: TENANT,
    superuser: false,
    tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules: [] }],
    permissions: ['PARTNER_READ'],
  },
  loading: false,
  signIn: () => Promise.reject(new Error('nicht gebraucht')),
  completeSecondFactor: () => Promise.reject(new Error('nicht gebraucht')),
  sendSecondFactorCode: () => Promise.resolve(),
  adoptSession: () => {},
  signOut: () => Promise.resolve(),
  switchTenant: () => Promise.resolve(),
  refresh: () => Promise.resolve(),
  can: (permission: string) => permission === 'PARTNER_READ',
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  // The counters at the menu entries ask the backend; an empty answer is enough here.
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

/** jsdom has no `matchMedia`; every test says which width it stands at. */
function stubViewport(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') ? wide : false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }))
}

/**
 * A viewport whose width the test can change, telling every listener of the width query the way a
 * browser does when the window is resized or a tablet turns.
 *
 * @returns a function that moves the viewport to wide or narrow
 */
function resizableViewport(wide: boolean): (next: boolean) => void {
  let matches = wide
  const listeners = new Set<(event: MediaQueryListEvent) => void>()
  vi.stubGlobal('matchMedia', (query: string) => {
    const width = query.includes('min-width')
    return {
      get matches() {
        return width ? matches : false
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => {
        if (width) listeners.add(listener)
      },
      removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener)
      },
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }
  })
  return (next: boolean) => {
    matches = next
    act(() => {
      listeners.forEach((listener) => listener({ matches: next } as MediaQueryListEvent))
    })
  }
}

/** A page that keeps something of its own, as a form with unsaved entries does. */
function CountingPage() {
  const [count, setCount] = useState(0)
  return (
    <button type="button" onClick={() => setCount((before) => before + 1)}>
      {`Gezählt ${count}`}
    </button>
  )
}

/** A session that tracks time: the module runs and the user holds `TIME_TRACK`. */
const TRACKING: AuthState = {
  ...SESSION,
  user: SESSION.user && {
    ...SESSION.user,
    tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules: ['TIMETRACKING'] }],
    permissions: ['TIME_TRACK'],
  },
  can: (permission: string) => permission === 'TIME_TRACK',
}

/** No stopwatch runs: the backend answers 204. */
function stubNoStopwatch() {
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      url.endsWith('/time-entries/mine/timer')
        ? new Response(null, { status: 204 })
        : new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    ),
  )
}

/** The stopwatch button, found by what it says or what it is called. */
function stopwatchButtons(): HTMLButtonElement[] {
  return [...container.querySelectorAll('button')].filter(
    (entry) =>
      entry.textContent?.trim() === 'Zeit starten' ||
      entry.getAttribute('aria-label') === 'Zeit starten',
  )
}

/** A session that reads tickets, on a tenant that runs them. */
const TICKETS: AuthState = {
  ...SESSION,
  user: SESSION.user && {
    ...SESSION.user,
    tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules: ['TICKET'] }],
    permissions: ['TICKET_READ'],
  },
  can: (permission: string) => permission === 'TICKET_READ',
}

/**
 * @param unseen how many tickets are new to the signed-in user
 * @returns every address that is asked for from here on
 */
function stubNewTickets(unseen: number): string[] {
  const asked: string[] = []
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url)
    return Promise.resolve(
      new Response(JSON.stringify({ open: 8, overdue: 2, unseen }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
  return asked
}

/** An entry of the menu, or the head of a folder, by its name. */
const menuLink = (label: string) =>
  [...container.querySelectorAll('nav a')].find((link) => {
    const name = link.querySelector('span:not(:has(*))')?.textContent
    return name === label
  })

/** Renders the frame and waits for the number. */
async function renderWithTickets() {
  await render(TICKETS)
  for (let round = 0; round < 3; round += 1) {
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
  }
}

async function unfoldTickets() {
  await act(async () =>
    container.querySelector<HTMLButtonElement>('[aria-label="Tickets aufklappen"]')?.click(),
  )
}

async function render(session: AuthState = SESSION, page: ReactNode = <p>Inhalt</p>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <AuthContext.Provider value={session}>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/" element={page} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    )
  })
}

const sidebar = () => container.querySelector('aside')

function menuButton(): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === 'Navigation',
  )
}

describe('AppShell', () => {
  it('appShellHidesTheSidebarOnANarrowScreenTest', async () => {
    stubViewport(false)
    await render()

    expect(sidebar()).toBeNull()
    expect(menuButton()).toBeDefined()
    expect(container.textContent).toContain('Inhalt')
  })

  it('appShellOpensTheDrawerFromTheMenuTest', async () => {
    stubViewport(false)
    await render()

    await act(async () => {
      menuButton()?.click()
    })

    expect(sidebar()).not.toBeNull()
    expect(menuButton()?.getAttribute('aria-expanded')).toBe('true')
  })

  it('appShellClosesTheDrawerWithEscapeTest', async () => {
    stubViewport(false)
    await render()
    await act(async () => {
      menuButton()?.click()
    })

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    expect(sidebar()).toBeNull()
  })

  it('appShellClosesTheDrawerOnTheBackdropTest', async () => {
    stubViewport(false)
    await render()
    await act(async () => {
      menuButton()?.click()
    })

    const backdrop = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Navigation schliessen"]',
    )
    await act(async () => {
      backdrop?.click()
    })

    expect(sidebar()).toBeNull()
  })

  it('appShellClosesTheDrawerWithItsOwnButtonTest', async () => {
    stubViewport(false)
    await render()
    await act(async () => {
      menuButton()?.click()
    })

    const close = container.querySelector<HTMLButtonElement>(
      'aside button[aria-label="Navigation einklappen"]',
    )
    await act(async () => {
      close?.click()
    })

    expect(close).not.toBeNull()
    expect(sidebar()).toBeNull()
  })

  /** Turning a tablet or narrowing the window must not build the page anew (frontend issue #1). */
  it('appShellKeepsThePageStateAcrossTheWidthTest', async () => {
    const resize = resizableViewport(true)
    await render(SESSION, <CountingPage />)
    const counter = () =>
      [...container.querySelectorAll('button')].find((entry) =>
        entry.textContent?.startsWith('Gezählt'),
      )
    await act(async () => {
      counter()?.click()
      counter()?.click()
    })

    resize(false)
    const narrowText = counter()?.textContent
    const narrowSidebar = sidebar()
    resize(true)

    expect(narrowText).toBe('Gezählt 2')
    expect(narrowSidebar).toBeNull()
    expect(sidebar()).not.toBeNull()
    expect(counter()?.textContent).toBe('Gezählt 2')
  })

  /** A drawer left open does not hang open again the next time the window narrows. */
  it('appShellClosesTheDrawerWhenTheWidthChangesTest', async () => {
    const resize = resizableViewport(false)
    await render()
    await act(async () => {
      menuButton()?.click()
    })

    resize(true)
    resize(false)

    expect(menuButton()?.getAttribute('aria-expanded')).toBe('false')
    expect(sidebar()).toBeNull()
  })

  it('appShellKeepsTheSidebarOnAWideScreenTest', async () => {
    stubViewport(true)
    await render()

    expect(sidebar()).not.toBeNull()
    expect(menuButton()).toBeUndefined()
  })

  /** The stopwatch stands in the head of the sidebar, on every page. */
  it('appShellShowsTheStopwatchInTheSidebarTest', async () => {
    stubViewport(true)
    stubNoStopwatch()

    await render(TRACKING)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const [stopwatch] = stopwatchButtons()
    expect(stopwatch?.closest('aside')).not.toBeNull()
    expect(stopwatchButtons()).toHaveLength(1)
  })

  /** On a phone it stands in the bar beside the menu, and the drawer does not repeat it. */
  it('appShellShowsTheStopwatchInTheBarOfAPhoneTest', async () => {
    stubViewport(false)
    stubNoStopwatch()
    await render(TRACKING)

    await act(async () => {
      menuButton()?.click()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    const [stopwatch] = stopwatchButtons()
    expect(stopwatch?.closest('aside')).toBeNull()
    expect(stopwatch?.parentElement).toBe(menuButton()?.parentElement)
    expect(stopwatchButtons()).toHaveLength(1)
  })

  /** Without the right or the module there is no stopwatch, and nothing is asked. */
  /** On every other screen the folder is shut, and what waits inside would not be seen. */
  it('appShellShowsTheNumberOnAShutFolderTest', async () => {
    stubViewport(true)
    stubNewTickets(3)
    await renderWithTickets()

    expect(menuLink('Tickets')?.textContent).toBe('Tickets3')

    await unfoldTickets()
    expect(menuLink('Tickets')?.textContent).toBe('Tickets')
    expect(menuLink('Meine Tickets')?.textContent).toBe('Meine Tickets3')
    expect(menuLink('Alle Tickets')?.textContent).toBe('Alle Tickets')
  })

  /** A nought is no news. */
  it('appShellWithoutNewTicketsTest', async () => {
    stubViewport(true)
    stubNewTickets(0)
    await renderWithTickets()

    expect(menuLink('Tickets')?.textContent).toBe('Tickets')
    await unfoldTickets()
    expect(menuLink('Meine Tickets')?.textContent).toBe('Meine Tickets')
  })

  /** The narrow sidebar has room for a dot only, and says the number. */
  it('appShellShowsTheNumberInTheRailTest', async () => {
    stubViewport(true)
    stubNewTickets(3)
    await renderWithTickets()

    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Navigation einklappen"]')?.click(),
    )

    expect(menuLink('Meine Tickets')?.textContent).toBe('Meine Tickets3 neu')
    // The browser remembers the rail; the next test starts wide again.
    localStorage.clear()
  })

  it('appShellAsksForNoTicketsWithoutTheRightOrTheModuleTest', async () => {
    stubViewport(true)
    const asked = stubNewTickets(3)
    await render({ ...TICKETS, can: () => false })
    await render({ ...TICKETS, user: SESSION.user })

    expect(menuLink('Tickets')).toBeUndefined()
    expect(asked.filter((url) => url.includes('/tickets'))).toEqual([])
  })

  it('appShellWithoutTheStopwatchTest', async () => {
    stubViewport(true)
    const requests: string[] = []
    vi.stubGlobal('fetch', (url: string) => {
      requests.push(url)
      return Promise.resolve(new Response('{}', { status: 200 }))
    })

    await render()

    expect(stopwatchButtons()).toHaveLength(0)
    expect(requests.some((url) => url.includes('/timer'))).toBe(false)
  })
})

/** A superuser without a tenant, with two to choose from and none of them stored as default. */
const SUPERUSER: AuthState = {
  ...SESSION,
  user: SESSION.user && {
    ...SESSION.user,
    superuser: true,
    activeTenantId: null,
    tenants: [
      { id: 1, code: 'WX', name: 'Webux', isDefault: false, modules: [] },
      { id: 2, code: 'NORD', name: 'Nordwind', isDefault: true, modules: [] },
    ],
  },
}

/** Answers every request with the given status and keeps the bodies sent to the default tenant. */
function stubDefaultTenant(status: number): string[] {
  const sent: string[] = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (!url.endsWith('/api/auth/me/default-tenant')) {
      return Promise.resolve(new Response('{}', { status: 200 }))
    }
    sent.push(`${init?.method} ${String(init?.body)}`)
    return Promise.resolve(
      status === 204
        ? new Response(null, { status })
        : new Response('{"detail":"Kein Zugriff."}', {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
    )
  })
  return sent
}

async function openTenantMenu() {
  const switcher = [...container.querySelectorAll<HTMLButtonElement>('aside button')].find((entry) =>
    entry.textContent?.includes('webux ERP'),
  )
  await act(async () => {
    switcher?.click()
  })
}

/** The star of a tenant, found by what a screen reader calls it. */
const starOf = (tenant: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${tenant} als Standardmandant"]`)

async function click(button: HTMLButtonElement | null) {
  await act(async () => {
    button?.click()
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('TenantSwitcher', () => {
  it('tenantSwitcherMarksTheDefaultTenantTest', async () => {
    stubViewport(true)
    await render(SUPERUSER)

    await openTenantMenu()

    expect(starOf('Webux')?.getAttribute('aria-pressed')).toBe('false')
    expect(starOf('Nordwind')?.getAttribute('aria-pressed')).toBe('true')
  })

  /** Storing the default reads the session again and does not switch the tenant. */
  it('tenantSwitcherStoresTheDefaultTenantTest', async () => {
    stubViewport(true)
    const sent = stubDefaultTenant(204)
    const refresh = vi.fn(() => Promise.resolve())
    const switchTenant = vi.fn(() => Promise.resolve())
    await render({ ...SUPERUSER, refresh, switchTenant })
    await openTenantMenu()

    await click(starOf('Webux'))

    expect(sent).toEqual(['PUT {"tenantId":1}'])
    expect(refresh).toHaveBeenCalledOnce()
    expect(switchTenant).not.toHaveBeenCalled()
    expect(starOf('Webux')).not.toBeNull()
  })

  it('tenantSwitcherRemovesTheDefaultTenantTest', async () => {
    stubViewport(true)
    const sent = stubDefaultTenant(204)
    await render(SUPERUSER)
    await openTenantMenu()

    await click(starOf('Nordwind'))

    expect(sent).toEqual(['PUT {"tenantId":null}'])
  })

  it('tenantSwitcherSaysWhenTheDefaultWasNotStoredTest', async () => {
    stubViewport(true)
    stubDefaultTenant(403)
    const refresh = vi.fn(() => Promise.resolve())
    await render({ ...SUPERUSER, refresh })
    await openTenantMenu()

    await click(starOf('Webux'))

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Der Standardmandant wurde nicht gespeichert.',
    )
    expect(refresh).not.toHaveBeenCalled()
  })

  /** Whoever has one tenant starts there anyway, so the star would do nothing. */
  it('tenantSwitcherWithOneTenantHasNoStarTest', async () => {
    stubViewport(true)
    await render()

    await openTenantMenu()

    expect(container.querySelector('aside')?.textContent).toContain('Webux')
    expect(starOf('Webux')).toBeNull()
  })
})
