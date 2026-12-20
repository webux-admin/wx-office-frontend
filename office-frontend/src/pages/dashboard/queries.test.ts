import { describe, expect, it } from 'vitest'
import { INVOICE_KIND, salesDocumentListKey } from '../../lib/salesDocument'
import {
  countQuery,
  draftsQuery,
  dueRemindersQuery,
  priceGroupsQuery,
  recentOrdersQuery,
  recentPartnersQuery,
  rowsOf,
  totalOf,
} from './queries'

const PAGE = { content: [1, 2], page: 0, size: 2, totalElements: 17, totalPages: 9, sort: '' }

describe('totalOf', () => {
  it('totalOfTest', () => {
    expect(totalOf(PAGE)).toBe(17)
    expect(totalOf(['a', 'b', 'c'])).toBe(3)
  })

  it('totalOfNothingTest', () => {
    expect(totalOf([])).toBe(0)
  })
})

describe('rowsOf', () => {
  it('rowsOfTest', () => {
    expect(rowsOf(PAGE)).toBe(2)
    expect(rowsOf(['a', 'b', 'c'])).toBe(3)
  })

  it('rowsOfNothingTest', () => {
    expect(rowsOf({ ...PAGE, content: [] })).toBe(0)
  })
})

describe('the cache keys', () => {
  it('countQueryKeepsTenantsApartTest', () => {
    const query = countQuery('products', 'size=1')

    expect(query(1).queryKey).toEqual(['products', 1, 'size=1'])
    expect(query(2).queryKey).not.toEqual(query(1).queryKey)
  })

  /** Filed where the mask of the kind marks its lists stale, or the tile would keep counting. */
  it('draftsQueryIsFiledWithTheListsOfItsKindTest', () => {
    const prefix = salesDocumentListKey(INVOICE_KIND, 1)

    expect(draftsQuery(INVOICE_KIND)(1).queryKey.slice(0, prefix.length)).toEqual(prefix)
  })

  it('recentQueriesOfAnotherLengthAreOtherQuestionsTest', () => {
    expect(recentPartnersQuery(1, 6).queryKey).not.toEqual(recentPartnersQuery(1, 24).queryKey)
    expect(recentOrdersQuery(1, 6).queryKey).not.toEqual(recentOrdersQuery(1, 24).queryKey)
  })

  it('wholeListsAreFiledPerTenantTest', () => {
    expect(priceGroupsQuery(1).queryKey).toEqual(['price-groups', 1])
    expect(dueRemindersQuery(1).queryKey).not.toEqual(dueRemindersQuery(2).queryKey)
  })
})
