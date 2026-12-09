// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { chooseOption, optionText, shownOptions, typeIntoField } from '../components/choiceTesting'
import { ACCOUNTING_RIGHTS } from '../lib/accounting'
import { DUNNING_RIGHTS } from '../lib/dunning'
import type { Account, DunningSettings, Page } from '../lib/types'
import { DunningSettingsPage } from './DunningSettingsPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

function session(permissions: string[], modules: string[]): AuthState {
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

/** The clerk who sets the dunning up and may also read the chart of accounts. */
const WITH_CHART = session(
  [DUNNING_RIGHTS.read, DUNNING_RIGHTS.configure, ACCOUNTING_RIGHTS.read],
  ['DUNNING', 'ACCOUNTING'],
)

/**
 * The clerk this screen exists for, and the reason it may not simply hide the field: they set
 * the dunning up, and the chart of accounts would answer them 403.
 */
const WITHOUT_CHART = session([DUNNING_RIGHTS.read, DUNNING_RIGHTS.configure], ['DUNNING'])

const REVENUE_ACCOUNTS: Account[] = [
  {
    id: 3,
    accountNumber: '3000',
    name: 'Warenertrag',
    accountType: 'REVENUE',
    orPosition: 'ER_NETTOERLOESE',
    directPostingAllowed: true,
    active: true,
  },
  {
    id: 9,
    accountNumber: '3200',
    name: 'Mahngebührenertrag',
    accountType: 'REVENUE',
    orPosition: 'ER_NETTOERLOESE',
    directPostingAllowed: true,
    active: true,
  },
]

const STORED: DunningSettings = {
  numberRangeCode: 'MA',
  minimumOpenAmount: 0,
  showPaymentPart: true,
  grouping: 'PER_INVOICE',
  feeVatMode: 'FOLLOWS_INVOICE',
  feeRevenueAccountNo: '3200',
  feeDocumentTypeId: 41,
  feeDocumentTypes: [
    { id: 44, code: 'GB', name: 'Gebühren', active: false },
    { id: 41, code: 'MG', name: 'Mahngebühr', active: true },
  ],
  attachInvoiceCopies: false,
  activeLevelCount: 4,
  feeBookable: true,
  feeAccountMissing: false,
  mailReady: true,
}

const ACCOUNT = 'Ertragskonto der Gebühr'
const KIND = 'Belegart der Gebührenrechnung'
const VAT = 'MwSt-Behandlung'

let container: HTMLDivElement
let root: Root
/** What the settings endpoint answers; every test sets what it is about. */
let settings: DunningSettings
/** Every write the mask sent: address, method and body per request. */
let written: { url: string; method: string; body: Record<string, unknown> }[]
/** Every address the mask read, so a test can say what was not fetched. */
let read: string[]

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

function page(content: Account[]): Page<Account> {
  return {
    content,
    page: 0,
    size: 200,
    totalElements: content.length,
    totalPages: 1,
    sort: 'accountNumber,asc',
  }
}

beforeEach(() => {
  settings = { ...STORED }
  written = []
  read = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method !== 'GET') {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
      written.push({ url, method, body })
      return json(settings)
    }
    read.push(url)
    if (url.includes('/accounting/accounts')) return json(page(REVENUE_ACCOUNTS))
    return json(settings)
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
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(auth: AuthState = WITH_CHART) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <AuthContext.Provider value={auth}>
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <DunningSettingsPage />
          </MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    )
  })
  await settle()
}

/** The control the given label points at: a typed field or a search field. */
function control(label: string): HTMLInputElement | HTMLSelectElement | undefined {
  const caption = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent === label,
  )
  if (!caption) return undefined
  const found = document.getElementById(caption.htmlFor)
  return (found as HTMLInputElement | HTMLSelectElement | null) ?? undefined
}

function button(text: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find((entry) =>
    entry.textContent?.includes(text),
  ) as HTMLButtonElement | undefined
}

/** Types into a field the way a person would, so React sees the change. */
async function type(label: string, value: string) {
  const input = control(label)
  expect(input).toBeDefined()
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set
    setter?.call(input, value)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await settle()
}

/** Picks an account in the chart the way a person would: types part of it, clicks the hit. */
async function chooseAccount(option: string, term: string) {
  const input = control(ACCOUNT)
  expect(input).toBeDefined()
  await chooseOption(input as HTMLInputElement, option, term)
  await settle()
}

/** Types into the search field and waits until the chart has answered: 200 ms, then the hits. */
async function search(label: string, term: string) {
  const input = control(label) as HTMLInputElement
  await act(async () => {
    input.focus()
    typeIntoField(input, term)
  })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 260))
  })
  await settle()
}

