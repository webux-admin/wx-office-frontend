import { describe, expect, it } from 'vitest'
import {
  barChartLayout,
  barPath,
  chartBounds,
  namedPeriods,
  periodAfterKey,
  periodAt,
  roundTicks,
  type BarSegment,
} from './chart'

const MEASURES = { maxBar: 24, overhang: 3, gap: 2, minBar: 2, tickDistance: 32 }
const SIZE = { width: 120, height: 100 }

describe('roundTicks', () => {
  it('roundTicksTest', () => {
    expect(roundTicks(0, 59371.04, 5)).toEqual([0, 20000, 40000])
    expect(roundTicks(-8994.08, 59371.04, 8)).toEqual([0, 10000, 20000, 30000, 40000, 50000])
  })

  it('roundTicksBelowZeroTest', () => {
    expect(roundTicks(-5000, 0, 2)).toEqual([-5000, -2500, 0])
    expect(roundTicks(-100, 100, 4)).toEqual([-100, -50, 0, 50, 100])
  })

  /** Added up step by step, 0.1 + 0.2 would stand on the scale as 0.30000000000000004. */
  it('roundTicksOfSmallValuesTest', () => {
    expect(roundTicks(0, 0.05, 2)).toEqual([0, 0.025, 0.05])
  })

  it('roundTicksWithoutASpanTest', () => {
    expect(roundTicks(0, 0, 4)).toEqual([0])
  })

  it('roundTicksWithRoomForNoStepTest', () => {
    expect(roundTicks(0, 80, 0)).toEqual([0])
  })

  /** There is no half offer, and no line that says 2:24 hours. */
  it('roundTicksInWholeUnitsTest', () => {
    expect(roundTicks(0, 4, 3, 1)).toEqual([0, 2, 4])
    expect(roundTicks(0, 5, 2, 1)).toEqual([0, 5])
    expect(roundTicks(0, 12, 5, 0.25)).toEqual([0, 2.5, 5, 7.5, 10])
  })

  it('roundTicksNeverCloserThanAUnitTest', () => {
    expect(roundTicks(0, 1, 2, 1)).toEqual([0, 1])
    expect(roundTicks(0, 3, 8, 1)).toEqual([0, 1, 2, 3])
    expect(roundTicks(0, 0.5, 2, 0.25)).toEqual([0, 0.25, 0.5])
    expect(roundTicks(0, 0.1, 2, 0.25)).toEqual([0])
  })

  it('roundTicksStayWithinTheirNumberTest', () => {
    for (const highest of [1, 7, 12.5, 99, 100, 101, 2500000, 987654321]) {
      for (const most of [2, 3, 8]) {
        expect(roundTicks(0, highest, most).length - 1).toBeLessThanOrEqual(most)
        expect(roundTicks(0, highest, most).length).toBeGreaterThan(1)
      }
    }
  })
})

describe('chartBounds', () => {
  it('chartBoundsTest', () => {
    expect(chartBounds([{ values: [30], comparison: 50 }, { values: [-20] }])).toEqual({
      lowest: -20,
      highest: 50,
    })
  })

  /** Stacked values count together, and each side of the line for itself. */
  it('chartBoundsOfStackedValuesTest', () => {
    expect(chartBounds([{ values: [30, 20] }, { values: [40, -25] }])).toEqual({
      lowest: -25,
      highest: 50,
    })
  })

  it('chartBoundsAlwaysIncludeZeroTest', () => {
    expect(chartBounds([{ values: [80] }, { values: [90] }])).toEqual({ lowest: 0, highest: 90 })
    expect(chartBounds([{ values: [0], comparison: 0 }])).toEqual({ lowest: 0, highest: 0 })
    expect(chartBounds([])).toEqual({ lowest: 0, highest: 0 })
  })
})

