// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { chooseOption } from '../components/choiceTesting'
import type { DocumentType, PrintLayout, StockLocation } from '../lib/types'
import { DocumentTypePage } from './DocumentTypePage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

const PERMISSIONS = ['DOCUMENT_TYPE_READ', 'DOCUMENT_TYPE_WRITE', 'PRINT_LAYOUT_READ']

const SESSION: AuthState = {
  user: {
    userId: 1,
    username: 'muster',
    activeTenantId: TENANT,
    superuser: false,
    tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules: [] }],
    permissions: PERMISSIONS,
  },
  loading: false,
  signIn: () => Promise.reject(new Error('nicht gebraucht')),
  completeSecondFactor: () => Promise.reject(new Error('nicht gebraucht')),
  sendSecondFactorCode: () => Promise.resolve(),
  adoptSession: () => {},
  signOut: () => Promise.resolve(),
  switchTenant: () => Promise.resolve(),
  refresh: () => Promise.resolve(),
  can: (permission: string) => PERMISSIONS.includes(permission),
}

const DELIVERY_NOTE: DocumentType = {
  id: 7,
  code: 'LS',
  name: 'Lieferschein',
  category: 'DELIVERY_NOTE',
  numberPrefix: 'LS',
  documentLayoutId: 12,
  documentLayoutName: 'Lieferschein A4',
  copies: [
    { position: 1, label: 'Original', copies: 1 },
    { position: 2, label: 'Lager', copies: 2, internal: true },
  ],
  predecessorTypeIds: [],
  copyPriceMode: 'RECALCULATE',
  active: true,
  categoryDefault: false,
}

let container: HTMLDivElement
let root: Root
let stored: DocumentType
let sent: { url: string; method: string; body: unknown }[]
/** The stores of the tenant; none unless a test gives some. */
let locations: StockLocation[]
/** The forms of the tenant; none unless a test gives some. */
let layouts: PrintLayout[]

const TWO_STORES: StockLocation[] = [
  { id: 1, code: 'HAUPT', name: 'Hauptlager', active: true },
  { id: 2, code: 'AUSSEN', name: 'Aussenlager', active: true },
]

/** A form, with only what the mask reads spelled out. */
function layout(fields: Partial<PrintLayout> & { id: number; name: string }): PrintLayout {
  return { code: `F${fields.id}`, system: false, active: true, designed: true, ...fields }
}

const FORMS = [layout({ id: 12, name: 'Lieferschein A4' }), layout({ id: 13, name: 'Ohne Preise' })]

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/** Answers every read the mask makes; what it does not care about comes back empty. */
function answer(url: string) {
  if (/\/document-types\/\d+$/.test(url)) return json(stored)
  if (url.includes('/document-types')) return json([stored])
  if (url.includes('/products')) return json({ content: [], totalElements: 0 })
  if (url.includes('/inventory/locations')) return json(locations)
  if (url.includes('/print-layouts')) return json(layouts)
  return json([])
}

beforeEach(() => {
  stored = DELIVERY_NOTE
  sent = []
  locations = []
  layouts = []
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
    sent.push({
      url,
      method: options?.method ?? 'GET',
      body: options?.body === undefined ? undefined : JSON.parse(String(options.body)),
    })
    return answer(url)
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
  for (let round = 0; round < 6; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <AuthContext.Provider value={SESSION}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/belegarten/:id" element={<DocumentTypePage />} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>,
    )
  })
  await settle()
}

/** Everything on screen, dialogs included: they are drawn into `body`. */
function text(): string {
  return document.body.textContent ?? ''
}

function buttonNamed(name: string): HTMLButtonElement {
  const found = Array.from(document.body.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === name,
  )
  if (found === undefined) throw new Error(`no button «${name}»`)
  return found
}

/** The inputs a caption names, in the order they stand: the copies repeat their captions. */
function fieldsNamed(label: string): HTMLInputElement[] {
  return [...document.body.querySelectorAll('label')]
    .filter((candidate) => candidate.textContent?.trim() === label)
    .map((candidate) => document.getElementById(candidate.htmlFor) as HTMLInputElement)
}

