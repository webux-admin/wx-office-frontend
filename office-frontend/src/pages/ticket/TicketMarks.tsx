import { ChevronDown, ChevronUp, ChevronsUp, Equal, TriangleAlert, type LucideIcon } from 'lucide-react'
import { Badge } from '../../components/Badge'
import { formatDate, initialsOf } from '../../lib/format'
import { TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS, TICKET_STATUS_TONES } from '../../lib/ticket'
import type { TicketPriority, TicketRow, TicketStatus } from '../../lib/types'

/**
 * The marks of a ticket. Each says in words what it stands for; sign and colour only help the eye
 * that runs down a column.
 */

/** Where a ticket stands. */
export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return <Badge tone={TICKET_STATUS_TONES[status]}>{TICKET_STATUS_LABELS[status]}</Badge>
}

/** The sign of each priority: up for what comes first, down for what can wait. */
const PRIORITY_SIGNS: Record<TicketPriority, { icon: LucideIcon; className: string }> = {
  URGENT: { icon: ChevronsUp, className: 'font-medium text-danger' },
  HIGH: { icon: ChevronUp, className: 'font-medium text-text-primary' },
  NORMAL: { icon: Equal, className: 'text-text-secondary' },
  LOW: { icon: ChevronDown, className: 'text-text-tertiary' },
}

/** How urgent a ticket is. */
export function TicketPriorityMark({ priority }: { priority: TicketPriority }) {
  const { icon: Sign, className } = PRIORITY_SIGNS[priority]
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
      <Sign size={14} aria-hidden className="shrink-0" />
      {TICKET_PRIORITY_LABELS[priority]}
    </span>
  )
}

/** The date of a ticket, with the word «überfällig» where the backend says it is. */
export function TicketDueDate({ ticket }: { ticket: Pick<TicketRow, 'dueDate' | 'overdue'> }) {
  if (!ticket.dueDate) return <span className="text-text-tertiary">-</span>
  if (!ticket.overdue) {
    return <span className="whitespace-nowrap tabular-nums text-text-secondary">{formatDate(ticket.dueDate)}</span>
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 font-medium text-danger">
      <span className="whitespace-nowrap tabular-nums">{formatDate(ticket.dueDate)}</span>
      <span className="inline-flex items-center gap-1 text-small">
        <TriangleAlert size={12} aria-hidden className="shrink-0" />
        überfällig
      </span>
    </span>
  )
}

/**
 * Who takes care of a ticket by the initials, where there is no room for the name. The name is
 * read out and shows under the mouse; nobody is an empty place, which is said as well.
 */
export function TicketAssigneeInitials({
  ticket,
}: {
  ticket: Pick<TicketRow, 'assigneeUserId' | 'assigneeName' | 'assigneeActive'>
}) {
  if (ticket.assigneeUserId == null) return <span className="sr-only">Niemandem zugewiesen</span>
  const name = ticket.assigneeName ?? `Benutzer ${ticket.assigneeUserId}`
  const said = ticket.assigneeActive ? name : `${name} (deaktiviert)`
  return (
    <span
      title={said}
      className={`grid size-6 shrink-0 place-items-center rounded-[var(--radius-full)] bg-sunken text-micro font-semibold ${
        ticket.assigneeActive ? 'text-text-secondary' : 'text-text-tertiary'
      }`}
    >
      <span aria-hidden>{initialsOf(name)}</span>
      <span className="sr-only">Zugewiesen an {said}</span>
    </span>
  )
}

/** Who takes care of a ticket, «Niemand» where nobody does. */
export function TicketAssigneeName({
  ticket,
}: {
  ticket: Pick<TicketRow, 'assigneeUserId' | 'assigneeName' | 'assigneeActive'>
}) {
  if (ticket.assigneeUserId == null) return <span className="text-text-tertiary">Niemand</span>
  const name = ticket.assigneeName ?? `Benutzer ${ticket.assigneeUserId}`
  return ticket.assigneeActive ? (
    <span className="text-text-secondary">{name}</span>
  ) : (
    <span className="text-text-tertiary">{name} (deaktiviert)</span>
  )
}
