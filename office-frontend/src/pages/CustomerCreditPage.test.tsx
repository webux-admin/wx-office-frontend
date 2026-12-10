// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type {
  CreditNotice,
  CustomerCredit,
  CustomerCreditBalance,
  SystemKey,
} from '../lib/types'
import { REFUND_WITHOUT_ACCOUNT, RELEASE_WITHOUT_INVOICE } from './payment/creditForm'
import { CustomerCreditPage } from './CustomerCreditPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

function session(permissions: string[], modules: string[] = []): AuthState {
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

const READER = session(['INVOICE_READ'])
const RECORDER = session(['INVOICE_READ', 'CUSTOMER_CREDIT_RECORD'])
const FULL = session(['INVOICE_READ', 'CUSTOMER_CREDIT_RECORD', 'CUSTOMER_CREDIT_REFUND'])
/** Refunds where the books run here and the chart may be read. */
const BOOKKEEPER = session(
  ['INVOICE_READ', 'CUSTOMER_CREDIT_RECORD', 'CUSTOMER_CREDIT_REFUND', 'ACCOUNTING_READ'],
  ['ACCOUNTING'],
)

function balance(over: Partial<CustomerCreditBalance> = {}): CustomerCreditBalance {
  return {
    partnerId: 42,
    partnerNumber: 'K-1',
    partnerName: 'Meier AG',
    currency: 'CHF',
    balance: 1250,
    oldestValueDate: '2026-01-05',
    receiptCount: 2,
    ...over,
  }
}

function credit(over: Partial<CustomerCredit> = {}): CustomerCredit {
  return {
    receiptId: 31,
    kind: 'ADVANCE',
    partnerId: 42,
    partnerNumber: 'K-1',
    payerName: 'Meier AG',
    amount: 1250,
    applied: 400,
    used: 0,
    remaining: 850,
    currency: 'CHF',
    valueDate: '2026-01-05',
    ageDays: 102,
    note: 'Kostenvorschuss',
    uses: [],
    ...over,
  }
}

let container: HTMLDivElement
let root: Root
let asked: string[]
let balances: CustomerCreditBalance[]
let credits: CustomerCredit[]
/** What the tenant answers; only the dialog that assigns a Vorauszahlung asks, with `TENANT_READ`. */
let tenantState: unknown
/** What the system keys answer; only the refund dialog asks them. */
let systemKeys: SystemKey[]
/** What the notices of a credit answer; only the notice dialog asks them. */
let notices: CreditNotice[]
/** Every write the page sent: address, method and body per request. */
let written: { url: string; method: string; body: unknown }[]

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

function stubFetch() {
  asked = []
  written = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    asked.push(url)
    const method = init?.method ?? 'GET'
    if (method !== 'GET') {
      written.push({
        url,
        method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      })
    }
    // Books kept since 2020 in francs, so a refund today falls in them.
    if (url.includes('/accounting/settings')) {
      return json({ ledgerCurrency: 'CHF', postingStartsOn: '2020-01-01' })
    }
    if (url.includes('/accounts/system-keys')) return json(systemKeys)
    if (url.includes('/customer-credits/balances')) return json(balances)
    if (url.includes('/notices')) return json(method === 'GET' ? notices : credits[0])
    if (url.includes('/customer-credits')) return json(credits)
    if (url === `/api/tenants/${TENANT}`) return json(tenantState)
    return json([])
  })
}

beforeEach(() => {
  balances = [balance()]
  credits = [credit()]
  systemKeys = [advancesKey(true)]
  notices = []
  tenantState = { id: TENANT, code: 'WX', name: 'Webux', vat: { vatLiable: true } }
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

async function render(auth: AuthState = FULL) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/guthaben']}>
        <AuthContext.Provider value={auth}>
          <QueryClientProvider client={client}>
            <CustomerCreditPage />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

function text(): string {
  return document.body.textContent ?? ''
}

function button(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('button')].find(
    (entry) => entry.textContent === label,
  ) as HTMLButtonElement | undefined
}

/** A button inside the open dialog, where the page carries one of the same name. */
function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('[role="dialog"] button')].find(
    (entry) => entry.textContent === label,
  ) as HTMLButtonElement | undefined
}

