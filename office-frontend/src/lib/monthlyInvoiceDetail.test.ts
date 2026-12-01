import { describe, expect, it } from 'vitest'
import {
  MONTHLY_INVOICE_DETAILS,
  monthlyInvoiceDetailLabel,
  toMonthlyInvoiceDetail,
} from './monthlyInvoiceDetail'

describe('monthlyInvoiceDetailLabel', () => {
  it('names both details the way the masks show them', () => {
    expect(monthlyInvoiceDetailLabel('DETAILED')).toBe('detailliert')
    expect(monthlyInvoiceDetailLabel('SUMMARY')).toBe('zusammengefasst')
  })

  it('offers detail first, because it is the default', () => {
    expect(MONTHLY_INVOICE_DETAILS).toEqual(['DETAILED', 'SUMMARY'])
  })
})

describe('toMonthlyInvoiceDetail', () => {
  it('reads both details back from a choice', () => {
    expect(toMonthlyInvoiceDetail('SUMMARY')).toBe('SUMMARY')
    expect(toMonthlyInvoiceDetail('DETAILED')).toBe('DETAILED')
  })

  it('reads the empty choice, and anything it does not know, as no detail', () => {
    expect(toMonthlyInvoiceDetail('')).toBeUndefined()
    expect(toMonthlyInvoiceDetail('summary')).toBeUndefined()
  })
})
