// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssignedPayment, WorklistRow } from '../../lib/types'
import { ChargesSettlement } from './ChargesSettlement'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

/** 103.10 arrived on RE-2026-0418 over 108.10; Chrgs on the statement say the bank kept 5.00. */
const MOVEMENT: WorklistRow = {
  id: 42,
  importId: 7,
  accountIban: 'CH4431999123000889012',
  amount: 103.1,
  currencyCode: 'CHF',
  valueDate: '2026-12-03',
  debtorName: 'Muster Bau AG',
  referenceType: 'NONE',
  referenceValid: false,
  state: 'NEW',
  toCheck: false,
  bestDocumentId: 11,
  bestDocumentNumber: 'RE-2026-0418',
  bestConfidence: 'MITTEL',
  bestRemainder: 5,
  proposalCount: 1,
  safe: false,
  chargeProof: { amount: 5, source: 'CHRGS' },
}

const WRITTEN: AssignedPayment[] = [
  { id: 1, documentId: 11, amount: 103.1, currencyCode: 'CHF', note: 'Bankposten X' },
  { id: 2, documentId: 11, amount: 5, currencyCode: 'CHF', note: 'Bankposten X' },
]

let container: HTMLDivElement
let root: Root
let sent: { url: string; body: unknown }[] = []
/** What the server answers on the POST; a test about a refusal sets its own. */
let answer: () => Response
let settled: AssignedPayment[][] = []

beforeEach(() => {
  sent = []
  settled = []
  answer = () =>
    new Response(JSON.stringify(WRITTEN), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    })
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
    return Promise.resolve(answer())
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

async function render(row: WorklistRow = MOVEMENT) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ChargesSettlement
          tenantId={TENANT}
          row={row}
          onSettled={(written) => settled.push(written)}
        />
      </QueryClientProvider>,
    )
  })
}

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

const text = () => container.textContent ?? ''

function buttonOf(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === label,
  )
  if (found === undefined) {
    throw new Error(`kein Knopf «${label}»`)
  }
  return found
}

describe('ChargesSettlement', () => {
  /** The button names the amount, and the proof stands beside it with its camt element. */
  it('chargesSettlementShowsTheProofTest', async () => {
    await render()

    expect(buttonOf('Ausgleich mit Bankspesen CHF 5.00')).toBeDefined()
    expect(text()).toContain('(Chrgs)')
    expect(text()).toContain('RE-2026-0418 auf den Rappen')
  })

  /** One click: the movement, its invoice, and both lines back to the page. */
  it('chargesSettlementSendsTheInvoiceTest', async () => {
    await render()

    await act(async () => {
      buttonOf('Ausgleich mit Bankspesen CHF 5.00').click()
    })
    await settle()

    expect(sent).toEqual([
      {
        url: `/api/tenants/${TENANT}/banking/transactions/42/assignment-with-charges`,
        body: { documentId: 11 },
      },
    ])
    expect(settled).toEqual([WRITTEN])
  })

  /** The proof no longer explains the rest: the server's sentence stands, nothing is settled. */
  it('chargesSettlementRefusedTest', async () => {
    answer = () =>
      new Response(
        JSON.stringify({
          detail: 'Mit den Spesen ausgeglichen wird nur, was sie auf den Rappen erklären',
        }),
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
      )
    await render()

    await act(async () => {
      buttonOf('Ausgleich mit Bankspesen CHF 5.00').click()
    })
    await settle()

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('auf den Rappen')
    expect(settled).toEqual([])
  })

  /** Without proof there is nothing to offer, whoever asks. */
  it('chargesSettlementWithoutProofTest', async () => {
    await render({ ...MOVEMENT, chargeProof: undefined })

    expect(container.querySelector('[data-testid="charges-settlement"]')).toBeNull()
    expect(container.querySelectorAll('button')).toHaveLength(0)
  })

  it('chargesSettlementWithoutAnInvoiceTest', async () => {
    await render({ ...MOVEMENT, bestDocumentId: undefined })

    expect(container.querySelectorAll('button')).toHaveLength(0)
  })

  /** Proven by InstdAmt: the button reads the same, the sentence names the other element. */
  it('chargesSettlementByTheInstructedAmountTest', async () => {
    await render({ ...MOVEMENT, chargeProof: { amount: 7.5, source: 'INSTD_AMT' } })

    expect(buttonOf('Ausgleich mit Bankspesen CHF 7.50')).toBeDefined()
    expect(text()).toContain('(InstdAmt)')
  })
})
