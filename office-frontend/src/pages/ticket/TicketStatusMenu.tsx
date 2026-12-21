import { ActionMenu } from '../../components/ActionMenu'
import { TICKET_STATUS_LABELS, isTicketStatus } from '../../lib/ticket'
import type { TicketRow, TicketStatus } from '../../lib/types'
import { TicketStatusBadge } from './TicketMarks'

/**
 * Where a ticket stands, as a badge that opens the other status to choose from: the way to change
 * it in a list without opening the ticket.
 *
 * <p>Only for whoever may change it. Everybody else gets the {@link TicketStatusBadge} alone.
 *
 * @param onChoose told the status it goes to
 */
export function TicketStatusMenu({
  ticket,
  onChoose,
}: {
  ticket: TicketRow
  onChoose: (to: TicketStatus) => void
}) {
  return (
    <ActionMenu
      label={`Status von ${ticket.ticketNumber}: ${TICKET_STATUS_LABELS[ticket.status]}`}
      groups={[
        {
          heading: 'Status ändern auf',
          items: Object.keys(TICKET_STATUS_LABELS)
            .filter(isTicketStatus)
            .filter((status) => status !== ticket.status)
            .map((status) => ({
              label: TICKET_STATUS_LABELS[status],
              onSelect: () => onChoose(status),
            })),
        },
      ]}
    >
      <TicketStatusBadge status={ticket.status} />
    </ActionMenu>
  )
}
