// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { chooseOption } from '../components/choiceTesting'
import { ACCOUNTING_RIGHTS } from '../lib/accounting'
import { BANKING_RIGHTS } from '../lib/banking'
import { BankAccountPage } from './BankAccountPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

let container: HTMLDivElement
let root: Root

/**
 * A session, with the modules and rights a case needs.
 *
 * <p>Every case needs the banking module and the right to read it, or the screen itself does
 * not appear. What varies is whether the bookkeeping is kept here too.
 */
function auth(modules: string[], permissions: string[]): AuthState {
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
    signIn: () => Promise.reject(new Error('not in this test')),
    completeSecondFactor: () => Promise.reject(new Error('not in this test')),
    sendSecondFactorCode: () => Promise.resolve(),
    adoptSession: () => {},
    signOut: () => Promise.resolve(),
    switchTenant: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    can: (permission: string) => permissions.includes(permission),
  }
}

/** A tenant that receives statements but keeps its books elsewhere. */
const BANKING_ONLY = auth(['BANKING'], [BANKING_RIGHTS.read])

/** A tenant that does both, and a session that may read the chart of accounts. */
const WITH_ACCOUNTING = auth(['BANKING', 'ACCOUNTING'],
  [BANKING_RIGHTS.read, ACCOUNTING_RIGHTS.read])

/** The same, and a session that may also decide where the money is booked. */
const CONFIGURES_ACCOUNTING = auth(['BANKING', 'ACCOUNTING'],
  [BANKING_RIGHTS.read, ACCOUNTING_RIGHTS.read, ACCOUNTING_RIGHTS.configure])

/** A session that may keep the accounts themselves: add one, or change one. */
const KEEPS_ACCOUNTS = auth(['BANKING'], [BANKING_RIGHTS.read, BANKING_RIGHTS.importFile])

/** What the screen wrote, in order. */
let written: { url: string; method: string; body: unknown }[] = []

