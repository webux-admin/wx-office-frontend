import { useId, type ReactNode } from 'react'
import { GripVertical, Lock } from 'lucide-react'
import { Link } from 'react-router'
import type { OriginState } from '../../lib/origin'
import { TICKET_PATH, TICKET_TYPE_LABELS } from '../../lib/ticket'
import type { TicketRow } from '../../lib/types'
import {
  TicketAssigneeInitials,
  TicketCountMarks,
  TicketDueDate,
  TicketPriorityMark,
  TicketTimerMark,
} from './TicketMarks'

/** The frame of a card, the same in a column and in the hand. */
const FRAME = 'rounded-[var(--radius-md)] border border-line bg-surface'

const READ_ONLY = 'Nur lesen, das Projekt ist archiviert'

/**
 * One ticket on the board: number, project, title, priority, kind of work, date and who has it.
 * How far its checklist is, how many comments it has and that one's own stopwatch runs on it stand
 * there only when there is something to say.
 * Nothing more, so a column can be read at a glance.
 *
 * <p>The title is the link and reaches over the whole card, so Enter and a click anywhere open the
 * ticket. What acts on the card lies above that link and comes after it for the keyboard; the
 * initials lie above it as well, or their name would not show under the mouse.
 *
 * @param showsProject off where every card stands on the same project
 * @param origin what the ticket returns to
 * @param menu the ways to act on it, if there are any
 * @param movable whether it can be dragged, by a finger at the grip that stands beside the menu
 * @param timed whether the stopwatch of the signed-in user runs on it
 */
export function TicketCard({
  ticket,
  showsProject,
  origin,
  menu,
  movable,
  timed,
}: {
  ticket: TicketRow
  showsProject: boolean
  origin: OriginState
  menu?: ReactNode
  movable: boolean
  timed: boolean
}) {
  const facts = useId()
  return (
    <li
      data-ticket={ticket.id}
      className={`${FRAME} relative isolate transition-colors hover:border-text-tertiary has-[a:focus-visible]:outline has-[a:focus-visible]:outline-[0.125rem] has-[a:focus-visible]:outline-offset-[0.125rem] has-[a:focus-visible]:outline-accent-text ${
        movable ? 'lg:select-none' : ''
      }`}
    >
      <CardContent
        ticket={ticket}
        showsProject={showsProject}
        timed={timed}
        facts={facts}
        title={
          <Link
            to={`${TICKET_PATH}/${ticket.id}`}
            state={origin}
            // The browser would drag the link itself, as an address.
            draggable={false}
            aria-label={`${ticket.ticketNumber} ${ticket.title}`}
            aria-describedby={facts}
            className="outline-none after:absolute after:inset-0 after:rounded-[var(--radius-md)]"
          >
            {ticket.title}
          </Link>
        }
      />
      <span className="absolute right-1.5 top-2 z-10 flex">
        {/* Only for a finger or a pen: a mouse takes the card anywhere. This spot gives up
            scrolling the page, and only this one. */}
        {movable && (
          <span
            data-grip
            aria-hidden
            className="hidden size-icon-button touch-none place-items-center text-text-tertiary lg:any-pointer-coarse:grid"
          >
            <GripVertical size={15} />
          </span>
        )}
        {menu}
        {!ticket.editable && (
          <span
            title={READ_ONLY}
            className="grid size-icon-button place-items-center text-text-tertiary"
          >
            <Lock size={13} aria-hidden />
            <span className="sr-only">{READ_ONLY}</span>
          </span>
        )}
      </span>
    </li>
  )
}

/** The card while it is dragged: the same content, held above the page and out of reach. */
export function LiftedTicketCard({
  ticket,
  showsProject,
  timed,
}: {
  ticket: TicketRow
  showsProject: boolean
  timed: boolean
}) {
  return (
    <div className={`${FRAME} shadow-lifted`}>
      <CardContent ticket={ticket} showsProject={showsProject} timed={timed} title={ticket.title} />
    </div>
  )
}

function CardContent({
  ticket,
  showsProject,
  timed,
  facts,
  title,
}: {
  ticket: TicketRow
  showsProject: boolean
  timed: boolean
  /** Id of the line of facts, which describes the link. */
  facts?: string
  title: ReactNode
}) {
  return (
    <div className="px-3 py-2">
      {/* The room on the right is for what acts on the card. */}
      <div className="flex min-h-icon-button items-center gap-2 pr-6 text-small text-text-secondary lg:any-pointer-coarse:pr-12">
        <span className="shrink-0 font-mono">{ticket.ticketNumber}</span>
        {showsProject && (
          <span className="min-w-0 truncate">{ticket.projectName ?? ticket.projectNumber}</span>
        )}
      </div>
      <p className="mb-2 mt-0.5 line-clamp-3 font-medium wrap-anywhere">{title}</p>
      <div id={facts} className="flex items-end justify-between gap-2 pb-0.5 text-small">
        <span className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          {timed && <TicketTimerMark />}
          <TicketPriorityMark priority={ticket.priority} />
          <span className="text-text-secondary">{TICKET_TYPE_LABELS[ticket.type]}</span>
          {ticket.dueDate && <TicketDueDate ticket={ticket} />}
          <TicketCountMarks ticket={ticket} />
        </span>
        <span className="relative z-10 shrink-0">
          <TicketAssigneeInitials ticket={ticket} />
        </span>
      </div>
    </div>
  )
}
