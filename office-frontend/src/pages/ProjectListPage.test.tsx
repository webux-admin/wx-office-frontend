// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { Project } from '../lib/types'
import { ProjectListPage } from './ProjectListPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

const SHOWROOM: Project = {
  id: 5,
  projectNumber: 'P-00005',
  name: 'Umbau Showroom',
  partnerId: 11,
  customerName: 'Bäckerei Huber AG',
  responsibleName: 'Anna Meier',
  startDate: '2026-03-02',
  endDate: '2026-06-30',
  status: 'ACTIVE',
}

/** An internal project: no customer (backend ADR-0211). */
const YEAR_END: Project = {
  id: 9,
  projectNumber: 'P-00009',
  name: 'Jahresabschluss',
  partnerId: null,
  customerName: null,
  status: 'OPEN',
}

function session(permissions: string[], modules = ['PROJECT']): AuthState {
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

let container: HTMLDivElement
let root: Root
let requested: string[]
let rows: Project[]

beforeEach(() => {
  requested = []
  rows = [SHOWROOM, YEAR_END]
  vi.stubGlobal('fetch', (url: string) => {
    requested.push(url)
    return Promise.resolve(
      new Response(
        JSON.stringify({ content: rows, totalElements: rows.length, totalPages: 1, number: 0, size: 50 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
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

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
}

async function render(permissions = ['PROJECT_READ', 'PROJECT_WRITE']) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AuthContext.Provider value={session(permissions)}>
          <QueryClientProvider client={client}>
            <ProjectListPage />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

const text = () => container.textContent ?? ''

/** Chooses an option of the select the given label points at, by its value. */
async function choose(label: string, value: string) {
  const caption = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent === label,
  )
  const select = caption ? document.getElementById(caption.htmlFor) : null
  if (!(select instanceof HTMLSelectElement)) throw new Error(`no select labelled ${label}`)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}

/** The text of the column «Kunde», row by row. */
function customers(): string[] {
  const headers = [...container.querySelectorAll('thead th')].map((cell) => cell.textContent ?? '')
  const column = headers.findIndex((header) => header.startsWith('Kunde'))
  return [...container.querySelectorAll('tbody tr')].map(
    (row) => row.querySelectorAll('td')[column]?.textContent ?? '',
  )
}

/** The header of the list, column by column. */
const headers = () => [...container.querySelectorAll('thead th')].map((cell) => cell.textContent ?? '')

/** The text of the column «Phase», row by row. */
function phasesShown(): string[] {
  const column = headers().indexOf('Phase')
  return [...container.querySelectorAll('tbody tr')].map(
    (row) => row.querySelectorAll('td')[column]?.textContent ?? '',
  )
}

describe('ProjectListPage', () => {
  /** The current phase comes with the page; a project without phases leaves its cell empty. */
  it('projectListPageShowsTheCurrentPhaseTest', async () => {
    rows = [
      { ...SHOWROOM, phases: { currentName: 'Umsetzung', completed: 1, total: 3 } },
      YEAR_END,
      { ...SHOWROOM, id: 8, projectNumber: 'P-00008', phases: { completed: 2, total: 2 } },
    ]
    await render()

    expect(phasesShown()).toEqual(['Umsetzung1/3 abgeschlossen', '', 'Alle abgeschlossen2/2 abgeschlossen'])
    // One question for the page, none per project.
    expect(requested).toHaveLength(1)
  })

  /** A page of projects without phases looks as before: no column that stands empty. */
  it('projectListPageWithoutPhasesTest', async () => {
    await render()

    expect(headers()).not.toContain('Phase')
  })

  it('projectListPageShowsTheProjectsTest', async () => {
    await render()

    expect(requested[0]).toBe('/api/tenants/1/projects?page=0&size=50&sort=projectNumber%2Cdesc')
    expect(text()).toContain('P-00005')
    expect(text()).toContain('Umbau Showroom')
    expect(text()).toContain('Anna Meier')
  })

  /** An internal project has no customer; the column says so instead of a dash. */
  it('projectListPageShowsInternalInTheCustomerColumnTest', async () => {
    await render()

    expect(customers()).toEqual(['Bäckerei Huber AG', 'Intern'])
  })

  /** A customer gone since still leaves a dash, not «Intern». */
  it('projectListPageWithACustomerGoneTest', async () => {
    rows = [{ ...SHOWROOM, customerName: null }]
    await render()

    expect(customers()).toEqual(['-'])
  })

  it('projectListPageFiltersInternalProjectsTest', async () => {
    await render()

    await choose('Art', 'internal')

    expect(requested.at(-1)).toBe(
      '/api/tenants/1/projects?internal=true&page=0&size=50&sort=projectNumber%2Cdesc',
    )
  })

  it('projectListPageFiltersCustomerProjectsTest', async () => {
    await render()

    await choose('Art', 'customer')

    expect(requested.at(-1)).toContain('internal=false')
  })

  /** «Alle» sends no parameter: the backend then lists both kinds. */
  it('projectListPageFilterBackToAllTest', async () => {
    await render()
    await choose('Art', 'internal')

    await choose('Art', '')

    expect(requested.at(-1)).not.toContain('internal')
  })

  /** A filter that finds nothing says so, instead of inviting the first project. */
  it('projectListPageFindsNoInternalProjectTest', async () => {
    await render()
    rows = []

    await choose('Art', 'internal')

    expect(text()).toContain('Nichts gefunden')
    expect(text()).not.toContain('Erstes Projekt anlegen')
  })
})