/** Answers the three lists this screen reads. */
function stubFetch() {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method !== 'GET') {
      const sent: unknown = JSON.parse(String(init?.body))
      written.push({ url, method, body: sent })
      return Promise.resolve(
        new Response(JSON.stringify(sent), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    }
    let body: unknown = []
    if (url.includes('/accounting/bank-accounts')) {
      body = [
        {
          id: 5,
          accountIban: 'CH9300762011623852957',
          accountId: 42,
          accountNumber: '1020',
          accountName: 'Bankguthaben',
          active: true,
        },
      ]
    } else if (url.includes('/accounting/accounts')) {
      body = {
        content: [
          { id: 42, accountNumber: '1020', name: 'Bankguthaben', accountType: 'ASSET' },
          { id: 43, accountNumber: '1021', name: 'Bankguthaben EUR', accountType: 'ASSET' },
        ],
        page: { number: 0, size: 50, totalElements: 1, totalPages: 1 },
      }
    } else if (url.includes('/bank-accounts')) {
      body = [
        {
          id: 3,
          label: 'Geschäftskonto',
          iban: 'CH93 0076 2011 6238 5295 7',
          currency: 'CHF',
          active: true,
          qrAccount: false,
          detailResolution: 'EXTERNAL',
        },
      ]
    }
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
}

beforeEach(() => {
  written = []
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

async function render(session: AuthState) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AuthContext.Provider value={session}>
          <QueryClientProvider client={client}>
            <BankAccountPage />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

const text = () => container.textContent ?? ''

async function settle() {
  for (let round = 0; round < 3; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function click(element: Element | null | undefined) {
  await act(async () => {
    ;(element as HTMLElement).click()
  })
  await settle()
}

function button(caption: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find((entry) =>
    entry.textContent?.includes(caption),
  )
}

/** The field a label names, found the way a screen reader finds it. */
function field(caption: string): HTMLInputElement | HTMLSelectElement {
  const label = [...container.querySelectorAll('label')].find((entry) =>
    entry.textContent?.includes(caption),
  )
  return document.getElementById(label?.htmlFor ?? '') as HTMLInputElement | HTMLSelectElement
}

/** Types or picks a value the way a person would, so React sees the change. */
async function enter(input: HTMLInputElement | HTMLSelectElement, value: string) {
  await act(async () => {
    const prototype = input instanceof HTMLSelectElement
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', {
      bubbles: true,
    }))
  })
  await settle()
}

/** The text of the hint beside a field, as the tooltip holds it. */
function hintOf(caption: string): string {
  const icon = container.querySelector(`button[aria-label="Hinweis zu ${caption}"]`)
  const id = icon?.getAttribute('aria-describedby') ?? ''
  return document.getElementById(id)?.textContent ?? ''
}

describe('BankAccountPage', () => {
  it('bankAccountPageWithoutTheAccountingModuleTest', async () => {
    await render(BANKING_ONLY)

    // The statements arrive all the same; where the money is booked is a question this tenant
    // does not answer here, so the panel stays away rather than standing empty.
    expect(text()).toContain('Geschäftskonto')
    expect(text()).not.toContain('Fibu-Konten')
  })

  it('bankAccountPageShowsTheLedgerAccountTest', async () => {
    await render(WITH_ACCOUNTING)

    expect(text()).toContain('Fibu-Konten')
    // The field stores the number and reads it with the name the chart gives it.
    const input = container.querySelector('input')
    expect(input?.value).toBe('1020 · Bankguthaben')
  })

  /** A chosen account is saved at once, by number, for the IBAN of its row. */
  it('bankAccountPageSavesTheChosenLedgerAccountTest', async () => {
    await render(CONFIGURES_ACCOUNTING)

    const input = container.querySelector('input') as HTMLInputElement
    await chooseOption(input, '1021 Bankguthaben EUR', '1021')

    expect(written).toEqual([
      {
        url: expect.stringContaining('/accounting/bank-accounts'),
        method: 'PUT',
        body: { accountIban: 'CH93 0076 2011 6238 5295 7', accountNumber: '1021' },
      },
    ])
  })

  it('bankAccountPageNamesTheBankAccountOfEachRowTest', async () => {
    await render(WITH_ACCOUNTING)

    // Label and IBAN together: a tenant with two accounts in the same currency tells them
    // apart by neither on its own.
    expect(text()).toContain('Geschäftskonto · CH93 0076 2011 6238 5295 7')
  })

  /**
   * The detail resolution of an account is shown as stored and sent when changed
   * (backend ADR-0200).
   */
  it('bankAccountPageSavesTheDetailResolutionTest', async () => {
    await render(KEEPS_ACCOUNTS)
    await click(container.querySelector('tbody tr'))

    const select = field('Detailauflösung') as HTMLSelectElement
    expect(select.value).toBe('EXTERNAL')
    await enter(select, 'SINGLE')
    await click(button('Speichern'))

    expect(written).toEqual([
      {
        url: expect.stringContaining('/bank-accounts'),
        method: 'PUT',
        body: expect.objectContaining({ id: 3, detailResolution: 'SINGLE' }),
      },
    ])
  })

  /** A new account offers the three ways, the setup default of #79 first and chosen. */
  it('bankAccountPageOffersTheSetupDefaultTest', async () => {
    await render(KEEPS_ACCOUNTS)
    await click(button('Bankkonto erfassen'))

    const select = field('Detailauflösung') as HTMLSelectElement
    expect(select.value).toBe('INTERNAL')
    expect([...select.options].map((option) => option.value))
      .toEqual(['INTERNAL', 'EXTERNAL', 'SINGLE'])
    expect(hintOf('Detailauflösung')).toContain('camt.053 mit interner Sammelbuchungsauflösung')

    await enter(field('IBAN'), 'CH44 3199 9123 0008 8901 2')
    await enter(field('Bezeichnung'), 'QR-Konto')
    await click(button('Speichern'))

    expect(written[0]?.body).toEqual(expect.objectContaining({
      iban: 'CH44 3199 9123 0008 8901 2',
      detailResolution: 'INTERNAL',
    }))
  })

  /** On a QR account the hint names what to ask the bank for besides: single booking. */
  it('bankAccountPageNamesSingleBookingOnAQrAccountTest', async () => {
    await render(KEEPS_ACCOUNTS)
    await click(button('Bankkonto erfassen'))

    expect(hintOf('Detailauflösung')).toContain('QR-Konto: verlangen Sie bei der Bank zusätzlich'
      + ' «Einzelbuchung»')

    await click(field('mit QR-Referenz fakturiert'))

    expect(hintOf('Detailauflösung')).not.toContain('QR-Konto:')
  })
})
