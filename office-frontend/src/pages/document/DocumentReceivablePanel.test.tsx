// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { ACCOUNTING_RIGHTS } from '../../lib/accounting'
import { customerCreditsKey } from '../../lib/customerCredit'
import { paymentReceiptsKey } from '../../lib/paymentReceipt'
import { salesDocumentFor } from '../../lib/salesDocument'
import type { OpenItem, Payment } from '../../lib/types'
import type { OverpaymentAdvice } from '../../lib/receivable'
import { DocumentReceivablePanel } from './DocumentReceivablePanel'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1
const DOCUMENT = 11


function openItem(over: Partial<OpenItem> = {}): OpenItem {
  return {
    documentId: DOCUMENT,
    documentNumber: 'RE-2026-0011',
    documentDate: '2026-01-05',
    dueDate: '2026-02-04',
    partnerId: 1,
    partnerNumber: 'K-1',
    partnerName: 'Meier AG',
    currency: 'CHF',
    totalGross: 1297.2,
    settled: 0,
    open: 1297.2,
    overdue: false,
    daysOverdue: 0,
    ...over,
  }
}

function advice(over: Partial<OverpaymentAdvice> = {}): OverpaymentAdvice {
  return {
    zone: 'KEEP_PROPOSED',
    difference: 0.4,
    currency: 'CHF',
    openAmount: 1297.2,
    keepAllowed: true,
    noteRequired: false,
    keepLimit: 1,
    keepMaximum: 5,
    ...over,
  }
}

let container: HTMLDivElement
let root: Root
let item: OpenItem
let payments: Payment[]
let given: OverpaymentAdvice
/** What the dialog sent with «Erfassen». */
let posted: unknown[]
let client: QueryClient
/** What the next POST is refused with, null while it succeeds. */
let refusal: Record<string, unknown> | null

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

function problem(body: Record<string, unknown>) {
  return Promise.resolve(
    new Response(JSON.stringify({ status: 400, ...body }), {
      status: 400,
      headers: { 'Content-Type': 'application/problem+json' },
    }),
  )
}

function stubFetch() {
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      posted.push(JSON.parse(String(options.body)))
      if (refusal !== null) return problem(refusal)
      return json(payments[0] ?? {})
    }
    if (url.includes('/overpayment-advice')) return json(given)
    if (url.includes('/open-item')) return json(item)
    if (url.includes('/payments')) return json(payments)
    return json([])
  })
}

beforeEach(() => {
  item = openItem()
  payments = []
  given = advice()
  posted = []
  refusal = null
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

/**
 * Lets the queries and the debounce settle.
 *
 * <p>One wait past the 200 ms debounce, then a few empty ticks for the answer to land — not
 * eight quarter-second rounds, which would put every test past the default timeout.
 */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250))
  })
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

/**
 * The panel takes the two rights as props rather than reading them itself, so the tests do
 * the same instead of building a session around them.
 */
/**
 * A session, with the modules and rights a case needs.
 *
 * <p>Nobody signed in by default: the Geldkonto field then stays away, which is what every case
 * written before it existed expects to see.
 */
