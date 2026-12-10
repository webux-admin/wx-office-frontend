// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { OpenItem, Page, PaymentReceipt } from '../lib/types'
import { RECEIPT_WITHOUT_ACCOUNT } from './payment/receiptForm'
import { PaymentReceiptListPage } from './PaymentReceiptListPage'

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
const RECORDER = session(['INVOICE_READ', 'INVOICE_PAYMENT_RECORD'])
/** Records where the books run here, without the right to read the chart: the account is typed. */
const CLERK = session(['INVOICE_READ', 'INVOICE_PAYMENT_RECORD'], ['ACCOUNTING'])
/** Records and may read the books: the account comes from the chart, and the rule is known. */
const BOOKKEEPER = session(
  ['INVOICE_READ', 'INVOICE_PAYMENT_RECORD', 'ACCOUNTING_READ'],
  ['ACCOUNTING'],
)
/** May book, and so name the money account of a receipt late. */
const POSTER = session(
  ['INVOICE_READ', 'INVOICE_PAYMENT_RECORD', 'ACCOUNTING_POST'],
  ['ACCOUNTING'],
)

function receipt(overrides: Partial<PaymentReceipt> = {}): PaymentReceipt {
  return {
    id: 31,
    kind: 'PAYMENT',
    partnerId: 1,
    partnerNumber: 'K-1',
    payerName: 'Druckerei Meier AG',
    amount: 1250,
    currency: 'CHF',
    valueDate: '2026-04-17',
    source: 'MANUAL',
    payerReference: '21 00000 00003 13947 14300 09',
    referenceType: 'QRR',
    assigned: 0,
    unassigned: 1250,
    state: 'OPEN',
    assignments: [],
    recordedAt: '2026-04-17T09:12:00Z',
    recordedBy: 'muster',
    ...overrides,
  }
}

function openItem(): OpenItem {
  return {
    documentId: 11,
    documentNumber: 'RE-2026-0142',
    documentDate: '2026-01-05',
    dueDate: '2026-02-04',
    partnerId: 1,
    partnerNumber: 'K-1',
    partnerName: 'Druckerei Meier AG',
    currency: 'CHF',
    totalGross: 400,
    settled: 0,
    open: 400,
    overdue: true,
    daysOverdue: 72,
  }
}

function page(content: PaymentReceipt[]): Page<PaymentReceipt> {
  return { content, page: 0, size: 50, totalElements: content.length, totalPages: 1, sort: '' }
}

let container: HTMLDivElement
let root: Root
/** Every address the mask asked for, in the order it asked. */
let asked: string[]
/** Every body it posted, so a test can prove what travelled together. */
let posted: unknown[]
/** What the list endpoint answers; every test sets what it is about. */
let receipts: Page<PaymentReceipt>
/** What the settings of the books answer. */
let books: Record<string, unknown>
/** A ProblemDetail the recording answers with 400 instead of the receipt, where a test sets one. */
let refusal: Record<string, unknown> | undefined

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
  posted = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    asked.push(url)
    if (init?.body !== undefined) posted.push(JSON.parse(String(init.body)))
    if (url.includes('/accounting/settings')) return json(books)
    if (url.includes('/open-items/lookup')) return json(openItem())
    if (url.includes('/payment-receipts?')) return json(receipts)
    if (/\/payment-receipts$/.test(url) && refusal !== undefined) {
      return Promise.resolve(
        new Response(JSON.stringify(refusal), {
          status: 400,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      )
    }
    if (/\/payment-receipts$/.test(url)) return json(receipt({ id: 77 }))
    if (url.includes('/assignments')) return json(receipt({ id: 77, state: 'PARTIAL' }))
    if (url.includes('/payment-receipts/')) return json(receipts.content[0] ?? receipt())
    return json([])
  })
}

