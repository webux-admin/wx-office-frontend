// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { chooseOption, optionText, shownOptions } from '../../components/choiceTesting'
import { salesDocumentFor } from '../../lib/salesDocument'
import type { DocumentDefaults, DocumentType, Page, Partner } from '../../lib/types'
import { NewDocumentMask } from './NewDocumentMask'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1
const KIND = salesDocumentFor('INVOICE')!

const TYPES: DocumentType[] = [
  { id: 4, code: 'RE', category: 'INVOICE', name: 'Rechnung', active: true, categoryDefault: true },
  {
    id: 9,
    code: 'RE2',
    category: 'INVOICE',
    name: 'Behördenrechnung',
    active: true,
    categoryDefault: false,
  },
]

const PARTNERS: Page<Partner> = {
  content: [
    { id: 77, name: 'Druckerei Meier AG', partnerNumber: 'K-1001', active: true } as Partner,
  ],
  page: 0,
  size: 200,
  totalElements: 1,
  totalPages: 1,
  sort: '',
}

/** What the backend answers once the customer stands: the kind it gets, and the rest. */
let defaults: DocumentDefaults

/** The customer as `GET /partners/77` answers; without addresses unless a test gives some. */
let customer: Partner

let container: HTMLDivElement
let root: Root
let asked: string[]
/** The body of every write, by method and address. */
let written: { request: string; body: Record<string, unknown> }[]

function stubFetch() {
  asked = []
  written = []
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
    asked.push(`${options?.method ?? 'GET'} ${url}`)
    if (options?.method !== undefined && options.method !== 'GET') {
      written.push({
        request: `${options.method} ${url}`,
        body: JSON.parse(String(options.body ?? '{}')) as Record<string, unknown>,
      })
    }
    const body = url.includes('/defaults')
      ? defaults
      : url.endsWith('/partners/77')
        ? customer
      : url.includes('/catalogues')
        ? {}
      : options?.method === 'POST'
        ? { id: 501 }
      : url.includes('/partners')
        ? PARTNERS
        : TYPES
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
}

function auth(): AuthState {
  return {
    user: null,
    loading: false,
    signIn: () => Promise.reject(new Error('not in this test')),
    completeSecondFactor: () => Promise.reject(new Error('not in this test')),
    sendSecondFactorCode: () => Promise.resolve(),
    adoptSession: () => {},
    signOut: () => Promise.resolve(),
    switchTenant: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    can: () => true,
  }
}

beforeEach(() => {
  customer = { id: 77, name: 'Druckerei Meier AG', partnerNumber: 'K-1001' } as Partner
  defaults = {
    recipient: { name: 'Druckerei Meier AG' },
    partnerNumber: 'K-1001',
    languageCode: 'de',
    languageLabel: 'Deutsch',
    currencyCode: 'CHF',
    currencyLabel: 'Schweizer Franken',
    addressUsage: 'INVOICE',
    documentTypeId: 4,
    documentTypeCode: 'RE',
    documentTypeName: 'Rechnung',
  }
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
  for (let round = 0; round < 6; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

/** Waits past the debounce of the type-ahead, then lets the answer arrive. */
async function settleSearch() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 260))
  })
  await settle()
}

async function render(): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  await act(async () => {
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={client}>
          <AuthContext.Provider value={auth()}>
            <NewDocumentMask tenantId={TENANT} kind={KIND} />
          </AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
  })
  await settle()
}

/** The control a label points at, found the way a user finds it: by its wording. */
function fieldNamed<T extends HTMLElement>(label: string): T {
  const found = [...container.querySelectorAll('label')].find(
    (element) => element.textContent?.trim() === label,
  )
  if (found === undefined) throw new Error(`no field labelled ${label}`)
  return document.getElementById(found.htmlFor) as T
}

