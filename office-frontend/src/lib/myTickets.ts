import { api } from './api'
import { listQuery } from './paging'
import { ticketUrl, ticketsKey, ticketsUrl } from './ticket'
import type { MyTicket, MyTicketCount, MyTicketGroup, Page, Ticket } from './types'

/**
 * «Meine Tickets»: what is on the signed-in user's hands, on a page and on the overview, and how
 * much of it is new to them (#191, frontend ADR-0127).
 *
 * <p>Whether somebody has seen a ticket is theirs alone. Only the answers asked for here carry it;
 * no other ticket the backend sends does (backend ADR-0215).
 */

/** Where the page stands. */
export const MY_TICKETS_PATH = '/meine-tickets'

/** What the blocks of the page are called. Which one a ticket stands in, the backend says. */
export const MY_TICKET_GROUP_LABELS: Record<MyTicketGroup, string> = {
  OVERDUE: 'Überfällig',
  TODAY: 'Heute',
  NEXT_DAYS: 'Nächste 7 Tage',
  LATER: 'Später',
  NO_DATE: 'Ohne Termin',
}

/**
 * @param tenantId the tenant
 * @returns cache key of everything that is one's own: the list, the widget and the number
 */
export function myTicketsKey(tenantId: number): readonly unknown[] {
  return [...ticketsKey(tenantId), 'mine']
}

/**
 * @param tenantId the tenant
 * @returns cache key every page of the list starts with, whatever its size
 */
export function myTicketPagesKey(tenantId: number): readonly unknown[] {
  return [...myTicketsKey(tenantId), 'pages']
}

/**
 * The tickets of the signed-in user that are not closed, what is overdue first.
 *
 * @param tenantId the tenant
 * @param size how many
 * @param page zero based
 * @returns the question
 */
export function myTicketsQuery(tenantId: number, size: number, page = 0) {
  const query = listQuery({ page, size })
  return {
    queryKey: [...myTicketPagesKey(tenantId), query],
    queryFn: () => api.get<Page<MyTicket>>(`${ticketsUrl(tenantId)}/mine?${query}`),
  }
}

/**
 * @param tenantId the tenant
 * @returns the question for how many there are, and how many of them are new
 */
export function myTicketCountQuery(tenantId: number) {
  return {
    queryKey: [...myTicketsKey(tenantId), 'count'],
    queryFn: () => api.get<MyTicketCount>(`${ticketsUrl(tenantId)}/mine/count`),
  }
}

/**
 * Tells the backend that a ticket was opened. It matters only to whoever the ticket is assigned
 * to, and the answer never says whether it did.
 *
 * @param tenantId the tenant
 * @param ticketId the ticket
 */
export function markTicketSeen(tenantId: number, ticketId: number): Promise<void> {
  return api.post<void>(`${ticketUrl(tenantId, ticketId)}/seen`)
}

/**
 * A page of one's own tickets after one of them changed its status.
 *
 * @param page the page
 * @param changed the ticket as the backend answered it
 * @returns the page with it, or without it once it is closed; `page` itself when it was not on it
 */
export function withChangedTicket(page: Page<MyTicket>, changed: Ticket): Page<MyTicket> {
  if (!page.content.some(({ ticket }) => ticket.id === changed.id)) return page
  if (changed.status === 'DONE' || changed.status === 'DISCARDED') {
    return {
      ...page,
      content: page.content.filter(({ ticket }) => ticket.id !== changed.id),
      totalElements: page.totalElements - 1,
    }
  }
  return {
    ...page,
    content: page.content.map((mine) =>
      // Whoever works on a ticket has seen it.
      mine.ticket.id === changed.id ? { ...mine, ticket: changed, isNew: false } : mine,
    ),
  }
}
