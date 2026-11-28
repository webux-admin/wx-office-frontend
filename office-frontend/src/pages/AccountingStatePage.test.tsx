// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { chooseOption, typeIntoField } from '../components/choiceTesting'
import {
  ACCOUNTING_RIGHTS,
  ACCOUNTING_SETTINGS_PATH,
  FISCAL_YEARS_PATH,
  accountingSettingsKey,
} from '../lib/accounting'
import type { Account, AccountingSettings, FiscalYear, FiscalYearList, Page } from '../lib/types'
import { AccountingStatePage } from './AccountingStatePage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

function session(permissions: string[]): AuthState {
  return {
    user: {
      userId: 1,
      username: 'muster',
      activeTenantId: TENANT,
      superuser: false,
      tenants: [
        { id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules: ['ACCOUNTING'] },
      ],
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

const CONFIGURE = session([ACCOUNTING_RIGHTS.read, ACCOUNTING_RIGHTS.configure])
const READ_ONLY = session([ACCOUNTING_RIGHTS.read])
/** The session that may also look at the roles — only it is shown the rights hint. */
const WITH_ROLES = session([
  ACCOUNTING_RIGHTS.read,
  ACCOUNTING_RIGHTS.configure,
  'USER_READ',
])

const STORED: AccountingSettings = {
  ledgerCurrency: 'CHF',
  equityLayout: 'JURISTIC',
  profitAndLossForm: 'PRODUCTION',
}

const HINT = 'Keine Rolle dieses Mandanten trägt die Buchhaltungsrechte.'

/**
 * The sentence the backend sends for a tenant that keeps its books in another currency.
 *
 * <p>Held once, because two tests read it: the one that opens on it and the one that arrives
 * at it. A copy in each would let the second go on passing after the wording had moved on.
 */
const CURRENCY_BLOCKER =
  'Die Buchhaltung führt derzeit nur Franken. Dieser Mandant rechnet in EUR. Nach OR '
  + 'Art. 958d Abs. 3 müsste die Jahresrechnung zusätzlich in Franken ausgewiesen und '
  + 'die Umrechnungskurse müssten im Anhang offengelegt werden; das baut diese Reihe '
  + 'nicht.'

const YEAR_2026: FiscalYear = {
  id: 12,
  label: '2026',
  numberYear: 2026,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  status: 'OPEN',
  deletable: true,
  editable: true,
  spansAFullCalendarYear: false,
  postedEntries: 0,
  postedEntriesBesidesOpening: 0,
}

/**
 * What `GET /fiscal-years` answers.
 *
 * <p>`warn` is not worked out here: the thirty days are counted in the backend, and a browser
 * counting them a second time would be a second rule to keep in step (backend ADR-0113).
 */
function fiscalYears(daysLeft: number | null, years: FiscalYear[] = [YEAR_2026]): FiscalYearList {
  return {
    years,
    boundary: { postableFrom: null, lockedUntil: null, source: 'NONE', message: '' },
    expiry: {
      lastEndDate: years.at(-1)?.endDate ?? null,
      daysLeft,
      warn: daysLeft !== null && daysLeft <= 30,
    },
  }
}

const EXPIRY_WARNING = 'Das letzte Geschäftsjahr endet am'

/** What `App.tsx` holds an answer fresh for. */
const APP_STALE_TIME = 30_000

let container: HTMLDivElement
let root: Root
/** What `GET /settings` answers; every test sets what it is about. */
let settings: AccountingSettings
/** What the role endpoint answers. Empty means: nobody may keep books yet. */
let roles: { permissions: string[] }[]
/** What the fiscal year endpoint answers; every test about the warning sets it. */
let years: FiscalYearList
/** Every write the mask sent: address, method and body per request. */
let written: { url: string; method: string; body: Record<string, unknown> }[]
/** Every address the mask read, so a test can say what was *not* fetched. */
let read: string[]

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/**
 * What the backend makes of one payload, spelled out here because the contract is unusual.
 *
 * <p>A field that is not named stays as it is, and the two values that are ever really cleared
 * say so with a flag. Written out rather than shortened to «take what came in»: a screen that
 * sent a stray null would otherwise go on passing while it wiped a neighbour's field in
 * production (backend ADR-0119, ADR-0127).
 *
 * @param body what the mask sent
 * @returns the settings as they stand afterwards
 */
function applyUpdate(body: Record<string, unknown>): AccountingSettings {
  const next = { ...settings }
  if (body.clearPostingsLock === true) next.postingsLockedUntil = undefined
  else if (typeof body.postingsLockedUntil === 'string') {
    next.postingsLockedUntil = body.postingsLockedUntil
  }
  if (typeof body.postingStartsOn === 'string') next.postingStartsOn = body.postingStartsOn
  if (body.clearDefaultRevenueAccountNo === true) next.defaultRevenueAccountNo = undefined
  else if (typeof body.defaultRevenueAccountNo === 'string') {
    next.defaultRevenueAccountNo = body.defaultRevenueAccountNo
  }
  return next
}

/** The revenue accounts the picker is offered. */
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
    name: 'Dienstleistungsertrag',
    accountType: 'REVENUE',
    orPosition: 'ER_NETTOERLOESE',
    directPostingAllowed: true,
    active: true,
  },
]

function accountPage(): Page<Account> {
  return {
    content: REVENUE_ACCOUNTS,
    page: 0,
    size: 200,
    totalElements: REVENUE_ACCOUNTS.length,
    totalPages: 1,
    sort: 'accountNumber,asc',
  }
}

function stubFetch() {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method !== 'GET') {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
      written.push({ url, method, body })
      settings = applyUpdate(body)
      return json(settings)
    }
    read.push(url)
    if (url.endsWith('/roles')) return json(roles)
    if (url.includes('/fiscal-years')) return json(years)
    if (url.includes('/accounting/accounts')) return json(accountPage())
    if (url.includes('/posting-start-proposal')) {
      return json({
        proposedStartsOn: '2026-07-01',
        confirmedStartsOn: settings.postingStartsOn ?? null,
        accounts: [
          {
            systemKey: 'DEBITOR_SAMMEL',
            accountNumber: '1100',
            accountName: 'Forderungen aus L+L',
            manualEntries: 148,
            lastBookingDate: '2026-06-17',
            bookedUntil: '2026-06-30',
          },
        ],
      })
    }
    return json(settings)
  })
}

