// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { ListLayouts } from '../lib/types'
import { ColumnChooser } from './ColumnChooser'
import type { Column } from './DataTable'
import { useListLayout } from './useListLayout'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LAYOUTS = '/api/tenants/1/list-layouts/partner-customers'

type Row = { id: number }

/** Six columns, one of them without a header, like the badges at the end of the partner list. */
const COLUMNS: Column<Row>[] = [
  { key: 'partnerNumber', header: 'Nummer', render: () => null },
  { key: 'name', header: 'Name', render: () => null },
  { key: 'type', header: 'Art', render: () => null },
  { key: 'place', header: 'Ort', render: () => null },
  { key: 'email', header: 'E-Mail', render: () => null },
  { key: 'state', header: '', label: 'Status', render: () => null },
]
const DEFAULTS = ['partnerNumber', 'name', 'type', 'place']

/** A list screen reduced to what the chooser touches: the keys it would ask the server with. */
function Harness() {
  const layout = useListLayout(1, 'partner-customers', COLUMNS, DEFAULTS, 'name')
  return (
    <>
      <output data-keys="">{layout.keys.join(',')}</output>
      <ColumnChooser layout={layout} />
    </>
  )
}

function session(permissions: string[]): AuthState {
  return {
    user: {
      userId: 1,
      username: 'muster',
      activeTenantId: 1,
      superuser: false,
      tenants: [{ id: 1, code: 'WX', name: 'Webux', isDefault: true, modules: [] }],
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
/** What the server holds, changed by the requests the way the backend changes it. */
let server: ListLayouts
/** Every request, with its method and body. */
let sent: { url: string; method: string; body?: { columns: string[]; lockVersion?: number } }[]

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/**
 * Answers like the backend: a stored choice counts its state up, a reset removes it.
 *
 * @param refuseOwn answers a change of the own choice with 409, as after a change elsewhere
 */
function stubFetch(refuseOwn: boolean) {
  sent = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    sent.push({ url, method, body })
    if (url === LAYOUTS && method === 'GET') return json(server)
    if (url === `${LAYOUTS}/mine` && method === 'PUT') {
      if (refuseOwn) {
        return json(
          { detail: 'Ihre Spaltenwahl wurde inzwischen geändert, etwa in einem anderen Fenster.' },
          409,
        )
      }
      server = {
        ...server,
        own: { columns: body.columns, lockVersion: (server.own?.lockVersion ?? -1) + 1 },
      }
      return json(server.own)
    }
    if (url === `${LAYOUTS}/mine` && method === 'DELETE') {
      server = { tenantDefault: server.tenantDefault }
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    if (url === `${LAYOUTS}/default` && method === 'PUT') {
      server = {
        ...server,
        tenantDefault: {
          columns: body.columns,
          lockVersion: (server.tenantDefault?.lockVersion ?? -1) + 1,
        },
      }
      return json(server.tenantDefault)
    }
    return json({ detail: 'Unbekannt' }, 404)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

/** Lets requests and their answers run out. */
async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

/** Waits out the fade, after which the dialog is taken out of the tree. */
async function fadeOut() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400))
  })
}

async function render(stored: ListLayouts, permissions: string[] = [], refuseOwn = false) {
  server = stored
  stubFetch(refuseOwn)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <AuthContext.Provider value={session(permissions)}>
        <QueryClientProvider client={client}>
          <Harness />
        </QueryClientProvider>
      </AuthContext.Provider>,
    )
  })
  await settle()
}

const keys = () => container.querySelector('[data-keys]')?.textContent
const dialog = () => container.querySelector('[role="dialog"]')

function button(name: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find(
    (candidate) =>
      candidate.textContent?.trim() === name || candidate.getAttribute('aria-label') === name,
  )
}

/** The names of the rows of the dialog, top to bottom. */
function rowNames(): string[] {
  return [...(dialog()?.querySelectorAll('li label') ?? [])].map((label) => label.textContent ?? '')
}

function checkbox(name: string): HTMLInputElement {
  const label = [...(dialog()?.querySelectorAll('label') ?? [])].find(
    (candidate) => candidate.textContent === name,
  ) as HTMLLabelElement
  return document.getElementById(label.htmlFor) as HTMLInputElement
}

async function click(element: HTMLElement | undefined) {
  await act(async () => {
    element?.click()
  })
  await settle()
}

async function openChooser() {
  await click(button('Spalten'))
}

const changes = () => sent.filter((request) => request.method !== 'GET')

