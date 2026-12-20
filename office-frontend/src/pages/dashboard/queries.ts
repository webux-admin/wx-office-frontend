import { api } from '../../lib/api'
import { openItemsKey } from '../../lib/openItem'
import { listQuery } from '../../lib/paging'
import {
  OFFER_KIND,
  ORDER_KIND,
  dueOfferRemindersKey,
  salesDocumentListKey,
  type SalesDocumentKind,
} from '../../lib/salesDocument'
import {
  evaluationGroupsKey,
  evaluationGroupsUrl,
  type TimeEvaluationFilter,
} from '../../lib/timeEvaluation'
import type {
  DocumentSummary,
  DueOfferReminder,
  InvoicedRevenue,
  OfferStatistics,
  OpenItemAging,
  Page,
  Partner,
  PriceGroup,
  RevenueByCustomer,
  TimeGroup,
} from '../../lib/types'

/**
 * What the widgets of the overview ask the server for.
 *
 * <p>Each question stands here once with its cache key, because two places ask some of them: the
 * list that draws the rows, and the standard view, which leaves out a list without rows.
 */

/** A list of records, as a page or whole. */
export type Records = Page<unknown> | unknown[]

/** One question: where its answer is kept and how it is fetched. */
export type RecordsQuery = { queryKey: readonly unknown[]; queryFn: () => Promise<Records> }

/**
 * How many records a list holds in total.
 *
 * @param answer the answer of the server
 * @returns the total of a page, or the length of a whole list
 */
export function totalOf(answer: Records): number {
  return Array.isArray(answer) ? answer.length : answer.totalElements
}

/**
 * How many records the answer itself carries, which for a page may be fewer than the total.
 *
 * @param answer the answer of the server
 * @returns the number of rows there are to show
 */
export function rowsOf(answer: Records): number {
  return Array.isArray(answer) ? answer.length : answer.content.length
}

/**
 * Asks a paged list for one row, to read the total off it.
 *
 * @param path the list, as its path segment
 * @param query the filters plus `size=1`
 * @param key where to file the answer; left out, the path names it. A tile whose number a mask
 *   has to be able to mark stale hands in the key that mask invalidates — otherwise the overview
 *   keeps counting what was true before the save
 * @returns the question, per tenant
 */
export function countQuery(
  path: string,
  query: string,
  key: (tenantId: number) => readonly unknown[] = (tenantId) => [path, tenantId, query],
): (tenantId: number) => RecordsQuery {
  return (tenantId) => ({
    queryKey: key(tenantId),
    queryFn: () => api.get<Page<unknown>>(`/api/tenants/${tenantId}/${path}?${query}`),
  })
}

/** What a document tile counts: one row, to read the number of drafts off the page. */
const DRAFTS = listQuery({ status: ['DRAFT'], size: 1 })

/**
 * Counts the drafts of one kind of document.
 *
 * @param kind the kind
 * @returns the question, per tenant
 */
export function draftsQuery(kind: SalesDocumentKind): (tenantId: number) => RecordsQuery {
  return countQuery(kind.resource, DRAFTS, (tenantId) =>
    salesDocumentListKey(kind, tenantId, DRAFTS),
  )
}

/**
 * The price groups, whole: there are a handful, and the endpoint knows no pages.
 *
 * @param tenantId the active tenant
 * @returns the question
 */
export function priceGroupsQuery(tenantId: number) {
  return {
    queryKey: ['price-groups', tenantId],
    queryFn: () => api.get<PriceGroup[]>(`/api/tenants/${tenantId}/price-groups`),
  }
}

/**
 * The partners entered last — asked for by the moment they were entered, not guessed from the
 * order rows arrive in.
 *
 * @param tenantId the active tenant
 * @param rows how many
 * @returns the question
 */
export function recentPartnersQuery(tenantId: number, rows: number) {
  const query = listQuery({ activeOnly: true, sort: 'createdAt,desc', size: rows })
  return {
    queryKey: ['partners', tenantId, query],
    queryFn: () => api.get<Page<Partner>>(`/api/tenants/${tenantId}/partners?${query}`),
  }
}

