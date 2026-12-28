import {
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  Equal,
  MessageSquare,
  Paperclip,
  SquareCheck,
  Timer,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { Badge } from '../../components/Badge'
import { formatCount, formatDate, formatZurichDateTime, initialsOf } from '../../lib/format'
import {
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONES,
  ticketPersonName,
} from '../../lib/ticket'
import { ticketAttachmentCountText } from '../../lib/ticketAttachments'
import { checklistProgressText } from '../../lib/ticketChecklist'
import { ticketCommentCountText } from '../../lib/ticketTimeline'
import type {
  TicketPriority,
  TicketRow,
  TicketStatus,
  TicketTimelinePerson,
} from '../../lib/types'

/**
 * The marks of a ticket. Each says in words what it stands for; sign and colour only help the eye
 * that runs down a column.
 */

/**
 * Whom a ticket is for, and below it the project the work belongs to. An internal project has no
 * customer and then stands alone.
 */
export function TicketTarget({ ticket }: { ticket: TicketRow }) {
  const project = [ticket.projectNumber, ticket.projectName].filter(Boolean).join(' ')
  return (
    <>
      {ticket.customerName ?? (project || '-')}
      {ticket.customerName && project !== '' && (
        <span className="block text-small text-text-tertiary">{project}</span>
      )}
    </>
  )
}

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

/**
 * How urgent a ticket is.
 *
 * @param signOnly where there is no room for the word: it is read out and shows under the mouse
 */
export function TicketPriorityMark({
  priority,
  signOnly = false,
}: {
  priority: TicketPriority
  signOnly?: boolean
}) {
  const { icon: Sign, className } = PRIORITY_SIGNS[priority]
  const label = TICKET_PRIORITY_LABELS[priority]
  return (
    <span
      title={signOnly ? label : undefined}
      className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}
    >
      <Sign size={14} aria-hidden className="shrink-0" />
      {signOnly ? <span className="sr-only">{label}</span> : label}
    </span>
  )
}

/**
 * That a ticket is new to whoever looks at it, as a dot in the space before its title, so the
 * titles stay in one line. It is read out as «Neu». The element around both is `relative`.
 */
export function TicketNewMark() {
  return (
    <>
      <span
        aria-hidden
        className="absolute -left-3 top-1.5 size-1.5 rounded-[var(--radius-full)] bg-accent"
      />
      <span className="sr-only">Neu: </span>
    </>
  )
}

/**
 * The date of a ticket, with the word «überfällig» where the backend says it is.
 *
 * @param signOnly where there is no room for the word: the sign stands for it, and it is read out
 */
export function TicketDueDate({
  ticket,
  signOnly = false,
}: {
  ticket: Pick<TicketRow, 'dueDate' | 'overdue'>
  signOnly?: boolean
}) {
  if (!ticket.dueDate) return <span className="text-text-tertiary">-</span>
  if (!ticket.overdue) {
    return <span className="whitespace-nowrap tabular-nums text-text-secondary">{formatDate(ticket.dueDate)}</span>
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 font-medium text-danger">
      <span className="whitespace-nowrap tabular-nums">{formatDate(ticket.dueDate)}</span>
      <span className="inline-flex items-center gap-1 text-small">
        <TriangleAlert size={12} aria-hidden className="shrink-0" />
        <span className={signOnly ? 'sr-only' : undefined}>überfällig</span>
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
  const { assigneeUserId: userId, assigneeName: name, assigneeActive: active } = ticket
  if (userId == null) return <span className="sr-only">Niemandem zugewiesen</span>
  const person = { userId, name, active }
  return (
    <span title={ticketPersonName(person)}>
      <TicketPersonInitials person={person} />
      <span className="sr-only">Zugewiesen an {ticketPersonName(person)}</span>
    </span>
  )
}

/** The initials of a person in a circle, for the eye only: the name stands beside them. */
export function TicketPersonInitials({ person }: { person: TicketTimelinePerson }) {
  return (
    <span
      aria-hidden
      className={`grid size-6 shrink-0 place-items-center rounded-[var(--radius-full)] bg-sunken text-micro font-semibold ${
        person.active ? 'text-text-secondary' : 'text-text-tertiary'
      }`}
    >
      {initialsOf(person.name ?? ticketPersonName(person))}
    </span>
  )
}

/** Who takes care of a ticket, «Niemand» where nobody does. */
export function TicketAssigneeName({
  ticket,
}: {
  ticket: Pick<TicketRow, 'assigneeUserId' | 'assigneeName' | 'assigneeActive'>
}) {
  const { assigneeUserId: userId, assigneeName: name, assigneeActive: active } = ticket
  if (userId == null) return <span className="text-text-tertiary">Niemand</span>
  return (
    <span className={active ? 'text-text-secondary' : 'text-text-tertiary'}>
      {ticketPersonName({ userId, name, active })}
    </span>
  )
}

/**
 * That one's own stopwatch runs on a ticket: a sign and the word, so it does not hang on the colour.
 * Never said of anybody else's — who works on what right now is nobody's business (OR Art. 328b).
 */
export function TicketTimerMark() {
  return (
    <span
      title="Ihre Stoppuhr läuft auf diesem Ticket"
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-accent-text"
    >
      <Timer size={14} aria-hidden className="shrink-0" />
      <span aria-hidden>läuft</span>
      <span className="sr-only">Ihre Stoppuhr läuft auf diesem Ticket</span>
    </span>
  )
}

/**
 * How far the checklist of a ticket is and how many comments and files it has, «3/5», «2» and «1»,
 * side by side.
 * Each stands there only when there is something to count.
 */
export function TicketCountMarks({
  ticket: { checklistDone: done, checklistTotal: total, commentCount, attachmentCount },
}: {
  ticket: Pick<TicketRow, 'checklistDone' | 'checklistTotal' | 'commentCount' | 'attachmentCount'>
}) {
  if (total === 0 && commentCount === 0 && attachmentCount === 0) return null
  return (
    <span className="inline-flex items-center gap-x-2.5">
      {total > 0 && (
        <CountMark
          icon={SquareCheck}
          short={`${done}/${total}`}
          said={`Checkliste: ${checklistProgressText(done, total)}`}
        />
      )}
      {commentCount > 0 && (
        <CountMark
          icon={MessageSquare}
          short={formatCount(commentCount)}
          said={ticketCommentCountText(commentCount)}
        />
      )}
      {attachmentCount > 0 && (
        <CountMark
          icon={Paperclip}
          short={formatCount(attachmentCount)}
          said={ticketAttachmentCountText(attachmentCount)}
        />
      )}
    </span>
  )
}

/** A sign and a number for the eye, and what they stand for in words. */
function CountMark({ icon: Sign, short, said }: { icon: LucideIcon; short: string; said: string }) {
  return (
    <span
      title={said}
      className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums text-text-secondary"
    >
      <Sign size={13} aria-hidden className="shrink-0" />
      <span aria-hidden>{short}</span>
      <span className="sr-only">{said}</span>
    </span>
  )
}

/** A moment in the life of a ticket: day and time in Zurich, the same for whoever reads it. */
export function TicketTime({ at }: { at: string }) {
  return (
    <time dateTime={at} className="whitespace-nowrap tabular-nums">
      {formatZurichDateTime(at)}
    </time>
  )
}
