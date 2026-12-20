import { describe, expect, it } from 'vitest'
import {
  COMPARISON_OPTIONS,
  DEFAULT_CHOICE,
  GROUPING_OPTIONS,
  PERIOD_OPTIONS,
  STATISTICS_ACCESS,
  STATISTICS_PATH,
  creditNoteCountText,
  directionOf,
  invoiceCountText,
  isAskable,
  moneyText,
  nothingInvoiced,
  nothingToCompare,
  rangeText,
  salesOverviewKey,
  salesOverviewUrl,
  sectionDays,
  sectionName,
  sectionShort,
  signedAmount,
  signedCount,
  spanText,
  statisticsChoiceOf,
  statisticsGroupingOf,
  statisticsRangeQuery,
  statisticsRegisters,
  statisticsSearchOf,
  trendRowName,
  type StatisticsChoice,
} from './statistics'
import type { SalesTrendSection, StatisticsPeriod } from './types'

const params = (search: string) => new URLSearchParams(search)

const section = (from: string, to: string, more: Partial<SalesTrendSection> = {}) => ({
  from,
  to,
  running: false,
  revenue: 1250,
  invoices: 3,
  ...more,
})

/** 10 to 24 March against the same days of the year before. */
const NAMED: StatisticsChoice = {
  period: 'CUSTOM',
  from: '2026-03-10',
  to: '2026-03-24',
  compare: 'CUSTOM',
  compareFrom: '2025-03-10',
  compareTo: '2025-03-24',
}

describe('STATISTICS_ACCESS', () => {
  /** Both rights and the switch: what every endpoint of the statistics asks for. */
  it('statisticsAccessTest', () => {
    expect(STATISTICS_PATH).toBe('/statistik')
    expect(STATISTICS_ACCESS).toEqual({
      permissions: ['REPORT_VIEW', 'INVOICE_READ'],
      module: 'STATISTICS',
    })
  })
})

describe('statisticsChoiceOf', () => {
  it('statisticsChoiceOfTest', () => {
    expect(statisticsChoiceOf(params('zeitraum=letztes-quartal&vergleich=vorperiode'))).toEqual({
      ...DEFAULT_CHOICE,
      period: 'LAST_QUARTER',
      compare: 'PREVIOUS_PERIOD',
    })
  })

  /** The plain address of the menu entry: the running fiscal year against the year before. */
  it('statisticsChoiceOfWithoutParametersTest', () => {
    expect(statisticsChoiceOf(params(''))).toEqual(DEFAULT_CHOICE)
    expect(DEFAULT_CHOICE.period).toBe('THIS_FISCAL_YEAR')
    expect(DEFAULT_CHOICE.compare).toBe('PREVIOUS_YEAR')
  })

  /** Every preset the selection offers survives the way through the address. */
  it('statisticsChoiceOfEveryPresetTest', () => {
    for (const { value } of PERIOD_OPTIONS.filter((option) => option.value !== 'CUSTOM')) {
      const choice: StatisticsChoice = { ...DEFAULT_CHOICE, period: value }

      expect(statisticsChoiceOf(statisticsSearchOf(choice, undefined))).toEqual(choice)
    }
    for (const { value } of COMPARISON_OPTIONS.filter((option) => option.value !== 'CUSTOM')) {
      const choice: StatisticsChoice = { ...DEFAULT_CHOICE, compare: value }

      expect(statisticsChoiceOf(statisticsSearchOf(choice, undefined))).toEqual(choice)
    }
  })

  it('statisticsChoiceOfWithNamedDaysTest', () => {
    expect(
      statisticsChoiceOf(
        params(
          'zeitraum=frei&von=2026-03-10&bis=2026-03-24&vergleich=frei' +
            '&vergleichVon=2025-03-10&vergleichBis=2025-03-24',
        ),
      ),
    ).toEqual(NAMED)
  })

  /** A day belongs to «Frei»: beside a preset the backend would refuse it. */
  it('statisticsChoiceOfDropsDaysBesideAPresetTest', () => {
    expect(
      statisticsChoiceOf(
        params('zeitraum=letzter-monat&von=2026-03-10&bis=2026-03-24&vergleichVon=2025-03-10'),
      ),
    ).toEqual({ ...DEFAULT_CHOICE, period: 'LAST_MONTH' })
  })

  /** An address typed by hand: an unknown word is nothing chosen, a half day no day. */
  it('statisticsChoiceOfWithUnknownValuesTest', () => {
    expect(statisticsChoiceOf(params('zeitraum=naechstes-jahr&vergleich=budget'))).toEqual(
      DEFAULT_CHOICE,
    )
    expect(statisticsChoiceOf(params('zeitraum=frei&von=10.03.2026&bis=2026-03'))).toEqual({
      ...DEFAULT_CHOICE,
      period: 'CUSTOM',
    })
    // The codes of the backend are not the words of the address.
    expect(statisticsChoiceOf(params('zeitraum=LAST_MONTH')).period).toBe('THIS_FISCAL_YEAR')
  })
})