/**
 * The newest orders.
 *
 * @param tenantId the active tenant
 * @param rows how many
 * @returns the question
 */
export function recentOrdersQuery(tenantId: number, rows: number) {
  const query = listQuery({ sort: 'documentDate,desc', size: rows })
  return {
    queryKey: salesDocumentListKey(ORDER_KIND, tenantId, query),
    queryFn: () => api.get<Page<DocumentSummary>>(`/api/tenants/${tenantId}/orders?${query}`),
  }
}

/**
 * The due follow-up reminders of the signed-in user; the backend narrows to their own.
 *
 * @param tenantId the active tenant
 * @returns the question
 */
export function dueRemindersQuery(tenantId: number) {
  return {
    queryKey: dueOfferRemindersKey(tenantId),
    queryFn: () =>
      api.get<DueOfferReminder[]>(`/api/tenants/${tenantId}/offers/reminders/due`),
  }
}

/** Where the statistics of the invoices are asked for and filed. */
const INVOICE_STATISTICS = 'invoice-statistics'

/**
 * Every invoice, payment, offer and time entry changes these figures, and so many masks write one
 * that the statistics do not wait for any of them: they are asked for again each time the overview
 * opens.
 */
const ALWAYS_ASKED_AGAIN = 0

/**
 * The invoiced revenue of twelve months and of the year, each beside the year before.
 *
 * @param tenantId the active tenant
 * @returns the question
 */
export function invoicedRevenueQuery(tenantId: number) {
  return {
    queryKey: [INVOICE_STATISTICS, tenantId, 'revenue'],
    queryFn: () => api.get<InvoicedRevenue>(`/api/tenants/${tenantId}/${INVOICE_STATISTICS}/revenue`),
    staleTime: ALWAYS_ASKED_AGAIN,
  }
}

/**
 * The customers with the largest invoiced revenue. The server adds up whoever is left out, so it
 * has to know how many are shown.
 *
 * @param tenantId the active tenant
 * @param top how many customers, 1 to 10
 * @returns the question
 */
export function revenueByCustomerQuery(tenantId: number, top: number) {
  return {
    queryKey: [INVOICE_STATISTICS, tenantId, 'revenue-customers', top],
    queryFn: () =>
      api.get<RevenueByCustomer>(
        `/api/tenants/${tenantId}/${INVOICE_STATISTICS}/revenue/customers?${listQuery({ top })}`,
      ),
    staleTime: ALWAYS_ASKED_AGAIN,
  }
}

/**
 * The open items by how long they have been due, per currency.
 *
 * @param tenantId the active tenant
 * @returns the question
 */
export function openItemAgingQuery(tenantId: number) {
  return {
    queryKey: openItemsKey(tenantId, 'aging'),
    queryFn: () => api.get<OpenItemAging>(`/api/tenants/${tenantId}/open-items/aging`),
    staleTime: ALWAYS_ASKED_AGAIN,
  }
}

/**
 * The open offers, and how the others of the last twelve months turned out.
 *
 * @param tenantId the active tenant
 * @returns the question
 */
export function offerStatisticsQuery(tenantId: number) {
  return {
    queryKey: salesDocumentListKey(OFFER_KIND, tenantId, 'statistics'),
    queryFn: () => api.get<OfferStatistics>(`/api/tenants/${tenantId}/offers/statistics`),
    staleTime: ALWAYS_ASKED_AGAIN,
  }
}

/**
 * The times of everybody together, added up per week.
 *
 * @param tenantId the active tenant
 * @param filter which times, with a range of at most a year
 * @returns the question; the answer leaves out a week without time
 */
export function hoursPerWeekQuery(tenantId: number, filter: TimeEvaluationFilter) {
  return {
    queryKey: evaluationGroupsKey(tenantId, 'week', filter),
    queryFn: () => api.get<TimeGroup[]>(evaluationGroupsUrl(tenantId, 'week', filter)),
    staleTime: ALWAYS_ASKED_AGAIN,
  }
}
