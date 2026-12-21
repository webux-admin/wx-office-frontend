import {
  formatAmount,
  formatCount,
  formatDate,
  formatQuantity,
  isCompleteIsoDate,
  swissNumberFormat,
} from './format'
import type { LicensedModuleCode } from './modules'
import { PAGE_SIZE } from './paging'
import { monthLabel } from './subscription'
import type {
  ComparedFigure,
  InvoiceStateChoice,
  InvoiceStateKey,
  InvoiceSummaryInCurrency,
  RankingTotal,
  RevenueWithoutProductKind,
  SalesTrendRow,
  SalesTrendSection,
  StatisticsComparison,
  StatisticsGrouping,
  StatisticsPeriod,
  StatisticsRange,
} from './types'
import { isoWeek } from './week'

/**
 * The statistics: which period is asked for, what it is held against, and how the answer is
 * worded (backend ADR-0207, frontend ADR-0121).
 *
 * <p><b>Nothing here works out a period.</b> The screen sends what was chosen — a preset by its
 * name, or two days —, and the server answers with the days it made of it. Every statistic of
 * the module takes the same six parameters and names the same `range`, so this file is shared by
 * all of its registers.
 */

/** Path of the screen within the application. */
export const STATISTICS_PATH = '/statistik'

/** Path of the register «Rechnungen». */
export const STATISTICS_INVOICES_PATH = `${STATISTICS_PATH}/rechnungen`

/** Path of the register «Kunden». */
export const STATISTICS_CUSTOMERS_PATH = `${STATISTICS_PATH}/kunden`

/** Path of the register «Produkte». */
export const STATISTICS_PRODUCTS_PATH = `${STATISTICS_PATH}/produkte`

/** The module a tenant switches the statistics on with. */
export const STATISTICS_MODULE: LicensedModuleCode = 'STATISTICS'

/**
 * The two rights every endpoint of the statistics asks for, both of them: there is no right of
 * its own, because every figure is one of the invoices. Taking a statistic along as a file asks
 * for `export` as a third (backend ADR-0210).
 */
export const STATISTICS_RIGHTS = {
  view: 'REPORT_VIEW',
  invoices: 'INVOICE_READ',
  export: 'DATA_EXPORT',
} as const

/** What the menu entry needs: both rights and the module. */
export const STATISTICS_ACCESS = {
  permissions: [STATISTICS_RIGHTS.view, STATISTICS_RIGHTS.invoices],
  module: STATISTICS_MODULE,
} as const

/**
 * What the period chooser holds: a preset or two days, and what to compare with. A day that is
 * not set is the empty string, as a date field holds it.
 */
export type StatisticsChoice = {
  period: StatisticsPeriod
  from: string
  to: string
  compare: StatisticsComparison
  compareFrom: string
  compareTo: string
}

/** What the server takes where nothing is chosen: the running fiscal year against the year before. */
export const DEFAULT_CHOICE: StatisticsChoice = {
  period: 'THIS_FISCAL_YEAR',
  from: '',
  to: '',
  compare: 'PREVIOUS_YEAR',
  compareFrom: '',
  compareTo: '',
}

/** The periods in the order the selection shows them, «Frei» last. */
export const PERIOD_OPTIONS: readonly { value: StatisticsPeriod; label: string }[] = [
  { value: 'THIS_MONTH', label: 'Dieser Monat' },
  { value: 'LAST_MONTH', label: 'Letzter Monat' },
  { value: 'THIS_QUARTER', label: 'Dieses Quartal' },
  { value: 'LAST_QUARTER', label: 'Letztes Quartal' },
  { value: 'THIS_FISCAL_YEAR', label: 'Dieses Geschäftsjahr' },
  { value: 'LAST_FISCAL_YEAR', label: 'Letztes Geschäftsjahr' },
  { value: 'LAST_12_MONTHS', label: 'Letzte 12 Monate' },
  { value: 'CUSTOM', label: 'Frei' },
]

/** The comparisons in the order the selection shows them. */
export const COMPARISON_OPTIONS: readonly { value: StatisticsComparison; label: string }[] = [
  { value: 'NONE', label: 'Kein Vergleich' },
  { value: 'PREVIOUS_PERIOD', label: 'Vorperiode' },
  { value: 'PREVIOUS_YEAR', label: 'Vorjahr' },
  { value: 'CUSTOM', label: 'Frei' },
]

/** The sizes of a section of the trend, smallest first. */
export const GROUPING_OPTIONS: readonly { value: StatisticsGrouping; label: string }[] = [
  { value: 'DAY', label: 'Tag' },
  { value: 'WEEK', label: 'Woche' },
  { value: 'MONTH', label: 'Monat' },
  { value: 'QUARTER', label: 'Quartal' },
  { value: 'YEAR', label: 'Jahr' },
]

/** What one section of the trend is called, by its size. */
export const GROUPING_LABELS: Record<StatisticsGrouping, string> = {
  DAY: 'Tag',
  WEEK: 'Woche',
  MONTH: 'Monat',
  QUARTER: 'Quartal',
  YEAR: 'Jahr',
}

/** What the running section is called in the legend of the chart. */
export const RUNNING_LABELS: Record<StatisticsGrouping, string> = {
  DAY: 'Heute',
  WEEK: 'Laufende Woche',
  MONTH: 'Laufender Monat',
  QUARTER: 'Laufendes Quartal',
  YEAR: 'Laufendes Jahr',
}