describe('statisticsGroupingOf', () => {
  it('statisticsGroupingOfTest', () => {
    expect(statisticsGroupingOf(params('einteilung=woche'))).toBe('WEEK')
    for (const { value } of GROUPING_OPTIONS) {
      expect(statisticsGroupingOf(statisticsSearchOf(DEFAULT_CHOICE, value))).toBe(value)
    }
  })

  it('statisticsGroupingOfWithoutOrWithUnknownValueTest', () => {
    expect(statisticsGroupingOf(params(''))).toBeUndefined()
    expect(statisticsGroupingOf(params('einteilung=stunde'))).toBeUndefined()
  })
})

describe('statisticsSearchOf', () => {
  it('statisticsSearchOfTest', () => {
    expect(
      statisticsSearchOf(
        { ...DEFAULT_CHOICE, period: 'LAST_QUARTER', compare: 'PREVIOUS_PERIOD' },
        'MONTH',
      ).toString(),
    ).toBe('zeitraum=letztes-quartal&vergleich=vorperiode&einteilung=monat')
  })

  /** What is the default is left out: the address of the menu entry stays the plain one. */
  it('statisticsSearchOfTheDefaultTest', () => {
    expect(statisticsSearchOf(DEFAULT_CHOICE, undefined).toString()).toBe('')
  })

  it('statisticsSearchOfNamedDaysTest', () => {
    expect(statisticsSearchOf(NAMED, undefined).toString()).toBe(
      'zeitraum=frei&von=2026-03-10&bis=2026-03-24&vergleich=frei' +
        '&vergleichVon=2025-03-10&vergleichBis=2025-03-24',
    )
  })

  /** A day somebody has not chosen yet is not written, and one beside a preset never. */
  it('statisticsSearchOfWithMissingDaysTest', () => {
    expect(
      statisticsSearchOf({ ...NAMED, to: '', compareTo: '' }, undefined).toString(),
    ).toBe('zeitraum=frei&von=2026-03-10&vergleich=frei&vergleichVon=2025-03-10')
    expect(
      statisticsSearchOf({ ...NAMED, period: 'THIS_MONTH', compare: 'NONE' }, undefined).toString(),
    ).toBe('zeitraum=dieser-monat&vergleich=kein')
  })
})

describe('isAskable', () => {
  it('isAskableTest', () => {
    expect(isAskable(DEFAULT_CHOICE)).toBe(true)
    expect(isAskable(NAMED)).toBe(true)
  })

  /** The last day of a named comparison may be left out: it is then as long as the period. */
  it('isAskableWithoutTheEndOfTheComparisonTest', () => {
    expect(isAskable({ ...NAMED, compareTo: '' })).toBe(true)
  })

  it('isAskableWithAMissingDayTest', () => {
    expect(isAskable({ ...NAMED, from: '' })).toBe(false)
    expect(isAskable({ ...NAMED, to: '' })).toBe(false)
    expect(isAskable({ ...NAMED, compareFrom: '' })).toBe(false)
  })
})

describe('statisticsRangeQuery', () => {
  it('statisticsRangeQueryTest', () => {
    expect(statisticsRangeQuery(DEFAULT_CHOICE).toString()).toBe(
      'period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR',
    )
  })

  it('statisticsRangeQueryForEveryPresetTest', () => {
    const presets: StatisticsPeriod[] = [
      'THIS_MONTH',
      'LAST_MONTH',
      'THIS_QUARTER',
      'LAST_QUARTER',
      'THIS_FISCAL_YEAR',
      'LAST_FISCAL_YEAR',
      'LAST_12_MONTHS',
    ]
    for (const period of presets) {
      expect(statisticsRangeQuery({ ...DEFAULT_CHOICE, period }).toString()).toBe(
        `period=${period}&compare=PREVIOUS_YEAR`,
      )
    }
  })

  it('statisticsRangeQueryWithNamedDaysTest', () => {
    expect(statisticsRangeQuery(NAMED).toString()).toBe(
      'period=CUSTOM&from=2026-03-10&to=2026-03-24&compare=CUSTOM' +
        '&compareFrom=2025-03-10&compareTo=2025-03-24',
    )
    expect(statisticsRangeQuery({ ...NAMED, compareTo: '' }).toString()).toBe(
      'period=CUSTOM&from=2026-03-10&to=2026-03-24&compare=CUSTOM&compareFrom=2025-03-10',
    )
  })

  /** Days left over in the choice never go out beside a preset: the backend answers 400. */
  it('statisticsRangeQueryDropsDaysBesideAPresetTest', () => {
    expect(
      statisticsRangeQuery({ ...NAMED, period: 'LAST_MONTH', compare: 'NONE' }).toString(),
    ).toBe('period=LAST_MONTH&compare=NONE')
  })
})

