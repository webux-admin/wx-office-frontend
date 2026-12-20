import { describe, expect, it } from 'vitest'
import { openItemsKey } from '../../lib/openItem'
import { INVOICE_KIND, OFFER_KIND, salesDocumentListKey } from '../../lib/salesDocument'
import {
  countQuery,
  draftsQuery,
  dueRemindersQuery,
  hoursPerWeekQuery,
  invoicedRevenueQuery,
  offerStatisticsQuery,
  openItemAgingQuery,
  priceGroupsQuery,
  recentOrdersQuery,
  recentPartnersQuery,
  revenueByCustomerQuery,
  rowsOf,
  totalOf,
} from './queries'
import { workedWeeksFilter } from './workedWeeks'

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

  it('statisticsAreFiledPerTenantAndQuestionTest', () => {
    expect(invoicedRevenueQuery(1).queryKey).not.toEqual(invoicedRevenueQuery(2).queryKey)
    expect(revenueByCustomerQuery(1, 5).queryKey).not.toEqual(revenueByCustomerQuery(2, 5).queryKey)
    expect(revenueByCustomerQuery(1, 5).queryKey).not.toEqual(
      revenueByCustomerQuery(1, 10).queryKey,
    )
  })

  it('statisticsOfTheListsAreFiledPerTenantTest', () => {
    const weeks = workedWeeksFilter('2026-12-20')

    expect(openItemAgingQuery(1).queryKey).not.toEqual(openItemAgingQuery(2).queryKey)
    expect(offerStatisticsQuery(1).queryKey).not.toEqual(offerStatisticsQuery(2).queryKey)
    expect(hoursPerWeekQuery(1, weeks).queryKey).not.toEqual(hoursPerWeekQuery(2, weeks).queryKey)
    expect(hoursPerWeekQuery(1, weeks).queryKey).not.toEqual(
      hoursPerWeekQuery(1, workedWeeksFilter('2026-12-21')).queryKey,
    )
  })

  /** Filed with the lists behind them, so whatever marks a list stale reaches the figure too. */
  it('statisticsAreFiledWithTheListBehindThemTest', () => {
    const offers = salesDocumentListKey(OFFER_KIND, 1)

    expect(openItemAgingQuery(1).queryKey.slice(0, 2)).toEqual(openItemsKey(1))
    expect(offerStatisticsQuery(1).queryKey.slice(0, offers.length)).toEqual(offers)
  })

  /** Many masks write an invoice or a payment, and none of them knows the statistics. */
  it('statisticsAreAskedForEachTimeTest', () => {
    expect(invoicedRevenueQuery(1).staleTime).toBe(0)
    expect(revenueByCustomerQuery(1, 5).staleTime).toBe(0)
    expect(openItemAgingQuery(1).staleTime).toBe(0)
    expect(offerStatisticsQuery(1).staleTime).toBe(0)
    expect(hoursPerWeekQuery(1, workedWeeksFilter('2026-12-20')).staleTime).toBe(0)
  })

  it('wholeListsAreFiledPerTenantTest', () => {
    expect(priceGroupsQuery(1).queryKey).toEqual(['price-groups', 1])
    expect(dueRemindersQuery(1).queryKey).not.toEqual(dueRemindersQuery(2).queryKey)
  })
})
