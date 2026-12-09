// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SalesDocument } from '../../lib/types'
import { DocumentVoucherPanel } from './DocumentVoucherPanel'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const BASE = '/api/tenants/1/invoices/42'

/** An invoice draft over 108.10, with only what the panel reads spelled out. */
function invoice(fields: Partial<SalesDocument> = {}): SalesDocument {
  return {
    id: 42,
    documentTypeId: 1,
    category: 'INVOICE',
    status: 'DRAFT',
    documentDate: '2026-12-09',
    partnerId: 3,
    currency: 'CHF',
    baseCurrency: 'CHF',
    totalNet: 100,
    totalVat: 8.1,
    totalGross: 108.1,
    subtotalsIncludeVat: false,
    pricesIncludeVat: false,
    lines: [],
    ...fields,
  } as SalesDocument
}

/** Paid with one voucher of 50.00: 58.10 are left, as the server worked it out. */
const PAID_IN_PART = invoice({
  vouchers: [{ voucherNumber: '2026-0042', amount: 50 }],
  amountDue: 58.1,
})

let container: HTMLDivElement
let root: Root
/** What the panel sent, in order. */
let sent: { url: string; method: string; body: unknown }[]
/** What the server answers a PUT with. */
let answer: () => Promise<Response>

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

beforeEach(() => {
  sent = []
  answer = () => json(PAID_IN_PART)
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
    const method = options?.method ?? 'GET'
    sent.push({
      url,
      method,
      body: options?.body === undefined ? undefined : JSON.parse(String(options.body)),
    })
    return answer()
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

async function render(document: SalesDocument, editable = true, onChanged = () => {}) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <DocumentVoucherPanel
          base={BASE}
          document={document}
          editable={editable}
          onChanged={onChanged}
        />
      </QueryClientProvider>,
    )
  })
}

/** Lets a mutation and its answer land. */
async function settle() {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

function text(): string {
  return container.textContent ?? ''
}

function button(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find(
    (entry) => entry.textContent === label,
  ) as HTMLButtonElement | undefined
}

function field(label: string): HTMLInputElement | undefined {
  const found = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent === label,
  )
  const id = found?.getAttribute('for')
  return id === null || id === undefined
    ? undefined
    : (document.getElementById(id) as HTMLInputElement | null) ?? undefined
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('DocumentVoucherPanel', () => {
  /**
   * The stored vouchers stand in their rows, and underneath what the paper prints: what each
   * paid and what is left to pay — the figure of the server, not a sum of the browser.
   */
  it('documentVoucherPanelTest', async () => {
    await render(PAID_IN_PART)

    expect(field('Gutschein-Nr. 1')?.value).toBe('2026-0042')
    expect(field('Betrag 1')?.value).toBe('50.00')
    expect(text()).toContain('Bezahlt mit Gutschein Nr. 2026-0042')
    expect(text()).toContain('-50.00 CHF')
    expect(text()).toContain('Zu zahlen58.10 CHF')
    expect(text()).toContain('Wertgutschein: hier einlösen.')
    expect(text()).toContain('Leistungsgutschein: als negative Position zum Satz der Leistung.')
    expect(text()).toContain('Rabattgutschein: als Rabatt.')
  })

  /** «Übernehmen» sends the whole list, numbers trimmed, and the page reloads the draft. */
  it('documentVoucherPanelSavesTheVouchersTest', async () => {
    const onChanged = vi.fn()
    await render(invoice(), true, onChanged)

    await act(async () => {
      button('Gutschein hinzufügen')?.click()
    })
    await act(async () => {
      type(field('Gutschein-Nr. 1')!, ' 2026-0042 ')
    })
    await act(async () => {
      type(field('Betrag 1')!, '50,00')
    })
    await act(async () => {
      button('Übernehmen')?.click()
    })
    await settle()

    expect(sent).toEqual([
      {
        url: `${BASE}/vouchers`,
        method: 'PUT',
        body: { vouchers: [{ voucherNumber: '2026-0042', amount: 50 }] },
      },
    ])
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  /** Removing the last row and taking it over sends an empty list: every voucher goes off. */
  it('documentVoucherPanelTakesTheVouchersOffTest', async () => {
    await render(PAID_IN_PART)

    await act(async () => {
      button('Entfernen')?.click()
    })
    await act(async () => {
      button('Übernehmen')?.click()
    })
    await settle()

    expect(sent.map((call) => call.body)).toEqual([{ vouchers: [] }])
  })

  /** A row without its number is named at once, and nothing goes out. */
  it('documentVoucherPanelWithoutANumberTest', async () => {
    await render(invoice())

    await act(async () => {
      button('Gutschein hinzufügen')?.click()
    })
    await act(async () => {
      type(field('Betrag 1')!, '50.00')
    })
    await act(async () => {
      button('Übernehmen')?.click()
    })
    await settle()

    expect(text()).toContain('Ein Gutschein braucht seine Nummer.')
    expect(sent).toEqual([])
  })

  /** What only the server knows — the total — comes back as its sentence. */
  it('documentVoucherPanelShowsTheRefusalOfTheServerTest', async () => {
    answer = () =>
      json(
        {
          title: 'Bad Request',
          status: 400,
          detail: 'Die Gutscheine (150.00) übersteigen das Total der Rechnung (108.10).',
          errors: { vouchers: 'Die Gutscheine (150.00) übersteigen das Total der Rechnung (108.10).' },
        },
        400,
      )
    const onChanged = vi.fn()
    await render(invoice(), true, onChanged)

    await act(async () => {
      button('Gutschein hinzufügen')?.click()
    })
    await act(async () => {
      type(field('Gutschein-Nr. 1')!, '2026-0042')
    })
    await act(async () => {
      type(field('Betrag 1')!, '150.00')
    })
    await act(async () => {
      button('Übernehmen')?.click()
    })
    await settle()

    expect(text()).toContain('Die Gutscheine (150.00) übersteigen das Total der Rechnung (108.10).')
    expect(onChanged).not.toHaveBeenCalled()
  })

  /** An issued invoice shows what paid it and offers nothing to change. */
  it('documentVoucherPanelOnAnIssuedInvoiceTest', async () => {
    await render({ ...PAID_IN_PART, status: 'FINALISED' }, false)

    expect(field('Gutschein-Nr. 1')).toBeUndefined()
    expect(button('Übernehmen')).toBeUndefined()
    expect(button('Gutschein hinzufügen')).toBeUndefined()
    expect(text()).toContain('Bezahlt mit Gutschein Nr. 2026-0042')
    expect(text()).toContain('Zu zahlen58.10 CHF')
  })

  it('documentVoucherPanelReadOnlyWithoutAVoucherTest', async () => {
    await render(invoice(), false)

    expect(text()).toContain('Diese Rechnung bezahlt kein Gutschein.')
    expect(text()).not.toContain('Zu zahlen')
  })
})