/** The system key of 2030, with or without the account that answers it. */
function advancesKey(assigned: boolean): SystemKey {
  return {
    key: 'ERHALTENE_ANZAHLUNGEN',
    question: 'Auf welchem Konto stehen erhaltene Anzahlungen?',
    hint: '',
    allowedTypes: ['LIABILITY'],
    ...(assigned
      ? {
          account: {
            id: 9,
            accountNumber: '2030',
            name: 'Erhaltene Anzahlungen',
            accountType: 'LIABILITY',
            orPosition: 'KFK_UEBRIGE',
            active: true,
            directPostingAllowed: false,
            systemKey: 'ERHALTENE_ANZAHLUNGEN',
          },
        }
      : {}),
  }
}

/** Opens the refund dialog of the first credit. */
async function openRefund() {
  await act(async () => {
    button('Eingänge')?.click()
  })
  await settle()
  await act(async () => {
    button('Zurückzahlen')?.click()
  })
  await settle()
}

describe('CustomerCreditPage', () => {
  it('customerCreditPageShowsTheBalanceTest', async () => {
    await render()

    expect(text()).toContain('Meier AG')
    expect(text()).toContain('1’250.00')
    expect(asked.some((url) => url.includes('/customer-credits/balances'))).toBe(true)
  })

  /**
   * One total per currency, never one across them.
   *
   * <p>CHF and EUR do not add up, and a single number over both would be a figure nobody can
   * act on (backend ADR-0104).
   */
  it('customerCreditPageTotalsPerCurrencyTest', async () => {
    balances = [
      balance({ balance: 1000 }),
      balance({ partnerId: 43, partnerName: 'Huber GmbH', currency: 'EUR', balance: 400 }),
    ]

    await render()

    expect(text()).toContain('Total CHF')
    expect(text()).toContain('Total EUR')
    expect(text()).not.toContain('Total 1’400.00')
  })

  /** The screen says out loud that a credit does not expire on its own. */
  it('customerCreditPageSaysNothingExpiresByItselfTest', async () => {
    await render()

    expect(text()).toContain('verfällt nicht von selbst')
    expect(text()).toContain('OR Art. 142')
  })

  it('customerCreditPageHidesTheButtonsWithoutTheRightsTest', async () => {
    await render(READER)

    expect(button('Vorauszahlung erfassen')).toBeUndefined()
    expect(text()).toContain('fehlt das Recht')
  })

  /**
   * Recording is not refunding.
   *
   * <p>Assigning money is daily work, disposing of somebody else's money without a service in
   * return is not — so the two buttons hang on two rights.
   */
  it('customerCreditPageOffersRefundOnlyWithTheRefundRightTest', async () => {
    await render(RECORDER)
    await act(async () => {
      button('Eingänge')?.click()
    })
    await settle()

    expect(button('Verrechnen')).toBeDefined()
    expect(button('Zurückzahlen')).toBeUndefined()
    expect(button('Auflösen')).toBeUndefined()
  })

  it('customerCreditPageShowsTheAgeOnTheReceiptsTest', async () => {
    await render()
    await act(async () => {
      button('Eingänge')?.click()
    })
    await settle()

    expect(text()).toContain('102 Tage')
    expect(text()).toContain('91–365 Tage')
    expect(text()).toContain('Vorauszahlung')
  })

  /** A credit with nothing left offers no action; there is nothing to do with it. */
  it('customerCreditPageOffersNothingOnAUsedUpCreditTest', async () => {
    credits = [credit({ applied: 1250, remaining: 0 })]

    await render()
    await act(async () => {
      button('Eingänge')?.click()
    })
    await settle()

    expect(button('Verrechnen')).toBeUndefined()
    expect(button('Zurückzahlen')).toBeUndefined()
  })

  it('customerCreditPageOpensTheAdvanceDialogTest', async () => {
    await render()

    await act(async () => {
      button('Vorauszahlung erfassen')?.click()
    })
    await settle()

    // The dialog names the rule that makes a prepayment different from an ordinary receipt.
    expect(text()).toContain('MWSTG Art. 40 Abs. 1 Bst. c')
  })

  /**
   * <b>A refund that books asks for the account the money left from</b> (backend ADR-0194):
   * books kept here, a day in them, francs, and 2030 with an account. Until one is chosen, the
   * dialog says why it holds back.
   */
  it('customerCreditPageAsksTheMoneyAccountOfARefundTest', async () => {
    await render(BOOKKEEPER)

    await openRefund()

    expect(text()).toContain(REFUND_WITHOUT_ACCOUNT)
    expect(dialogButton('Zurückzahlen')?.disabled).toBe(true)
    expect(asked.some((url) => url.includes('/accounts/system-keys'))).toBe(true)
  })

  /**
   * Without an account on 2030 — the chart `OR_MINIMAL` has none — the refund books nothing
   * and keeps no account for later, so the dialog asks for none either.
   */
  it('customerCreditPageAsksNoMoneyAccountWithoutTheAdvancesAccountTest', async () => {
    systemKeys = [advancesKey(false)]
    await render(BOOKKEEPER)

    await openRefund()

    expect(text()).not.toContain(REFUND_WITHOUT_ACCOUNT)
    expect(dialogButton('Zurückzahlen')?.disabled).toBe(false)
  })

  /** Where the books do not run here, a refund has no money account at all, and asks nothing. */
  it('customerCreditPageRefundsWithoutTheBooksTest', async () => {
    await render(FULL)

    await openRefund()

    expect(text()).not.toContain('Geldkonto')
    expect(dialogButton('Zurückzahlen')?.disabled).toBe(false)
    expect(asked.some((url) => url.includes('/accounting/'))).toBe(false)
  })

  it('customerCreditPageShowsAnEmptyBalanceTest', async () => {
    balances = []
    credits = []

    await render()

    expect(text()).toContain('Kein Guthaben')
  })

  // --- the hint on a Vorauszahlung of a taxed tenant (#165, frontend ADR-0107) -----------

  /** Opens the dialog that sets the first credit against an invoice. */
  async function openApply() {
    await act(async () => {
      button('Eingänge')?.click()
    })
    await settle()
    await act(async () => {
      button('Verrechnen')?.click()
    })
    await settle()
  }

  /** A session that may read the tenant, and so knows whether it reports VAT. */
  const TENANT_READER = session([
    'INVOICE_READ',
    'CUSTOMER_CREDIT_RECORD',
    'CUSTOMER_CREDIT_REFUND',
    'TENANT_READ',
  ])

  it('customerCreditPageNamesTheAkontorechnungToATaxedTenantTest', async () => {
    await render(TENANT_READER)
    await openApply()

    expect(asked).toContain(`/api/tenants/${TENANT}`)
    expect(text()).toContain('Dieser Mandant rechnet die Mehrwertsteuer ab.')
    expect(text()).toContain('netto je Satz')
  })

  /** Without `TENANT_READ` the tenant is not read, and the hint says when it applies. */
  it('customerCreditPageNamesTheAkontorechnungWithoutTheTenantRightTest', async () => {
    await render(FULL)
    await openApply()

    expect(asked).not.toContain(`/api/tenants/${TENANT}`)
    expect(text()).toContain('Rechnet der Mandant die Mehrwertsteuer ab')
  })

  it('customerCreditPageGivesNoHintToAnUntaxedTenantTest', async () => {
    tenantState = { id: TENANT, code: 'WX', name: 'Webux', vat: { vatLiable: false } }

    await render(TENANT_READER)
    await openApply()

    expect(text()).not.toContain('der reguläre Weg')
  })

  /** An overpayment is no prepayment: it never had a rate to fix. */
  it('customerCreditPageGivesNoHintOnAnOverpaymentTest', async () => {
    credits = [credit({ kind: 'OVERPAYMENT' })]

    await render(TENANT_READER)
    await openApply()

    expect(asked).not.toContain(`/api/tenants/${TENANT}`)
    expect(text()).not.toContain('der reguläre Weg')
  })

  // --- the limitation and its notices (#166, frontend ADR-0109) ---------------------------

  /** Switches to the receipts. */
  async function openCredits() {
    await act(async () => {
      button('Eingänge')?.click()
    })
    await settle()
  }

  /** Opens the release dialog of the first credit. */
  async function openRelease() {
    await openCredits()
    await act(async () => {
      button('Auflösen')?.click()
    })
    await settle()
  }

  /** Clicks a button and lets the page answer. */
  async function press(target: HTMLButtonElement | undefined) {
    expect(target).toBeDefined()
    await act(async () => {
      target?.click()
    })
    await settle()
  }

  /** The input of the open dialog whose label names this text. */
  function dialogInput(label: string): HTMLInputElement | HTMLTextAreaElement {
    const labelElement = [...document.querySelectorAll('[role="dialog"] label')].find((entry) =>
      entry.textContent?.includes(label),
    ) as HTMLLabelElement | undefined
    const input = labelElement ? document.getElementById(labelElement.htmlFor) : null
    expect(input).not.toBeNull()
    return input as HTMLInputElement | HTMLTextAreaElement
  }

  /** Types into an input or a text area the way React notices. */
  function typeInto(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
    const prototype =
      element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    act(() => {
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value)
      element.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  /** «Verjährt frühestens am» stands beside the age, with what it was worked out from. */
  it('customerCreditPageShowsTheLimitationDateTest', async () => {
    credits = [
      credit({
        kind: 'PAYMENT',
        noticedOn: '2026-06-01',
        earliestLimitationDate: '2029-06-01',
      }),
    ]

    await render()
    await openCredits()

    expect(text()).toContain('Verjährt frühestens am')
    expect(text()).toContain('01.06.2029')
    expect(text()).toContain('informiert am 01.06.2026')
  })

  /** A prepayment without a due date has no day yet: its ten years have not begun. */
  it('customerCreditPageShowsNoLimitationWithoutADueDateTest', async () => {
    await render()
    await openCredits()

    expect(text()).toContain('nicht bestimmt')
    expect(text()).toContain('Fälligkeit nicht erfasst')
  })

  /** The due date belongs to a prepayment alone; a notice to every credit. */
  it('customerCreditPageOffersTheDueDateOnlyOnAPrepaymentTest', async () => {
    credits = [credit({ kind: 'OVERPAYMENT' })]

    await render()
    await openCredits()

    expect(button('Mitteilung erfassen')).toBeDefined()
    expect(button('Fälligkeit nennen')).toBeUndefined()
  })

  it('customerCreditPageOffersTheDueDateOnAPrepaymentTest', async () => {
    await render()
    await openCredits()

    expect(button('Mitteilung erfassen')).toBeDefined()
    expect(button('Fälligkeit nennen')).toBeDefined()
  })

  /** A notice adds a fact and disposes of nothing: it hangs on the right that records money. */
  it('customerCreditPageOffersNoNoticeWithoutTheRecordRightTest', async () => {
    await render(session(['INVOICE_READ', 'CUSTOMER_CREDIT_REFUND']))
    await openCredits()

    expect(button('Mitteilung erfassen')).toBeUndefined()
    expect(button('Fälligkeit nennen')).toBeUndefined()
  })

  /**
   * <b>A notice needs evidence</b>, and what was recorded before stands under the form, so
   * nobody records the same letter twice.
   */
  it('customerCreditPageRecordsANoticeTest', async () => {
    notices = [
      {
        id: 1,
        receiptId: 31,
        kind: 'REPAYMENT_DUE',
        effectiveOn: '2026-02-01',
        evidence: 'Vertrag Ziff. 4',
        recordedAt: '2026-02-01T08:00:00Z',
        recordedBy: 'muster',
      },
    ]
    await render()
    await openCredits()
    await press(button('Mitteilung erfassen'))

    expect(text()).toContain('Vertrag Ziff. 4')
    expect(text()).toContain('Nachweis fehlt')
    expect(dialogButton('Speichern')?.disabled).toBe(true)

    typeInto(dialogInput('Nachweis'), 'Brief vom 01.06.2026')
    await settle()
    await press(dialogButton('Speichern'))

    expect(written).toHaveLength(1)
    expect(written[0]!.method).toBe('POST')
    expect(written[0]!.url).toBe(`/api/tenants/${TENANT}/customer-credits/31/notices`)
    expect(written[0]!.body).toMatchObject({ kind: 'NOTICE', evidence: 'Brief vom 01.06.2026' })
  })

  it('customerCreditPageNamesTheDueDateTest', async () => {
    await render()
    await openCredits()
    await press(button('Fälligkeit nennen'))

    typeInto(dialogInput('Fällig am'), '2026-12-31')
    typeInto(dialogInput('Nachweis'), 'Rückforderung vom 30.11.2026')
    await settle()
    await press(dialogButton('Speichern'))

    expect(written[0]!.body).toEqual({
      kind: 'REPAYMENT_DUE',
      effectiveOn: '2026-12-31',
      evidence: 'Rückforderung vom 30.11.2026',
    })
  })

  /**
   * <b>Up to and including the day, a release needs a note</b>: on the last day of the period
   * the customer can still claim the money (backend ADR-0198).
   */
  it('customerCreditPageAsksANoteBeforeTheLimitationDayTest', async () => {
    credits = [
      credit({ kind: 'PAYMENT', amount: 1300, applied: 1250, remaining: 50,
        earliestLimitationDate: '2099-12-31' }),
    ]
    await render()
    await openRelease()

    expect(text()).toContain('Bis und mit 31.12.2099')
    expect(dialogButton('Auflösen')?.disabled).toBe(true)

    typeInto(dialogInput('Bemerkung'), 'Kunde verzichtet schriftlich')
    await settle()

    expect(dialogButton('Auflösen')?.disabled).toBe(false)
  })

  it('customerCreditPageReleasesAfterTheLimitationDayWithoutANoteTest', async () => {
    credits = [
      credit({ kind: 'PAYMENT', amount: 1300, applied: 1250, remaining: 50,
        earliestLimitationDate: '2020-01-01' }),
    ]
    await render()
    await openRelease()

    expect(text()).not.toContain('ist dieses Guthaben nicht verjährt')
    expect(text()).toContain('zu ihren Sätzen')
    expect(dialogButton('Auflösen')?.disabled).toBe(false)
  })

  /** A prepayment without a due date has no day, so its release always needs a note. */
  it('customerCreditPageAsksANoteOnAPrepaymentWithoutADueDateTest', async () => {
    await render()
    await openRelease()

    expect(text()).toContain('keine Fälligkeit')
    expect(text()).toContain('Ohne Steuer')
    expect(dialogButton('Auflösen')?.disabled).toBe(true)
  })

  /** A receipt that settled no invoice: no tax, and the open question under MWSTG Art. 69. */
  it('customerCreditPageNamesArticle69OnAReceiptWithoutInvoiceTest', async () => {
    credits = [
      credit({ kind: 'UNALLOCATED', applied: 0, remaining: 1250,
        earliestLimitationDate: '2020-01-01' }),
    ]
    await render()
    await openRelease()

    expect(text()).toContain(RELEASE_WITHOUT_INVOICE)
  })
})
