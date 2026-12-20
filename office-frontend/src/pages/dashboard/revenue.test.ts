import { describe, expect, it } from 'vitest'
import {
  barShare,
  changeText,
  monthSpanText,
  revenuePeriods,
  yearToDateText,
} from './revenue'

describe('changeText', () => {
  it('changeTextTest', () => {
    expect(changeText(5)).toBe('+5.0 %')
    expect(changeText(-12.4)).toBe('-12.4 %')
  })

  it('changeTextAtTheEdgesTest', () => {
    expect(changeText(0)).toBe('0.0 %')
    expect(changeText(999)).toBe('+999.0 %')
    expect(changeText(999.1)).toBe('über +999 %')
    // Gutschriften over more than everything invoiced bring a year below zero.
    expect(changeText(-1250)).toBe('unter -999 %')
  })
})

describe('yearToDateText', () => {
  it('yearToDateTextTest', () => {
    expect(yearToDateText('2026-12-20')).toBe('01.01. bis 20.12.2026')
  })

  it('yearToDateTextOnNewYearTest', () => {
    expect(yearToDateText('2026-01-01')).toBe('01.01.2026')
    expect(yearToDateText('2026-01-02')).toBe('01.01. bis 02.01.2026')
  })
})

describe('monthSpanText', () => {
  it('monthSpanTextTest', () => {
    expect(monthSpanText('2025-04', '2026-03')).toBe('April 2025 bis März 2026')
  })

  it('monthSpanTextWithinAYearTest', () => {
    expect(monthSpanText('2026-01', '2026-12')).toBe('Januar bis Dezember 2026')
  })
})

describe('revenuePeriods', () => {
  it('revenuePeriodsTest', () => {
    expect(
      revenuePeriods([
        { month: '2026-11', net: 1250, invoices: 3, previousYearNet: 900 },
        { month: '2026-12', net: 100, invoices: 1, previousYearNet: 0 },
      ]),
    ).toEqual([
      {
        key: '2026-11',
        name: 'November 2026',
        short: 'Nov',
        values: [1250],
        comparison: 900,
        note: '3 Rechnungen',
        incomplete: false,
      },
      {
        key: '2026-12',
        name: 'Dezember 2026',
        short: 'Dez',
        values: [100],
        comparison: 0,
        note: '1 Rechnung',
        incomplete: true,
      },
    ])
  })

  it('revenuePeriodsSayWhyAMonthIsBelowZeroTest', () => {
    const notes = revenuePeriods([
      { month: '2026-10', net: -20, invoices: 0, previousYearNet: 0 },
      { month: '2026-11', net: -20, invoices: 2, previousYearNet: 0 },
      { month: '2026-12', net: 0, invoices: 0, previousYearNet: 0 },
    ]).map(({ note }) => note)

    expect(notes).toEqual([
      'Nur Gutschriften',
      '2 Rechnungen, abzüglich Gutschriften',
      'Keine Rechnung',
    ])
  })

  it('revenuePeriodsWithoutMonthsTest', () => {
    expect(revenuePeriods([])).toEqual([])
  })
})

describe('barShare', () => {
  it('barShareTest', () => {
    expect(barShare(250, 1000)).toBe(0.25)
    expect(barShare(1000, 1000)).toBe(1)
  })

  it('barShareBelowZeroTest', () => {
    expect(barShare(0, 1000)).toBe(0)
    expect(barShare(-10, 1000)).toBe(0)
    expect(barShare(-10, -5)).toBe(0)
    expect(barShare(0, 0)).toBe(0)
  })
})