/**
 * The registers of the screen. Each is a screen with an address of its own, and each link carries
 * the period and its comparison on, so a change of register keeps the question.
 *
 * <p>Only those: what a register chose for itself — the size of a section, a state, a page — says
 * nothing to the next one and stays behind.
 *
 * @param search the search part of the address as it stands, with its `?`, or empty
 * @returns the registers in their order
 */
export function statisticsRegisters(search: string): { href: string; label: string }[] {
  const period = statisticsSearchOf(statisticsChoiceOf(new URLSearchParams(search)), undefined)
  const carried = period.size === 0 ? '' : `?${period.toString()}`
  return [
    { href: `${STATISTICS_PATH}${carried}`, label: 'Übersicht' },
    { href: `${STATISTICS_INVOICES_PATH}${carried}`, label: 'Rechnungen' },
    { href: `${STATISTICS_CUSTOMERS_PATH}${carried}`, label: 'Kunden' },
    { href: `${STATISTICS_PRODUCTS_PATH}${carried}`, label: 'Produkte' },
  ]
}

// --- the address -------------------------------------------------------------------------

/** The names of the parameters in the address of the screen, in German like the screen. */
const PARAM = {
  period: 'zeitraum',
  from: 'von',
  to: 'bis',
  compare: 'vergleich',
  compareFrom: 'vergleichVon',
  compareTo: 'vergleichBis',
  groupBy: 'einteilung',
  state: 'zustand',
  page: 'seite',
  sort: 'sortierung',
  currency: 'waehrung',
  partner: 'kunde',
  search: 'suche',
} as const

const PERIOD_PARAMS: Record<StatisticsPeriod, string> = {
  THIS_MONTH: 'dieser-monat',
  LAST_MONTH: 'letzter-monat',
  THIS_QUARTER: 'dieses-quartal',
  LAST_QUARTER: 'letztes-quartal',
  THIS_FISCAL_YEAR: 'dieses-geschaeftsjahr',
  LAST_FISCAL_YEAR: 'letztes-geschaeftsjahr',
  LAST_12_MONTHS: 'letzte-12-monate',
  CUSTOM: 'frei',
}

const COMPARISON_PARAMS: Record<StatisticsComparison, string> = {
  NONE: 'kein',
  PREVIOUS_PERIOD: 'vorperiode',
  PREVIOUS_YEAR: 'vorjahr',
  CUSTOM: 'frei',
}

const GROUPING_PARAMS: Record<StatisticsGrouping, string> = {
  DAY: 'tag',
  WEEK: 'woche',
  MONTH: 'monat',
  QUARTER: 'quartal',
  YEAR: 'jahr',
}

function keyOf<Key extends string>(table: Record<Key, string>, value: string | null): Key | undefined {
  return (Object.keys(table) as Key[]).find((key) => table[key] === value)
}

function dayOf(value: string | null): string {
  return value !== null && isCompleteIsoDate(value) ? value : ''
}

/**
 * Reads the choice out of the address.
 *
 * <p>Forgiving, because an address can be typed by hand or come from an older link: a word the
 * screen does not know is read as nothing chosen, and a day belongs to «Frei» only.
 *
 * @param params the search part of the address
 * @returns what is chosen; the default where the address names nothing
 */
export function statisticsChoiceOf(params: URLSearchParams): StatisticsChoice {
  const period = keyOf(PERIOD_PARAMS, params.get(PARAM.period)) ?? DEFAULT_CHOICE.period
  const compare = keyOf(COMPARISON_PARAMS, params.get(PARAM.compare)) ?? DEFAULT_CHOICE.compare
  const named = period === 'CUSTOM'
  const namedComparison = compare === 'CUSTOM'
  return {
    period,
    from: named ? dayOf(params.get(PARAM.from)) : '',
    to: named ? dayOf(params.get(PARAM.to)) : '',
    compare,
    compareFrom: namedComparison ? dayOf(params.get(PARAM.compareFrom)) : '',
    compareTo: namedComparison ? dayOf(params.get(PARAM.compareTo)) : '',
  }
}

/**
 * @param params the search part of the address
 * @returns the size of a section the address asks for, `undefined` to let the server choose
 */
export function statisticsGroupingOf(params: URLSearchParams): StatisticsGrouping | undefined {
  return keyOf(GROUPING_PARAMS, params.get(PARAM.groupBy))
}

/**
 * Writes the choice into the address. What is the default is left out, so the address of the
 * menu entry stays the plain one.
 *
 * @param choice what is chosen
 * @param groupBy the size of a section, `undefined` to let the server choose
 * @returns the search part of the address
 */
export function statisticsSearchOf(
  choice: StatisticsChoice,
  groupBy: StatisticsGrouping | undefined,
): URLSearchParams {
  const params = new URLSearchParams()
  if (choice.period !== DEFAULT_CHOICE.period) {
    params.set(PARAM.period, PERIOD_PARAMS[choice.period])
  }
  if (choice.period === 'CUSTOM') {
    if (choice.from !== '') params.set(PARAM.from, choice.from)
    if (choice.to !== '') params.set(PARAM.to, choice.to)
  }
  if (choice.compare !== DEFAULT_CHOICE.compare) {
    params.set(PARAM.compare, COMPARISON_PARAMS[choice.compare])
  }
  if (choice.compare === 'CUSTOM') {
    if (choice.compareFrom !== '') params.set(PARAM.compareFrom, choice.compareFrom)
    if (choice.compareTo !== '') params.set(PARAM.compareTo, choice.compareTo)
  }
  if (groupBy !== undefined) params.set(PARAM.groupBy, GROUPING_PARAMS[groupBy])
  return params
}