function auth(modules: string[] = [], permissions: string[] = []): AuthState {
  return {
    user:
      modules.length === 0
        ? null
        : {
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

/** A session that keeps books here and may read the chart of accounts. */
const ACCOUNTING = auth(['ACCOUNTING'], [ACCOUNTING_RIGHTS.read])

async function render(
  mayRecord = true,
  mayWriteOff = true,
  session: AuthState = auth(),
  takesVouchers = true,
) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const kind = salesDocumentFor('INVOICE')!
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AuthContext.Provider value={session}>
        <QueryClientProvider client={client}>
          <DocumentReceivablePanel
            kind={kind}
            tenantId={TENANT}
            documentId={DOCUMENT}
            currency="CHF"
            takesVouchers={takesVouchers}
            mayRecord={mayRecord}
            mayWriteOff={mayWriteOff}
          />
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

/** One settlement line on the invoice, in francs and without a conversion. */
function creditLine(over: Partial<Payment>): Payment {
  return {
    id: 1,
    documentId: DOCUMENT,
    kind: 'PAYMENT',
    amount: 100,
    currency: 'CHF',
    valueDate: '2026-08-25',
    originalAmount: over.amount ?? 100,
    originalCurrency: 'CHF',
    exchangeRate: 1,
    exchangeRateUnit: 1,
    source: 'MANUAL',
    recordedAt: '2026-08-25T09:00:00Z',
    recordedBy: 'muster',
    ...over,
  }
}

function button(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('button')].find(
    (entry) => entry.textContent === label,
  ) as HTMLButtonElement | undefined
}

/** A button of the open dialog, for a label the panel behind it carries as well. */
function inDialog(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('[role="dialog"] button')].find(
    (entry) => entry.textContent === label,
  ) as HTMLButtonElement | undefined
}

function field(label: string): HTMLInputElement | undefined {
  const found = [...document.querySelectorAll('label')].find(
    (entry) => entry.textContent === label,
  )
  const id = found?.getAttribute('for')
  return id === null || id === undefined
    ? undefined
    : (document.getElementById(id) as HTMLInputElement | null) ?? undefined
}

/** Chooses an entry of a select the way a person does, so React sees the change. */
function choose(label: string, value: string) {
  const select = field(label) as unknown as HTMLSelectElement
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set
  setter?.call(select, value)
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

/** The values a select offers, in its order. */
function choices(label: string): string[] {
  const select = field(label) as unknown as HTMLSelectElement
  return [...select.options].map((option) => option.value)
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('DocumentReceivablePanel', () => {
  /**
   * The line names the difference and says what will happen.
   *
   * <p>Before this it was one static sentence that never showed a figure (backend ADR-0105).
   */
  it('documentReceivablePanelNamesTheOverpaymentTest', async () => {
    await render()

    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()

    await act(async () => {
      type(field('Betrag')!, '1297.60')
    })
    await settle()

    expect(text()).toContain('0.40 CHF zu viel')
    expect(text()).toContain('einbehalten')
  })

  /**
   * The mask warns and does <b>not</b> block.
   *
   * <p>A customer who transfers twenty rappen too much must not become an error dialog
   * (ADR-0091), and a mistyped hundred thousand is still recorded — it just gets no offer to
   * keep it.
   */
  it('documentReceivablePanelDoesNotBlockAnOverpaymentTest', async () => {
    given = advice({ zone: 'CREDIT_ONLY', difference: 98702.8, keepAllowed: false })

    await render()
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()
    await act(async () => {
      type(field('Betrag')!, '100000.00')
    })
    await settle()

    expect(text()).toContain('lässt sich nichts einbehalten')
    expect(button('Erfassen')?.disabled).toBe(false)
  })

  it('documentReceivablePanelCallsARoundingARoundingTest', async () => {
    given = advice({ zone: 'ROUNDING', difference: 0.05 })

    await render()
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()
    await act(async () => {
      type(field('Betrag')!, '1297.25')
    })
    await settle()

    expect(text()).toContain('Das ist eine Rundung')
  })

  /**
   * Three ways out, and «stehen lassen» needs no click.
   *
   * <p>Until somebody keeps it, the surplus belongs to the customer (OR Art. 62).
   */
  it('documentReceivablePanelOffersThreeExitsOnASurplusTest', async () => {
    item = openItem({ open: -0.4, settled: 1297.6 })

    await render()

    expect(text()).toContain('0.40 CHF zu viel bezahlt')
    expect(text()).toContain('gehört dem Kunden und bleibt auf der Rechnung stehen')
    expect(button('Einbehalten')).toBeDefined()
    expect(button('Als Guthaben führen')?.disabled).toBe(false)
    expect(text()).toContain('kein steuerfreies Trinkgeld')
  })

  /**
   * The surplus on the invoice is no customer credit until it is carried on as one, so the mask
   * sends the whole of it and then shows the way there (backend ADR-0206).
   */
  it('documentReceivablePanelCarriesTheSurplusOnTest', async () => {
    item = openItem({ open: -50, settled: 1347.2 })
    await render()

    await act(async () => {
      button('Als Guthaben führen')?.click()
    })
    expect(text()).toContain('50.00 CHF werden zum Guthaben des Kunden.')
    expect(field('Geldkonto')).toBeUndefined()

    item = openItem({ open: 0, settled: 1297.2 })
    await act(async () => {
      inDialog('Als Guthaben führen')?.click()
    })
    await settle()

    expect(posted).toEqual([{ amount: 50 }])
    expect(text()).toContain('50.00 CHF stehen jetzt als Guthaben des Kunden.')
    expect(text()).not.toContain('zu viel bezahlt')
    expect(
      [...document.querySelectorAll('a')].find(
        (link) => link.textContent === 'Zum Guthaben',
      )?.getAttribute('href'),
    ).toBe('/guthaben')
    // The button that opened the dialog is gone with the surplus.
    expect(document.activeElement?.textContent).toBe('Zum Guthaben')
  })

  /** Both lists were read before and are wrong now: the credit is new, and so is its receipt. */
  it('documentReceivablePanelRereadsTheCreditsAndReceiptsTest', async () => {
    item = openItem({ open: -50, settled: 1347.2 })
    await render()
    client.setQueryData(customerCreditsKey(TENANT), [])
    client.setQueryData(paymentReceiptsKey(TENANT), [])

    await act(async () => {
      button('Als Guthaben führen')?.click()
    })
    await act(async () => {
      inDialog('Als Guthaben führen')?.click()
    })
    await settle()

    expect(client.getQueryState(customerCreditsKey(TENANT))?.isInvalidated).toBe(true)
    expect(client.getQueryState(paymentReceiptsKey(TENANT))?.isInvalidated).toBe(true)
  })

  /** A Gutschrift first, then the rest paid twice: nothing has to be paid back before. */
  it('documentReceivablePanelCarriesOnAfterAnEarlierGutschriftTest', async () => {
    item = openItem({ totalGross: 1000, settled: 1900, open: -900 })
    payments = [
      creditLine({ id: 1, kind: 'CREDIT', amount: 100, creditNoteId: 21 }),
      creditLine({ id: 2, amount: 900 }),
      creditLine({ id: 3, amount: 900 }),
    ]

    await render()

    expect(button('Als Guthaben führen')?.disabled).toBe(false)
    expect(text()).not.toContain('sobald das Guthaben aus der Gutschrift zurückbezahlt ist')
  })

  /** The payment was never booked: the server asks for the account, and the dialog then does. */
  it('documentReceivablePanelAsksForTheMoneyAccountOfTheSurplusTest', async () => {
    item = openItem({ open: -50, settled: 1347.2 })
    refusal = {
      detail: 'Der Zahlungseingang braucht ein Geldkonto.',
      errors: [{ field: 'ledgerAccount', message: 'Der Zahlungseingang braucht ein Geldkonto.' }],
    }
    await render()
    await act(async () => {
      button('Als Guthaben führen')?.click()
    })
    await act(async () => {
      inDialog('Als Guthaben führen')?.click()
    })
    await settle()

    expect(text()).toContain('Der Zahlungseingang braucht ein Geldkonto.')
    expect(inDialog('Als Guthaben führen')?.disabled).toBe(true)

    refusal = null
    await act(async () => {
      type(field('Geldkonto')!, '1020')
    })
    await act(async () => {
      inDialog('Als Guthaben führen')?.click()
    })
    await settle()

    expect(posted).toEqual([{ amount: 50 }, { amount: 50, ledgerAccount: '1020' }])
    expect(text()).toContain('stehen jetzt als Guthaben des Kunden')
  })

  /** A refusal about no field stays in the dialog, and the surplus stays where it is. */
  it('documentReceivablePanelShowsWhyTheSurplusCannotMoveTest', async () => {
    item = openItem({ open: -50, settled: 1347.2 })
    refusal = { detail: 'Die Periode ist bis 31.12.2026 abgeschlossen.' }
    await render()
    await act(async () => {
      button('Als Guthaben führen')?.click()
    })
    await act(async () => {
      inDialog('Als Guthaben führen')?.click()
    })
    await settle()

    expect(text()).toContain('Die Periode ist bis 31.12.2026 abgeschlossen.')
    expect(field('Geldkonto')).toBeUndefined()
    expect(text()).toContain('50.00 CHF zu viel bezahlt')
  })

  it('documentReceivablePanelHidesTheCreditWithoutTheRightTest', async () => {
    item = openItem({ open: -50, settled: 1347.2 })

    await render(false, true)

    expect(button('Als Guthaben führen')).toBeUndefined()
    expect(button('Einbehalten')).toBeDefined()
  })

  it('documentReceivablePanelHidesTheKeepWithoutTheRightTest', async () => {
    item = openItem({ open: -0.4, settled: 1297.6 })

    await render(true, false)

    expect(text()).toContain('0.40 CHF zu viel bezahlt')
    expect(button('Einbehalten')).toBeUndefined()
  })

  /**
   * <b>A surplus out of a Gutschrift is paid back, not kept.</b> Paid in full, then 125.00
   * credited: no «Einbehalten», no «Zurückzahlen» over the customer credit, but a negative
   * payment over the surplus (backend ADR-0155, ADR-0156).
   */
  it('documentReceivablePanelOffersTheRefundOfAGutschriftTest', async () => {
    item = openItem({ totalGross: 1250, settled: 1375, open: -125 })
    payments = [
      creditLine({ id: 1, kind: 'PAYMENT', amount: 1250 }),
      creditLine({ id: 2, kind: 'CREDIT', amount: 125, creditNoteId: 21 }),
    ]

    await render()

    expect(text()).toContain('125.00 CHF Guthaben aus Gutschrift')
    expect(text()).not.toContain('zu viel bezahlt')
    expect(button('Einbehalten')).toBeUndefined()
    expect(button('Als Guthaben führen')).toBeUndefined()

    const refunds = [...document.querySelectorAll('button')]
      .filter((entry) => entry.textContent === 'Zahlung erfassen')
    await act(async () => {
      refunds[refunds.length - 1].click()
    })
    await settle()

    expect(field('Betrag')?.value).toBe('-125.00')
  })

  /**
   * <b>Paid 1’010.00 on 1’000.00, then 100.00 credited.</b> 100.00 are the Gutschrift and go
   * back; the 10.00 paid too much stay an ordinary overpayment with the ways of ADR-0105.
   */
  it('documentReceivablePanelSplitsAMixedSurplusTest', async () => {
    item = openItem({ totalGross: 1000, settled: 1110, open: -110 })
    payments = [
      creditLine({ id: 1, kind: 'PAYMENT', amount: 1010 }),
      creditLine({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 21 }),
    ]

    await render()

    expect(text()).toContain('100.00 CHF Guthaben aus Gutschrift')
    expect(text()).toContain('10.00 CHF zu viel bezahlt')
    expect(button('Einbehalten')).toBeDefined()
    // The server moves no payment while the Gutschrift is not paid back (backend ADR-0206).
    expect(button('Als Guthaben führen')?.disabled).toBe(true)
    expect(text()).toContain('sobald das Guthaben aus der Gutschrift zurückbezahlt ist')

    const refunds = [...document.querySelectorAll('button')]
      .filter((entry) => entry.textContent === 'Zahlung erfassen')
    await act(async () => {
      refunds[refunds.length - 1].click()
    })
    await settle()

    expect(field('Betrag')?.value).toBe('-100.00')
  })

  /** Keeping is offered for the 10.00 paid too much, not for what the Gutschrift gave back. */
  it('documentReceivablePanelKeepsOnlyWhatWasPaidTooMuchTest', async () => {
    item = openItem({ totalGross: 1000, settled: 1110, open: -110 })
    payments = [
      creditLine({ id: 1, kind: 'PAYMENT', amount: 1010 }),
      creditLine({ id: 2, kind: 'CREDIT', amount: 100, creditNoteId: 21 }),
    ]

    await render()
    await act(async () => {
      button('Einbehalten')?.click()
    })
    await settle()

    expect(field('Betrag in CHF')?.value).toBe('10.00')
  })

  /**
   * <b>A keep starts on the day the money came.</b> Its tax arises with the booking, so a keep
   * booked in another quarter than the payment is warned about, not refused (backend
   * ADR-0193).
   */
  it('documentReceivablePanelKeepsOnTheValueDateOfThePaymentTest', async () => {
    item = openItem({ totalGross: 1000, settled: 1000.4, open: -0.4 })
    payments = [creditLine({ id: 1, kind: 'PAYMENT', amount: 1000.4, valueDate: '2026-08-25' })]

    await render()
    await act(async () => {
      button('Einbehalten')?.click()
    })
    await settle()

    expect(field('Buchungsdatum')?.value).toBe('2026-08-25')
    expect(text()).not.toContain('MWST-Periode des Buchungsdatums')

    await act(async () => {
      type(field('Buchungsdatum')!, '2026-10-05')
    })

    expect(text()).toContain('gebucht wird im 4. Quartal 2026')
    // The panel has an «Ausbuchen» of its own; the one that saves is in the dialog.
    const save = [...document.querySelectorAll('[role="dialog"] button')]
      .find((entry) => entry.textContent === 'Ausbuchen') as HTMLButtonElement | undefined
    expect(save?.disabled).toBe(false)
  })

  it('documentReceivablePanelHidesTheRefundWithoutTheRightTest', async () => {
    item = openItem({ totalGross: 1250, settled: 1375, open: -125 })
    payments = [
      creditLine({ id: 1, kind: 'PAYMENT', amount: 1250 }),
      creditLine({ id: 2, kind: 'CREDIT', amount: 125, creditNoteId: 21 }),
    ]

    await render(false, false)

    expect(text()).toContain('Guthaben aus Gutschrift')
    expect(button('Zahlung erfassen')).toBeUndefined()
  })

  /** Nothing overpaid, nothing to decide: the notice stays away. */
  it('documentReceivablePanelShowsNoNoticeWithoutASurplusTest', async () => {
    await render()

    expect(text()).not.toContain('zu viel bezahlt')
  })
  // --- a payment in another currency (backend ADR-0106) ----------------------

  /**
   * The three rate fields stay out of sight until they are needed.
   *
   * <p>Paying in the currency of the invoice is the everyday case, and the dialog for it is
   * exactly what it was.
   */
  it('documentReceivablePanelHidesTheMoneyAccountWithoutTheModuleTest', async () => {
    await render()

    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()

    // No bookkeeping here, no field: the settlement is recorded and nothing is booked, the
    // way it was before the ledger existed.
    expect(text()).not.toContain('Geldkonto')
  })

  it('documentReceivablePanelAsksForTheMoneyAccountTest', async () => {
    await render(true, true, ACCOUNTING)

    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()

    // The field decides whether the settlement is booked at all, and it starts on «do not
    // book»: nothing is guessed from the IBAN printed on the invoice.
    expect(field('Geldkonto')?.value).toBe('')
    expect(field('Geldkonto')?.placeholder).toBe('– nicht buchen –')
  })

  it('documentReceivablePanelHidesTheRateFieldsByDefaultTest', async () => {
    await render()
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()

    expect(field('Kurs')).toBeUndefined()
    expect(field('Kursdatum')).toBeUndefined()
    expect(field('Währung')?.value).toBe('CHF')
  })

  /** Another currency: the fields appear, and the preview says what will be settled. */
  it('documentReceivablePanelShowsTheRateFieldsForAnotherCurrencyTest', async () => {
    await render()
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()

    await act(async () => {
      type(field('Währung')!, 'EUR')
    })
    await settle()

    expect(field('Kurs')).toBeDefined()
    expect(field('Kursdatum')).toBeDefined()
    expect(text()).toContain('MWSTV Art. 45')
  })

  /** Without a rate and a rate date the button stays shut: the server would refuse anyway. */
  it('documentReceivablePanelBlocksAConversionWithoutARateTest', async () => {
    await render()
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()
    await act(async () => {
      type(field('Betrag')!, '940.00')
    })
    await act(async () => {
      type(field('Währung')!, 'EUR')
    })
    await settle()

    expect(button('Erfassen')?.disabled).toBe(true)

    await act(async () => {
      type(field('Kurs')!, '1.060900')
    })
    await act(async () => {
      type(field('Kursdatum')!, '2026-04-17')
    })
    await settle()

    expect(button('Erfassen')?.disabled).toBe(false)
    // The preview is shown, not sent: the server works the settled amount out itself.
    expect(text()).toContain('997.25')
  })

  /** The history shows what arrived beside what the invoice settled. */
  it('documentReceivablePanelShowsTheEvidenceOnAConvertedLineTest', async () => {
    payments = [
      {
        id: 1,
        documentId: DOCUMENT,
        kind: 'PAYMENT',
        amount: 997.246,
        currency: 'EUR',
        valueDate: '2026-04-17',
        originalAmount: 940,
        originalCurrency: 'CHF',
        exchangeRate: 1.0609,
        exchangeRateUnit: 1,
        exchangeRateDate: '2026-04-17',
        source: 'MANUAL',
        recordedAt: '2026-04-17T09:12:00Z',
        recordedBy: 'muster',
      },
    ]

    await render()

    expect(text()).toContain('997.25 EUR')
    expect(text()).toContain('940.00 CHF')
  })

  /**
   * <b>A Wertgutschein is recorded with its number, never on a money account</b>: «Gutschein-Nr.»
   * takes the place of «Geldkonto» and of the currency, and what goes out names no account
   * (backend ADR-0190).
   */
  it('documentReceivablePanelRecordsAVoucherTest', async () => {
    await render(true, true, ACCOUNTING)
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()

    await act(async () => {
      choose('Art', 'VOUCHER')
    })
    await settle()

    expect(field('Gutschein-Nr.')).toBeDefined()
    expect(field('Geldkonto')).toBeUndefined()
    expect(field('Währung')).toBeUndefined()
    expect(text()).toContain('Höchstens der offene Betrag, 1’297.20 CHF.')
    expect(text()).toContain('Was übrig bleibt, bleibt auf dem Gutschein.')

    await act(async () => {
      type(field('Betrag')!, '50.00')
    })
    await act(async () => {
      type(field('Gutschein-Nr.')!, ' 2026-0042 ')
    })
    await settle()
    await act(async () => {
      button('Erfassen')?.click()
    })
    await settle()

    expect(posted).toHaveLength(1)
    expect(posted[0]).toMatchObject({
      kind: 'VOUCHER', amount: 50, currency: 'CHF', voucherNumber: '2026-0042',
    })
    expect(posted[0]).not.toHaveProperty('ledgerAccount')
  })

  /** Without its number, or with a minus, the voucher is not sent: the server would refuse it. */
  it('documentReceivablePanelBlocksAVoucherWithoutANumberTest', async () => {
    await render()
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()
    await act(async () => {
      choose('Art', 'VOUCHER')
    })
    await act(async () => {
      type(field('Betrag')!, '50.00')
    })
    await settle()

    expect(button('Erfassen')?.disabled).toBe(true)

    await act(async () => {
      type(field('Gutschein-Nr.')!, '2026-0042')
    })
    await act(async () => {
      type(field('Betrag')!, '-50.00')
    })
    await settle()

    expect(button('Erfassen')?.disabled).toBe(true)
  })

  /** On an invoice in another currency than the books the picker does not offer a voucher. */
  it('documentReceivablePanelOffersNoVoucherInAnotherCurrencyTest', async () => {
    await render(true, true, auth(), false)
    await act(async () => {
      button('Zahlung erfassen')?.click()
    })
    await settle()

    expect(choices('Art')).not.toContain('VOUCHER')
    expect(choices('Art')).toContain('PAYMENT')
  })

  /** The list names the voucher by its number, on the counter line too. */
  it('documentReceivablePanelNamesTheVoucherInTheListTest', async () => {
    payments = [
      creditLine({ id: 1, kind: 'VOUCHER', amount: 50, voucherNumber: '2026-0042',
        reversedByPaymentId: 2 }),
      creditLine({ id: 2, kind: 'VOUCHER', amount: -50, voucherNumber: '2026-0042',
        reversesPaymentId: 1 }),
    ]

    await render()

    expect(text()).toContain('Gutschein 2026-0042')
    expect(text()).toContain('Gutschein 2026-0042 (Storno)')
  })
})