/** The body of the save, which replaces the kind of document as a whole. */
function saved(): Record<string, unknown> | undefined {
  return sent.find((request) => request.method === 'PUT')?.body as Record<string, unknown> | undefined
}

async function click(element: HTMLElement) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await settle()
}

describe('DocumentTypePage', () => {
  it('documentTypePageShowsTheFactsTest', async () => {
    await render('/belegarten/7')

    expect(text()).toContain('Lieferschein A4')
    expect(text()).toContain('3 Blätter')
  })

  /** Category and code are fixed once the kind exists; a lock says why instead of a sentence. */
  it('documentTypePageLocksCategoryAndCodeTest', async () => {
    await render('/belegarten/7')

    expect(document.body.querySelector('[aria-label="Code: nicht änderbar"]')).not.toBeNull()
    expect(document.body.querySelector('[aria-label="Kategorie: nicht änderbar"]')).not.toBeNull()
  })

  /** The tenant names no printers any more: the browser's dialog chooses (backend ADR-0138). */
  it('documentTypePagePrintRegisterNamesNoPrinterTest', async () => {
    await render('/belegarten/7')

    await click(buttonNamed('Druck'))

    expect(text()).toContain('Ausfertigungen')
    expect(text()).not.toContain('Drucker')
    expect(text()).not.toContain('Schacht')
    expect(sent.some((request) => request.url.includes('/printers'))).toBe(false)
  })

  /** The store is searched among the active ones and saved by its id. */
  it('documentTypePageSavesTheStoreChosenTest', async () => {
    stored = { ...DELIVERY_NOTE, stockEffect: 'ISSUE' }
    locations = TWO_STORES
    await render('/belegarten/7')

    const [store] = fieldsNamed('Lagerort')
    expect(store.value).toBe('Standard-Lagerort')
    await chooseOption(store, 'AUSSEN · Aussenlager', 'Aussen')
    await click(buttonNamed('Speichern'))

    expect(saved()?.stockLocationId).toBe(2)
  })

  /** A copy gets a form of its own through the search; «Wie der Beleg» leaves it out. */
  it('documentTypePageSavesTheFormOfACopyTest', async () => {
    layouts = FORMS
    await render('/belegarten/7')
    await click(buttonNamed('Druck'))

    // The form of the kind first, then one field per copy.
    const [, original, storeCopy] = fieldsNamed('Druckvorlage')
    expect(original.value).toBe('Wie der Beleg')
    await chooseOption(storeCopy, 'Ohne Preise', 'Preise')
    await click(buttonNamed('Speichern'))

    const copies = saved()?.copies as { label: string; documentLayoutId?: number }[]
    expect(copies.map((copy) => [copy.label, copy.documentLayoutId])).toEqual([
      ['Original', undefined],
      ['Lager', 13],
    ])
  })

  it('documentTypePageAsksBeforeDeactivatingTest', async () => {
    await render('/belegarten/7')

    await click(buttonNamed('Deaktivieren'))

    expect(text()).toContain('Belegart deaktivieren?')
    expect(sent.some((request) => request.method === 'DELETE')).toBe(false)
  })

  /** The default of its category cannot be switched off, so the button is not offered. */
  it('documentTypePageWithTheDefaultOffersNoDeactivationTest', async () => {
    stored = { ...DELIVERY_NOTE, categoryDefault: true }

    await render('/belegarten/7')

    expect(() => buttonNamed('Deaktivieren')).toThrow()
    expect(text()).toContain('Das ist der Standard.')
  })

  it('documentTypePageForANewKindTest', async () => {
    await render('/belegarten/neu')

    expect(text()).toContain('Neue Belegart')
    expect(text()).toContain('Kategorie und Code sind nach dem Speichern fest.')
    expect(document.body.querySelector('[aria-label="Code: nicht änderbar"]')).toBeNull()
  })
})