// --- the address of the register «Rechnungen» --------------------------------------------

/**
 * What the register «Rechnungen» holds beside the period: the state, the page, the order, the
 * currency and the customer the list is narrowed to.
 */
export type InvoiceListChoice = {
  state: InvoiceStateChoice
  /** Zero based, as the server counts; the address shows it from 1. */
  page: number
  /** `field,direction` with the keys of the endpoint. */
  sort: string
  /** The currency somebody chose; `undefined` takes the first one of the answer. */
  currency: string | undefined
  /** The customer a link from another register narrowed the question to. */
  partnerId: number | undefined
}

/** The order of the list where nothing is chosen: the newest invoice first. */
export const DEFAULT_INVOICE_SORT = 'documentDate,desc'

/** What the register shows where the address names nothing. */
export const DEFAULT_INVOICE_LIST: InvoiceListChoice = {
  state: 'ALL',
  page: 0,
  sort: DEFAULT_INVOICE_SORT,
  currency: undefined,
  partnerId: undefined,
}

const STATE_PARAMS: Record<InvoiceStateChoice, string> = {
  ALL: 'alle',
  OPEN: 'offen',
  PARTLY_PAID: 'teilbezahlt',
  OVERDUE: 'ueberfaellig',
  PAID: 'bezahlt',
}

/** The fields the list sorts by, as the endpoint names them, and their word in the address. */
const SORT_PARAMS: Record<string, string> = {
  documentDate: 'datum',
  documentNumber: 'nummer',
  partnerName: 'kunde',
  totalGross: 'betrag',
  openAmount: 'offen',
  dueDate: 'faellig',
}

const DIRECTION_PARAMS = { asc: 'auf', desc: 'ab' } as const

/**
 * Reads an order out of the address: «betrag-ab» is `totalGross,desc`.
 *
 * @param value the word of the address
 * @param words the fields of the list and their word in the address
 * @param fallback the order where the address names none, or one the list does not know
 */
function sortOf(value: string | null, words: Record<string, string>, fallback: string): string {
  if (value === null) return fallback
  const cut = value.lastIndexOf('-')
  const field = keyOf(words, value.slice(0, cut))
  const direction = keyOf(DIRECTION_PARAMS, value.slice(cut + 1))
  return field === undefined || direction === undefined ? fallback : `${field},${direction}`
}

function sortParamOf(sort: string, words: Record<string, string>): string | undefined {
  const [field, direction] = sort.split(',')
  const word = words[field]
  if (word === undefined) return undefined
  return `${word}-${direction === 'desc' ? DIRECTION_PARAMS.desc : DIRECTION_PARAMS.asc}`
}

/** Three letters of a currency as the address writes them, `undefined` for anything else. */
function currencyOf(value: string | null): string | undefined {
  return value !== null && /^[A-Za-z]{3}$/.test(value) ? value.toUpperCase() : undefined
}

/** A whole number above 0 as the address writes it, `undefined` for anything else. */
function positiveOf(value: string | null): number | undefined {
  if (value === null || !/^[1-9][0-9]{0,8}$/.test(value)) return undefined
  return Number(value)
}

/**
 * Reads what the register «Rechnungen» holds out of the address.
 *
 * <p>Forgiving like {@link statisticsChoiceOf}: a word the screen does not know is read as
 * nothing chosen, so an address typed by hand never ends in a refusal of the server.
 *
 * @param params the search part of the address
 * @returns the state, page, order, currency and customer; the default where nothing is named
 */
export function invoiceListChoiceOf(params: URLSearchParams): InvoiceListChoice {
  return {
    state: keyOf(STATE_PARAMS, params.get(PARAM.state)) ?? DEFAULT_INVOICE_LIST.state,
    page: (positiveOf(params.get(PARAM.page)) ?? 1) - 1,
    sort: sortOf(params.get(PARAM.sort), SORT_PARAMS, DEFAULT_INVOICE_SORT),
    currency: currencyOf(params.get(PARAM.currency)),
    partnerId: positiveOf(params.get(PARAM.partner)),
  }
}

/**
 * Writes the period and what the register «Rechnungen» holds into the address. What is the
 * default is left out.
 *
 * @param choice the period and its comparison
 * @param list the state, page, order, currency and customer
 * @returns the search part of the address
 */
export function invoiceSearchOf(choice: StatisticsChoice, list: InvoiceListChoice): URLSearchParams {
  const params = statisticsSearchOf(choice, undefined)
  if (list.partnerId !== undefined) params.set(PARAM.partner, String(list.partnerId))
  if (list.currency !== undefined) params.set(PARAM.currency, list.currency)
  if (list.state !== DEFAULT_INVOICE_LIST.state) params.set(PARAM.state, STATE_PARAMS[list.state])
  const sort = list.sort === DEFAULT_INVOICE_SORT ? undefined : sortParamOf(list.sort, SORT_PARAMS)
  if (sort !== undefined) params.set(PARAM.sort, sort)
  if (list.page > 0) params.set(PARAM.page, String(list.page + 1))
  return params
}

