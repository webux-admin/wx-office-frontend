import { describe, expect, it } from 'vitest'
import type { TimeGroup } from '../../lib/types'
import {
  hoursText,
  weekPeriods,
  weekToDateText,
  workedWeeks,
  workedWeeksFilter,
} from './workedWeeks'

/** One row of the answer, as much of it as a week is made of. */
const group = (period: string, billableMinutes: number, notBillableMinutes = 0) =>
  ({
    period,
    totals: {
      totalMinutes: billableMinutes + notBillableMinutes,
      billableMinutes,
      notBillableMinutes,
    },
  }) as TimeGroup

/** The numbers of the weeks as they stand under the bars. */
const weekNumbers = (today: string) =>
  weekPeriods(workedWeeks([], today)).map(({ short }) => Number(short))

describe('workedWeeksFilter', () => {
  it('workedWeeksFilterTest', () => {
    const { from, to } = workedWeeksFilter('2026-12-16')

    expect(from).toBe('2026-09-28')
    expect(to).toBe('2026-12-16')
  })

  /** The first day is a Monday, whatever day it is; otherwise the first week would be cut short. */
  it('workedWeeksFilterAtTheEndsOfAWeekTest', () => {
    expect(workedWeeksFilter('2026-12-14').from).toBe('2026-09-28')
    expect(workedWeeksFilter('2026-12-20').from).toBe('2026-09-28')
    expect(workedWeeksFilter('2026-12-21').from).toBe('2026-10-05')
  })

  /** Everybody, every customer, and whatever became of the times. */
  it('workedWeeksFilterLeavesNothingOutTest', () => {
    expect(workedWeeksFilter('2026-12-16')).toMatchObject({
      userIds: [],
      project: null,
      customer: null,
      service: null,
      states: [],
      search: '',
    })
  })
})

describe('workedWeeks', () => {
  it('workedWeeksTest', () => {
    const weeks = workedWeeks([group('2026-W40', 60, 5), group('2026-W51', 1605, 540)], '2026-12-20')

    expect(weeks).toHaveLength(12)
    expect(weeks[0]).toEqual({
      monday: '2026-09-28',
      billableMinutes: 60,
      notBillableMinutes: 5,
    })
    expect(weeks[11]).toEqual({
      monday: '2026-12-14',
      billableMinutes: 1605,
      notBillableMinutes: 540,
    })
  })

  /** The server leaves such a week out, and a gap would pass for a week that does not exist. */
  it('workedWeeksWithoutTimeTest', () => {
    const weeks = workedWeeks([group('2026-W51', 60)], '2026-12-20')

    expect(weeks[10]).toEqual({
      monday: '2026-12-07',
      billableMinutes: 0,
      notBillableMinutes: 0,
    })
    expect(workedWeeks([], '2026-12-20')).toHaveLength(12)
  })

  /** 2026 has 53 weeks. The last one ends on 3 January and belongs to 2026 all the same. */
  it('workedWeeksAtTheTurnOfALongYearTest', () => {
    const answer = [group('2026-W53', 120), group('2027-W01', 180)]

    expect(workedWeeks(answer, '2027-01-03').map(({ billableMinutes }) => billableMinutes)).toEqual([
      ...Array.from({ length: 11 }, () => 0),
      120,
    ])
    expect(workedWeeks(answer, '2027-01-04').slice(-2)).toEqual([
      { monday: '2026-12-28', billableMinutes: 120, notBillableMinutes: 0 },
      { monday: '2027-01-04', billableMinutes: 180, notBillableMinutes: 0 },
    ])
  })

  /** Week 1 of 2026 begins in 2025, and its name carries the year it counts in. */
  it('workedWeeksAtTheTurnOfAYearTest', () => {
    const answer = [group('2025-W52', 60), group('2026-W01', 120)]

    expect(workedWeeks(answer, '2025-12-31').slice(-2)).toEqual([
      { monday: '2025-12-22', billableMinutes: 60, notBillableMinutes: 0 },
      { monday: '2025-12-29', billableMinutes: 120, notBillableMinutes: 0 },
    ])
  })
})

describe('weekPeriods', () => {
  it('weekPeriodsTest', () => {
    const periods = weekPeriods([
      { monday: '2026-12-07', billableMinutes: 90, notBillableMinutes: 45 },
      { monday: '2026-12-14', billableMinutes: 0, notBillableMinutes: 0 },
    ])

    expect(periods).toEqual([
      {
        key: '2026-12-07',
        name: 'KW 50 · 7.–13. Dez. 2026',
        short: '50',
        values: [1.5, 0.75],
        note: 'Zusammen 2:15',
        incomplete: false,
      },
      {
        key: '2026-12-14',
        name: 'KW 51 · 14.–20. Dez. 2026',
        short: '51',
        values: [0, 0],
        note: 'Keine Zeit erfasst',
        incomplete: true,
      },
    ])
  })

  it('weekPeriodsAtTheTurnOfAYearTest', () => {
    expect(weekNumbers('2027-01-03')).toEqual([42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53])
    expect(weekNumbers('2027-01-06')).toEqual([43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 1])
    // 2025 has only 52.
    expect(weekNumbers('2026-01-06').slice(-3)).toEqual([52, 1, 2])
  })

  it('weekPeriodsOfNoWeekTest', () => {
    expect(weekPeriods([])).toEqual([])
  })
})

describe('hoursText', () => {
  it('hoursTextTest', () => {
    expect(hoursText(42.5)).toBe('42:30')
  })

  it('hoursTextAtTheEdgesTest', () => {
    expect(hoursText(0)).toBe('0:00')
    expect(hoursText(1 / 60)).toBe('0:01')
    // A third of an hour is no finite number, and its minutes are whole all the same.
    expect(hoursText(20 / 60)).toBe('0:20')
    expect(hoursText(1234.25)).toBe('1234:15')
  })
})

describe('weekToDateText', () => {
  it('weekToDateTextTest', () => {
    expect(weekToDateText('2026-12-17')).toBe('KW 51, 14.12.2026 bis 17.12.2026')
  })

  it('weekToDateTextOnAMondayTest', () => {
    expect(weekToDateText('2026-12-14')).toBe('KW 51, 14.12.2026')
  })

  it('weekToDateTextAtTheTurnOfTheYearTest', () => {
    expect(weekToDateText('2027-01-02')).toBe('KW 53, 28.12.2026 bis 02.01.2027')
  })
})
