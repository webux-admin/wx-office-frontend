// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { ContactHit, ListLayouts, Partner } from '../lib/types'
import { PartnerListPage } from './PartnerListPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

const MEIER: Partner = {
  id: 7,
  partnerNumber: 'K-00007',
  partnerType: 'ORGANISATION',
  name: 'Druckerei Meier AG',
  language: 'de',
  uid: 'CHE116281710',
  isCustomer: true,
  isSupplier: false,
  active: true,
  addresses: [
    { id: 3, name: 'Druckerei Meier AG', postalCode: '8001', town: 'Zürich', useAsDefault: true },
  ],
  contacts: [],
}

/** Anna Keller of the accounting at the printer, the person one remembers. */
const ANNA: ContactHit = {
  contactId: 41,
  firstName: 'Anna',
  lastName: 'Keller',
  jobTitle: 'Leiterin Buchhaltung',
  email: 'anna.keller@meier.ch',
  phone: '+41 44 123 45 67',
  isPrimary: true,
  partnerId: 7,
  partnerNumber: 'K-00007',
  partnerName: 'Druckerei Meier AG',
  isCustomer: true,
  isSupplier: false,
  partnerActive: true,
}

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
/** Every address the page asked for, in order. */
let asked: string[]
/** The stored choices of columns the server answers with. */
let layouts: ListLayouts
/** What the server answers when the stored choice is read. */
let layoutStatus: number

function page<T>(content: T[]) {
  return { content, page: 0, size: 50, totalElements: content.length, totalPages: 1, sort: '' }
}

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/**
 * Answers like the backend: a partner matches by name, and by its place while «Ort» is among
 * the columns asked with; a person matches by name or mail.
 *
 * @param contactStatus what the contact search answers with, for the case it is refused
 */
function stubFetch(contactStatus = 200) {
  asked = []
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url)
    if (url.includes('/list-layouts/')) {
      return layoutStatus === 200 ? json(layouts) : json({ detail: 'Abgewiesen' }, layoutStatus)
    }
    if (url.endsWith('/catalogues')) {
      return json({ 'partner-type': [{ code: 'ORGANISATION', name: 'Firma' }] })
    }
    const term = decodeURIComponent(/[?&]search=([^&]*)/.exec(url)?.[1] ?? '').toLowerCase()
    if (url.includes('/partners/contacts?')) {
      if (contactStatus !== 200) return json({ detail: 'Abgewiesen' }, contactStatus)
      const found = [ANNA].filter(
        (hit) => `${hit.firstName} ${hit.lastName} ${hit.email}`.toLowerCase().includes(term),
      )
      return json(page(found))
    }
    if (url.includes('/partners?')) {
      const columns = columnsOf(url)
      return json(
        page(
          [MEIER].filter(
            (partner) =>
              partner.name.toLowerCase().includes(term)
              || (columns.includes('place') && '8001 zürich'.includes(term)),
          ),
        ),
      )
    }
    return json([])
  })
}

