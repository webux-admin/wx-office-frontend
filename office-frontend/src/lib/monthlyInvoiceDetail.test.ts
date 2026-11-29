import { describe, expect, it } from 'vitest'
import {
  MONTHLY_INVOICE_DETAILS,
  inCollapsedSection,
  monthlyInvoiceDetailLabel,
  toMonthlyInvoiceDetail,
} from './monthlyInvoiceDetail'
import type { DocumentLine } from './types'

/** A line with only what the range needs. */
function line(lineNumber: number, extra: Partial<DocumentLine> = {}): DocumentLine {
  return {
    lineNumber,
    kind: 'ITEM',
    priceIncludesVat: false,
    lineNet: 0,
    lineVat: 0,
    lineGross: 0,
    ...extra,
  }
}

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

describe('inCollapsedSection', () => {
  const lines = [
    line(1),
    line(2, { kind: 'COMMENT', startsSection: true, printCollapsed: true, sectionEnd: 4 }),
    line(3),
    line(4),
    line(5),
  ]

  it('marks the lines under a collapsed title up to the end the backend named', () => {
    expect(inCollapsedSection(lines[2], lines)).toBe(true)
    expect(inCollapsedSection(lines[3], lines)).toBe(true)
  })

  it('leaves the title itself and the lines around the section alone', () => {
    expect(inCollapsedSection(lines[0], lines)).toBe(false)
    expect(inCollapsedSection(lines[1], lines)).toBe(false)
    expect(inCollapsedSection(lines[4], lines)).toBe(false)
  })

  it('marks nothing under a section printed in detail', () => {
    const detailed = [
      line(1, { kind: 'COMMENT', startsSection: true, printCollapsed: false, sectionEnd: 2 }),
      line(2),
    ]

    expect(inCollapsedSection(detailed[1], detailed)).toBe(false)
  })
})
