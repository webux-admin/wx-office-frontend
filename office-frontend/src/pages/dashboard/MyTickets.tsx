import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listRowsThatFit } from '../../dashboard/listRows'
import { formatCount } from '../../lib/format'
import { MY_TICKETS_PATH, myTicketsQuery } from '../../lib/myTickets'
import { TICKET_PATH } from '../../lib/ticket'
import { TicketDueDate, TicketNewMark, TicketPriorityMark } from '../ticket/TicketMarks'
import { ORIGIN } from './origin'
import { WidgetList, WidgetRow } from './WidgetList'

/**
 * The tickets of the signed-in user that are not closed, as many as fit, what is overdue first
 * (#191, frontend ADR-0127).
 *
 * <p>Where there are more, the heading says how many, and it leads to «Meine Tickets» with all of
 * them. What is new carries a dot, which goes once the ticket was opened.
 */
export function MyTickets({ tenantId, height }: { tenantId: number; height: number }) {
  const rows = listRowsThatFit(height)
  const mine = useQuery({
    ...myTicketsQuery(tenantId, rows),
    // A list that is made higher keeps its rows while the further ones arrive.
    placeholderData: keepPreviousData,
  })
  const shown = (mine.data?.content ?? []).slice(0, rows)
  const total = mine.data?.totalElements ?? 0

  return (
    <WidgetList
      title="Meine Tickets"
      to={MY_TICKETS_PATH}
      note={
        shown.length < total ? `${formatCount(shown.length)} von ${formatCount(total)}` : undefined
      }
      state={mine}
      empty="Ihnen ist zurzeit kein unerledigtes Ticket zugewiesen."
    >
      {shown.map(({ ticket, isNew }) => (
        <WidgetRow key={ticket.id} to={`${TICKET_PATH}/${ticket.id}`} state={ORIGIN}>
          <TicketPriorityMark priority={ticket.priority} signOnly />
          <span className="relative flex min-w-0 flex-1 text-body">
            {isNew && <TicketNewMark />}
            <span className={`truncate ${isNew ? 'font-medium' : ''}`}>{ticket.title}</span>
            {/* A long title gives way first, or most rows would not say which project it is. */}
            <span className="max-w-[40%] shrink-0 truncate whitespace-pre text-text-secondary">
              {` · ${ticket.projectName ?? ticket.projectNumber ?? '-'}`}
            </span>
          </span>
          {ticket.dueDate && (
            <span className="shrink-0 text-small">
              <TicketDueDate ticket={ticket} signOnly />
            </span>
          )}
        </WidgetRow>
      ))}
    </WidgetList>
  )
}