// --- the address of the registers «Kunden» and «Produkte» --------------------------------

/** The two rankings of the revenue; each has its register, its endpoint and its sort keys. */
export type RankingKind = 'customers' | 'products'

/**
 * What a ranking holds beside the period: the term it is narrowed by, the page, the order and
 * the bookkeeping currency of the rows (frontend ADR-0123).
 */
export type RankingChoice = {
  /** Trimmed; empty for no search. */
  search: string
  /** Zero based, as the server counts; the address shows it from 1. */
  page: number
  /** `field,direction` with the keys of the endpoint. */
  sort: string
  /** The currency somebody chose; `undefined` lets the server take the first one. */
  currency: string | undefined
}

/** The order of a ranking where nothing is chosen: the largest revenue first. */
export const DEFAULT_RANKING_SORT = 'revenue,desc'

/** What a ranking shows where the address names nothing. */
export const DEFAULT_RANKING: RankingChoice = {
  search: '',
  page: 0,
  sort: DEFAULT_RANKING_SORT,
  currency: undefined,
}

/** As long as a term may be: the server refuses a longer one at `search` (backend ADR-0209). */
export const RANKING_SEARCH_MAX = 100

/** The fields each ranking sorts by, as its endpoint names them, and their word in the address. */
const RANKING_SORT_PARAMS: Record<RankingKind, Record<string, string>> = {
  customers: { revenue: 'umsatz', name: 'name', invoices: 'rechnungen', change: 'abweichung' },
  products: {
    revenue: 'umsatz',
    name: 'name',
    productNumber: 'nummer',
    quantity: 'menge',
    change: 'abweichung',
  },
}

/**
 * Reads what a ranking holds out of the address. Forgiving like {@link statisticsChoiceOf}: a
 * sort key of the other ranking is read as none, and a term is cut where the server would
 * refuse it.
 *
 * @param params the search part of the address
 * @param kind which ranking
 * @returns the term, page, order and currency; the default where nothing is named
 */
export function rankingChoiceOf(params: URLSearchParams, kind: RankingKind): RankingChoice {
  return {
    search: (params.get(PARAM.search) ?? '').trim().slice(0, RANKING_SEARCH_MAX),
    page: (positiveOf(params.get(PARAM.page)) ?? 1) - 1,
    sort: sortOf(params.get(PARAM.sort), RANKING_SORT_PARAMS[kind], DEFAULT_RANKING_SORT),
    currency: currencyOf(params.get(PARAM.currency)),
  }
}

/**
 * Writes the period and what a ranking holds into the address. What is the default is left out.
 *
 * @param choice the period and its comparison
 * @param ranking the term, page, order and currency
 * @param kind which ranking
 * @returns the search part of the address
 */
export function rankingSearchOf(
  choice: StatisticsChoice,
  ranking: RankingChoice,
  kind: RankingKind,
): URLSearchParams {
  const params = statisticsSearchOf(choice, undefined)
  if (ranking.currency !== undefined) params.set(PARAM.currency, ranking.currency)
  if (ranking.search !== '') params.set(PARAM.search, ranking.search)
  const sort =
    ranking.sort === DEFAULT_RANKING_SORT
      ? undefined
      : sortParamOf(ranking.sort, RANKING_SORT_PARAMS[kind])
  if (sort !== undefined) params.set(PARAM.sort, sort)
  if (ranking.page > 0) params.set(PARAM.page, String(ranking.page + 1))
  return params
}

/**
 * Where a click on a customer of the ranking leads: the register «Rechnungen» with the same
 * period, narrowed to that customer.
 *
 * @param choice the period and its comparison
 * @param partnerId the customer
 * @param currency the currency the ranking is in, so the list opens on the same one
 * @returns the path with its search part
 */
export function invoicesOfCustomerPath(
  choice: StatisticsChoice,
  partnerId: number,
  currency: string | undefined,
): string {
  const search = invoiceSearchOf(choice, { ...DEFAULT_INVOICE_LIST, partnerId, currency })
  return `${STATISTICS_INVOICES_PATH}?${search.toString()}`
}

// --- the request -------------------------------------------------------------------------

/**
 * Whether the choice can be asked as it stands: «Frei» with both days, a comparison «Frei» with
 * its first day. A field somebody is still typing in asks nothing.
 *
 * @param choice what is chosen
 * @returns `false` while a day is missing
 */
export function isAskable(choice: StatisticsChoice): boolean {
  if (choice.period === 'CUSTOM' && (choice.from === '' || choice.to === '')) return false
  if (choice.compare === 'CUSTOM' && choice.compareFrom === '') return false
  return true
}

/**
 * The six parameters every statistic takes, as the backend names them.
 *
 * @param choice what is chosen
 * @returns the query, with days only where «Frei» is chosen
 */
