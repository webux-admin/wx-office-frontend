// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseOption, optionText, shownOptions, typeIntoField } from '../../components/choiceTesting'
import type { Account, Page } from '../../lib/types'
import { AccountField } from './AccountField'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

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
    id: 4,
    accountNumber: '3400',
    name: 'Dienstleistungsertrag',
    accountType: 'REVENUE',
    orPosition: 'ER_NETTOERLOESE',
    directPostingAllowed: true,
    active: true,
  },
]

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

let container: HTMLDivElement
let root: Root
/** Every address the field asked for, in order. */
let asked: string[]

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url)
    return json(page(REVENUE_ACCOUNTS))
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

async function render(props: Partial<Parameters<typeof AccountField>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <AccountField
          label="Ertragskonto"
          tenantId={TENANT}
          value=""
          onChange={() => {}}
          emptyLabel="Konto des Mandanten"
          {...props}
        />
        <button type="button">Weiter</button>
      </QueryClientProvider>,
    )
  })
  await settle()
}

const field = () => container.querySelector('input') as HTMLInputElement

/** Waits for the search: the typing settles after 200 ms, then the answer comes. */
async function waitForTheSearch() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 260))
  })
  await settle()
}

async function focusAndType(text: string) {
  await act(async () => {
    field().focus()
    typeIntoField(field(), text)
  })
  await waitForTheSearch()
}

async function leave() {
  await act(async () => (container.querySelector('button') as HTMLButtonElement).focus())
  await settle()
}

/** The search addresses, without the one that names a stored account. */
const searches = () => asked.filter((url) => url.includes('postable=true'))

describe('AccountField', () => {
  /** The hits read number and name. */
  it('accountFieldShowsNumberAndNameTest', async () => {
    await render()

    await focusAndType('3')

    expect(shownOptions().map(optionText)).toEqual(['3000 Warenertrag', '3400 Dienstleistungsertrag'])
  })

  /** A hit stores its number and the field reads number and name. */
  it('accountFieldStoresTheAccountNumberTest', async () => {
    const chosen: string[] = []
    let value = ''
    await render({ onChange: (code) => chosen.push((value = code)) })

    await chooseOption(field(), '3400 Dienstleistungsertrag', '34')
    await render({ value, onChange: (code) => chosen.push(code) })

    expect(chosen).toEqual(['3400'])
    expect(field().value).toBe('3400 · Dienstleistungsertrag')
  })

  /**
   * The proof test: `activeOnly` alone would offer accounts that refuse a hand posting.
   *
   * <p>An account can be active and still barred from being posted to directly, and such an
   * account in a picker is a trap — the refusal only comes at the far end. Twenty hits, on the
   * server, by the term.
   */
  it('accountFieldAsksForPostableActiveRevenueAccountsTest', async () => {
    await render()

    await focusAndType('34')

    const url = searches().at(-1) ?? ''
    expect(url).toContain('/api/tenants/1/accounting/accounts?')
    expect(url).toContain('q=34')
    expect(url).toContain('accountType=REVENUE')
    expect(url).toContain('activeOnly=true')
    expect(url).toContain('postable=true')
    expect(url).toContain('size=20')
  })

  it('accountFieldTakesTheAccountTypeTest', async () => {
    await render({ accountType: 'EXPENSE' })
    await focusAndType('4')
    expect(searches().at(-1)).toContain('accountType=EXPENSE')
  })

  /** `ALL` offers every kind: the search names none. */
  it('accountFieldOffersEveryKindTest', async () => {
    await render({ accountType: 'ALL' })
    await focusAndType('1')
    expect(searches().at(-1)).not.toContain('accountType')
  })

  /** A stored number reads with its name, asked for on its own: 3000, not 30000. */
  it('accountFieldShowsAStoredAccountWithItsNameTest', async () => {
    await render({ value: '3000' })

    expect(field().value).toBe('3000 · Warenertrag')
    expect(asked[0]).toContain('q=3000')
    expect(asked[0]).not.toContain('postable')
  })

  /**
   * A stored account the chart no longer offers stays chosen.
   *
   * <p>Switched off, or barred from hand postings since: dropping it would move the record to
   * the next best account on the next save, silently. It reads as the record names it.
   */
  it('accountFieldKeepsAnAccountTheChartNoLongerOffersTest', async () => {
    await render({ value: '3200', storedLabel: '3200 · Alter Ertrag' })

    expect(field().value).toBe('3200 · Alter Ertrag')
  })

  /**
   * A refusal leaves the stored number standing.
   *
   * <p>The endpoint runs on `ACCOUNTING_READ`, so a session without it gets 403 here — the
   * reason the product mask hides the field rather than showing an empty one. What the record
   * carries stays all the same, and a save therefore cannot lose it.
   */
  it('accountFieldWhenTheChartIsRefusedTest', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 403 })))

    await render({ value: '3000' })

    expect(field().value).toBe('3000')
  })

  /**
   * Where the field may stay empty, emptying it chooses none at once — before the field is left,
   * so a shortcut that saves from inside it does not send the old account.
   */
  it('accountFieldEmptiedChoosesNoneTest', async () => {
    const chosen: string[] = []
    await render({ value: '3000', onChange: (code) => chosen.push(code) })

    await focusAndType('')
    expect(chosen).toEqual([''])

    await leave()
    expect(chosen).toEqual([''])
  })

  /** The account that stands already is no change, as a select fires none. */
  it('accountFieldTakesTheChosenAgainTest', async () => {
    const chosen: string[] = []
    await render({ value: '3000', onChange: (code) => chosen.push(code) })

    await chooseOption(field(), '3000 Warenertrag', '30')

    expect(chosen).toEqual([])
    expect(field().value).toBe('3000 · Warenertrag')
  })

  /** Where it must carry an account, typing and leaving goes back to the account chosen. */
  it('accountFieldRequiredGoesBackTest', async () => {
    const chosen: string[] = []
    await render({ value: '3000', emptyLabel: undefined, required: true, onChange: (code) => chosen.push(code) })

    await focusAndType('')
    await leave()

    expect(chosen).toEqual([])
    expect(field().value).toBe('3000 · Warenertrag')
  })
})
