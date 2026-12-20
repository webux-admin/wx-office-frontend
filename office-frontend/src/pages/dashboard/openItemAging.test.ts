import { describe, expect, it } from 'vitest'
import type { AgeBucket, OpenItemBucket } from '../../lib/types'
import { ageBars, openInvoicesText, overdueAmountText, overdueText } from './openItemAging'

const bucket = (name: AgeBucket, amount: number, count = 1): OpenItemBucket => ({
  bucket: name,
  amount,
  count,
})

/** The thousands separator depends on the ICU version of the runtime. */
const plain = (text: string) => text.replaceAll('’', "'")

describe('ageBars', () => {
  it('ageBarsTest', () => {
    const bars = ageBars([
      bucket('NOT_DUE', 400, 3),
      bucket('DAYS_1_TO_30', 100),
      bucket('DAYS_31_TO_60', 200),
      bucket('DAYS_61_TO_90', 0, 0),
      bucket('OVER_90_DAYS', 50),
    ])

    expect(bars.map(({ label, share }) => [label, share])).toEqual([
      ['Nicht fällig', 1],
      ['1–30 Tage', 0.25],
      ['31–60 Tage', 0.5],
      ['61–90 Tage', 0],
      ['Über 90 Tage', 0.125],
    ])
    expect(bars[0]).toMatchObject({ bucket: 'NOT_DUE', amount: 400, count: 3 })
  })

  /** Only what is overpaid is open: the buckets are there and empty. */
  it('ageBarsWithNothingInThemTest', () => {
    const bars = ageBars([bucket('NOT_DUE', 0, 0), bucket('OVER_90_DAYS', 0, 0)])

    expect(bars.map(({ share }) => share)).toEqual([0, 0])
  })

  it('ageBarsOfNoBucketTest', () => {
    expect(ageBars([])).toEqual([])
  })
})

describe('openInvoicesText', () => {
  it('openInvoicesTextTest', () => {
    expect(openInvoicesText(12)).toBe('12 offene Rechnungen')
  })

  it('openInvoicesTextAtTheEdgesTest', () => {
    expect(openInvoicesText(0)).toBe('0 offene Rechnungen')
    expect(openInvoicesText(1)).toBe('1 offene Rechnung')
    expect(plain(openInvoicesText(1234))).toBe("1'234 offene Rechnungen")
  })
})

describe('overdueText', () => {
  it('overdueTextTest', () => {
    expect(plain(overdueText({ overdueCount: 4, overdueTotal: 23456 }))).toBe(
      "4 überfällig: 23'456.00",
    )
  })

  it('overdueTextWithNothingOverdueTest', () => {
    expect(overdueText({ overdueCount: 0, overdueTotal: 0 })).toBe('nichts überfällig')
  })
})

describe('overdueAmountText', () => {
  it('overdueAmountTextTest', () => {
    expect(plain(overdueAmountText({ overdueCount: 4, overdueTotal: 23456 }))).toBe(
      "23'456.00 überfällig",
    )
  })

  it('overdueAmountTextWithNothingOverdueTest', () => {
    expect(overdueAmountText({ overdueCount: 0, overdueTotal: 0 })).toBe('nichts überfällig')
  })
})
