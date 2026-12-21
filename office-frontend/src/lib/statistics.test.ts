import { describe, expect, it } from 'vitest'
import {
  COMPARISON_OPTIONS,
  DEFAULT_CHOICE,
  DEFAULT_INVOICE_LIST,
  DEFAULT_RANKING,
  GROUPING_OPTIONS,
  INVOICE_STATE_LABELS,
  INVOICE_STATE_OPTIONS,
  NO_INVOICE_IN_STATE,
  PERIOD_OPTIONS,
  RANKING_SEARCH_MAX,
  STATISTICS_ACCESS,
  STATISTICS_CUSTOMERS_PATH,
  STATISTICS_INVOICES_PATH,
  STATISTICS_PATH,
  STATISTICS_PRODUCTS_PATH,
  STATISTICS_RIGHTS,
  WITHOUT_PRODUCT_HINTS,
  WITHOUT_PRODUCT_LABELS,
  comparedCountText,
  creditNoteCountText,
  daysToPaymentText,
  directionOf,
  formatDays,
  invoiceCountOf,
  invoiceCountText,
  invoiceExportUrl,
  invoiceListChoiceOf,
  invoiceListKey,
  invoiceListUrl,
  invoiceSearchOf,
  invoiceSummaryKey,
  invoiceSummaryUrl,
  invoicesOfCustomerPath,
  isAskable,
  isRangeCompared,
  moneyText,
  nothingInvoiced,
  nothingToCompare,
  quantityText,
  rangeText,
  rankingChoiceOf,
  rankingExportUrl,
  rankingKey,
  rankingSearchOf,
  rankingTotalOf,
  rankingUrl,
  salesExportUrl,
  salesOverviewKey,
  salesOverviewUrl,
  sectionDays,
  sectionName,
  sectionShort,
  shareBarWidth,
  shareText,
  signedAmount,
  signedCount,
  signedDays,
  spanText,
  statisticsChoiceOf,
  statisticsGroupingOf,
  statisticsRangeQuery,
  statisticsRegisters,
  statisticsSearchOf,
  trendRowName,
  type InvoiceListChoice,
  type RankingChoice,
  type StatisticsChoice,
} from './statistics'
import type {
  ComparedFigure,
  InvoiceStateChoice,
  InvoiceSummaryInCurrency,
  RevenueWithoutProductKind,
  StatisticsRange,
  SalesTrendSection,
  StatisticsPeriod,
} from './types'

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

  /** The export asks for a third right, and the menu entry does not: the screen opens without it. */
  it('statisticsRightsTest', () => {
    expect(STATISTICS_RIGHTS).toEqual({
      view: 'REPORT_VIEW',
      invoices: 'INVOICE_READ',
      export: 'DATA_EXPORT',
    })
    expect(STATISTICS_ACCESS.permissions).not.toContain(STATISTICS_RIGHTS.export)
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

describe('salesExportUrl', () => {
  /** The file of the overview is asked like the overview: same period, same size of a section. */
  it('salesExportUrlTest', () => {
    expect(salesExportUrl(4, { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }, 'WEEK')).toBe(
      '/api/tenants/4/statistics/sales.csv?period=LAST_MONTH&compare=PREVIOUS_YEAR&groupBy=WEEK',
    )
  })

  /** Without a chosen size none is sent: the server chooses, as for the screen. */
  it('salesExportUrlWithoutAGroupingTest', () => {
    expect(salesExportUrl(4, DEFAULT_CHOICE, undefined)).toBe(
      '/api/tenants/4/statistics/sales.csv?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR',
    )
  })

  /** Named days travel into the file, those of the comparison too. */
  it('salesExportUrlOfNamedDaysTest', () => {
    expect(salesExportUrl(4, NAMED, 'DAY')).toBe(
      `/api/tenants/4/statistics/sales.csv?${statisticsRangeQuery(NAMED).toString()}&groupBy=DAY`,
    )
    expect(salesExportUrl(4, NAMED, 'DAY')).toContain('from=')
  })
})

describe('statisticsRegisters', () => {
  /** The link of a register carries the period on. */
  it('statisticsRegistersTest', () => {
    expect(statisticsRegisters('?zeitraum=letzter-monat&vergleich=vorperiode')).toEqual([
      { href: '/statistik?zeitraum=letzter-monat&vergleich=vorperiode', label: 'Übersicht' },
      {
        href: '/statistik/rechnungen?zeitraum=letzter-monat&vergleich=vorperiode',
        label: 'Rechnungen',
      },
      { href: '/statistik/kunden?zeitraum=letzter-monat&vergleich=vorperiode', label: 'Kunden' },
      {
        href: '/statistik/produkte?zeitraum=letzter-monat&vergleich=vorperiode',
        label: 'Produkte',
      },
    ])
  })

  /** The plain address stays plain. */
  it('statisticsRegistersWithoutAChoiceTest', () => {
    expect(statisticsRegisters('')).toEqual([
      { href: '/statistik', label: 'Übersicht' },
      { href: '/statistik/rechnungen', label: 'Rechnungen' },
      { href: '/statistik/kunden', label: 'Kunden' },
      { href: '/statistik/produkte', label: 'Produkte' },
    ])
    expect(STATISTICS_INVOICES_PATH).toBe('/statistik/rechnungen')
    expect(STATISTICS_CUSTOMERS_PATH).toBe('/statistik/kunden')
    expect(STATISTICS_PRODUCTS_PATH).toBe('/statistik/produkte')
  })

  /** Named days travel too, with their comparison. */
  it('statisticsRegistersWithNamedDaysTest', () => {
    const search =
      '?zeitraum=frei&von=2026-03-10&bis=2026-03-24&vergleich=frei&vergleichVon=2025-03-10'

    expect(statisticsRegisters(search).map(({ href }) => href)).toEqual([
      `/statistik${search}`,
      `/statistik/rechnungen${search}`,
      `/statistik/kunden${search}`,
      `/statistik/produkte${search}`,
    ])
  })

  /**
   * What a register chose for itself stays behind: the size of a section says nothing to the
   * list, and a state, a page or a search term says nothing to the trend.
   */
  it('statisticsRegistersLeaveTheChoicesOfARegisterBehindTest', () => {
    const search =
      '?zeitraum=letzter-monat&einteilung=woche&zustand=offen&seite=3&sortierung=offen-ab&waehrung=EUR&kunde=42&suche=Meier'

    expect(statisticsRegisters(search).map(({ href }) => href)).toEqual([
      '/statistik?zeitraum=letzter-monat',
      '/statistik/rechnungen?zeitraum=letzter-monat',
      '/statistik/kunden?zeitraum=letzter-monat',
      '/statistik/produkte?zeitraum=letzter-monat',
    ])
  })
})

const RANKED: RankingChoice = {
  search: 'Meier',
  page: 2,
  sort: 'change,asc',
  currency: 'EUR',
}

describe('rankingChoiceOf', () => {
  /** A link somebody passed on: term, page, order and currency of the customers. */
  it('rankingChoiceOfTest', () => {
    expect(
      rankingChoiceOf(
        params('zeitraum=letzter-monat&suche=Meier&seite=3&sortierung=abweichung-auf&waehrung=eur'),
        'customers',
      ),
    ).toEqual(RANKED)
  })

  /** Each ranking reads its own sort keys, in both directions. */
  it('rankingChoiceOfEverySortKeyTest', () => {
    const customers: [string, string][] = [
      ['umsatz-auf', 'revenue,asc'],
      ['name-ab', 'name,desc'],
      ['rechnungen-ab', 'invoices,desc'],
      ['abweichung-ab', 'change,desc'],
    ]
    const products: [string, string][] = [
      ['umsatz-auf', 'revenue,asc'],
      ['name-auf', 'name,asc'],
      ['nummer-ab', 'productNumber,desc'],
      ['menge-ab', 'quantity,desc'],
      ['abweichung-auf', 'change,asc'],
    ]
    for (const [word, sort] of customers) {
      expect(rankingChoiceOf(params(`sortierung=${word}`), 'customers').sort).toBe(sort)
    }
    for (const [word, sort] of products) {
      expect(rankingChoiceOf(params(`sortierung=${word}`), 'products').sort).toBe(sort)
    }
  })

  /** The plain address: no term, the first page, the largest revenue first, the server's currency. */
  it('rankingChoiceOfWithoutParametersTest', () => {
    expect(rankingChoiceOf(params(''), 'customers')).toEqual(DEFAULT_RANKING)
    expect(rankingChoiceOf(params(''), 'products')).toEqual({
      search: '',
      page: 0,
      sort: 'revenue,desc',
      currency: undefined,
    })
  })

  /**
   * What the screen does not know is read as nothing chosen — a sort key of the other ranking
   * too, so an address typed by hand never ends in a refusal of the server.
   */
  it('rankingChoiceOfWithUnknownWordsTest', () => {
    expect(rankingChoiceOf(params('sortierung=menge-ab'), 'customers').sort).toBe('revenue,desc')
    expect(rankingChoiceOf(params('sortierung=rechnungen-ab'), 'products').sort).toBe(
      'revenue,desc',
    )
    expect(rankingChoiceOf(params('sortierung=umsatz-quer'), 'products').sort).toBe('revenue,desc')
    expect(rankingChoiceOf(params('seite=0'), 'customers').page).toBe(0)
    expect(rankingChoiceOf(params('seite=-2'), 'customers').page).toBe(0)
    expect(rankingChoiceOf(params('seite=zwei'), 'customers').page).toBe(0)
    expect(rankingChoiceOf(params('waehrung=Franken'), 'customers').currency).toBeUndefined()
  })

  /** A term is trimmed and cut where the server would refuse it. */
  it('rankingChoiceOfATermTooLongTest', () => {
    expect(rankingChoiceOf(params('suche=%20%20Meier%20AG%20'), 'customers').search).toBe('Meier AG')
    expect(rankingChoiceOf(params('suche=%20%20'), 'customers').search).toBe('')
    expect(
      rankingChoiceOf(params(`suche=${'x'.repeat(RANKING_SEARCH_MAX + 20)}`), 'products').search,
    ).toHaveLength(RANKING_SEARCH_MAX)
  })
})

describe('rankingSearchOf', () => {
  it('rankingSearchOfTest', () => {
    const choice: StatisticsChoice = { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }

    expect(rankingSearchOf(choice, RANKED, 'customers').toString()).toBe(
      'zeitraum=letzter-monat&waehrung=EUR&suche=Meier&sortierung=abweichung-auf&seite=3',
    )
    expect(
      rankingSearchOf(choice, { ...RANKED, sort: 'quantity,desc' }, 'products').get('sortierung'),
    ).toBe('menge-ab')
  })

  /** What is the default is left out, so the address of the register stays the plain one. */
  it('rankingSearchOfTheDefaultTest', () => {
    expect(rankingSearchOf(DEFAULT_CHOICE, DEFAULT_RANKING, 'customers').toString()).toBe('')
    expect(rankingSearchOf(DEFAULT_CHOICE, DEFAULT_RANKING, 'products').toString()).toBe('')
  })

  /** A sort key the ranking does not know is not written. */
  it('rankingSearchOfWithAnUnknownSortKeyTest', () => {
    expect(
      rankingSearchOf(DEFAULT_CHOICE, { ...DEFAULT_RANKING, sort: 'quantity,desc' }, 'customers')
        .toString(),
    ).toBe('')
  })

  /** What was written is read back the same. */
  it('rankingSearchOfIsReadBackTest', () => {
    expect(
      rankingChoiceOf(rankingSearchOf(DEFAULT_CHOICE, RANKED, 'customers'), 'customers'),
    ).toEqual(RANKED)
  })
})

describe('invoicesOfCustomerPath', () => {
  /** The jump from a customer of the ranking: the same period, that customer, that currency. */
  it('invoicesOfCustomerPathTest', () => {
    const choice: StatisticsChoice = { ...DEFAULT_CHOICE, period: 'LAST_QUARTER', compare: 'NONE' }

    expect(invoicesOfCustomerPath(choice, 42, 'CHF')).toBe(
      '/statistik/rechnungen?zeitraum=letztes-quartal&vergleich=kein&kunde=42&waehrung=CHF',
    )
  })

  /** Named days travel along, and the register «Rechnungen» reads the customer back. */
  it('invoicesOfCustomerPathWithNamedDaysTest', () => {
    const choice: StatisticsChoice = {
      ...DEFAULT_CHOICE,
      period: 'CUSTOM',
      from: '2026-03-10',
      to: '2026-03-24',
    }
    const path = invoicesOfCustomerPath(choice, 7, undefined)

    expect(path).toBe('/statistik/rechnungen?zeitraum=frei&von=2026-03-10&bis=2026-03-24&kunde=7')
    expect(invoiceListChoiceOf(params(path.split('?')[1]))).toEqual({
      ...DEFAULT_INVOICE_LIST,
      partnerId: 7,
    })
  })
})

describe('rankingUrl', () => {
  it('rankingUrlTest', () => {
    const choice: StatisticsChoice = { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }

    expect(rankingUrl(4, 'customers', choice, RANKED)).toBe(
      '/api/tenants/4/statistics/customers?period=LAST_MONTH&compare=PREVIOUS_YEAR&currency=EUR&search=Meier&page=2&size=50&sort=change%2Casc',
    )
    expect(rankingUrl(4, 'products', choice, RANKED)).toBe(
      '/api/tenants/4/statistics/products?period=LAST_MONTH&compare=PREVIOUS_YEAR&currency=EUR&search=Meier&page=2&size=50&sort=change%2Casc',
    )
  })

  /** Without a term and a currency neither is sent: the server takes its first currency. */
  it('rankingUrlWithoutSearchAndCurrencyTest', () => {
    expect(rankingUrl(4, 'customers', DEFAULT_CHOICE, DEFAULT_RANKING)).toBe(
      '/api/tenants/4/statistics/customers?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR&page=0&size=50&sort=revenue%2Cdesc',
    )
  })

  /** The file takes term, order and the currency on screen, and no page: it holds every row. */
  it('rankingExportUrlTest', () => {
    const choice: StatisticsChoice = { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }

    expect(rankingExportUrl(4, 'customers', choice, RANKED, 'EUR')).toBe(
      '/api/tenants/4/statistics/customers.csv?period=LAST_MONTH&compare=PREVIOUS_YEAR&currency=EUR&search=Meier&sort=change%2Casc',
    )
    expect(rankingExportUrl(4, 'products', choice, RANKED, 'EUR')).toBe(
      '/api/tenants/4/statistics/products.csv?period=LAST_MONTH&compare=PREVIOUS_YEAR&currency=EUR&search=Meier&sort=change%2Casc',
    )
  })

  /**
   * Without a term none is sent. The currency is the one the server listed, also where the
   * address names none: the file is the ranking on screen, not the first currency of another day.
   */
  it('rankingExportUrlWithoutSearchTest', () => {
    expect(rankingExportUrl(4, 'customers', DEFAULT_CHOICE, DEFAULT_RANKING, 'CHF')).toBe(
      '/api/tenants/4/statistics/customers.csv?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR&currency=CHF&sort=revenue%2Cdesc',
    )
    expect(
      rankingExportUrl(4, 'products', DEFAULT_CHOICE, { ...DEFAULT_RANKING, page: 7 }, 'CHF'),
    ).not.toContain('page=')
  })

  /** One key per question: tenant, ranking, period, term, page, order and currency. */
  it('rankingKeyTest', () => {
    const key = rankingKey(4, 'customers', DEFAULT_CHOICE, DEFAULT_RANKING)

    expect(rankingKey(4, 'customers', { ...DEFAULT_CHOICE }, { ...DEFAULT_RANKING })).toEqual(key)
    expect(rankingKey(5, 'customers', DEFAULT_CHOICE, DEFAULT_RANKING)).not.toEqual(key)
    expect(rankingKey(4, 'products', DEFAULT_CHOICE, DEFAULT_RANKING)).not.toEqual(key)
    expect(
      rankingKey(4, 'customers', { ...DEFAULT_CHOICE, compare: 'NONE' }, DEFAULT_RANKING),
    ).not.toEqual(key)
    for (const change of [{ search: 'M' }, { page: 1 }, { sort: 'name,asc' }, { currency: 'EUR' }]) {
      expect(
        rankingKey(4, 'customers', DEFAULT_CHOICE, { ...DEFAULT_RANKING, ...change }),
      ).not.toEqual(key)
    }
  })
})

describe('isRangeCompared', () => {
  const range: StatisticsRange = {
    period: 'THIS_QUARTER',
    from: '2026-10-01',
    to: '2026-12-20',
    compare: 'PREVIOUS_YEAR',
    compareFrom: '2025-10-01',
    compareTo: '2025-12-20',
    today: '2026-12-20',
  }

  it('isRangeComparedTest', () => {
    expect(isRangeCompared(range)).toBe(true)
  })

  /** Without a comparison the server names no days of one. */
  it('isRangeComparedWithoutAComparisonTest', () => {
    expect(
      isRangeCompared({ ...range, compare: 'NONE', compareFrom: undefined, compareTo: undefined }),
    ).toBe(false)
    expect(isRangeCompared({ ...range, compareTo: undefined })).toBe(false)
  })
})

describe('rankingTotalOf', () => {
  const francs = { currencyCode: 'CHF', revenue: { value: 12500 } }
  const euros = { currencyCode: 'EUR', revenue: { value: 800 } }
  const range: StatisticsRange = {
    period: 'THIS_QUARTER',
    from: '2026-10-01',
    to: '2026-12-20',
    compare: 'NONE',
    today: '2026-12-20',
  }

  /** The total of the currency the rows are in, not the first one. */
  it('rankingTotalOfTest', () => {
    expect(rankingTotalOf({ range, currencies: [francs, euros], currencyCode: 'EUR' })).toBe(euros)
    expect(rankingTotalOf({ range, currencies: [francs], currencyCode: 'CHF' })).toBe(francs)
  })

  /** A currency nothing was invoiced in has no total, and a tenant without invoices none either. */
  it('rankingTotalOfWithoutATotalTest', () => {
    expect(rankingTotalOf({ range, currencies: [francs], currencyCode: 'USD' })).toBeUndefined()
    expect(rankingTotalOf({ range, currencies: [] })).toBeUndefined()
    expect(rankingTotalOf({ range, currencies: [francs] })).toBeUndefined()
  })
})

describe('shareText', () => {
  it('shareTextTest', () => {
    expect(shareText(72.1)).toBe('72.1 %')
  })

  /** Always one decimal; below zero with its minus, above a hundred as it is. */
  it('shareTextAtTheEndsTest', () => {
    expect(shareText(0)).toBe('0.0 %')
    expect(shareText(100)).toBe('100.0 %')
    expect(shareText(-5)).toBe('-5.0 %')
    expect(shareText(122.5)).toBe('122.5 %')
  })

  /** Where the total has no share to give, there is a hyphen and no number. */
  it('shareTextWithoutAShareTest', () => {
    expect(shareText(undefined)).toBe('-')
  })
})

describe('shareBarWidth', () => {
  it('shareBarWidthTest', () => {
    expect(shareBarWidth(72.1)).toBe(72.1)
  })

  /** Nothing draws no bar, everything a full one. */
  it('shareBarWidthAtTheEndsTest', () => {
    expect(shareBarWidth(0)).toBe(0)
    expect(shareBarWidth(100)).toBe(100)
    expect(shareBarWidth(0.1)).toBe(0.1)
  })

  /** A share outside the whole stays inside the track; none at all draws nothing. */
  it('shareBarWidthOutsideTheWholeTest', () => {
    expect(shareBarWidth(-5)).toBe(0)
    expect(shareBarWidth(122.5)).toBe(100)
    expect(shareBarWidth(undefined)).toBe(0)
    expect(shareBarWidth(Number.NaN)).toBe(0)
  })
})

describe('quantityText', () => {
  it('quantityTextTest', () => {
    expect(quantityText(120, 'Stk.')).toBe('120 Stk.')
    expect(quantityText(2.5, 'Std.')).toBe('2.5 Std.')
  })

  /** A product in two units has no quantity; one without a name of its unit just the number. */
  it('quantityTextWithoutAQuantityTest', () => {
    expect(quantityText(undefined, undefined)).toBe('-')
    expect(quantityText(undefined, 'Stk.')).toBe('-')
    expect(quantityText(0, 'Stk.')).toBe('0 Stk.')
    expect(quantityText(-3, 'Stk.')).toBe('-3 Stk.')
    expect(quantityText(12, undefined)).toBe('12')
  })
})

describe('the revenue without a product', () => {
  /** Every kind the server names has a name and says what it holds. */
  it('withoutProductLabelsTest', () => {
    const kinds: RevenueWithoutProductKind[] = [
      'FREE_POSITIONS',
      'MODULE_POSITIONS',
      'ADVANCE_DEDUCTIONS',
      'DISCOUNT_AND_ROUNDING',
    ]

    expect(Object.keys(WITHOUT_PRODUCT_LABELS).sort()).toEqual([...kinds].sort())
    for (const kind of kinds) {
      expect(WITHOUT_PRODUCT_LABELS[kind]).not.toBe('')
      expect(WITHOUT_PRODUCT_HINTS[kind].length).toBeGreaterThan(40)
    }
    expect(WITHOUT_PRODUCT_LABELS.DISCOUNT_AND_ROUNDING).toBe('Belegrabatt und Rundung')
    expect(WITHOUT_PRODUCT_HINTS.DISCOUNT_AND_ROUNDING).toContain('auf kein Produkt verteilt')
  })
})

const LISTED: InvoiceListChoice = {
  state: 'OVERDUE',
  page: 2,
  sort: 'openAmount,desc',
  currency: 'EUR',
  partnerId: 42,
}

describe('invoiceListChoiceOf', () => {
  it('invoiceListChoiceOfTest', () => {
    expect(
      invoiceListChoiceOf(
        params('zustand=ueberfaellig&seite=3&sortierung=offen-ab&waehrung=EUR&kunde=42'),
      ),
    ).toEqual(LISTED)
  })

  /** The plain address is all invoices, the newest first, on the first page. */
  it('invoiceListChoiceOfAnEmptyAddressTest', () => {
    expect(invoiceListChoiceOf(params(''))).toEqual(DEFAULT_INVOICE_LIST)
    expect(DEFAULT_INVOICE_LIST).toEqual({
      state: 'ALL',
      page: 0,
      sort: 'documentDate,desc',
      currency: undefined,
      partnerId: undefined,
    })
  })

  it('invoiceListChoiceOfEveryStateTest', () => {
    const read = (word: string) => invoiceListChoiceOf(params(`zustand=${word}`)).state

    expect(['alle', 'offen', 'teilbezahlt', 'ueberfaellig', 'bezahlt'].map(read)).toEqual([
      'ALL',
      'OPEN',
      'PARTLY_PAID',
      'OVERDUE',
      'PAID',
    ])
  })

  it('invoiceListChoiceOfEverySortTest', () => {
    const read = (word: string) => invoiceListChoiceOf(params(`sortierung=${word}`)).sort

    expect(
      ['datum-auf', 'nummer-ab', 'kunde-auf', 'betrag-ab', 'offen-auf', 'faellig-ab'].map(read),
    ).toEqual([
      'documentDate,asc',
      'documentNumber,desc',
      'partnerName,asc',
      'totalGross,desc',
      'openAmount,asc',
      'dueDate,desc',
    ])
  })

  /** The address counts pages from 1, the server from 0. */
  it('invoiceListChoiceOfTheFirstPageTest', () => {
    expect(invoiceListChoiceOf(params('seite=1')).page).toBe(0)
    expect(invoiceListChoiceOf(params('seite=2')).page).toBe(1)
  })

  /** A currency typed in small letters is the same currency. */
  it('invoiceListChoiceOfALowerCaseCurrencyTest', () => {
    expect(invoiceListChoiceOf(params('waehrung=eur')).currency).toBe('EUR')
  })

  /** What the screen does not know is read as nothing chosen — never sent on to be refused. */
  it('invoiceListChoiceOfAnUnknownWordTest', () => {
    expect(
      invoiceListChoiceOf(
        params('zustand=storniert&seite=0&sortierung=name-ab&waehrung=FRANKEN&kunde=-4'),
      ),
    ).toEqual(DEFAULT_INVOICE_LIST)
    expect(invoiceListChoiceOf(params('seite=abc&kunde=1.5&sortierung=offen')).page).toBe(0)
    expect(invoiceListChoiceOf(params('sortierung=offen-quer')).sort).toBe('documentDate,desc')
    expect(invoiceListChoiceOf(params('kunde=0')).partnerId).toBeUndefined()
  })
})

describe('invoiceSearchOf', () => {
  it('invoiceSearchOfTest', () => {
    expect(
      invoiceSearchOf({ ...DEFAULT_CHOICE, period: 'LAST_MONTH' }, LISTED).toString(),
    ).toBe('zeitraum=letzter-monat&kunde=42&waehrung=EUR&zustand=ueberfaellig&sortierung=offen-ab&seite=3')
  })

  /** What is the default is left out, so the address of the register stays the plain one. */
  it('invoiceSearchOfTheDefaultsTest', () => {
    expect(invoiceSearchOf(DEFAULT_CHOICE, DEFAULT_INVOICE_LIST).toString()).toBe('')
  })

  /** What was written is read back the same. */
  it('invoiceSearchOfIsReadBackTest', () => {
    const choices: InvoiceListChoice[] = [
      LISTED,
      DEFAULT_INVOICE_LIST,
      { ...DEFAULT_INVOICE_LIST, state: 'PAID', sort: 'partnerName,asc' },
      { ...DEFAULT_INVOICE_LIST, page: 1, sort: 'documentDate,asc' },
    ]

    for (const list of choices) {
      const written = invoiceSearchOf(NAMED, list)
      expect(invoiceListChoiceOf(written)).toEqual(list)
      expect(statisticsChoiceOf(written)).toEqual(NAMED)
    }
  })

  /** A sort the screen has no word for is not written at all. */
  it('invoiceSearchOfAnUnknownSortTest', () => {
    expect(
      invoiceSearchOf(DEFAULT_CHOICE, { ...DEFAULT_INVOICE_LIST, sort: 'settled,asc' }).toString(),
    ).toBe('')
  })
})

describe('invoiceSummaryUrl', () => {
  it('invoiceSummaryUrlTest', () => {
    expect(invoiceSummaryUrl(4, { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }, 42)).toBe(
      '/api/tenants/4/statistics/invoices/summary?period=LAST_MONTH&compare=PREVIOUS_YEAR&partnerId=42',
    )
  })

  it('invoiceSummaryUrlWithoutACustomerTest', () => {
    expect(invoiceSummaryUrl(4, DEFAULT_CHOICE, undefined)).toBe(
      '/api/tenants/4/statistics/invoices/summary?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR',
    )
  })

  /** One answer per question: another period, customer or tenant is another key. */
  it('invoiceSummaryKeyTest', () => {
    const key = invoiceSummaryKey(4, DEFAULT_CHOICE, undefined)

    expect(invoiceSummaryKey(4, { ...DEFAULT_CHOICE }, undefined)).toEqual(key)
    expect(invoiceSummaryKey(5, DEFAULT_CHOICE, undefined)).not.toEqual(key)
    expect(invoiceSummaryKey(4, DEFAULT_CHOICE, 42)).not.toEqual(key)
    expect(invoiceSummaryKey(4, { ...DEFAULT_CHOICE, compare: 'NONE' }, undefined)).not.toEqual(key)
  })
})

describe('invoiceListUrl', () => {
  it('invoiceListUrlTest', () => {
    expect(invoiceListUrl(4, { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }, LISTED, 'EUR')).toBe(
      '/api/tenants/4/statistics/invoices?period=LAST_MONTH&compare=PREVIOUS_YEAR'
        + '&state=OVERDUE&partnerId=42&currency=EUR&page=2&size=50&sort=openAmount%2Cdesc',
    )
  })

  /** The list always names its state, page and order, and the currency of the block on screen. */
  it('invoiceListUrlOfTheDefaultsTest', () => {
    expect(invoiceListUrl(4, DEFAULT_CHOICE, DEFAULT_INVOICE_LIST, 'CHF')).toBe(
      '/api/tenants/4/statistics/invoices?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR'
        + '&state=ALL&currency=CHF&page=0&size=50&sort=documentDate%2Cdesc',
    )
  })

  /** The file takes state, customer, currency and order of the screen, and no page. */
  it('invoiceExportUrlTest', () => {
    expect(invoiceExportUrl(4, { ...DEFAULT_CHOICE, period: 'LAST_MONTH' }, LISTED, 'EUR')).toBe(
      '/api/tenants/4/statistics/invoices.csv?period=LAST_MONTH&compare=PREVIOUS_YEAR'
        + '&state=OVERDUE&partnerId=42&currency=EUR&sort=openAmount%2Cdesc',
    )
  })

  /** Without a customer none is sent, and whichever page is on screen the file is the same. */
  it('invoiceExportUrlOfTheDefaultsTest', () => {
    const file = invoiceExportUrl(4, DEFAULT_CHOICE, DEFAULT_INVOICE_LIST, 'CHF')

    expect(file).toBe(
      '/api/tenants/4/statistics/invoices.csv?period=THIS_FISCAL_YEAR&compare=PREVIOUS_YEAR'
        + '&state=ALL&currency=CHF&sort=documentDate%2Cdesc',
    )
    expect(invoiceExportUrl(4, DEFAULT_CHOICE, { ...DEFAULT_INVOICE_LIST, page: 3 }, 'CHF')).toBe(
      file,
    )
  })

  /** Another state, page, order, currency or customer is another answer. */
  it('invoiceListKeyTest', () => {
    const key = invoiceListKey(4, DEFAULT_CHOICE, DEFAULT_INVOICE_LIST, 'CHF')
    const other = (change: Partial<InvoiceListChoice>, currency = 'CHF') =>
      invoiceListKey(4, DEFAULT_CHOICE, { ...DEFAULT_INVOICE_LIST, ...change }, currency)

    expect(other({})).toEqual(key)
    expect(other({ state: 'OPEN' })).not.toEqual(key)
    expect(other({ page: 1 })).not.toEqual(key)
    expect(other({ sort: 'dueDate,asc' })).not.toEqual(key)
    expect(other({ partnerId: 42 })).not.toEqual(key)
    expect(other({}, 'EUR')).not.toEqual(key)
    expect(invoiceListKey(5, DEFAULT_CHOICE, DEFAULT_INVOICE_LIST, 'CHF')).not.toEqual(key)
    // Not the key of the figures: a new page must not throw the tiles away.
    expect(key).not.toEqual(invoiceSummaryKey(4, DEFAULT_CHOICE, undefined))
  })
})

const count = (value: number): ComparedFigure => ({ value })

const COUNTED: InvoiceSummaryInCurrency = {
  currencyCode: 'CHF',
  invoices: count(12),
  gross: count(12500),
  states: {
    paid: { invoices: count(7), gross: count(7000) },
    partlyPaid: { invoices: count(2), gross: count(2500) },
    open: { invoices: count(3), gross: count(3000) },
  },
  settled: count(8200),
  settledByMoney: count(8000),
  credited: count(150),
  writtenOff: count(50),
  open: count(4300),
  owingInvoices: count(5),
  overdue: count(1300),
  overdueInvoices: count(4),
  overpaid: count(0),
  overpaidInvoices: count(0),
  paymentDays: {
    invoices: count(7),
    average: count(23.5),
    median: count(19),
    onTime: count(5),
    onTimePercent: count(71.4),
  },
}

describe('invoiceCountOf', () => {
  /** Every state with the figure the server counted for it. */
  it('invoiceCountOfTest', () => {
    const states: InvoiceStateChoice[] = ['ALL', 'OPEN', 'PARTLY_PAID', 'OVERDUE', 'PAID']

    expect(states.map((state) => invoiceCountOf(COUNTED, state))).toEqual([12, 3, 2, 4, 7])
  })

  /** Paid, partly paid and open are all of them; overdue is a slice across. */
  it('invoiceCountOfTheThreeStatesTest', () => {
    const of = (state: InvoiceStateChoice) => invoiceCountOf(COUNTED, state) ?? 0

    expect(of('PAID') + of('PARTLY_PAID') + of('OPEN')).toBe(of('ALL'))
  })

  it('invoiceCountOfWithoutAValueTest', () => {
    expect(invoiceCountOf({ ...COUNTED, overdueInvoices: {} }, 'OVERDUE')).toBeUndefined()
  })
})

describe('the states of an invoice', () => {
  /** The selection in the order of the issue, each with its word. */
  it('invoiceStateOptionsTest', () => {
    expect(INVOICE_STATE_OPTIONS.map(({ label }) => label)).toEqual([
      'Alle',
      'Offen',
      'Teilbezahlt',
      'Überfällig',
      'Bezahlt',
    ])
    expect(INVOICE_STATE_LABELS).toEqual({
      PAID: 'Bezahlt',
      PARTLY_PAID: 'Teilbezahlt',
      OPEN: 'Offen',
    })
  })

  /** Every state says what its empty list means. */
  it('noInvoiceInStateTest', () => {
    expect(NO_INVOICE_IN_STATE.ALL).toBe('Im Zeitraum wurde keine Rechnung ausgestellt.')
    for (const { value } of INVOICE_STATE_OPTIONS) {
      expect(NO_INVOICE_IN_STATE[value]).toMatch(/^.+\.$/)
    }
  })
})

describe('formatDays', () => {
  it('formatDaysTest', () => {
    expect(formatDays(23.5)).toBe('23.5')
  })

  /** Always one decimal, so a column of days lines up. */
  it('formatDaysOfAWholeNumberTest', () => {
    expect(formatDays(19)).toBe('19.0')
    expect(formatDays(0)).toBe('0.0')
    expect(formatDays(1250)).toBe('1’250.0')
  })

  it('signedDaysTest', () => {
    expect(signedDays(2.5)).toBe('+2.5')
    expect(signedDays(-1)).toBe('-1.0')
    expect(signedDays(0)).toBe('0.0')
  })
})

describe('daysToPaymentText', () => {
  it('daysToPaymentTextTest', () => {
    expect(daysToPaymentText(12)).toBe('nach 12 Tagen')
  })

  it('daysToPaymentTextOfOneDayTest', () => {
    expect(daysToPaymentText(1)).toBe('nach 1 Tag')
  })

  /** Paid on the day of the invoice, or before it: the server never sends less than 0. */
  it('daysToPaymentTextOfTheSameDayTest', () => {
    expect(daysToPaymentText(0)).toBe('am selben Tag')
  })
})

describe('comparedCountText', () => {
  it('comparedCountTextTest', () => {
    expect(
      comparedCountText({ value: 12, comparison: 9, change: 3 }, true, invoiceCountText),
    ).toBe('12 Rechnungen, im Vergleich 9 (+3)')
    expect(
      comparedCountText({ value: 1, comparison: 4, change: -3 }, true, invoiceCountText),
    ).toBe('1 Rechnung, im Vergleich 4 (-3)')
  })

  /** Without a comparison the count stands alone, whatever the figure carries. */
  it('comparedCountTextWithoutAComparisonTest', () => {
    expect(comparedCountText({ value: 12, comparison: 9, change: 3 }, false, invoiceCountText)).toBe(
      '12 Rechnungen',
    )
    expect(comparedCountText({ value: 12 }, true, invoiceCountText)).toBe('12 Rechnungen')
  })

  it('comparedCountTextOfNothingTest', () => {
    expect(comparedCountText({}, false, invoiceCountText)).toBe('Keine Rechnung')
    expect(comparedCountText({ value: 0, comparison: 0, change: 0 }, true, invoiceCountText)).toBe(
      'Keine Rechnung, im Vergleich 0 (0)',
    )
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
