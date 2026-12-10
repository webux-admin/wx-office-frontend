// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { MatchProposal } from '../../lib/types'
import { ChargeProofLine, MatchReason } from './MatchReason'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Stage 5 with the charges: 995.00 arrived, RE-2026-0418 is open at 1'000.00. */
const WITH_CHARGES: MatchProposal = {
  id: 1,
  transactionId: 2,
  rank: 1,
  documentId: 3,
  documentNumber: 'RE-2026-0418',
  partnerId: 7,
  partnerName: 'Muster Bau AG',
  proposedAmount: 995,
  currencyCode: 'CHF',
  remainder: 5,
  stage: 5,
  confidence: 'MITTEL',
  reviewRequired: true,
  partyMatch: 'VOLL',
  referenceMatch: 'NEIN',
  amountMatch: 'EINER',
  reason:
    'Das Zahlerkonto gehört zu Muster Bau AG, und RE-2026-0418 ist mit den Bankspesen von ' +
    '5.00 CHF laut Chrgs auf den Rappen offen.',
  status: 'OFFEN',
  safe: false,
  chargeProof: { amount: 5, source: 'CHRGS' },
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const text = () => container.textContent ?? ''
const proofLine = () => container.querySelector('[data-testid="charge-proof"]')

describe('MatchReason', () => {
  /** The proof is named: the chip and the sentence both say where on the statement it stands. */
  it('matchReasonNamesTheChargeProofTest', () => {
    act(() => root.render(<MatchReason proposal={WITH_CHARGES} />))

    expect(text()).toContain('Bankspesen laut Chrgs')
    expect(proofLine()?.textContent).toBe(
      'Der Bankauszug weist CHF 5.00 Bankspesen aus, im Betrag enthalten (Chrgs).',
    )
  })

  /** A narrow row keeps the chip and leaves both sentences out. */
  it('matchReasonCompactTest', () => {
    act(() => root.render(<MatchReason proposal={WITH_CHARGES} compact />))

    expect(text()).toContain('Bankspesen laut Chrgs')
    expect(proofLine()).toBeNull()
  })

  /** Without proof the rest is an underpayment, and nothing speaks of charges. */
  it('matchReasonWithoutProofTest', () => {
    act(() =>
      root.render(
        <MatchReason
          proposal={{ ...WITH_CHARGES, stage: 7, chargeProof: undefined, reason: 'Toleranz.' }}
        />,
      ),
    )

    expect(proofLine()).toBeNull()
    expect(text()).not.toContain('Bankspesen')
    expect(text()).toContain('Restbetrag offen')
  })
})

describe('ChargeProofLine', () => {
  it('chargeProofLineTest', () => {
    act(() =>
      root.render(
        <ChargeProofLine proof={{ amount: 7.5, source: 'INSTD_AMT' }} currencyCode="EUR" />,
      ),
    )

    expect(proofLine()?.textContent).toContain('EUR 7.50 mehr')
    expect(proofLine()?.textContent).toContain('(InstdAmt)')
  })
})
