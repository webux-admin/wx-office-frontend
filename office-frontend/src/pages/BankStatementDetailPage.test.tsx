// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../auth/authContext'
import { BANKING_RIGHTS, BANK_STATEMENT_PATH } from '../lib/banking'
import type { BankStatementImport } from '../lib/types'
import { BankStatementDetailPage } from './BankStatementDetailPage'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

/** A tenant that receives statements, and a session that may read them. */
const SESSION: AuthState = {
  user: {
    userId: 1,
    username: 'muster',
    activeTenantId: TENANT,
    superuser: false,
    tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules: ['BANKING'] }],
    permissions: [BANKING_RIGHTS.read],
  },
  loading: false,
  signIn: () => Promise.reject(new Error('nicht gebraucht')),
  completeSecondFactor: () => Promise.reject(new Error('nicht gebraucht')),
  sendSecondFactorCode: () => Promise.resolve(),
  adoptSession: () => {},
  signOut: () => Promise.resolve(),
  switchTenant: () => Promise.resolve(),
  refresh: () => Promise.resolve(),
  can: (permission: string) => permission === BANKING_RIGHTS.read,
}

/**
 * A read camt.053, sealed as seal 12. Midday UTC on purpose: `formatDateTime` prints the local
 * day, and an evening moment would fall on the next day east of Greenwich.
 */
function statement(over: Partial<BankStatementImport> = {}): BankStatementImport {
  return {
    id: 17,
    accountId: 3,
    accountLabel: 'Geschäftskonto',
    fileName: 'camt053-mai.xml',
    byteCount: 2048,
    messageType: 'CAMT_053',
    statementCount: 1,
    entryCount: 2,
    transactionCount: 3,
    storedCount: 3,
    duplicateCount: 0,
    skippedCount: 0,
    state: 'PARSED',
    createdAt: '2026-05-31T12:00:00Z',
    createdBy: 'm.keller',
    sealChainNumber: 12,
    sealedAt: '2026-05-31T12:00:00Z',
    accountCurrency: 'CHF',
    detailResolution: 'INTERNAL',
    awaitingDetailCount: 0,
    awaitingDetailAmount: 0,
    ...over,
  }
}

let container: HTMLDivElement
let root: Root

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

/** Answers the head, its entries and its items; the two lists stay empty here. */
function stubFetch(head: BankStatementImport) {
  vi.stubGlobal('fetch', (url: string) => {
    if (url.includes('/entries') || url.includes('transactions')) return json([])
    return json(head)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function paint(head: BankStatementImport) {
  stubFetch(head)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <AuthContext.Provider value={SESSION}>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[`${BANK_STATEMENT_PATH}/${head.id}`]}>
            <Routes>
              <Route path={`${BANK_STATEMENT_PATH}/:importId`} element={<BankStatementDetailPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </AuthContext.Provider>,
    )
  })
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  }
}

describe('BankStatementDetailPage', () => {
  /**
   * <b>The file names its seal</b>: the number in the seal chain and when it was made — the
   * proof of integrity that sits outside the row of the file (backend ADR-0197).
   */
  it('statementShowsItsSealTest', async () => {
    await paint(statement())

    expect(container.textContent).toContain('Siegel')
    expect(container.textContent).toContain('Nr. 12')
    // The day is pinned, the minute is not: `formatDateTime` prints the local time zone.
    expect(container.textContent).toContain('gesiegelt 31.05.2026')
    expect(container.querySelector('button[aria-label="Hinweis zu Siegel"]')).not.toBeNull()
  })

  /**
   * A file from before the seal, sealed after the fact: the moment of the seal lies after the
   * upload, and the screen shows the moment of the seal — from then on the proof holds.
   */
  it('statementSealedAfterTheFactTest', async () => {
    await paint(statement({ sealChainNumber: 1, sealedAt: '2026-12-10T12:00:00Z' }))

    expect(container.textContent).toContain('Nr. 1')
    expect(container.textContent).toContain('gesiegelt 10.12.2026')
  })

  /** A file no start has sealed yet shows a dash, not an invented number. */
  it('statementWithoutASealTest', async () => {
    await paint(statement({ sealChainNumber: null, sealedAt: null }))

    expect(container.textContent).not.toContain('Nr. ')
    expect(container.textContent).not.toContain('gesiegelt')
  })

  /**
   * A batch credit of an account resolved externally waits for its camt.054, and the statement
   * says so with the amount (backend ADR-0200).
   */
  it('statementWithABatchAwaitingDetailTest', async () => {
    await paint(statement({
      detailResolution: 'EXTERNAL',
      awaitingDetailCount: 1,
      awaitingDetailAmount: 48000,
    }))

    expect(container.textContent).toContain('1 Sammelbuchung wartet auf camt.054 · 48’000.00 CHF')
    expect(container.textContent).toContain('Die Einzelposten kommen mit dem camt.054 der Bank')
  })

  /** Nothing waits: no notice about batches at all. */
  it('statementWithNothingAwaitingDetailTest', async () => {
    await paint(statement())

    expect(container.textContent).not.toContain('Sammelbuchung')
  })
})