describe('barChartLayout', () => {
  it('barChartLayoutTest', () => {
    const { columns, zero, ticks } = barChartLayout(
      [{ values: [50], comparison: 100 }, { values: [25] }],
      SIZE,
      MEASURES,
    )

    expect(zero).toBe(100)
    expect(columns.map(({ band }) => band)).toEqual([
      { x: 0, width: 60 },
      { x: 60, width: 60 },
    ])
    expect(columns[0].segments).toEqual([
      { series: 0, x: 18, y: 50, width: 24, height: 50, round: 'top' },
    ])
    expect(columns[0].comparison).toEqual({ x: 15, y: 0, width: 30 })
    expect(columns[1].segments[0]).toMatchObject({ y: 75, height: 25 })
    expect(columns[1].comparison).toBeUndefined()
    expect(ticks).toEqual([
      { value: 0, y: 100 },
      { value: 50, y: 50 },
      { value: 100, y: 0 },
    ])
  })

  it('barChartLayoutWithAPeriodBelowZeroTest', () => {
    const { columns, zero } = barChartLayout(
      [{ values: [75] }, { values: [-25], comparison: -10 }],
      SIZE,
      MEASURES,
    )

    expect(zero).toBe(75)
    expect(columns[0].segments[0]).toMatchObject({ y: 0, height: 75, round: 'top' })
    expect(columns[1].segments[0]).toMatchObject({ y: 75, height: 25, round: 'bottom' })
    expect(columns[1].comparison?.y).toBe(85)
  })

  it('barChartLayoutWithNothingAboveZeroTest', () => {
    const { columns, zero } = barChartLayout([{ values: [-50] }], SIZE, MEASURES)

    expect(zero).toBe(0)
    expect(columns[0].segments[0]).toMatchObject({ y: 0, height: 100, round: 'bottom' })
  })

  it('barChartLayoutWithOnlyZerosTest', () => {
    const { columns, zero, ticks } = barChartLayout(
      [{ values: [0], comparison: 0 }, { values: [0] }],
      SIZE,
      MEASURES,
    )

    expect(zero).toBe(100)
    expect(ticks).toEqual([{ value: 0, y: 100 }])
    expect(columns.flatMap(({ segments }) => segments)).toEqual([])
    expect(columns[0].comparison).toBeUndefined()
  })

  /** A month of 0.05 beside one of millions would be no pixel high and look like none at all. */
  it('barChartLayoutKeepsASmallValueVisibleTest', () => {
    const { columns } = barChartLayout([{ values: [2500000] }, { values: [0.05] }], SIZE, MEASURES)

    expect(columns[0].segments[0].height).toBe(100)
    expect(columns[1].segments[0]).toMatchObject({ y: 98, height: 2 })
  })

  /** The line of a small comparison lies over the small bar and not on it. */
  it('barChartLayoutKeepsASmallComparisonOffTheZeroLineTest', () => {
    const { columns } = barChartLayout(
      [{ values: [2500000] }, { values: [1200], comparison: 900 }, { values: [-5], comparison: -9 }],
      SIZE,
      MEASURES,
    )

    const zero = barChartLayout([{ values: [2500000] }, { values: [-9] }], SIZE, MEASURES).zero
    expect(columns[1].comparison?.y).toBeCloseTo(zero - 4)
    expect(columns[2].comparison?.y).toBeCloseTo(zero + 4)
  })

  /** Hours that are billed and hours that are not: one bar, a gap, only the end rounded. */
  it('barChartLayoutStacksTheSeriesTest', () => {
    const [{ segments }] = barChartLayout([{ values: [60, 40] }], SIZE, MEASURES).columns

    expect(segments).toEqual([
      expect.objectContaining({ series: 0, y: 40, height: 60, round: undefined }),
      expect.objectContaining({ series: 1, y: 0, height: 38, round: 'top' }),
    ])
  })

  it('barChartLayoutStacksOnBothSidesOfTheLineTest', () => {
    const { columns, zero } = barChartLayout([{ values: [50, -50] }], SIZE, MEASURES)

    expect(zero).toBe(50)
    expect(columns[0].segments).toEqual([
      expect.objectContaining({ series: 0, y: 0, height: 50, round: 'top' }),
      expect.objectContaining({ series: 1, y: 50, height: 50, round: 'bottom' }),
    ])
  })

  it('barChartLayoutKeepsTheLinesOfNarrowPeriodsApartTest', () => {
    const { columns } = barChartLayout(
      Array.from({ length: 12 }, () => ({ values: [1], comparison: 1 })),
      SIZE,
      MEASURES,
    )

    for (const { band, comparison } of columns) expect(comparison?.width).toBe(band.width - 2)
  })

  it('barChartLayoutOfACountTest', () => {
    const ticksWith = (unit?: number) =>
      barChartLayout([{ values: [1] }], SIZE, MEASURES, unit).ticks.map(({ value }) => value)

    expect(ticksWith()).toEqual([0, 0.5, 1])
    expect(ticksWith(1)).toEqual([0, 1])
  })

  it('barChartLayoutWithoutPeriodsTest', () => {
    expect(barChartLayout([], SIZE, MEASURES)).toEqual({
      ticks: [{ value: 0, y: 100 }],
      zero: 100,
      columns: [],
    })
  })

  /** However flat or high it is, there is a line beside the zero and never a pattern of them. */
  it('barChartLayoutLimitsItsLinesTest', () => {
    const linesAt = (height: number) =>
      barChartLayout([{ values: [60000] }], { width: 120, height }, MEASURES).ticks.length

    expect(linesAt(30)).toBe(2)
    expect(linesAt(5000)).toBeLessThanOrEqual(9)
  })
})