export function statisticsRangeQuery(choice: StatisticsChoice): URLSearchParams {
  const params = new URLSearchParams({ period: choice.period })
  if (choice.period === 'CUSTOM') {
    params.set('from', choice.from)
    params.set('to', choice.to)
  }
  params.set('compare', choice.compare)
  if (choice.compare === 'CUSTOM') {
    params.set('compareFrom', choice.compareFrom)
    if (choice.compareTo !== '') params.set('compareTo', choice.compareTo)
  }
  return params
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param groupBy the size of a section of the trend, `undefined` to let the server choose
 * @returns address of the sales overview
 */
export function salesOverviewUrl(
  tenantId: number,
  choice: StatisticsChoice,
  groupBy: StatisticsGrouping | undefined,
): string {
  const params = statisticsRangeQuery(choice)
  if (groupBy !== undefined) params.set('groupBy', groupBy)
  return `/api/tenants/${tenantId}/statistics/sales?${params.toString()}`
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param groupBy the size of a section of the trend, `undefined` to let the server choose
 * @returns address of the sales overview as a CSV file: one line per section and currency
 */
export function salesExportUrl(
  tenantId: number,
  choice: StatisticsChoice,
  groupBy: StatisticsGrouping | undefined,
): string {
  const params = statisticsRangeQuery(choice)
  if (groupBy !== undefined) params.set('groupBy', groupBy)
  return `/api/tenants/${tenantId}/statistics/sales.csv?${params.toString()}`
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param groupBy the size of a section of the trend
 * @returns cache key of the sales overview for that question
 */
export function salesOverviewKey(
  tenantId: number,
  choice: StatisticsChoice,
  groupBy: StatisticsGrouping | undefined,
): readonly unknown[] {
  return ['statistics', tenantId, 'sales', statisticsRangeQuery(choice).toString(), groupBy ?? 'auto']
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param partnerId the customer the figures are narrowed to, `undefined` for all
 * @returns address of the invoices of the period by state
 */
export function invoiceSummaryUrl(
  tenantId: number,
  choice: StatisticsChoice,
  partnerId: number | undefined,
): string {
  const params = statisticsRangeQuery(choice)
  if (partnerId !== undefined) params.set('partnerId', String(partnerId))
  return `/api/tenants/${tenantId}/statistics/invoices/summary?${params.toString()}`
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param partnerId the customer the figures are narrowed to
 * @returns cache key of the invoices by state for that question
 */
export function invoiceSummaryKey(
  tenantId: number,
  choice: StatisticsChoice,
  partnerId: number | undefined,
): readonly unknown[] {
  return [
    'statistics',
    tenantId,
    'invoice-summary',
    statisticsRangeQuery(choice).toString(),
    partnerId ?? 'all',
  ]
}

/**
 * What narrows the list of invoices: the period, the state, the customer and the currency.
 *
 * @param choice the period and its comparison
 * @param list the state and the customer
 * @param currency the currency of the block on screen
 * @returns the query without a page and an order
 */
function invoiceFilterQuery(
  choice: StatisticsChoice,
  list: InvoiceListChoice,
  currency: string,
): URLSearchParams {
  const params = statisticsRangeQuery(choice)
  params.set('state', list.state)
  if (list.partnerId !== undefined) params.set('partnerId', String(list.partnerId))
  params.set('currency', currency)
  return params
}

/**
 * The query of the list of invoices: the period, the filters, the page and the order.
 *
 * @param choice the period and its comparison
 * @param list the state, page, order and customer
 * @param currency the currency of the block on screen
 * @returns the query as the endpoint reads it
 */
function invoiceListQuery(
  choice: StatisticsChoice,
  list: InvoiceListChoice,
  currency: string,
): URLSearchParams {
  const params = invoiceFilterQuery(choice, list, currency)
  params.set('page', String(list.page))
  params.set('size', String(PAGE_SIZE))
  params.set('sort', list.sort)
  return params
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param list the state, page, order and customer
 * @param currency the currency of the block on screen: the list holds what the figures count
 * @returns address of one page of the invoices of the period
 */
export function invoiceListUrl(
  tenantId: number,
  choice: StatisticsChoice,
  list: InvoiceListChoice,
  currency: string,
): string {
  return `/api/tenants/${tenantId}/statistics/invoices?${invoiceListQuery(choice, list, currency).toString()}`
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param list the state, order and customer; its page plays no part
 * @param currency the currency of the block on screen
 * @returns address of the list as a CSV file: every invoice behind the state on screen, in the
 *     order on screen; more than 50’000 are answered 422
 */
export function invoiceExportUrl(
  tenantId: number,
  choice: StatisticsChoice,
  list: InvoiceListChoice,
  currency: string,
): string {
  const params = invoiceFilterQuery(choice, list, currency)
  params.set('sort', list.sort)
  return `/api/tenants/${tenantId}/statistics/invoices.csv?${params.toString()}`
}

/**
 * @param tenantId the tenant
 * @param choice the period and its comparison
 * @param list the state, page, order and customer
 * @param currency the currency of the block on screen
 * @returns cache key of that page of the list
 */
export function invoiceListKey(
  tenantId: number,
  choice: StatisticsChoice,
  list: InvoiceListChoice,
  currency: string,
): readonly unknown[] {
  return ['statistics', tenantId, 'invoices', invoiceListQuery(choice, list, currency).toString()]
}

const RANKING_ENDPOINTS: Record<RankingKind, string> = {
  customers: 'customers',
  products: 'products',
}

/**
 * The query of a ranking: the period, the currency, the term, the page and the order.
 *
 * @param choice the period and its comparison
 * @param ranking the term, page, order and currency
 * @returns the query as both endpoints read it
 */
function rankingQuery(choice: StatisticsChoice, ranking: RankingChoice): URLSearchParams {
  const params = statisticsRangeQuery(choice)
  if (ranking.currency !== undefined) params.set('currency', ranking.currency)
  if (ranking.search !== '') params.set('search', ranking.search)
  params.set('page', String(ranking.page))
  params.set('size', String(PAGE_SIZE))
  params.set('sort', ranking.sort)
  return params
}

/**
 * @param tenantId the tenant
 * @param kind which ranking
 * @param choice the period and its comparison
 * @param ranking the term, page, order and currency
 * @returns address of one page of the revenue by customer or by product
 */
export function rankingUrl(
  tenantId: number,
  kind: RankingKind,
  choice: StatisticsChoice,
  ranking: RankingChoice,
): string {
  return `/api/tenants/${tenantId}/statistics/${RANKING_ENDPOINTS[kind]}?${rankingQuery(choice, ranking).toString()}`
}

/**
 * @param tenantId the tenant
 * @param kind which ranking
 * @param choice the period and its comparison
 * @param ranking the term and the order; its page plays no part
 * @param currency the currency the screen lists, as the server named it
 * @returns address of the ranking as a CSV file: every row of the search on screen, in the order
 *     on screen, and the total below; more than 50’000 rows are answered 422
 */
export function rankingExportUrl(
  tenantId: number,
  kind: RankingKind,
  choice: StatisticsChoice,
  ranking: RankingChoice,
  currency: string,
): string {
  const params = statisticsRangeQuery(choice)
  params.set('currency', currency)
  if (ranking.search !== '') params.set('search', ranking.search)
  params.set('sort', ranking.sort)
  return `/api/tenants/${tenantId}/statistics/${RANKING_ENDPOINTS[kind]}.csv?${params.toString()}`
}

/**
 * @param tenantId the tenant
 * @param kind which ranking
 * @param choice the period and its comparison
 * @param ranking the term, page, order and currency
 * @returns cache key of that page of the ranking
 */
export function rankingKey(
  tenantId: number,
  kind: RankingKind,
  choice: StatisticsChoice,
  ranking: RankingChoice,
): readonly unknown[] {
  return ['statistics', tenantId, kind, rankingQuery(choice, ranking).toString()]
}

/** The parameters of a statistic that show a refusal of the backend at their own field. */
export const STATISTICS_FIELDS: readonly string[] = [
  'period',
  'from',
  'to',
  'compare',
  'compareFrom',
  'compareTo',
  'groupBy',
]

// --- the wording -------------------------------------------------------------------------

/**
 * @param from the first day, `yyyy-MM-dd`
 * @param to the last day
 * @returns «01.01.2026 – 20.12.2026», one day alone as «20.12.2026»
 */
export function spanText(from: string, to: string): string {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`
}

/**
 * Both periods written out, with the days the server named.
 *
 * @param range the period and its comparison
 * @returns «01.01.2026 – 20.12.2026, verglichen mit 01.01.2025 – 20.12.2025», the period alone
 *          without a comparison
 */
export function rangeText(range: StatisticsRange): string {
  const period = spanText(range.from, range.to)
  if (range.compareFrom === undefined || range.compareTo === undefined) return period
  return `${period}, verglichen mit ${spanText(range.compareFrom, range.compareTo)}`
}

/**
 * The name of a section, from its first day: the sections follow the calendar, so the day says
 * which week, month, quarter or year it is.
 *
 * @param section the section
 * @param groupBy the size of the sections
 * @returns «03.11.2026», «KW 48 2026», «November 2026», «4. Quartal 2026» or «2026»
 */
export function sectionName(section: SalesTrendSection, groupBy: StatisticsGrouping): string {
  const year = section.from.slice(0, 4)
  switch (groupBy) {
    case 'DAY':
      return formatDate(section.from)
    case 'WEEK': {
      const week = isoWeek(section.from)
      return `KW ${week.week} ${week.year}`
    }
    case 'MONTH':
      return monthLabel(section.from.slice(0, 7))
    case 'QUARTER':
      return `${quarterOf(section.from)}. Quartal ${year}`
    case 'YEAR':
      return year
  }
}

/**
 * The name of a section under the axis of the chart, as short as it can be.
 *
 * @param section the section
 * @param groupBy the size of the sections
 * @returns «3.11.», «KW 48», «Nov», «Q4» or «2026»
 */
export function sectionShort(section: SalesTrendSection, groupBy: StatisticsGrouping): string {
  switch (groupBy) {
    case 'DAY':
      return `${Number(section.from.slice(8, 10))}.${Number(section.from.slice(5, 7))}.`
    case 'WEEK':
      return `KW ${isoWeek(section.from).week}`
    case 'MONTH':
      return monthLabel(section.from.slice(0, 7)).slice(0, 3)
    case 'QUARTER':
      return `Q${quarterOf(section.from)}`
    case 'YEAR':
      return section.from.slice(0, 4)
  }
}

function quarterOf(isoDate: string): number {
  return Math.ceil(Number(isoDate.slice(5, 7)) / 3)
}

/**
 * The days of a section, for the table: a section at the edge of the period is cut off there,
 * and only its days say so.
 *
 * @param section the section
 * @param groupBy the size of the sections
 * @returns «01.12.2026 – 20.12.2026»; nothing for a day, whose name is its date
 */
export function sectionDays(
  section: SalesTrendSection,
  groupBy: StatisticsGrouping,
): string | undefined {
  return groupBy === 'DAY' ? undefined : spanText(section.from, section.to)
}

/**
 * @param invoices how many invoices
 * @returns «Keine Rechnung», «1 Rechnung», «12 Rechnungen»
 */
export function invoiceCountText(invoices: number): string {
  if (invoices === 0) return 'Keine Rechnung'
  return invoices === 1 ? '1 Rechnung' : `${formatCount(invoices)} Rechnungen`
}

/**
 * @param creditNotes how many Gutschriften
 * @returns «Keine Gutschrift», «1 Gutschrift», «3 Gutschriften»
 */
export function creditNoteCountText(creditNotes: number): string {
  if (creditNotes === 0) return 'Keine Gutschrift'
  return creditNotes === 1 ? '1 Gutschrift' : `${formatCount(creditNotes)} Gutschriften`
}

const SIGNED_AMOUNT = swissNumberFormat({
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
})

const SIGNED_COUNT = swissNumberFormat({ maximumFractionDigits: 0, signDisplay: 'exceptZero' })

/**
 * @param change by how much an amount is above or below its comparison
 * @returns «+350.00», «-1'200.00», «0.00»
 */
export function signedAmount(change: number): string {
  return SIGNED_AMOUNT.format(change)
}

/**
 * @param change by how much a count is above or below its comparison
 * @returns «+2», «-1», «0»
 */
export function signedCount(change: number): string {
  return SIGNED_COUNT.format(change)
}

/**
 * Which way a figure went against its comparison.
 *
 * @param figure the figure
 * @returns `up`, `down` or `level`; `undefined` where there is nothing to compare
 */
export function directionOf(figure: ComparedFigure): 'up' | 'down' | 'level' | undefined {
  if (figure.change === undefined) return undefined
  return figure.change > 0 ? 'up' : figure.change < 0 ? 'down' : 'level'
}

/**
 * Whether the block holds nothing at all in its period: no invoice and no Gutschrift.
 *
 * @param invoices the invoices of the period
 * @param creditNotes its Gutschriften
 * @returns `true` where nothing was invoiced
 */
export function nothingInvoiced(invoices: ComparedFigure, creditNotes: ComparedFigure): boolean {
  return (invoices.value ?? 0) === 0 && (creditNotes.value ?? 0) === 0
}

/**
 * Whether the comparison holds nothing either, or there is none.
 *
 * @param invoices the invoices
 * @param creditNotes the Gutschriften
 * @returns `true` where the comparison shows no document
 */
export function nothingToCompare(invoices: ComparedFigure, creditNotes: ComparedFigure): boolean {
  return (invoices.comparison ?? 0) === 0 && (creditNotes.comparison ?? 0) === 0
}

/**
 * One row of the trend as the table and the chart name it.
 *
 * @param row the row
 * @param groupBy the size of the sections
 * @returns the name of the section, or of the comparison where the period has no section there
 */
export function trendRowName(row: SalesTrendRow, groupBy: StatisticsGrouping): string {
  if (row.section !== undefined) return sectionName(row.section, groupBy)
  return row.comparison === undefined ? '' : `Nur Vergleich: ${sectionName(row.comparison, groupBy)}`
}

/**
 * @param currencyCode the bookkeeping currency
 * @param value the amount
 * @returns «CHF 1'250.00»
 */
export function moneyText(currencyCode: string, value: number): string {
  return `${currencyCode} ${formatAmount(value)}`
}

// --- the revenue by customer and by product ----------------------------------------------

/** What each part of the revenue without a product is called. */
export const WITHOUT_PRODUCT_LABELS: Record<RevenueWithoutProductKind, string> = {
  FREE_POSITIONS: 'Freie Positionen',
  MODULE_POSITIONS: 'Abo- und Zeitpositionen',
  ADVANCE_DEDUCTIONS: 'Verrechnete Akontorechnungen',
  DISCOUNT_AND_ROUNDING: 'Belegrabatt und Rundung',
}

/** What each of them holds, for the tooltip beside its name. */
export const WITHOUT_PRODUCT_HINTS: Record<RevenueWithoutProductKind, string> = {
  FREE_POSITIONS:
    'Positionen, die von Hand ohne Produkt erfasst wurden, auch Mahngebühren mit Entgelt.',
  MODULE_POSITIONS:
    'Positionen, die der Abo-Lauf oder das Abrechnen von Zeiten geschrieben hat. Welches von ' +
    'beiden, hält die Rechnung nicht fest.',
  ADVANCE_DEDUCTIONS:
    'Was Schlussrechnungen von ihren Akontorechnungen abgezogen haben. Der Betrag steht im ' +
    'Minus, weil die Akontorechnung ihn schon als Umsatz gezählt hat.',
  DISCOUNT_AND_ROUNDING:
    'Je Beleg sein Nettototal abzüglich der Summe seiner Positionen: der Rabatt auf dem ganzen ' +
    'Beleg und der Rappen, den das Umrechnen einer Fremdwährung verschiebt. Er wird auf kein ' +
    'Produkt verteilt.',
}

const SHARE = swissNumberFormat({ minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** What both rankings answer with around their rows. */
export type RankingAnswer = {
  range: StatisticsRange
  currencies: RankingTotal[]
  currencyCode?: string
}

/**
 * @param range the period and its comparison as the server resolved them
 * @returns whether the answer holds a comparison at all — the server names its days only then
 */
export function isRangeCompared(range: StatisticsRange): boolean {
  return range.compareFrom !== undefined && range.compareTo !== undefined
}

/**
 * @param answer the answer of a ranking
 * @returns the total of the currency its rows are in; `undefined` where nothing was invoiced in it
 */
export function rankingTotalOf(answer: RankingAnswer): RankingTotal | undefined {
  return answer.currencies.find(({ currencyCode }) => currencyCode === answer.currencyCode)
}

/**
 * @param share a share of the total in per cent, as the server rounded it
 * @returns «72.1 %», «-5.0 %»; a hyphen where the server sent none
 */
export function shareText(share: number | undefined): string {
  return share === undefined ? '-' : `${SHARE.format(share)} %`
}

/**
 * How long the bar of a share is. A share below zero has no bar, one above a hundred a full one:
 * the number beside it says the rest.
 *
 * @param share a share of the total in per cent
 * @returns a width from 0 to 100, in per cent of the cell
 */
export function shareBarWidth(share: number | undefined): number {
  if (share === undefined || Number.isNaN(share)) return 0
  return Math.min(100, Math.max(0, share))
}

/**
 * @param quantity how much of a product was invoiced
 * @param unitName the unit all its positions share
 * @returns «120 Stk.»; a hyphen without a quantity
 */
export function quantityText(quantity: number | undefined, unitName: string | undefined): string {
  if (quantity === undefined) return '-'
  return unitName === undefined ? formatQuantity(quantity) : `${formatQuantity(quantity)} ${unitName}`
}

// --- the invoices by state ---------------------------------------------------------------

/** The states the list is narrowed to, in the order the selection shows them. */
export const INVOICE_STATE_OPTIONS: readonly { value: InvoiceStateChoice; label: string }[] = [
  { value: 'ALL', label: 'Alle' },
  { value: 'OPEN', label: 'Offen' },
  { value: 'PARTLY_PAID', label: 'Teilbezahlt' },
  { value: 'OVERDUE', label: 'Überfällig' },
  { value: 'PAID', label: 'Bezahlt' },
]

/** What a state is called beside an invoice. */
export const INVOICE_STATE_LABELS: Record<InvoiceStateKey, string> = {
  PAID: 'Bezahlt',
  PARTLY_PAID: 'Teilbezahlt',
  OPEN: 'Offen',
}

/** What the list says where no invoice of the period is in the chosen state. */
export const NO_INVOICE_IN_STATE: Record<InvoiceStateChoice, string> = {
  ALL: 'Im Zeitraum wurde keine Rechnung ausgestellt.',
  OPEN: 'Keine Rechnung des Zeitraums ist offen.',
  PARTLY_PAID: 'Keine Rechnung des Zeitraums ist teilbezahlt.',
  OVERDUE: 'Keine Rechnung des Zeitraums ist überfällig.',
  PAID: 'Keine Rechnung des Zeitraums ist bezahlt.',
}

/**
 * How many invoices of the period the list holds for a state — the figure of the server, which
 * counts with the expression the list filters by.
 *
 * @param block the figures of one currency
 * @param state the state the list is narrowed to
 * @returns the number of invoices, `undefined` where the server sent none
 */
export function invoiceCountOf(
  block: InvoiceSummaryInCurrency,
  state: InvoiceStateChoice,
): number | undefined {
  switch (state) {
    case 'ALL':
      return block.invoices.value
    case 'OPEN':
      return block.states.open.invoices.value
    case 'PARTLY_PAID':
      return block.states.partlyPaid.invoices.value
    case 'OVERDUE':
      return block.overdueInvoices.value
    case 'PAID':
      return block.states.paid.invoices.value
  }
}

const DAYS = swissNumberFormat({ minimumFractionDigits: 1, maximumFractionDigits: 1 })

const SIGNED_DAYS = swissNumberFormat({
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
})

/**
 * @param days an average or a median of days
 * @returns «23.5», always with one decimal
 */
export function formatDays(days: number): string {
  return DAYS.format(days)
}

/**
 * @param change by how many days a payment duration is above or below its comparison
 * @returns «+2.5», «-1.0», «0.0»
 */
export function signedDays(change: number): string {
  return SIGNED_DAYS.format(change)
}

/**
 * @param days whole days from the invoice date to the day an invoice was paid
 * @returns «am selben Tag», «nach 1 Tag», «nach 12 Tagen»
 */
export function daysToPaymentText(days: number): string {
  if (days === 0) return 'am selben Tag'
  return days === 1 ? 'nach 1 Tag' : `nach ${formatCount(days)} Tagen`
}

/**
 * A count beside the one of the comparison, for the line under an amount.
 *
 * @param figure the count
 * @param compared whether the statistic was asked with a comparison
 * @param text writes the count, for example {@link invoiceCountText}
 * @returns «12 Rechnungen», with a comparison «12 Rechnungen, im Vergleich 9 (+3)»
 */
export function comparedCountText(
  figure: ComparedFigure,
  compared: boolean,
  text: (count: number) => string,
): string {
  const own = text(figure.value ?? 0)
  if (!compared || figure.comparison === undefined) return own
  const change = figure.change === undefined ? '' : ` (${signedCount(figure.change)})`
  return `${own}, im Vergleich ${formatCount(figure.comparison)}${change}`
}
