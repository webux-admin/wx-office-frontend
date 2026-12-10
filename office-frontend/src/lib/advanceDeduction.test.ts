import { describe, expect, it } from 'vitest'
import {
  advanceCandidatesKey,
  advanceCandidatesUrl,
  advanceCreditHint,
  advanceDeductionsUrl,
  candidateTitle,
  deductionSummary,
  isAdvanceDeduction,
  shareText,
  takenOffIds,
} from './advanceDeduction'
import type { AdvanceDeductionCandidate, DocumentLine } from './types'

/** Swiss thousands separator: the right single quotation mark, not an ASCII apostrophe. */
const GROUP = '’'

const BASE = '/api/tenants/1/invoices/42'

/** Vector 1 of issue #165: an advance of 20'000.00 at 8.1 % and 1'000.00 at 2.6 %. */
function candidate(overrides: Partial<AdvanceDeductionCandidate> = {}): AdvanceDeductionCandidate {
  return {
    invoiceId: 41,
    documentNumber: 'RE-2026-0041',
    documentDate: '2026-03-02',
    currency: 'CHF',
    totalGross: 22646,
    net: 21000,
    gross: 22646,
    shares: [
      { vatCategory: 'REDUCED', vatRate: 2.6, net: 1000, vat: 26 },
      { vatCategory: 'STANDARD', vatRate: 8.1, net: 20000, vat: 1620 },
    ],
    ...overrides,
  }
}

function line(overrides: Partial<DocumentLine> = {}): DocumentLine {
  return {
    lineNumber: 3,
    kind: 'ITEM',
    description: 'Akontorechnung RE-2026-0041 vom 02.03.2026',
    quantity: -1,
    unitPrice: 20000,
    priceIncludesVat: false,
    lineNet: -20000,
    lineVat: -1620,
    lineGross: -21620,
    ...overrides,
  }
}

describe('advanceCandidatesUrl', () => {
  it('asks the draft for the advance invoices it could take off', () => {
    expect(advanceCandidatesUrl(BASE)).toBe(`${BASE}/advance-deductions/candidates`)
  })
})

describe('advanceDeductionsUrl', () => {
  it('posts to the deductions of the draft', () => {
    expect(advanceDeductionsUrl(BASE)).toBe(`${BASE}/advance-deductions`)
  })
})

describe('advanceCandidatesKey', () => {
  it('keys the candidates by tenant and draft', () => {
    expect(advanceCandidatesKey(1, 42)).toEqual(['advance-deduction-candidates', 1, 42])
  })
})

describe('isAdvanceDeduction', () => {
  it('knows the deduction of an advance by the invoice it names', () => {
    expect(isAdvanceDeduction(line({ settlesDocumentId: 41 }))).toBe(true)
  })

  it('takes a rebate without a reference for an ordinary line', () => {
    expect(isAdvanceDeduction(line())).toBe(false)
  })

  it('takes a comment for an ordinary line', () => {
    expect(isAdvanceDeduction(line({ kind: 'COMMENT', quantity: undefined }))).toBe(false)
  })
})

describe('candidateTitle', () => {
  it('names number and date the way the position does', () => {
    expect(candidateTitle(candidate())).toBe('RE-2026-0041 vom 02.03.2026')
  })
})

describe('shareText', () => {
  it('names the amount without VAT and the rate', () => {
    expect(shareText(candidate().shares[1], 'CHF')).toBe(`20${GROUP}000.00 CHF ohne MWST zu 8.1 %`)
  })

  it('keeps an earlier rate as the advance charged it', () => {
    expect(shareText({ vatCategory: 'STANDARD', vatRate: 7.7, net: 10000, vat: 770 }, 'CHF')).toBe(
      `10${GROUP}000.00 CHF ohne MWST zu 7.7 %`,
    )
  })
})

describe('deductionSummary', () => {
  it('counts one position per rate and sums them', () => {
    expect(deductionSummary(candidate())).toBe(
      `2 Positionen über −21${GROUP}000.00 CHF ohne MWST (22${GROUP}646.00 mit MWST).`,
    )
  })

  it('speaks of one position for an advance at a single rate', () => {
    const single = candidate({
      net: 20000,
      gross: 21620,
      shares: [{ vatCategory: 'STANDARD', vatRate: 8.1, net: 20000, vat: 1620 }],
    })

    expect(deductionSummary(single)).toBe(
      `Eine Position über −20${GROUP}000.00 CHF ohne MWST (21${GROUP}620.00 mit MWST).`,
    )
  })
})

describe('advanceCreditHint', () => {
  it('names the Akontorechnung as the regular way for a tenant that reports VAT', () => {
    const hint = advanceCreditHint('ADVANCE', true)

    expect(hint).toContain('Dieser Mandant rechnet die Mehrwertsteuer ab.')
    expect(hint).toContain('Akontorechnung')
    expect(hint).toContain('netto je Satz')
  })

  it('says when it applies where the liability is not known', () => {
    expect(advanceCreditHint('ADVANCE', undefined)).toMatch(
      /^Rechnet der Mandant die Mehrwertsteuer ab, ist der reguläre Weg die Akontorechnung/,
    )
  })

  it('stays away for a tenant that reports no VAT', () => {
    expect(advanceCreditHint('ADVANCE', false)).toBeNull()
  })

  it('stays away for an overpayment', () => {
    expect(advanceCreditHint('OVERPAYMENT', true)).toBeNull()
  })
})

describe('takenOffIds', () => {
  it('names each advance a draft takes off once, in order', () => {
    const lines = [
      line({ lineNumber: 1, settlesDocumentId: 57 }),
      line({ lineNumber: 2 }),
      line({ lineNumber: 3, settlesDocumentId: 41 }),
      line({ lineNumber: 4, settlesDocumentId: 57 }),
    ]

    expect(takenOffIds(lines)).toEqual([41, 57])
  })

  it('names nothing for a draft without deductions', () => {
    expect(takenOffIds([line()])).toEqual([])
  })

  it('names nothing for a document without lines', () => {
    expect(takenOffIds(undefined)).toEqual([])
  })
})