beforeEach(() => {
  receipts = page([receipt()])
  books = { ledgerCurrency: 'CHF' }
  refusal = undefined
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

async function render(auth: AuthState = RECORDER) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/zahlungen']}>
        <AuthContext.Provider value={auth}>
          <QueryClientProvider client={client}>
            <PaymentReceiptListPage />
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

function field(label: string): HTMLInputElement | undefined {
  const found = [...document.querySelectorAll('label')].find(
    (entry) => entry.textContent === label,
  )
  const id = found?.getAttribute('for')
  // `getElementById` and not a `#id` selector: React 19 builds ids with guillemets, and
  // jsdom here has no `CSS.escape` to make them selectable.
  return id === null || id === undefined
    ? undefined
    : (document.getElementById(id) as HTMLInputElement | null) ?? undefined
}

/** Opens the first receipt of the list, as a click on its row does. */
async function openFirst() {
  await act(async () => {
    ;(container.querySelector('tbody tr') as HTMLElement).click()
  })
  await settle()
}

/** Opens the dialog for a new receipt. */
async function startRecording() {
  await act(async () => {
    button('Zahlungseingang erfassen')?.click()
  })
  await settle()
}

/** Types into a field the way React reads it back. */
function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('PaymentReceiptListPage', () => {
  it('paymentReceiptListPageListsWhatCameInTest', async () => {
    await render()

    expect(text()).toContain('Druckerei Meier AG')
    expect(text()).toContain('1’250.00')
    expect(text()).toContain('offen')
    expect(asked.some((url) => url.includes('/api/tenants/1/payment-receipts'))).toBe(true)
  })

  /**
   * The empty state says why the list may be short: it starts on the day the receipt was
   * introduced, and everything older stands at its Rechnung (backend ADR-0103).
   */
  it('paymentReceiptListPageSaysWhereTheListBeginsTest', async () => {
    receipts = page([])

    await render()

    expect(text()).toContain('Nichts erfasst')
    expect(text()).toContain('Tag der Einführung')
  })

  /** A fully spread receipt shows no zero: the reader is looking for what still needs work. */
  it('paymentReceiptListPageHidesAZeroRestTest', async () => {
    receipts = page([receipt({ assigned: 1250, unassigned: 0, state: 'ASSIGNED' })])

    await render()

    const cells = [...container.querySelectorAll('tbody td')].map((cell) => cell.textContent)

    expect(cells).toContain('–')
    expect(cells).not.toContain('0.00')
    expect(text()).toContain('zugewiesen')
  })

  it('paymentReceiptListPageHidesTheButtonWithoutTheRightTest', async () => {
    await render(READER)

    expect(button('Zahlungseingang erfassen')).toBeUndefined()
    expect(text()).toContain('fehlt das Recht')
  })

  /** The filter travels as a query, and a state that was not chosen must not travel at all. */
  it('paymentReceiptListPageFiltersByStateTest', async () => {
    await render()
    const select = document.querySelector('select') as HTMLSelectElement

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        'value',
      )?.set
      setter?.call(select, 'PARTIAL')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()

    expect(asked.some((url) => url.includes('state=PARTIAL'))).toBe(true)
    expect(asked[0]).not.toContain('state=')
  })

  /**
   * The way through the dialog: type a reference, the Rechnung appears, save.
   *
   * <p>Two calls in one go — the receipt, then every assignment together. Three settlement
   * lines of which two were written is a state nobody can read back.
   */
  it('paymentReceiptListPageRecordsAndAssignsInOneGoTest', async () => {
    await render()

    await act(async () => {
      button('Zahlungseingang erfassen')?.click()
    })
    await settle()

    const amount = field('Betrag')
    expect(amount).toBeDefined()
    await act(async () => {
      type(amount!, '1250.00')
    })

    const lookup = field('Rechnung suchen')
    await act(async () => {
      type(lookup!, 'RE-2026-0142')
    })
    await act(async () => {
      button('Zuweisen')?.click()
    })
    await settle()

    expect(text()).toContain('RE-2026-0142')
    expect(text()).toContain('Noch nicht zugewiesen')

    await act(async () => {
      button('Speichern')?.click()
    })
    await settle()

    expect(posted).toHaveLength(2)
    expect((posted[0] as { amount: number }).amount).toBe(1250)
    expect((posted[1] as { assignments: unknown[] }).assignments).toEqual([
      { documentId: 11, amount: 400 },
    ])
  })

  /**
   * <b>A receipt missing on 2030 says so in its row</b>, and under the table why it is held up
   * and who can heal it (backend ADR-0194).
   */
  it('paymentReceiptListPageMarksAReceiptMissingOnTheAdvancesTest', async () => {
    receipts = page([receipt({ posting: 'UNPOSTED' })])

    await render()

    expect(text()).toContain('fehlt auf 2030')
    expect(text()).toContain('Er lässt sich erst zuweisen, wenn er gebucht ist')
    expect(text()).toContain('wer das Recht «Verbuchen» hat')
  })

  /** A booked receipt and one outside the books carry no mark: neither needs work. */
  it('paymentReceiptListPageMarksNothingElseTest', async () => {
    receipts = page([
      receipt({ posting: 'POSTED' }),
      receipt({ id: 32, posting: 'NOT_KEPT' }),
      receipt({ id: 33 }),
    ])

    await render()

    expect(text()).not.toContain('fehlt auf 2030')
    expect(text()).not.toContain('erst zuweisen')
  })

  /**
   * <b>«Geldkonto nachtragen»</b>: whoever may book names the account in the receipt, and the
   * server books it — `POST …/posting` with the account and nothing else.
   */
  it('paymentReceiptListPageNamesTheMoneyAccountLateTest', async () => {
    receipts = page([receipt({ posting: 'UNPOSTED' })])
    await render(POSTER)

    await openFirst()
    expect(button('Geldkonto nachtragen')?.disabled).toBe(true)

    await act(async () => {
      type(field('Geldkonto')!, '1020')
    })
    await act(async () => {
      button('Geldkonto nachtragen')?.click()
    })
    await settle()

    expect(asked.some((url) => url.endsWith('/payment-receipts/31/posting'))).toBe(true)
    expect(posted[posted.length - 1]).toEqual({ ledgerAccount: '1020' })
  })

  /**
   * A receipt that named its account when it was recorded books from that one: the field stands
   * filled and fixed, and the button sends it as it is.
   */
  it('paymentReceiptListPageBooksTheStoredMoneyAccountTest', async () => {
    receipts = page([receipt({ posting: 'UNPOSTED', ledgerAccount: '1020' })])
    await render(POSTER)

    await openFirst()
    expect(field('Geldkonto')?.value).toBe('1020')
    expect(field('Geldkonto')?.disabled).toBe(true)

    await act(async () => {
      button('Geldkonto nachtragen')?.click()
    })
    await settle()

    expect(posted[posted.length - 1]).toEqual({ ledgerAccount: '1020' })
  })

  /** Without the right to book, the receipt says who can heal it and offers no button. */
  it('paymentReceiptListPageOffersNoLateBookingWithoutTheRightTest', async () => {
    receipts = page([receipt({ posting: 'UNPOSTED' })])
    await render(session(['INVOICE_READ', 'INVOICE_PAYMENT_RECORD'], ['ACCOUNTING']))

    await openFirst()

    expect(button('Geldkonto nachtragen')).toBeUndefined()
    expect(text()).toContain('Das Geldkonto trägt nach, wer das Recht «Verbuchen» hat.')
  })

  /** A booked receipt shows its account and its booking, and offers nothing to add. */
  it('paymentReceiptListPageShowsABookedReceiptTest', async () => {
    receipts = page([receipt({ posting: 'POSTED', ledgerAccount: '1020' })])
    await render(POSTER)

    await openFirst()

    expect(text()).toContain('1020')
    expect(text()).toContain('gebucht')
    expect(button('Geldkonto nachtragen')).toBeUndefined()
  })

  /**
   * <b>Whoever records without seeing the chart types the account</b> (backend ADR-0194): the
   * settings are not asked, and the typed number travels with the receipt.
   */
  it('paymentReceiptListPageRecordsATypedMoneyAccountTest', async () => {
    await render(CLERK)
    await startRecording()

    await act(async () => {
      type(field('Betrag')!, '1250.00')
    })
    await act(async () => {
      type(field('Geldkonto')!, '1020')
    })
    await act(async () => {
      button('Speichern')?.click()
    })
    await settle()

    expect((posted[0] as { ledgerAccount?: string }).ledgerAccount).toBe('1020')
    expect(asked.some((url) => url.includes('/accounting/settings'))).toBe(false)
  })

  /**
   * The server's refusal at `ledgerAccount` stands under the field, and only there: a notice
   * above the form would say the same thing a second time.
   */
  it('paymentReceiptListPageShowsTheRefusedAccountAtTheFieldTest', async () => {
    const sentence = 'Auf welches Konto ist das Geld gelangt?'
    refusal = {
      status: 400,
      detail: sentence,
      errors: [{ field: 'ledgerAccount', message: sentence }],
    }
    await render(CLERK)
    await startRecording()

    await act(async () => {
      type(field('Betrag')!, '1250.00')
    })
    await act(async () => {
      button('Speichern')?.click()
    })
    await settle()

    expect(text().split(sentence).length - 1).toBe(1)
  })

  /**
   * <b>Where the books are known, the mask says it before the server</b>: from the changeover
   * day on, in francs, saving stays locked until the money account is chosen.
   */
  it('paymentReceiptListPageRequiresTheMoneyAccountWhereTheReceiptBooksTest', async () => {
    books = { ledgerCurrency: 'CHF', postingStartsOn: '2020-01-01' }
    await render(BOOKKEEPER)
    await startRecording()

    await act(async () => {
      type(field('Betrag')!, '1250.00')
    })
    await settle()

    expect(text()).toContain(RECEIPT_WITHOUT_ACCOUNT)
    expect(button('Speichern')?.disabled).toBe(true)
  })

  /** Before the books keep a day, the same receipt saves without an account. */
  it('paymentReceiptListPageRequiresNoMoneyAccountBeforeTheBooksTest', async () => {
    await render(BOOKKEEPER)
    await startRecording()

    await act(async () => {
      type(field('Betrag')!, '1250.00')
    })
    await settle()

    expect(text()).not.toContain(RECEIPT_WITHOUT_ACCOUNT)
    expect(button('Speichern')?.disabled).toBe(false)
  })

  /** Saving is locked while more was handed out than came in, and the mask says so itself. */
  it('paymentReceiptListPageLocksSavingBeyondTheReceiptTest', async () => {
    await render()

    await act(async () => {
      button('Zahlungseingang erfassen')?.click()
    })
    await settle()

    await act(async () => {
      type(field('Betrag')!, '100.00')
    })
    await act(async () => {
      type(field('Rechnung suchen')!, 'RE-2026-0142')
    })
    await act(async () => {
      button('Zuweisen')?.click()
    })
    await settle()

    // The lookup pre-fills min(Rest, offen) = 100.00, so the line has to be raised by hand
    // for the rule to bite.
    const rows = [...document.querySelectorAll('input')].filter(
      (input) => input.getAttribute('inputmode') === 'decimal',
    )
    await act(async () => {
      type(rows[rows.length - 1]!, '400.00')
    })
    await settle()

    expect(text()).toContain('zu viel')
    expect(button('Speichern')?.disabled).toBe(true)
  })
})