beforeEach(() => {
  settings = { ...STORED }
  roles = []
  years = fiscalYears(200)
  written = []
  read = []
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
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

/**
 * @param auth the session the mask runs under
 * @param staleTime how long an answer counts as fresh; `APP_STALE_TIME` is what `App.tsx`
 *   runs with, and only under it does a test say anything about invalidating a cache
 */
async function render(auth: AuthState = CONFIGURE, staleTime = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[ACCOUNTING_SETTINGS_PATH]}>
        <AuthContext.Provider value={auth}>
          <QueryClientProvider client={client}>
            <AccountingStatePage />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
  return client
}

/** Fetches the settings again, the way anything that touches them does. */
async function readSettingsAgain(client: QueryClient) {
  await act(async () => {
    await client.invalidateQueries({ queryKey: accountingSettingsKey(TENANT) })
  })
  await settle()
}

/** The input the given label points at, or undefined while the mask does not show it. */
function field(label: string): HTMLInputElement | undefined {
  const caption = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent === label,
  )
  if (!caption) return undefined
  return (document.getElementById(caption.htmlFor) as HTMLInputElement | null) ?? undefined
}

function button(text: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find((entry) =>
    entry.textContent?.includes(text),
  ) as HTMLButtonElement | undefined
}

function link(text: string): HTMLAnchorElement | undefined {
  return [...container.querySelectorAll('a')].find((entry) =>
    entry.textContent?.includes(text),
  ) as HTMLAnchorElement | undefined
}

