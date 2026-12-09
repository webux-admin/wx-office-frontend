import { describe, expect, it } from 'vitest'
import { DOCUMENT_LIST_FIXED_COLUMN, documentListDefaultColumns } from './documentList'
import { INVOICE_KIND, OFFER_KIND, ORDER_KIND, SALES_DOCUMENT_KINDS } from './salesDocument'

describe('documentListDefaultColumns', () => {
  it('documentListDefaultColumnsTest', () => {
    expect(documentListDefaultColumns(INVOICE_KIND)).toEqual([
      'documentNumber',
      'documentDate',
      'partnerName',
      'status',
      'totalNet',
      'totalGross',
      'open',
    ])
  })

  /** «Offen» only where money can be owed; the other kinds never asked that question. */
  it('documentListDefaultColumnsWithoutReceivableTest', () => {
    for (const kind of [OFFER_KIND, ORDER_KIND]) {
      expect(documentListDefaultColumns(kind)).toEqual([
        'documentNumber',
        'documentDate',
        'partnerName',
        'status',
        'totalNet',
        'totalGross',
      ])
    }
  })

  /** A list that hands out its default must not let one caller change it for the next. */
  it('documentListDefaultColumnsAreFreshTest', () => {
    documentListDefaultColumns(ORDER_KIND).push('reference')

    expect(documentListDefaultColumns(ORDER_KIND)).not.toContain('reference')
  })

  /** The number opens the document, so every default starts with it. */
  it('documentListDefaultColumnsStartWithTheFixedColumnTest', () => {
    for (const kind of SALES_DOCUMENT_KINDS) {
      expect(documentListDefaultColumns(kind)[0]).toBe(DOCUMENT_LIST_FIXED_COLUMN)
    }
  })
})