/** Types into a field the way a browser does: set the value, then fire the native event. */
function type(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setValue?.call(input, value)
  act(() => {
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/**
 * Picks the customer the way a user does: type, wait for the hits, click the first one.
 */
async function pickCustomer(term = 'Meier') {
  const field = fieldNamed<HTMLInputElement>('Kunde')
  act(() => field.dispatchEvent(new FocusEvent('focus', { bubbles: true })))
  type(field, term)
  await settleSearch()
  const hit = container.querySelector('[role="option"]')
  if (hit === null) throw new Error('the search found nobody')
  act(() => {
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await settle()
}

function text(): string {
  return container.textContent ?? ''
}

describe('NewDocumentMask', () => {
  /** The customer is the first thing asked, because everything else follows from them. */
  it('newDocumentMaskAsksForTheCustomerFirstTest', async () => {
    await render()

    const fields = [...container.querySelectorAll('label')].map((label) =>
      label.textContent?.trim(),
    )
    expect(fields.indexOf('Kunde')).toBeLessThan(fields.indexOf('Belegart'))
  })

  it('newDocumentMaskLeavesTheKindDisabledUntilACustomerStandsTest', async () => {
    await render()

    expect(fieldNamed<HTMLInputElement>('Belegart').disabled).toBe(true)
    expect(fieldNamed<HTMLInputElement>('Belegart').placeholder).toBe('Zuerst den Kunden wählen')
    expect(text()).toContain('Wird gefüllt, sobald der Kunde gewählt ist.')
  })

  /** The point of the whole rework: picking the customer fills the kind of document in. */
  it('newDocumentMaskFillsTheKindFromTheCustomerTest', async () => {
    await render()

    await pickCustomer()

    expect(fieldNamed<HTMLInputElement>('Belegart').value).toBe('RE · Rechnung')
    expect(text()).toContain('Vorschlag für diesen Kunden')
  })

  /** The first ask carries no kind: the backend is the one that works it out. */
  it('newDocumentMaskAsksTheDefaultsWithoutAKindTest', async () => {
    await render()

    await pickCustomer()

    expect(
      asked.some(
        (request) => request.includes('/defaults?partnerId=77') && !request.includes('documentTypeId'),
      ),
    ).toBe(true)
  })

  it('newDocumentMaskFollowsAnAgreementOfTheCustomerTest', async () => {
    defaults = { ...defaults, documentTypeId: 9, documentTypeCode: 'RE2' }

    await render()
    await pickCustomer()

    expect(fieldNamed<HTMLInputElement>('Belegart').value).toBe('RE2 · Behördenrechnung')
  })

  /** Suggested is not prescribed: another kind may be picked and stays picked. */
  it('newDocumentMaskKeepsAKindThatWasPickedByHandTest', async () => {
    await render()
    await pickCustomer()

    await chooseOption(fieldNamed<HTMLInputElement>('Belegart'), 'RE2 · Behördenrechnung', 'Behörde')
    await settle()

    expect(fieldNamed<HTMLInputElement>('Belegart').value).toBe('RE2 · Behördenrechnung')
    expect(text()).toContain('Weicht vom Vorschlag für diesen Kunden ab.')
  })

  /** The kinds offered are the active ones of this category, searched by code and name. */
  it('newDocumentMaskOffersTheActiveKindsOfItsCategoryTest', async () => {
    await render()
    await pickCustomer()

    await act(async () => fieldNamed<HTMLInputElement>('Belegart').focus())

    expect(shownOptions().map(optionText)).toEqual(['RE · Rechnung', 'RE2 · Behördenrechnung'])
  })

  /** A kind picked by hand is the one the draft starts with. */
  it('newDocumentMaskStartsTheDraftWithTheKindPickedByHandTest', async () => {
    await render()
    await pickCustomer()

    await chooseOption(fieldNamed<HTMLInputElement>('Belegart'), 'RE2 · Behördenrechnung', 'RE2')
    await settle()
    await act(async () => {
      ;[...container.querySelectorAll('button')]
        .find((button) => button.textContent?.trim() === 'Entwurf anlegen')
        ?.click()
    })
    await settle()

    const created = written.find((write) => write.request === `POST /api/tenants/${TENANT}/invoices`)
    expect(created?.body).toMatchObject({ documentTypeId: 9, partnerId: 77 })
  })

  /** The whole point of the type-ahead: nobody is loaded before somebody types. */
  it('newDocumentMaskLoadsNoCustomersUpFrontTest', async () => {
    await render()

    expect(asked.some((request) => request.includes('/partners'))).toBe(false)
  })

  it('newDocumentMaskSearchesTheCustomersOnTheServerTest', async () => {
    await render()
    await pickCustomer('Meier')

    // The first call goes out on focus with an empty field; the one that carries the term
    // is the one this test is about.
    // Once a customer stands, the mask also reads their addresses; that is not the search.
    const search = asked.findLast((request) => request.includes('/partners?'))
    expect(search).toContain('search=Meier')
    expect(search).toContain('role=customer')
    expect(search).toContain('activeOnly=true')
  })

  /** Typing again gives up the customer, so a stale draft cannot be started. */
  it('newDocumentMaskDropsTheCustomerWhenTheFieldIsTypedInAgainTest', async () => {
    await render()
    await pickCustomer()

    type(fieldNamed<HTMLInputElement>('Kunde'), 'Andere')
    await settle()

    expect(fieldNamed<HTMLInputElement>('Belegart').disabled).toBe(true)
  })
})

describe('NewDocumentMask with several addresses', () => {
  const HEAD_OFFICE = {
    id: 10,
    name: 'Druckerei Meier AG',
    street: 'Bahnhofstrasse',
    postalCode: '8001',
    town: 'Zürich',
    useAsDefault: true,
    usages: [],
  }
  const BRANCH = {
    id: 11,
    name: 'Druckerei Meier AG, Filiale Bern',
    street: 'Marktgasse',
    postalCode: '3000',
    town: 'Bern',
    useAsDefault: false,
    usages: [],
  }

  /** The card of the address in a town, by its radio button. */
  function card(town: string): HTMLInputElement {
    const label = [...container.querySelectorAll('label')].find((candidate) =>
      candidate.textContent?.includes(town),
    )
    const radio = label?.querySelector('input[type="radio"]')
    if (!radio) throw new Error(`no address in ${town}`)
    return radio as HTMLInputElement
  }

  async function start() {
    const button = [...container.querySelectorAll('button')].find((candidate) =>
      candidate.textContent?.includes('anlegen'),
    )
    if (!button) throw new Error('no create button')
    await act(async () => button.click())
    await settle()
  }

  /** The address the backend proposes is the one selected; the others stand beside it. */
  it('newDocumentMaskOffersTheAddressesOfTheCustomerTest', async () => {
    customer = { ...customer, addresses: [BRANCH, HEAD_OFFICE] }
    defaults = { ...defaults, addressId: 10 }
    await render()
    await pickCustomer()

    expect(card('Zürich').checked).toBe(true)
    expect(card('Bern').checked).toBe(false)
  })

  it('newDocumentMaskStartsTheDraftAtThePickedAddressTest', async () => {
    customer = { ...customer, addresses: [BRANCH, HEAD_OFFICE] }
    defaults = { ...defaults, addressId: 10 }
    await render()
    await pickCustomer()

    await act(async () => card('Bern').click())
    await start()

    const created = written.find((entry) => entry.request.startsWith('POST'))
    expect(created?.body.addressId).toBe(11)
  })

  /** Leaving the proposal as it is sends no address: the backend takes its own. */
  it('newDocumentMaskWithTheProposedAddressSendsNoneTest', async () => {
    customer = { ...customer, addresses: [BRANCH, HEAD_OFFICE] }
    defaults = { ...defaults, addressId: 10 }
    await render()
    await pickCustomer()

    await start()

    const created = written.find((entry) => entry.request.startsWith('POST'))
    expect(created).toBeDefined()
    expect(created?.body).not.toHaveProperty('addressId')
  })

  it('newDocumentMaskWithOneAddressShowsNoChoiceTest', async () => {
    customer = { ...customer, addresses: [HEAD_OFFICE] }
    defaults = { ...defaults, addressId: 10 }
    await render()
    await pickCustomer()

    expect(container.querySelector('input[type="radio"]')).toBeNull()
    expect(text()).toContain('Druckerei Meier AG')
  })
})