describe('salesOverviewUrl', () => {
  it('salesOverviewUrlTest', () => {
    expect(salesOverviewUrl(4, DEFAULT_CHOICE, undefined)).toBe(
      '/api/tenants/4/statistics/sales?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR',
    )
    expect(salesOverviewUrl(4, { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }, 'WEEK')).toBe(
      '/api/tenants/4/statistics/sales?period=LAST_MONTH&compare=PREVIOUS_YEAR&groupBy=WEEK',
    )
  })

  /** One answer per question: another period, another size or another tenant is another key. */
  it('salesOverviewKeyTest', () => {
    const key = salesOverviewKey(4, DEFAULT_CHOICE, undefined)

    expect(salesOverviewKey(4, { ...DEFAULT_CHOICE }, undefined)).toEqual(key)
    expect(salesOverviewKey(5, DEFAULT_CHOICE, undefined)).not.toEqual(key)
    expect(salesOverviewKey(4, DEFAULT_CHOICE, 'MONTH')).not.toEqual(key)
    expect(salesOverviewKey(4, { ...DEFAULT_CHOICE, compare: 'NONE' }, undefined)).not.toEqual(key)
  })
})

describe('statisticsRegisters', () => {
  /** The link of a register carries the period on. */
  it('statisticsRegistersTest', () => {
    expect(statisticsRegisters('?zeitraum=letzter-monat')).toEqual([
      { href: '/statistik?zeitraum=letzter-monat', label: 'Übersicht' },
    ])
    expect(statisticsRegisters('')).toEqual([{ href: '/statistik', label: 'Übersicht' }])
  })
})

describe('rangeText', () => {
  it('rangeTextTest', () => {
    expect(
      rangeText({
        period: 'THIS_FISCAL_YEAR',
        from: '2026-01-01',
        to: '2026-12-20',
        compare: 'PREVIOUS_YEAR',
        compareFrom: '2025-01-01',
        compareTo: '2025-12-20',
        today: '2026-12-20',
      }),
    ).toBe('01.01.2026 – 20.12.2026, verglichen mit 01.01.2025 – 20.12.2025')
  })

  it('rangeTextWithoutAComparisonTest', () => {
    expect(
      rangeText({
        period: 'LAST_MONTH',
        from: '2026-11-01',
        to: '2026-11-30',
        compare: 'NONE',
        today: '2026-12-20',
      }),
    ).toBe('01.11.2026 – 30.11.2026')
  })

  /** One day is one date, not a span from a day to itself. */
  it('spanTextOfOneDayTest', () => {
    expect(spanText('2027-01-01', '2027-01-01')).toBe('01.01.2027')
    expect(spanText('2026-12-01', '2026-12-20')).toBe('01.12.2026 – 20.12.2026')
  })
})

describe('sectionName', () => {
  it('sectionNameTest', () => {
    const november = section('2026-11-01', '2026-11-30')

    expect(sectionName(november, 'MONTH')).toBe('November 2026')
    expect(sectionShort(november, 'MONTH')).toBe('Nov')
    expect(sectionDays(november, 'MONTH')).toBe('01.11.2026 – 30.11.2026')
  })

  it('sectionNameForEveryGroupingTest', () => {
    const day = section('2026-11-03', '2026-11-03')

    expect(sectionName(day, 'DAY')).toBe('03.11.2026')
    expect(sectionShort(day, 'DAY')).toBe('3.11.')
    expect(sectionDays(day, 'DAY')).toBeUndefined()
    expect(sectionName(section('2026-11-23', '2026-11-29'), 'WEEK')).toBe('KW 48 2026')
    expect(sectionShort(section('2026-11-23', '2026-11-29'), 'WEEK')).toBe('KW 48')
    expect(sectionName(section('2026-10-01', '2026-12-20'), 'QUARTER')).toBe('4. Quartal 2026')
    expect(sectionShort(section('2026-10-01', '2026-12-20'), 'QUARTER')).toBe('Q4')
    expect(sectionName(section('2026-01-01', '2026-03-31'), 'QUARTER')).toBe('1. Quartal 2026')
    expect(sectionName(section('2026-01-01', '2026-12-20'), 'YEAR')).toBe('2026')
    expect(sectionShort(section('2026-01-01', '2026-12-20'), 'YEAR')).toBe('2026')
  })

  /**
   * The week counts in the year of its Thursday: 28 December 2026 to 3 January 2027 is week 53 of
   * 2026, and a week cut off at 1 January 2027 is still that week.
   */
  it('sectionNameOfAWeekOverNewYearTest', () => {
    expect(sectionName(section('2026-12-28', '2027-01-03'), 'WEEK')).toBe('KW 53 2026')
    expect(sectionName(section('2027-01-01', '2027-01-03'), 'WEEK')).toBe('KW 53 2026')
    expect(sectionName(section('2027-01-04', '2027-01-10'), 'WEEK')).toBe('KW 1 2027')
    expect(sectionName(section('2024-12-30', '2025-01-05'), 'WEEK')).toBe('KW 1 2025')
  })

  /** A section cut off at the edge of the period keeps its name; its days say where it ends. */
  it('sectionDaysOfACutSectionTest', () => {
    const december = section('2026-12-01', '2026-12-20', { running: true })

    expect(sectionName(december, 'MONTH')).toBe('Dezember 2026')
    expect(sectionDays(december, 'MONTH')).toBe('01.12.2026 – 20.12.2026')
  })
})