/** Picks an option of a native select the way a person would, so React sees the change. */
async function select(label: string, value: string) {
  const field = control(label)
  expect(field?.tagName).toBe('SELECT')
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype,
      'value',
    )?.set
    setter?.call(field, value)
    field?.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}

/** Opens a register of the mask the way a person would. */
async function openRegister(name: string) {
  const tab = [...container.querySelectorAll('[role="tab"]')].find(
    (entry) => entry.textContent === name,
  ) as HTMLButtonElement | undefined
  expect(tab).toBeDefined()
  await act(async () => {
    tab?.click()
  })
  await settle()
}

async function save() {
  await act(async () => {
    button('Speichern')?.click()
  })
  await settle()
}

describe('DunningSettingsPage', () => {
  /**
   * The regression this file exists for.
   *
   * <p>The mask sent a field the request record does not carry any more. Jackson drops an
   * unknown key without a word, so the account arrived as null and was stored as null — every
   * save wiped the fee account, and nothing on the screen said so. What the account is set to is
   * not what this test is about; that it travels at all, under the name the backend reads, is
   * (backend ADR-0127).
   */
  it('saveDunningSettingsKeepsTheStoredFeeAccountTest', async () => {
    await render()
    await openRegister('Gebühr')

    await save()

    expect(written).toHaveLength(1)
    expect(written[0].method).toBe('PUT')
    expect(written[0].body.feeRevenueAccountNo).toBe('3200')
    expect(written[0].body).not.toHaveProperty('feeRevenueAccountId')
  })

  /** The account travels as a chart number; an id would be the old bug in a new spelling. */
  it('saveDunningSettingsSendsTheChosenAccountTest', async () => {
    await render()
    await openRegister('Gebühr')

    await chooseAccount('3000 Warenertrag', 'Waren')
    await save()

    expect(written[0].body.feeRevenueAccountNo).toBe('3000')
  })

  /** No account is said with null, not with an empty string the format check would refuse. */
  it('saveDunningSettingsWithoutAnAccountTest', async () => {
    settings = { ...STORED, feeRevenueAccountNo: undefined }
    await render()
    await openRegister('Gebühr')

    await save()

    expect(written[0].body.feeRevenueAccountNo).toBeNull()
  })

  /** The picker offers the chart of accounts, by number and name. */
  it('dunningSettingsPicksTheAccountFromTheChartTest', async () => {
    await render()
    await openRegister('Gebühr')

    // The stored account reads with its name out of the chart.
    expect(control(ACCOUNT)?.value).toBe('3200 · Mahngebührenertrag')

    await search(ACCOUNT, '3')

    expect(shownOptions().map(optionText)).toEqual(['3000 Warenertrag', '3200 Mahngebührenertrag'])
    const searched = read.filter((url) => url.includes('/accounting/accounts?'))
    expect(searched.some((url) => url.includes('postable=true'))).toBe(true)
  })

  /**
   * The gating question of this screen, and it is not the one the product mask answers.
   *
   * <p>This screen runs on the dunning read right and carries no module prop, on purpose. The
   * chart of accounts runs on the accounting read right, so the picker would answer 403 for a
   * dunning clerk without it. Hiding the field the way the product mask does is not open here —
   * this field is what its panel is about, and whoever configures the dunning has to be able to
   * set it. So it becomes a typed field with the same format check, and the chart is not asked.
   */
  it('dunningSettingsTypesTheAccountWithoutTheChartRightTest', async () => {
    await render(WITHOUT_CHART)
    await openRegister('Gebühr')

    expect(control(ACCOUNT)?.tagName).toBe('INPUT')
    // A plain field, not the search over the chart.
    expect(control(ACCOUNT)?.getAttribute('role')).toBeNull()
    expect((control(ACCOUNT) as HTMLInputElement).value).toBe('3200')
    expect(read.some((url) => url.includes('/accounting/accounts'))).toBe(false)
  })

  /** And the value round-trips untouched: the typed field saves what it was handed. */
  it('dunningSettingsKeepsTheAccountWithoutTheChartRightTest', async () => {
    await render(WITHOUT_CHART)
    await openRegister('Gebühr')

    await save()

    expect(written[0].body.feeRevenueAccountNo).toBe('3200')
  })

  /**
   * The typed field checks what the backend checks, rather than letting it answer 400.
   *
   * <p>The same rule at both borders: digits and dots, beginning with a digit, at most twenty.
   */
  it('dunningSettingsRefusesAMalformedAccountTest', async () => {
    await render(WITHOUT_CHART)
    await openRegister('Gebühr')

    await type(ACCOUNT, 'Ertrag')

    expect(container.textContent).toContain('Nur Ziffern und Punkte, mit einer Ziffer am Anfang')
    expect(button('Speichern')?.disabled).toBe(true)
  })

  /** A number that passes the check leaves the button alone. */
  it('dunningSettingsAcceptsATypedAccountTest', async () => {
    await render(WITHOUT_CHART)
    await openRegister('Gebühr')

    await type(ACCOUNT, '3000.10')
    await save()

    expect(written[0].body.feeRevenueAccountNo).toBe('3000.10')
  })

  /**
   * The kind travels with every save. The server keeps the stored one for a body without it,
   * but the mask says what it shows; and «Verbuchung» is gone with the fee invoice that every
   * fee now gets (backend ADR-0183).
   */
  it('saveDunningSettingsSendsTheStoredKindTest', async () => {
    await render()
    await openRegister('Gebühr')

    await save()

    expect(written[0].body.feeDocumentTypeId).toBe(41)
    expect(written[0].body).not.toHaveProperty('feeBooking')
    expect(written[0].body).not.toHaveProperty('feeVatCategory')
    expect(control('Verbuchung')).toBeUndefined()
  })

  /** The kinds come from the settings answer: the dunning clerk needs no right on the kinds. */
  it('dunningSettingsOffersTheKindsTest', async () => {
    await render()
    await openRegister('Gebühr')

    const field = control(KIND) as HTMLSelectElement
    expect([...field.options].map((option) => option.textContent)).toEqual([
      'Gebühren (GB) — deaktiviert',
      'Mahngebühr (MG)',
    ])
    expect(field.value).toBe('41')
    expect(read.some((url) => url.includes('/document-types'))).toBe(false)
  })

  it('saveDunningSettingsSendsTheChosenKindTest', async () => {
    await render()
    await openRegister('Gebühr')

    await select(KIND, '44')
    await save()

    expect(written[0].body.feeDocumentTypeId).toBe(44)
  })

  /** A tenant without a kind sends none, and the server keeps whatever it has. */
  it('saveDunningSettingsWithoutAKindTest', async () => {
    settings = { ...STORED, feeDocumentTypeId: undefined, feeDocumentTypes: [] }
    await render()
    await openRegister('Gebühr')

    await save()

    expect(written[0].body.feeDocumentTypeId).toBeNull()
    expect(container.textContent).toContain('– keine Belegart –')
  })

  /** A switched-off kind refuses every fee invoice, and with it every reminder with a fee. */
  it('dunningSettingsWarnsOfASwitchedOffKindTest', async () => {
    settings = { ...STORED, feeDocumentTypeId: 44 }
    await render()
    await openRegister('Gebühr')

    expect(container.textContent).toContain('Die Belegart Gebühren ist deaktiviert')
  })

  it('dunningSettingsWithAnActiveKindTest', async () => {
    await render()
    await openRegister('Gebühr')

    expect(container.textContent).not.toContain('ist deaktiviert')
  })

  /** «Nicht-Entgelt» is not the practice of the ESTV, and the software fills no Ziffer 910. */
  it('dunningSettingsWarnsOfNonConsiderationTest', async () => {
    await render()
    await openRegister('Gebühr')
    expect(container.textContent).not.toContain('Ziffer 910')

    await select(VAT, 'NON_CONSIDERATION')

    expect(container.textContent).toContain('MWST-Info 04, Ziff. 3.8.2.3')
    expect(container.textContent).toContain('Ziffer 910')
  })

  /** Only two answers: «fester Satz» declared too little on an invoice at another rate. */
  it('dunningSettingsOffersTwoVatModesTest', async () => {
    await render()
    await openRegister('Gebühr')

    const field = control(VAT) as HTMLSelectElement
    expect([...field.options].map((option) => option.value)).toEqual([
      'FOLLOWS_INVOICE',
      'NON_CONSIDERATION',
    ])
  })

  /** The bookkeeping would refuse the fee invoice, and with it the reminder. */
  it('dunningSettingsWarnsOfAMissingAccountTest', async () => {
    settings = { ...STORED, feeAccountMissing: true }
    await render(WITHOUT_CHART)
    await openRegister('Gebühr')

    expect(container.textContent).toContain('Das Konto 3200 fehlt im Kontenplan')
  })

  /** Once another account is typed, the warning would speak of the wrong one. */
  it('dunningSettingsWarnsOfAMissingAccountUntilAnotherIsTypedTest', async () => {
    settings = { ...STORED, feeAccountMissing: true }
    await render(WITHOUT_CHART)
    await openRegister('Gebühr')

    await type(ACCOUNT, '3600')

    expect(container.textContent).not.toContain('fehlt im Kontenplan')
  })

  it('dunningSettingsWithTheAccountInTheChartTest', async () => {
    await render()
    await openRegister('Gebühr')

    expect(container.textContent).not.toContain('fehlt im Kontenplan')
  })
})
