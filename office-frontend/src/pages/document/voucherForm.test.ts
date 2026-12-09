import { describe, expect, it } from 'vitest'
import type { SalesDocument } from '../../lib/types'
import {
  EMPTY_VOUCHER_ROW,
  toVoucherRows,
  toVouchersPayload,
  voucherComplaint,
  vouchersKey,
  type VoucherRow,
} from './voucherForm'

/** An invoice draft, with only what the test cares about spelled out. */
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

/** One row as typed. */
function row(voucherNumber: string, amount: string): VoucherRow {
  return { voucherNumber, amount }
}

describe('toVoucherRows', () => {
  it('toVoucherRowsTest', () => {
    const rows = toVoucherRows(invoice({
      vouchers: [
        { voucherNumber: '2026-0042', amount: 50 },
        { voucherNumber: '2026-0043', amount: 8.1 },
      ],
    }))

    expect(rows).toEqual([row('2026-0042', '50.00'), row('2026-0043', '8.10')])
  })

  /** An answer without the field, or with an empty list, starts with no row. */
  it('toVoucherRowsWithoutAVoucherTest', () => {
    expect(toVoucherRows(invoice())).toEqual([])
    expect(toVoucherRows(invoice({ vouchers: [] }))).toEqual([])
  })
})

describe('toVouchersPayload', () => {
  it('toVouchersPayloadTest', () => {
    expect(toVouchersPayload([row(' 2026-0042 ', '50,00'), row('2026-0043', '1’000.5')]))
      .toEqual({
        vouchers: [
          { voucherNumber: '2026-0042', amount: 50 },
          { voucherNumber: '2026-0043', amount: 1000.5 },
        ],
      })
  })

  /** A row nobody typed into is left out; with nothing left the list takes every voucher off. */
  it('toVouchersPayloadWithBlankRowsTest', () => {
    expect(toVouchersPayload([EMPTY_VOUCHER_ROW, row(' ', '  ')])).toEqual({ vouchers: [] })
    expect(toVouchersPayload([])).toEqual({ vouchers: [] })
  })
})

describe('voucherComplaint', () => {
  it('voucherComplaintTest', () => {
    expect(voucherComplaint([row('2026-0042', '50.00'), row('2026-0043', '58.1')])).toBeNull()
  })

  /** Blank rows and no rows at all are fine: they take vouchers off, they add none. */
  it('voucherComplaintWithBlankRowsTest', () => {
    expect(voucherComplaint([])).toBeNull()
    expect(voucherComplaint([EMPTY_VOUCHER_ROW])).toBeNull()
  })

  it('voucherComplaintWithoutANumberTest', () => {
    expect(voucherComplaint([row('  ', '50.00')])).toBe('Ein Gutschein braucht seine Nummer.')
  })

  /** Forty characters are the most the backend keeps, and forty are fine. */
  it('voucherComplaintWithALongNumberTest', () => {
    expect(voucherComplaint([row('G'.repeat(40), '50.00')])).toBeNull()
    expect(voucherComplaint([row('G'.repeat(41), '50.00')]))
      .toBe('Die Gutscheinnummer darf höchstens 40 Zeichen lang sein.')
  })

  it('voucherComplaintWithoutAnAmountTest', () => {
    expect(voucherComplaint([row('2026-0042', '')]))
      .toBe('Der Betrag des Gutscheins 2026-0042 ist keine Zahl.')
    expect(voucherComplaint([row('2026-0042', 'fünfzig')]))
      .toBe('Der Betrag des Gutscheins 2026-0042 ist keine Zahl.')
  })

  it('voucherComplaintWithNothingToPayTest', () => {
    expect(voucherComplaint([row('2026-0042', '0.00')]))
      .toBe('Ein Gutschein bezahlt einen Betrag über 0.00.')
    expect(voucherComplaint([row('2026-0042', '-50')]))
      .toBe('Ein Gutschein bezahlt einen Betrag über 0.00.')
  })

  /** A rappen is the smallest step; trailing zeros are not finer than that. */
  it('voucherComplaintWithFractionsOfARappenTest', () => {
    expect(voucherComplaint([row('2026-0042', '50.005')]))
      .toBe('Ein Gutschein hat höchstens zwei Nachkommastellen.')
    expect(voucherComplaint([row('2026-0042', '50.010')])).toBeNull()
    expect(voucherComplaint([row('2026-0042', '0.01')])).toBeNull()
  })

  /**
   * Whether the vouchers pay more than the total is the backend's to say: it asks again when
   * the invoice is issued, because the positions may change in between (backend ADR-0190).
   */
  it('voucherComplaintLeavesTheTotalToTheBackendTest', () => {
    expect(voucherComplaint([row('2026-0042', '150.00')])).toBeNull()
  })
})

describe('vouchersKey', () => {
  it('vouchersKeyTest', () => {
    expect(vouchersKey(invoice({
      vouchers: [
        { voucherNumber: '2026-0042', amount: 50 },
        { voucherNumber: '2026-0043', amount: 8.1 },
      ],
    }))).toBe('2026-0042=50|2026-0043=8.1')
  })

  /** A changed amount is a changed key, so the panel is filled anew. */
  it('vouchersKeyChangesWithTheAmountTest', () => {
    const before = vouchersKey(invoice({ vouchers: [{ voucherNumber: '2026-0042', amount: 50 }] }))
    const after = vouchersKey(invoice({ vouchers: [{ voucherNumber: '2026-0042', amount: 40 }] }))

    expect(after).not.toBe(before)
  })

  it('vouchersKeyWithoutAVoucherTest', () => {
    expect(vouchersKey(invoice())).toBe('')
  })
})