/** Types into a field the way a person would, so React sees the change. */
async function type(label: string, value: string) {
  const input = field(label)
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


/** The card carrying the given heading, so two «Speichern» buttons stay apart. */
function panel(title: string): HTMLElement | undefined {
  return [...container.querySelectorAll('section')].find(
    (entry) => entry.querySelector('h2')?.textContent === title,
  ) as HTMLElement | undefined
}

function panelButton(title: string, text: string): HTMLButtonElement | undefined {
  return [...(panel(title)?.querySelectorAll('button') ?? [])].find((entry) =>
    entry.textContent?.includes(text),
  ) as HTMLButtonElement | undefined
}

/** The search field of one panel, or undefined while the panel shows none. */
function searchIn(title: string): HTMLInputElement | undefined {
  return panel(title)?.querySelector('input') ?? undefined
}

/**
 * Picks an account in one panel the way a person would: types its number and takes the hit.
 *
 * @param option what the hit reads, number and name, for example «3000 Warenertrag»
 */
async function chooseIn(title: string, option: string) {
  const input = searchIn(title)
  expect(input).toBeDefined()
  if (input === undefined) return
  await chooseOption(input, option, option.split(' ')[0])
  await settle()
}

/** Empties the search field of one panel and leaves it, which chooses no account. */
async function clearIn(title: string) {
  const input = searchIn(title)
  expect(input).toBeDefined()
  if (input === undefined) return
  await act(async () => {
    input.focus()
    typeIntoField(input, '')
  })
  // Not onto «Speichern»: it is shut until the field has chosen, and a shut button takes no focus.
  await act(async () => {
    input.blur()
  })
  await settle()
}

const ACCOUNT_PANEL = 'Ertragskonto'
const START_PANEL = 'Ab wann buchen Ihre Belege selbst?'

describe('AccountingStatePage', () => {
  it('rendersLedgerCurrencyTest', async () => {
    await render()

    expect(container.textContent).toContain('Buchführungswährung')
    expect(container.textContent).toContain('CHF')
    expect(container.textContent).toContain('Eingeschaltet')
    expect(link('Systemeinstellungen → Module')?.getAttribute('href')).toBe('/module')
  })

  /**
   * The state this screen exists for: a tenant that keeps its books in euros cannot keep them
   * here at all, and the explanation belongs on the screen rather than in a red error page.
   */
  it('rendersBlockerTest', async () => {
    settings = { blocker: CURRENCY_BLOCKER }
    await render(WITH_ROLES)

    expect(container.textContent).toContain('Dieser Mandant kann hier keine Bücher führen.')
    expect(container.textContent).toContain('OR Art. 958d Abs. 3')
    expect(link('Mandant → Grunddaten')?.getAttribute('href')).toBe(`/mandanten/${TENANT}`)
    // No field and no button — there is nothing to set while no books can be kept.
    expect(field('Gesperrt bis')).toBeUndefined()
    expect(button('Speichern')).toBeUndefined()
    // And no second warning beside it: two of them read as a broken mask.
    expect(container.textContent).not.toContain(HINT)
  })

  /**
   * The barred state does not only arrive on the first read.
   *
   * <p>The currency is judged on <b>every</b> read (backend ADR-0110), so a base currency
   * somebody changed in the tenant master record turns up here on the next answer — on a screen
   * that was showing an ordinary form a moment earlier. What must not survive that is the date
   * field: an editable bolt over a bookkeeping nobody may keep invites a save that the backend
   * would refuse and that the reader cannot explain.
   */
  it('replacesTheFormWhenTheTenantBecomesBarredTest', async () => {
    const client = await render()
    expect(field('Gesperrt bis')).toBeDefined()

    settings = { blocker: CURRENCY_BLOCKER }
    await readSettingsAgain(client)

    expect(container.textContent).toContain('Dieser Mandant kann hier keine Bücher führen.')
    expect(container.textContent).toContain('rechnet in EUR')
    expect(field('Gesperrt bis')).toBeUndefined()
    expect(button('Speichern')).toBeUndefined()
    // The panel the field stood in goes with it, rather than staying behind empty.
    expect(container.textContent).not.toContain('Bis und mit diesem Tag wird nichts verbucht.')
  })

  /** And back, once the master record is corrected: the form returns as it was. */
  it('restoresTheFormWhenTheBlockerGoesTest', async () => {
    settings = { blocker: CURRENCY_BLOCKER }
    const client = await render()
    expect(field('Gesperrt bis')).toBeUndefined()

    settings = { ...STORED, postingsLockedUntil: '2026-12-31' }
    await readSettingsAgain(client)

    expect(container.textContent).not.toContain('Dieser Mandant kann hier keine Bücher führen.')
    expect(field('Gesperrt bis')?.value).toBe('2026-12-31')
  })

  /**
   * The fourth case, and expressly not the third: a set reference pointing nowhere sends
   * somebody to a screen whose field is filled — they would conclude the software is lying.
   */
  it('rendersUnresolvableCurrencyBlockerTest', async () => {
    settings = {
      blocker:
        'Die hinterlegte Buchführungswährung dieses Mandanten lässt sich nicht auflösen — der '
        + 'Stammdateneintrag dazu fehlt. Bitte unter Mandant → Grunddaten neu auswählen.',
    }
    await render()

    expect(container.textContent).toContain('lässt sich nicht auflösen')
    expect(container.textContent).not.toContain('ist keine Buchführungswährung gesetzt')
    expect(field('Gesperrt bis')).toBeUndefined()
  })

  /** Reading the state is one right, moving the bolt is another (backend ADR-0119). */
  it('hidesSaveWithoutConfigureTest', async () => {
    settings = { ...STORED, postingsLockedUntil: '2026-12-31' }
    await render(READ_ONLY)

    expect(button('Speichern')).toBeUndefined()
    expect(field('Gesperrt bis')).toBeUndefined()
    // Shown all the same: whoever may read the state may read the date it is in.
    expect(container.textContent).toContain('31.12.2026')
  })

  /**
   * The named day is locked itself.
   *
   * <p>The backend refuses a booking date that is not <b>after</b> the bolt, so «Vor diesem
   * Tag wird nichts verbucht» was wrong by exactly one day — the one day somebody would have
   * posted on before noticing.
   */
  it('namesTheLockedDayItselfTest', async () => {
    await render()

    expect(container.textContent).toContain('Bis und mit diesem Tag wird nichts verbucht.')
    expect(container.textContent).not.toContain('Vor diesem Tag')
  })

  /**
   * The bolt that was just moved is one of the three the posting boundary is worked out from.
   *
   * <p>Rendered with the staleness the application runs with, so a remount alone fetches
   * nothing: without the invalidation «Buchhaltung → Geschäftsjahre» went on naming the day
   * before the save for another half minute.
   */
  it('invalidatesTheFiscalYearsAfterSavingTheLockDateTest', async () => {
    await render(CONFIGURE, APP_STALE_TIME)
    const before = read.filter((url) => url.includes('/fiscal-years')).length

    await type('Gesperrt bis', '2026-12-31')
    await act(async () => {
      button('Speichern')?.click()
    })
    await settle()

    expect(before).toBe(1)
    expect(read.filter((url) => url.includes('/fiscal-years')).length).toBeGreaterThan(before)
  })

  it('savesTheLockDateTest', async () => {
    await render()

    await type('Gesperrt bis', '2026-12-31')
    await act(async () => {
      button('Speichern')?.click()
    })
    await settle()

    const put = written.find((entry) => entry.url.endsWith('/accounting/settings'))
    expect(put?.method).toBe('PUT')
    // Clearing is said outright rather than by leaving the field out: two steps of the setup
    // wizard write this same row and know one field each (backend ADR-0119).
    expect(put?.body).toEqual({
      postingsLockedUntil: '2026-12-31',
      clearPostingsLock: false,
    })
  })

  // --- die 30-Tage-Warnung, hier wie auf der Geschaeftsjahresmaske ------------

  /**
   * The warning stands in two places, and this is the second one.
   *
   * <p>ENTSCHEID 2 asks for it on the fiscal year screen <b>and</b> on the screen that answers
   * the state of the module. Both read the same query key, so there is one cached answer.
   */
  it('warnsThirtyDaysBeforeTheLastYearEndsTest', async () => {
    years = fiscalYears(30)
    await render()

    expect(container.textContent).toContain(EXPIRY_WARNING)
    expect(container.textContent).toContain('31.12.2026')
    expect(link('Buchhaltung → Geschäftsjahre')?.getAttribute('href')).toBe(FISCAL_YEARS_PATH)
  })

  /** One day earlier there is nothing to warn about, and the row states the fact instead. */
  it('doesNotWarnThirtyOneDaysBeforeTheLastYearEndsTest', async () => {
    years = fiscalYears(31)
    await render()

    expect(container.textContent).not.toContain(EXPIRY_WARNING)
    expect(container.textContent).toContain('Letztes Geschäftsjahr')
    expect(container.textContent).toContain('31.12.2026')
  })

  /** Once the day has passed the sentence moves into the past tense. */
  it('warnsAfterTheLastYearEndedTest', async () => {
    years = fiscalYears(-4)
    await render()

    expect(container.textContent).toContain('Das letzte Geschäftsjahr endete am')
    expect(container.textContent).toContain('Seither lässt sich nichts mehr buchen')
  })

  /** Without a single year there is nothing to warn about — and the lock date has no effect. */
  it('rendersFiscalYearSectionWithoutYearsTest', async () => {
    years = fiscalYears(null, [])
    await render()

    expect(container.textContent).not.toContain(EXPIRY_WARNING)
    expect(container.textContent).toContain(
      'Solange kein Geschäftsjahr besteht, wirkt das Datum noch nicht.',
    )
  })

  it('rendersMissingRightsHintTest', async () => {
    roles = [{ permissions: ['INVOICE_READ', 'PARTNER_READ'] }]
    await render(WITH_ROLES)

    expect(container.textContent).toContain(HINT)
    expect(link('Benutzer → Rollen')?.getAttribute('href')).toBe('/rollen')
  })

  /** Once somebody has assigned them the sentence never comes back. */
  it('hidesMissingRightsHintWhenARoleHasThemTest', async () => {
    roles = [{ permissions: ['INVOICE_READ'] }, { permissions: [ACCOUNTING_RIGHTS.post] }]
    await render(WITH_ROLES)

    expect(container.textContent).not.toContain(HINT)
    expect(container.textContent).toContain('CHF')
  })

  /**
   * Whoever may not read the roles cannot change them either, and a lock without a key only
   * produces a question. The roles are not even fetched.
   */
  it('hidesMissingRightsHintWithoutUserReadTest', async () => {
    await render(CONFIGURE)

    expect(container.textContent).not.toContain(HINT)
    expect(read.some((url) => url.endsWith('/roles'))).toBe(false)
  })

  // --- das Vorgabe-Ertragskonto (backend ADR-0127) ---------------------------

  /**
   * Step 2 of the three-step chain, set here and nowhere else.
   *
   * <p>The payload names its own field and nothing else. That is the whole point of the
   * contract this endpoint carries: three screens write this one row, each knows one field of
   * it, and a key nobody named must stay untouched.
   */
  it('savesTheDefaultRevenueAccountTest', async () => {
    await render()

    await chooseIn(ACCOUNT_PANEL, '3000 Warenertrag')
    await act(async () => {
      panelButton(ACCOUNT_PANEL, 'Speichern')?.click()
    })
    await settle()

    const put = written.find((entry) => entry.url.endsWith('/accounting/settings'))
    expect(put?.method).toBe('PUT')
    expect(put?.body).toEqual({ defaultRevenueAccountNo: '3000' })
  })

  /**
   * Emptying the field says «leeren» with the flag.
   *
   * <p>A payload carrying `defaultRevenueAccountNo: null` without it would be read as
   * «unverändert», and the tenant would sit in front of an empty field whose default was still
   * set.
   */
  it('clearsTheDefaultRevenueAccountTest', async () => {
    settings = { ...STORED, defaultRevenueAccountNo: '3200' }
    await render()

    await clearIn(ACCOUNT_PANEL)
    await act(async () => {
      panelButton(ACCOUNT_PANEL, 'Speichern')?.click()
    })
    await settle()

    const put = written.find((entry) => entry.url.endsWith('/accounting/settings'))
    expect(put?.body).toEqual({ clearDefaultRevenueAccountNo: true })
    expect(settings.defaultRevenueAccountNo).toBeUndefined()
  })

  /**
   * The proof test of the contract: saving the account leaves the posting lock where it is.
   *
   * <p>Read the other way round, this is the fault the flag exists to prevent — a payload that
   * left the lock out and was read as «leeren» would lift the bolt of a tenant whose bookkeeper
   * only picked an account.
   */
  it('keepsThePostingLockWhileSavingTheAccountTest', async () => {
    settings = { ...STORED, postingsLockedUntil: '2026-12-31' }
    await render()

    await chooseIn(ACCOUNT_PANEL, '3000 Warenertrag')
    await act(async () => {
      panelButton(ACCOUNT_PANEL, 'Speichern')?.click()
    })
    await settle()

    const put = written.find((entry) => entry.url.endsWith('/accounting/settings'))
    expect(put?.body).not.toHaveProperty('postingsLockedUntil')
    expect(put?.body).not.toHaveProperty('clearPostingsLock')
    expect(settings.postingsLockedUntil).toBe('2026-12-31')
  })

  /** And the same in the other direction: moving the bolt names no account. */
  it('keepsTheDefaultRevenueAccountWhileSavingTheLockTest', async () => {
    settings = { ...STORED, defaultRevenueAccountNo: '3200' }
    await render()

    await type('Gesperrt bis', '2026-12-31')
    await act(async () => {
      button('Speichern')?.click()
    })
    await settle()

    const put = written.find((entry) => entry.url.endsWith('/accounting/settings'))
    expect(put?.body).not.toHaveProperty('defaultRevenueAccountNo')
    expect(put?.body).not.toHaveProperty('clearDefaultRevenueAccountNo')
    expect(settings.defaultRevenueAccountNo).toBe('3200')
  })

  /** The stored account is what the picker opens on, by number and name. */
  it('rendersTheStoredDefaultRevenueAccountTest', async () => {
    settings = { ...STORED, defaultRevenueAccountNo: '3200' }
    await render()

    expect(searchIn(ACCOUNT_PANEL)?.value).toBe('3200 · Dienstleistungsertrag')
  })

  /** Reading the settings is one right, setting the account is another. */
  it('hidesTheDefaultRevenueAccountPickerWithoutConfigureTest', async () => {
    settings = { ...STORED, defaultRevenueAccountNo: '3200' }
    await render(READ_ONLY)

    expect(searchIn(ACCOUNT_PANEL)).toBeUndefined()
    // Shown all the same: whoever may read the settings may read what is set.
    expect(panel(ACCOUNT_PANEL)?.textContent).toContain('3200')
  })

  /** Nothing set is a state of its own, and it is said rather than left blank. */
  it('rendersWithoutADefaultRevenueAccountTest', async () => {
    await render(READ_ONLY)

    expect(panel(ACCOUNT_PANEL)?.textContent).toContain('nicht gesetzt')
  })

  // --- the confirmation dialog for the changeover day ---------------------------------------

  /**
   * <b>Without a confirmed day the block stands on top</b>, with the proposal, the hand entries
   * on the collective account and the sentence that nothing is caught up before it.
   */
  it('postingStartPanelProposesTheDayTest', async () => {
    await render()

    const block = panel(START_PANEL)
    expect(block?.textContent).toContain('Noch nicht bestätigt.')
    expect(block?.textContent).toContain(
      'Auf dem Konto 1100 Forderungen aus L+L stehen 148 Handbuchungen bis zum 30.06.2026.',
    )
    expect(block?.textContent).toContain(
      'Für die Zeit davor haben Sie von Hand gebucht — dort wird nichts nachgetragen.',
    )
    expect(field('Vorschlag')?.value).toBe('2026-07-01')
  })

  /**
   * <b>The button writes through `PUT /settings` and through nothing else</b> — the same address
   * and the same right as every other setting, and only the one field.
   */
  it('postingStartPanelConfirmsThroughPutSettingsTest', async () => {
    await render()

    await act(async () => {
      panelButton(START_PANEL, 'Stichtag bestätigen')?.click()
    })
    await settle()

    expect(written).toEqual([
      {
        url: '/api/tenants/1/accounting/settings',
        method: 'PUT',
        body: { postingStartsOn: '2026-07-01' },
      },
    ])
    expect(panel(START_PANEL)?.textContent).toContain('Ab dem 01.07.2026')
    expect(panelButton(START_PANEL, 'Stichtag bestätigen')).toBeUndefined()
  })

  /** A day typed over the proposal is the one that is sent. */
  it('postingStartPanelSendsTheTypedDayTest', async () => {
    await render()

    await type('Vorschlag', '2026-08-01')
    await act(async () => {
      panelButton(START_PANEL, 'Stichtag bestätigen')?.click()
    })
    await settle()

    expect(written[0]?.body).toEqual({ postingStartsOn: '2026-08-01' })
  })

  /** Once confirmed the block shrinks to one line with the day and the way to change it. */
  it('postingStartPanelShrinksOnceConfirmedTest', async () => {
    settings = { ...STORED, postingStartsOn: '2026-07-01' }

    await render()

    const block = panel(START_PANEL)
    expect(block?.textContent).toContain('Ab dem 01.07.2026')
    expect(block?.textContent).not.toContain('Noch nicht bestätigt.')
    expect(panelButton(START_PANEL, 'Ändern')).toBeDefined()
    expect(field('Vorschlag')).toBeUndefined()
  })

  /** Without the right the block reads and names the right instead of offering the button. */
  it('postingStartPanelWithoutTheRightTest', async () => {
    await render(READ_ONLY)

    expect(panelButton(START_PANEL, 'Stichtag bestätigen')).toBeUndefined()
    expect(panel(START_PANEL)?.textContent).toContain(ACCOUNTING_RIGHTS.configure)
  })
})