describe('trendRowName', () => {
  it('trendRowNameTest', () => {
    expect(
      trendRowName(
        {
          section: section('2026-11-01', '2026-11-30'),
          comparison: section('2025-11-01', '2025-11-30'),
        },
        'MONTH',
      ),
    ).toBe('November 2026')
  })

  /** A longer comparison: the period has no section there, and the row says whose it is. */
  it('trendRowNameWithoutASectionTest', () => {
    expect(trendRowName({ comparison: section('2025-08-01', '2025-08-31') }, 'MONTH')).toBe(
      'Nur Vergleich: August 2025',
    )
    expect(trendRowName({}, 'MONTH')).toBe('')
  })
})

describe('invoiceCountText', () => {
  it('invoiceCountTextTest', () => {
    expect(invoiceCountText(12)).toBe('12 Rechnungen')
    expect(creditNoteCountText(3)).toBe('3 Gutschriften')
  })

  it('invoiceCountTextAtTheEdgesTest', () => {
    expect(invoiceCountText(0)).toBe('Keine Rechnung')
    expect(invoiceCountText(1)).toBe('1 Rechnung')
    expect(invoiceCountText(1250)).toBe('1’250 Rechnungen')
    expect(creditNoteCountText(0)).toBe('Keine Gutschrift')
    expect(creditNoteCountText(1)).toBe('1 Gutschrift')
  })
})

describe('signedAmount', () => {
  it('signedAmountTest', () => {
    expect(signedAmount(350)).toBe('+350.00')
    expect(signedCount(2)).toBe('+2')
    expect(moneyText('CHF', 1250)).toBe('CHF 1’250.00')
  })

  it('signedAmountBelowAndAtZeroTest', () => {
    expect(signedAmount(-1200.5)).toBe('-1’200.50')
    expect(signedAmount(0)).toBe('0.00')
    expect(signedCount(-1)).toBe('-1')
    expect(signedCount(0)).toBe('0')
  })
})

describe('directionOf', () => {
  it('directionOfTest', () => {
    expect(directionOf({ value: 1250, comparison: 900, change: 350, changePercent: 38.9 })).toBe(
      'up',
    )
    expect(directionOf({ value: 800, comparison: 1000, change: -200, changePercent: -20 })).toBe(
      'down',
    )
  })

  it('directionOfNoChangeTest', () => {
    expect(directionOf({ value: 0, comparison: 0, change: 0 })).toBe('level')
  })

  /** Without a comparison, or without a value, there is no direction to show. */
  it('directionOfWithoutAChangeTest', () => {
    expect(directionOf({ value: 1250 })).toBeUndefined()
    expect(directionOf({ comparison: 900 })).toBeUndefined()
    expect(directionOf({})).toBeUndefined()
  })
})

describe('nothingInvoiced', () => {
  it('nothingInvoicedTest', () => {
    expect(nothingInvoiced({ value: 3 }, { value: 0 })).toBe(false)
    expect(nothingInvoiced({ value: 0 }, { value: 0 })).toBe(true)
  })

  /** A Gutschrift alone is something: the revenue is below zero, and the screen shows it. */
  it('nothingInvoicedWithAGutschriftOnlyTest', () => {
    expect(nothingInvoiced({ value: 0 }, { value: 1 })).toBe(false)
  })

  it('nothingToCompareTest', () => {
    expect(nothingToCompare({ value: 0, comparison: 2 }, { value: 0, comparison: 0 })).toBe(false)
    expect(nothingToCompare({ value: 0, comparison: 0 }, { value: 0, comparison: 0 })).toBe(true)
    expect(nothingToCompare({ value: 3 }, { value: 0 })).toBe(true)
  })
})