describe('barPath', () => {
  const segment = (round: BarSegment['round'], height = 50): BarSegment => ({
    series: 0,
    x: 10,
    y: 20,
    width: 20,
    height,
    round,
  })

  it('barPathTest', () => {
    expect(barPath(segment('top'), 4)).toBe('M10,70V24Q10,20 14,20H26Q30,20 30,24V70Z')
    expect(barPath(segment('bottom'), 4)).toBe('M10,20V66Q10,70 14,70H26Q30,70 30,66V20Z')
  })

  it('barPathOfAPieceInTheMiddleIsSquareTest', () => {
    expect(barPath(segment(undefined), 4)).toBe('M10,20H30V70H10Z')
  })

  it('barPathOfABarLowerThanItsRadiusTest', () => {
    expect(barPath(segment('top', 2), 4)).toBe('M10,22V22Q10,20 12,20H28Q30,20 30,22V22Z')
  })
})

describe('namedPeriods', () => {
  it('namedPeriodsWithRoomForAllTest', () => {
    expect(namedPeriods(3, 40, 30)).toEqual([true, true, true])
  })

  it('namedPeriodsLeaveOutAndKeepTheLastTest', () => {
    expect(namedPeriods(5, 20, 30)).toEqual([true, false, true, false, true])
    expect(namedPeriods(4, 20, 30)).toEqual([false, true, false, true])
  })

  it('namedPeriodsAtTheEdgesTest', () => {
    expect(namedPeriods(0, 20, 30)).toEqual([])
    expect(namedPeriods(2, 30, 30)).toEqual([true, true])
    expect(namedPeriods(3, 0, 30)).toEqual([false, false, true])
  })
})

describe('periodAt', () => {
  it('periodAtTest', () => {
    expect(periodAt(65, 120, 12)).toBe(6)
  })

  it('periodAtTheEdgesTest', () => {
    expect(periodAt(0, 120, 12)).toBe(0)
    expect(periodAt(119.9, 120, 12)).toBe(11)
  })

  it('periodAtBesideThePlotTest', () => {
    expect(periodAt(-1, 120, 12)).toBeUndefined()
    expect(periodAt(120, 120, 12)).toBeUndefined()
    expect(periodAt(0, 0, 12)).toBeUndefined()
  })
})

describe('periodAfterKey', () => {
  it('periodAfterKeyTest', () => {
    expect(periodAfterKey('ArrowRight', 4, 12)).toBe(5)
    expect(periodAfterKey('ArrowLeft', 4, 12)).toBe(3)
    expect(periodAfterKey('Home', 4, 12)).toBe(0)
    expect(periodAfterKey('End', 4, 12)).toBe(11)
  })

  it('periodAfterKeyStopsAtTheEndsTest', () => {
    expect(periodAfterKey('ArrowRight', 11, 12)).toBe(11)
    expect(periodAfterKey('ArrowLeft', 0, 12)).toBe(0)
  })

  it('periodAfterKeyWithNoneShownTest', () => {
    expect(periodAfterKey('ArrowLeft', undefined, 12)).toBe(10)
    expect(periodAfterKey('ArrowRight', undefined, 12)).toBe(11)
  })

  it('periodAfterAnotherKeyTest', () => {
    expect(periodAfterKey('Enter', 4, 12)).toBeUndefined()
  })
})
