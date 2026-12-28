import { useLayoutEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../auth/useAuth'
import { ActionMenu, type ActionMenuGroup } from '../../components/ActionMenu'
import { IconButton } from '../../components/IconButton'
import { ErrorNotice, LoadingBlock } from '../../components/Notice'
import { SegmentedControl } from '../../components/SegmentedControl'
import type { OriginState } from '../../lib/origin'
import { TICKET_RIGHTS, TICKET_STATUS_LABELS, type TicketFilter } from '../../lib/ticket'
import { neighbourOf } from '../../lib/ticketBoard'
import type { Ticket, TicketRow, TicketStatus } from '../../lib/types'
import { AssignTicketsDialog } from './AssignTicketsDialog'
import { focusCard, ticketIdAt } from './boardCards'
import { QuickTicket } from './QuickTicket'
import { TicketBoardColumn } from './TicketBoardColumn'
import { LiftedTicketCard, TicketCard } from './TicketCard'
import { useTicketClock } from './useTicketClock'
import { useTicketBoard } from './useTicketBoard'
import { useTicketDrag } from './useTicketDrag'
import { useTicketPhases } from './useTicketPhases'

/**
 * The tickets of a filter in four columns, one per status: the board of «Alle Tickets» and of the
 * register of a project (#190, frontend ADR-0126).
 *
 * <p>A card dragged to another column changes its status and nothing else. Within a column the
 * order is the one of every list and cannot be changed, so while a card is held the board shows
 * where it will lie. Everything the pointer does, the menu of a card does as well. Under 1024 px
 * one column shows at a time, and the menu is the only way.
 *
 * <p>Without `TICKET_WRITE` the board can be looked at, and nothing on it moves; the same goes for
 * a card of an archived project. The menu also starts the stopwatch on a ticket, for whoever tracks
 * time, and the card it runs on says so to them alone (frontend ADR-0130).
 *
 * <p>Narrowed to a phase, a ticket written down at the head of «Offen» goes into that phase. A
 * completed phase takes no new ticket, so its board offers none (frontend ADR-0129).
 *
 * @param filter the filter as the backend is asked, the search settled
 * @param showsProject off where every card stands on the same project
 * @param origin what a ticket opened from here returns to
 * @param onCreated told a ticket written down on the board; left out where none can be
 * @param onShowInList opens the list on one status
 */
export function TicketBoard({
  tenantId,
  filter,
  showsProject,
  origin,
  onCreated,
  onShowInList,
}: {
  tenantId: number
  filter: TicketFilter
  showsProject: boolean
  origin: OriginState
  onCreated?: (ticket: Ticket) => void
  onShowInList: (status: TicketStatus) => void
}) {
  const mayWrite = useAuth().can(TICKET_RIGHTS.write)
  const { board, error, notice: last, move, say } = useTicketBoard(tenantId, filter)
  const clock = useTicketClock(tenantId, say)
  const notice = clock.stillTrue(last)
  const surface = useRef<HTMLDivElement>(null)
  const movable = (ticket: TicketRow) => mayWrite && ticket.editable
  const { drag, lifted, onPointerDown } = useTicketDrag(surface, board, movable, move)
  const { phases } = useTicketPhases(tenantId, typeof filter.phase === 'number' ? filter.projectId : null)
  const phase = phases.find((candidate) => candidate.phaseId === filter.phase) ?? null
  const writes = onCreated !== undefined && phase?.completed !== true

  /** The column that shows where there is room for one only. */
  const [onScreen, setOnScreen] = useState<TicketStatus>('OPEN')
  const [writing, setWriting] = useState(false)
  const add = useRef<HTMLSpanElement>(null)
  const [assigning, setAssigning] = useState<TicketRow | null>(null)
  // Closing keeps the dialog mounted for its fade, so whether it is open is kept apart.
  const [assignOpen, setAssignOpen] = useState(false)
  const [openings, setOpenings] = useState(0)

  // A card that changes its column is a new element, and the focus would be lost with the old
  // one: after a step in the menu, when a move is refused, and when an answer brings a change of
  // somebody else. React reports no blur for an element it takes away itself.
  const switcher = useRef<HTMLDivElement>(null)
  const focused = useRef<number | null>(null)
  /** The card beside the one that is sent on, for where its new column is out of sight. */
  const beside = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (focused.current === null || document.activeElement !== document.body) return
    const next = beside.current
    beside.current = null
    if (focusCard(surface.current, focused.current)) return
    if (next !== null && focusCard(surface.current, next)) return
    switcher.current
      ?.querySelector<HTMLInputElement>('input:checked')
      ?.focus({ preventScroll: true })
  })

  if (board === undefined) {
    return error === null ? (
      <LoadingBlock />
    ) : (
      <div className="p-5">
        <ErrorNotice error={error} />
      </div>
    )
  }

  const shown = drag?.preview ?? board
  const refusal = error ?? (notice?.refused === true ? new Error(notice.text) : null)
  const moveGroups = (ticket: TicketRow): ActionMenuGroup[] => [
    {
      heading: 'Verschieben nach',
      items: board.columns
        .filter(({ status }) => status !== ticket.status)
        .map(({ status }) => ({
          label: TICKET_STATUS_LABELS[status],
          onSelect: () => {
            beside.current = neighbourOf(board, ticket)
            move(ticket, status)
          },
        })),
    },
    {
      items: [
        {
          label: 'Zuweisen an …',
          onSelect: () => {
            setAssigning(ticket)
            setOpenings((count) => count + 1)
            setAssignOpen(true)
          },
        },
      ],
    },
  ]
  const menuOf = (ticket: TicketRow) => {
    const timeItems = clock.menuItems(ticket)
    const groups: ActionMenuGroup[] = [
      ...(movable(ticket) ? moveGroups(ticket) : []),
      ...(timeItems.length > 0 ? [{ items: timeItems }] : []),
    ]
    return groups.length === 0 ? undefined : (
      <ActionMenu label={`Aktionen zu ${ticket.ticketNumber}`} groups={groups} />
    )
  }

  return (
    <>
      {refusal !== null && (
        <div className="border-b border-line-subtle px-5 py-4">
          <ErrorNotice error={refusal} />
        </div>
      )}
      <div ref={switcher} className="px-4 pt-4 lg:hidden">
        <SegmentedControl
          label="Spalte"
          labelHidden
          block
          options={board.columns.map(({ status }) => ({
            value: status,
            label: TICKET_STATUS_LABELS[status],
          }))}
          value={onScreen}
          onChange={setOnScreen}
        />
      </div>
      {/* On a wide window the card itself shows what happened; a narrow one shows one column. */}
      <p
        role="status"
        aria-live="polite"
        className="px-5 text-small text-text-secondary not-empty:pt-3 lg:sr-only"
      >
        {notice?.refused === false ? notice.text : ''}
      </p>

      <div
        ref={surface}
        onPointerDown={onPointerDown}
        onFocus={(event) => {
          focused.current = ticketIdAt(event.target)
        }}
        onBlur={() => {
          focused.current = null
        }}
        // The place everything hidden from sight is measured from: from further out, it would widen
        // the page by the columns that are scrolled away.
        className={`relative flex overflow-x-auto px-1.5 lg:px-0 ${
          drag === null ? '' : 'cursor-grabbing select-none'
        }`}
      >
        {shown.columns.map((column) => (
          <TicketBoardColumn
            key={column.status}
            column={column}
            target={drag !== null && drag.over === column.status && drag.ticket.status !== column.status}
            onScreen={onScreen === column.status}
            onShowInList={() => onShowInList(column.status)}
            action={
              column.status === 'OPEN' && writes ? (
                <span ref={add}>
                  <IconButton label="Ticket direkt erfassen" onClick={() => setWriting(!writing)}>
                    <Plus size={16} aria-hidden />
                  </IconButton>
                </span>
              ) : undefined
            }
            renderCard={(ticket) =>
              ticket.id === drag?.ticket.id ? (
                <li
                  key={ticket.id}
                  aria-hidden
                  data-slot
                  className="rounded-[var(--radius-md)] border border-dashed border-text-tertiary"
                  style={{ height: drag.taken.height }}
                />
              ) : (
                <TicketCard
                  key={ticket.id}
                  ticket={ticket}
                  showsProject={showsProject}
                  origin={origin}
                  menu={menuOf(ticket)}
                  movable={movable(ticket)}
                  timed={clock.runsOn(ticket)}
                />
              )
            }
          >
            {column.status === 'OPEN' && writing && writes && (
              <QuickTicket
                tenantId={tenantId}
                partnerId={filter.partnerId}
                projectId={filter.projectId}
                asksProject={showsProject}
                phase={phase}
                onCreated={onCreated}
                onClose={() => {
                  setWriting(false)
                  add.current?.querySelector('button')?.focus()
                }}
              />
            )}
          </TicketBoardColumn>
        ))}
      </div>

      {drag !== null &&
        // Into the body: something above the board that moves or clips would take the card along.
        createPortal(
          <div
            ref={lifted}
            aria-hidden
            data-lifted
            className="pointer-events-none fixed z-40"
            style={{ left: drag.taken.left, top: drag.taken.top, width: drag.taken.width }}
          >
            <LiftedTicketCard
              ticket={drag.ticket}
              showsProject={showsProject}
              timed={clock.runsOn(drag.ticket)}
            />
          </div>,
          document.body,
        )}

      {clock.dialog}
      {mayWrite && assigning !== null && (
        <AssignTicketsDialog
          key={openings}
          tenantId={tenantId}
          ticketIds={[assigning.id]}
          open={assignOpen}
          onClose={() => setAssignOpen(false)}
          onAssigned={(_count, name) => {
            setAssignOpen(false)
            say(`${assigning.ticketNumber} ist ${name ?? 'niemandem'} zugewiesen.`)
          }}
        />
      )}
    </>
  )
}
