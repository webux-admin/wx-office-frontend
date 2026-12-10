// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { CLEARING_PATH, CLEARING_RIGHTS } from '../lib/clearing'
import type { WorklistRow } from '../lib/types'
import { ClearingPage } from './ClearingPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1
const LABEL = 'Ausgleich mit Bankspesen CHF 5.00'

/** A tenant that receives statements, and a session holding the given rights. */
function session(permissions: string[]): AuthState {
  return {
    user: {
      userId: 1,
      username: 'muster',
      activeTenantId: TENANT,
      superuser: false,
      tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules: ['BANKING'] }],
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

/** Reads the basket and records payments, but writes nothing off. */
const ASSIGNER = session([CLEARING_RIGHTS.read, CLEARING_RIGHTS.assign])
/** Both rights the step with the charges writes on. */
const SETTLER = session([CLEARING_RIGHTS.read, CLEARING_RIGHTS.assign, CLEARING_RIGHTS.writeOff])

/** 103.10 arrived on RE-2026-0418 over 108.10; Chrgs on the statement say the bank kept 5.00. */
function movement(over: Partial<WorklistRow> = {}): WorklistRow {
  return {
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
    bestReason:
      'Das Zahlerkonto gehört zu Muster Bau AG, und RE-2026-0418 ist mit den Bankspesen von ' +
      '5.00 CHF laut Chrgs auf den Rappen offen.',
    bestRemainder: 5,
    proposalCount: 1,
    safe: false,
    chargeProof: { amount: 5, source: 'CHRGS' },
    ...over,
  }
}

let container: HTMLDivElement
let root: Root
/** What the basket holds; emptied once a movement is settled. */
let rows: WorklistRow[]
let posted: { url: string; body: unknown }[]

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

function stubFetch() {
  posted = []
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'POST') {
      posted.push({ url, body: JSON.parse(String(init.body)) })
      rows = []
      return json(
        [
          { id: 1, documentId: 11, amount: 103.1, currencyCode: 'CHF' },
          { id: 2, documentId: 11, amount: 5, currencyCode: 'CHF' },
        ],
        201,
      )
    }
    if (url.includes('/banking/worklist/count')) {
      return json({ open: rows.length, toCheck: 0, unassignedAmount: 0, currencyCode: 'CHF' })
    }
    if (url.includes('/banking/worklist')) return json(rows)
    return json([])
  })
}

beforeEach(() => {
  rows = [movement()]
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

async function render(auth: AuthState) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[CLEARING_PATH]}>
        <AuthContext.Provider value={auth}>
          <QueryClientProvider client={client}>
            <ClearingPage />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

/** Opens the first movement of the basket, as a click on its row does. */
async function openFirstRow() {
  const row = container.querySelector<HTMLElement>('[role="row"][aria-rowindex="2"]')
  if (row === null) throw new Error('keine Zeile im Korb')
  await act(async () => {
    row.click()
  })
  await settle()
}

function button(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === label,
  )
}

const proofLines = () => container.querySelectorAll('[data-testid="charge-proof"]')

describe('ClearingPage', () => {
  /** Proof and both rights: the button with the amount, and one click settles both lines. */
  it('clearingPageSettlesWithChargesTest', async () => {
    await render(SETTLER)
    await openFirstRow()

    const settleButton = button(LABEL)
    expect(settleButton).toBeDefined()
    await act(async () => {
      settleButton?.click()
    })
    await settle()

    expect(posted).toEqual([
      {
        url: `/api/tenants/${TENANT}/banking/transactions/42/assignment-with-charges`,
        body: { documentId: 11 },
      },
    ])
    expect(container.textContent).toContain('Nichts zu klären')
  })

  /**
   * Recording payments alone is not enough: the step writes a write-off. The proof is still
   * named under «Vorschläge», so whoever reads sees why the rest is no underpayment.
   */
  it('clearingPageWithoutTheWriteOffRightTest', async () => {
    await render(ASSIGNER)
    await openFirstRow()

    expect(button(LABEL)).toBeUndefined()
    expect(button('Buchen')).toBeDefined()
    expect(proofLines()).toHaveLength(1)
    expect(proofLines()[0].textContent).toContain('(Chrgs)')
  })

  /** Without proof the same 5.00 short is an underpayment: no button, no proof line. */
  it('clearingPageWithoutProofTest', async () => {
    rows = [movement({ chargeProof: undefined, bestReason: 'Betrag in Toleranz.' })]
    await render(SETTLER)
    await openFirstRow()

    expect(button(LABEL)).toBeUndefined()
    expect(proofLines()).toHaveLength(0)
  })

  /** Several proposals: nothing is chosen, so nothing is settled with one click either. */
  it('clearingPageWithSeveralProposalsTest', async () => {
    rows = [movement({ proposalCount: 2 })]
    await render(SETTLER)
    await openFirstRow()

    expect(button(LABEL)).toBeUndefined()
  })
})
