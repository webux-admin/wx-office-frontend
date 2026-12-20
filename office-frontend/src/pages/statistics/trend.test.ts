import { describe, expect, it } from 'vitest'
import type { SalesTrendRow, SalesTrendSection } from '../../lib/types'
import { hasRunningSection, trendPeriods, trendTableRows } from './trend'

const section = (
  from: string,
  to: string,
  revenue: number,
  invoices: number,
  running = false,
): SalesTrendSection => ({ from, to, running, revenue, invoices })

/** October to December 2026 beside the same months of 2025; December is running. */
const QUARTER: SalesTrendRow[] = [
  {
    section: section('2026-10-01', '2026-10-31', 1250, 3),
    comparison: section('2025-10-01', '2025-10-31', 900, 2),
  },
  {
    section: section('2026-11-01', '2026-11-30', -300, 0),
    comparison: section('2025-11-01', '2025-11-30', 0, 0),
  },
  {
    section: section('2026-12-01', '2026-12-20', 400, 1, true),
    comparison: section('2025-12-01', '2025-12-20', 800, 4),
  },
]

describe('trendPeriods', () => {
  it('trendPeriodsTest', () => {
    const periods = trendPeriods(QUARTER, 'MONTH')

    expect(periods).toHaveLength(3)
    expect(periods[0]).toEqual({
      key: '0',
      name: 'Oktober 2026',
      short: 'Okt',
      values: [1250],
      comparison: 900,
      note: '3 Rechnungen · Vergleich: Oktober 2025',
      incomplete: false,
    })
    expect(periods[1].values).toEqual([-300])
    expect(periods[1].note).toBe('Keine Rechnung · Vergleich: November 2025')
    expect(periods[2].incomplete).toBe(true)
  })

  /** Without a comparison a bar has no line across it, and its note names none. */
  it('trendPeriodsWithoutAComparisonTest', () => {
    const periods = trendPeriods(
      QUARTER.map(({ section: own }) => ({ section: own })),
      'MONTH',
    )

    expect(periods.map((period) => period.comparison)).toEqual([undefined, undefined, undefined])
    expect(periods[0].note).toBe('3 Rechnungen')
  })

  /** A comparison with fewer sections: the last bars stand without a line. */
  it('trendPeriodsWithAShorterComparisonTest', () => {
    const periods = trendPeriods([QUARTER[0], { section: QUARTER[1].section }], 'MONTH')

    expect(periods[0].comparison).toBe(900)
    expect(periods[1].comparison).toBeUndefined()
    expect(periods[1].note).toBe('Keine Rechnung')
  })

  /** A comparison with more sections keeps its line, over an empty bar that says whose it is. */
  it('trendPeriodsWithALongerComparisonTest', () => {
    const periods = trendPeriods([QUARTER[0], { comparison: QUARTER[1].comparison }], 'MONTH')

    expect(periods[1]).toEqual({
      key: '1',
      name: 'Nur Vergleich: November 2025',
      short: 'Nov',
      values: [0],
      comparison: 0,
      note: undefined,
      incomplete: false,
    })
  })

  it('trendPeriodsOfNoRowsTest', () => {
    expect(trendPeriods([], 'DAY')).toEqual([])
  })

  /** Days and weeks are named by their own rule, the week by its number. */
  it('trendPeriodsOfDaysAndWeeksTest', () => {
    expect(trendPeriods([{ section: section('2026-11-03', '2026-11-03', 10, 1) }], 'DAY')[0]).toMatchObject({
      name: '03.11.2026',
      short: '3.11.',
      note: '1 Rechnung',
    })
    expect(trendPeriods([{ section: section('2026-11-23', '2026-11-29', 10, 2) }], 'WEEK')[0]).toMatchObject({
      name: 'KW 48 2026',
      short: 'KW 48',
    })
  })
})

describe('trendTableRows', () => {
  it('trendTableRowsTest', () => {
    const rows = trendTableRows(QUARTER)

    expect(rows.map((row) => row.index)).toEqual([0, 1, 2])
    expect(rows[2].section).toBe(QUARTER[2].section)
    expect(trendTableRows([])).toEqual([])
  })
})

describe('hasRunningSection', () => {
  it('hasRunningSectionTest', () => {
    expect(hasRunningSection(QUARTER)).toBe(true)
  })

  /** A period that is over has none, and a running section of the comparison does not count. */
  it('hasRunningSectionOfAClosedPeriodTest', () => {
    expect(hasRunningSection(QUARTER.slice(0, 2))).toBe(false)
    expect(hasRunningSection([{ comparison: section('2026-12-01', '2026-12-20', 1, 1, true) }])).toBe(
      false,
    )
    expect(hasRunningSection([])).toBe(false)
  })
})