describe('ColumnChooser', () => {
  /** The columns on screen first, in their order, then the hidden ones; the name stays. */
  it('columnChooserShowsTheVisibleColumnsFirstTest', async () => {
    await render({ own: { columns: ['name', 'place'], lockVersion: 0 } })

    await openChooser()

    expect(rowNames()).toEqual(['Name', 'Ort', 'Nummer', 'Art', 'E-Mail', 'Status'])
    expect(checkbox('Ort').checked).toBe(true)
    expect(checkbox('E-Mail').checked).toBe(false)
    expect(checkbox('Name').checked).toBe(true)
    expect(checkbox('Name').disabled).toBe(true)
    expect(dialog()?.textContent).toContain('Die Liste zeigt Ihre eigene Wahl.')
  })

  it('columnChooserSavesTheOwnChoiceTest', async () => {
    await render({})
    await openChooser()

    await click(checkbox('Art'))
    await click(checkbox('E-Mail'))
    await click(button('Übernehmen'))
    await fadeOut()

    expect(changes()).toEqual([
      {
        url: `${LAYOUTS}/mine`,
        method: 'PUT',
        body: { columns: ['partnerNumber', 'name', 'place', 'email'] },
      },
    ])
    expect(keys()).toBe('partnerNumber,name,place,email')
    expect(dialog()).toBeNull()
  })

  it('columnChooserMovesAColumnTest', async () => {
    await render({})
    await openChooser()

    await click(button('Ort nach oben'))
    await click(button('Ort nach oben'))

    expect(rowNames().slice(0, 4)).toEqual(['Nummer', 'Ort', 'Name', 'Art'])
    expect(button('Nummer nach oben')?.disabled).toBe(true)
    expect(button('Status nach unten')?.disabled).toBe(true)
    await click(button('Übernehmen'))
    expect(keys()).toBe('partnerNumber,place,name,type')
  })

  /** Saved on the state it was read in, so a change in another window is not overwritten. */
  it('columnChooserSavesOnTheStateItReadTest', async () => {
    await render({ own: { columns: ['name', 'place'], lockVersion: 3 } })
    await openChooser()

    await click(checkbox('E-Mail'))
    await click(button('Übernehmen'))

    expect(changes()[0].body).toEqual({ columns: ['name', 'place', 'email'], lockVersion: 3 })
  })

  /** A refused change stays in the dialog with the server's sentence and reads the state again. */
  it('columnChooserShowsAConflictTest', async () => {
    await render({ own: { columns: ['name'], lockVersion: 1 } }, [], true)
    await openChooser()
    const readsBefore = sent.filter((request) => request.method === 'GET').length

    await click(checkbox('Ort'))
    await click(button('Übernehmen'))

    expect(dialog()?.textContent).toContain('inzwischen geändert')
    expect(sent.filter((request) => request.method === 'GET').length).toBeGreaterThan(readsBefore)
    expect(keys()).toBe('name')
  })

  it('columnChooserResetsToTheDefaultTest', async () => {
    await render({
      own: { columns: ['name', 'email'], lockVersion: 0 },
      tenantDefault: { columns: ['partnerNumber', 'name', 'place'], lockVersion: 2 },
    })
    await openChooser()

    await click(button('Auf Vorgabe zurücksetzen'))

    expect(changes()).toEqual([{ url: `${LAYOUTS}/mine`, method: 'DELETE', body: undefined }])
    expect(keys()).toBe('partnerNumber,name,place')
  })

  /** Without a choice of one's own there is nothing to go back from. */
  it('columnChooserWithoutOwnChoiceOffersNoResetTest', async () => {
    await render({ tenantDefault: { columns: ['name', 'place'], lockVersion: 0 } })

    await openChooser()

    expect(button('Auf Vorgabe zurücksetzen')).toBeUndefined()
    expect(dialog()?.textContent).toContain('Die Liste zeigt die Vorgabe für alle.')
  })

  it('columnChooserWithoutRightOffersNoDefaultTest', async () => {
    await render({}, ['PARTNER_READ', 'TENANT_WRITE'])

    await openChooser()

    expect(button('Als Vorgabe für alle speichern')).toBeUndefined()
    expect(dialog()?.textContent).toContain('Die Liste zeigt ihre Grundeinstellung.')
  })

  /** Whoever sets the default sees it too: their own choice goes with it. */
  it('columnChooserSavesTheDefaultForEverybodyTest', async () => {
    await render(
      { own: { columns: ['name', 'email'], lockVersion: 4 } },
      ['LIST_LAYOUT_DEFAULT_WRITE'],
    )
    await openChooser()

    await click(checkbox('Ort'))
    await click(button('Als Vorgabe für alle speichern'))

    expect(changes()).toEqual([
      {
        url: `${LAYOUTS}/default`,
        method: 'PUT',
        body: { columns: ['name', 'email', 'place'] },
      },
      { url: `${LAYOUTS}/mine`, method: 'DELETE', body: undefined },
    ])
    expect(keys()).toBe('name,email,place')
  })

  /** Without a choice of one's own only the default is written. */
  it('columnChooserSavesTheDefaultWithoutOwnChoiceTest', async () => {
    await render(
      { tenantDefault: { columns: ['name'], lockVersion: 6 } },
      ['LIST_LAYOUT_DEFAULT_WRITE'],
    )
    await openChooser()

    await click(checkbox('Art'))
    await click(button('Als Vorgabe für alle speichern'))

    expect(changes()).toEqual([
      {
        url: `${LAYOUTS}/default`,
        method: 'PUT',
        body: { columns: ['name', 'type'], lockVersion: 6 },
      },
    ])
  })

  /** While the stored choice is on its way there is nothing to change yet. */
  it('columnChooserWaitsForTheStoredChoiceTest', async () => {
    vi.stubGlobal('fetch', () => new Promise<Response>(() => {}))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await act(async () => {
      root.render(
        <AuthContext.Provider value={session([])}>
          <QueryClientProvider client={client}>
            <Harness />
          </QueryClientProvider>
        </AuthContext.Provider>,
      )
    })

    expect(button('Spalten')?.disabled).toBe(true)
    expect(keys()).toBe('partnerNumber,name,type,place')
  })
})
