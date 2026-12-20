import { describe, expect, it } from 'vitest'
import { expiredText, openOffersText, outcomePeriods } from './offerOutcomes'

/** The thousands separator depends on the ICU version of the runtime. */
const plain = (text: string) => text.replaceAll('’', "'")

describe('openOffersText', () => {
  it('openOffersTextTest', () => {
    expect(openOffersText(7)).toBe('7 offene Offerten')
  })

  it('openOffersTextAtTheEdgesTest', () => {
    expect(openOffersText(0)).toBe('Keine Offerte ist offen')
    expect(openOffersText(1)).toBe('1 offene Offerte')
    expect(plain(openOffersText(1234))).toBe("1'234 offene Offerten")
  })
})

describe('expiredText', () => {
  it('expiredTextTest', () => {
    expect(plain(expiredText({ expiredCount: 2, expiredNet: 12000 }))).toBe(
      "2 abgelaufen: 12'000.00",
    )
  })

  it('expiredTextWithNoneExpiredTest', () => {
    expect(expiredText({ expiredCount: 0, expiredNet: 0 })).toBe('keine abgelaufen')
  })
})

describe('outcomePeriods', () => {
  it('outcomePeriodsTest', () => {
    expect(
      outcomePeriods([
        { month: '2026-11', accepted: 3, declined: 1 },
        { month: '2026-12', accepted: 0, declined: 2 },
      ]),
    ).toEqual([
      { key: '2026-11', name: 'November 2026', short: 'Nov', values: [3, 1], incomplete: false },
      { key: '2026-12', name: 'Dezember 2026', short: 'Dez', values: [0, 2], incomplete: true },
    ])
  })

  it('outcomePeriodsOfNoMonthTest', () => {
    expect(outcomePeriods([])).toEqual([])
  })
})