/** Shows where the router stands, so a click that navigates is visible to the test. */
function Where() {
  const location = useLocation()
  return <span data-where={`${location.pathname}${location.search}`} />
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

/** Lets the debounce of the search field and the answer that follows it run out. */
async function settle(ms = 300) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function render(contactStatus = 200, stored: ListLayouts = {}, storedStatus = 200) {
  layouts = stored
  layoutStatus = storedStatus
  stubFetch(contactStatus)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/kunden']}>
        <AuthContext.Provider value={SESSION}>
          <QueryClientProvider client={client}>
            <Routes>
              <Route path="/kunden" element={<PartnerListPage role="customer" />} />
              <Route path="/kunden/:id" element={<Where />} />
            </Routes>
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

const text = () => container.textContent ?? ''
const searchField = () => container.querySelector('input[type="search"], input') as HTMLInputElement
const contactRequests = () => asked.filter((url) => url.includes('/partners/contacts?'))
const partnerRequests = () => asked.filter((url) => url.includes('/partners?'))

/** The columns a request asked with, in their order. */
function columnsOf(url: string): string[] {
  return new URL(url, 'http://localhost').searchParams.getAll('columns')
}

/** The headings of the partner table, the empty one of the badges included. */
function headings(): string[] {
  return [...(container.querySelector('table')?.querySelectorAll('thead th') ?? [])].map(
    (cell) => cell.textContent ?? '',
  )
}

/** The panel of contact persons, found by its heading. */
function contactPanel(): HTMLElement | undefined {
  return [...container.querySelectorAll('h2')]
    .find((heading) => heading.textContent === 'Kontaktpersonen')
    ?.closest('section') ?? undefined
}

async function type(value: string) {
  const control = searchField()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(control, value)
  act(() => {
    control.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await settle()
}

describe('PartnerListPage', () => {
  /** The person one remembers leads to the record, on its register of contact persons. */
  it('partnerListPageFindsAContactPersonTest', async () => {
    await render()

    await type('keller')

    const panel = contactPanel()
    expect(panel?.textContent).toContain('Anna Keller')
    expect(panel?.textContent).toContain('Druckerei Meier AG')
    expect(panel?.textContent).toContain('Hauptkontakt')
    const link = [...(panel?.querySelectorAll('a') ?? [])].find(
      (anchor) => anchor.textContent === 'Anna Keller',
    )
    expect(link?.getAttribute('href')).toBe('/kunden/7?register=kontakte&kontakt=41')
  })

  /** Narrowed like the list it stands under: the role of the list and «Nur aktive». */
  it('partnerListPageAsksForThePersonsOfItsRoleTest', async () => {
    await render()

    await type('keller')

    expect(contactRequests().at(-1)).toBe(
      '/api/tenants/1/partners/contacts?role=customer&search=keller&activeOnly=true&page=0&size=10',
    )
  })

  /** Without a term every person would come back, which is the address book, not a search. */
  it('partnerListPageAsksForNoPersonWithoutATermTest', async () => {
    await render()

    expect(contactRequests()).toEqual([])
    expect(contactPanel()).toBeUndefined()
  })

  /** A term that only a person matches says so instead of «Nichts gefunden». */
  it('partnerListPageNamesTheContactsWhenNoRecordMatchesTest', async () => {
    await render()

    await type('anna.keller@')

    expect(text()).toContain('Nur Kontaktpersonen gefunden')
    expect(text()).not.toContain('Nichts gefunden')
    expect(contactPanel()?.textContent).toContain('Anna Keller')
  })

  it('partnerListPageShowsNoPanelWhenNoPersonMatchesTest', async () => {
    await render()

    await type('druckerei')

    expect(contactPanel()).toBeUndefined()
    expect(text()).toContain('Druckerei Meier AG')
  })

  it('partnerListPageOpensTheRecordOfAHitTest', async () => {
    await render()
    await type('keller')

    const row = contactPanel()?.querySelector('tbody tr') as HTMLTableRowElement
    await act(async () => row.querySelector('td:nth-child(2)')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    ))
    await settle(0)

    expect(container.querySelector('[data-where]')?.getAttribute('data-where')).toBe(
      '/kunden/7?register=kontakte&kontakt=41',
    )
  })

  /** Nobody chose: the list asks with the columns it always showed. */
  it('partnerListPageAsksWithTheVisibleColumnsTest', async () => {
    await render()

    expect(partnerRequests()).toHaveLength(1)
    expect(columnsOf(partnerRequests()[0])).toEqual([
      'partnerNumber',
      'name',
      'type',
      'place',
      'contact',
      'state',
    ])
    expect(headings()).toEqual(['Nummer', 'Name', 'Art', 'Ort', 'Kontakt', ''])
  })

  /** The own choice decides the table and the request, from the first request on. */
  it('partnerListPageShowsTheOwnChoiceTest', async () => {
    await render(200, { own: { columns: ['name', 'place', 'uid'], lockVersion: 0 } })

    expect(headings()).toEqual(['Name', 'Ort', 'UID'])
    expect(text()).toContain('8001 Zürich')
    expect(text()).toContain('CHE-116.281.710')
    expect(partnerRequests().map(columnsOf)).toEqual([['name', 'place', 'uid']])
  })

  it('partnerListPageFindsByPlaceTest', async () => {
    await render()

    await type('zürich')

    expect(text()).toContain('Druckerei Meier AG')
    expect(partnerRequests().at(-1)).toContain('search=z%C3%BCrich')
  })

  /** «Ort» hidden: the place is not searched, and the empty state says why. */
  it('partnerListPageWithoutPlaceFindsNothingByPlaceTest', async () => {
    await render(200, { own: { columns: ['partnerNumber', 'name'], lockVersion: 0 } })

    await type('zürich')

    expect(text()).toContain('Nichts gefunden')
    expect(text()).toContain('in den sichtbaren Spalten keinen Treffer')
  })

  /** A choice that cannot be read leaves the list with its own columns, not without a list. */
  it('partnerListPageWithUnreadableChoiceTest', async () => {
    await render(200, {}, 500)

    expect(text()).toContain('Druckerei Meier AG')
    expect(headings()).toEqual(['Nummer', 'Name', 'Art', 'Ort', 'Kontakt', ''])
  })

  /** A refused search is shown, not swallowed as «nothing found». */
  it('partnerListPageShowsARefusedContactSearchTest', async () => {
    await render(500)

    await type('keller')

    expect(contactPanel()).toBeDefined()
  })
})
