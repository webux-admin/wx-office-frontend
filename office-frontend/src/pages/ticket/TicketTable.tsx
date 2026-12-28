import { useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ListOrdered, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../components/Button'
import { DataTable, type Column } from '../../components/DataTable'
import { useAuth } from '../../auth/useAuth'
import { api } from '../../lib/api'
import { formatCount } from '../../lib/format'
import type { OriginState } from '../../lib/origin'
import { emptyPage } from '../../lib/paging'
import {
  TICKET_PATH,
  TICKET_RIGHTS,
  ticketCountText,
  ticketsAssignedText,
  ticketsKey,
  ticketsMovedText,
  ticketsQuery,
  ticketsUrl,
  type TicketFilter,
} from '../../lib/ticket'
import type { Page, TicketRow } from '../../lib/types'
import { AssignTicketsDialog } from './AssignTicketsDialog'
import { MoveToPhaseDialog } from './MoveToPhaseDialog'
import {
  TicketAssigneeName,
  TicketCountMarks,
  TicketDueDate,
  TicketPriorityMark,
  TicketStatusBadge,
  TicketTarget,
} from './TicketMarks'
import { useTicketPhases } from './useTicketPhases'

/**
 * The tickets of a filter: the list of «Alle Tickets» and of the register of a project.
 *
 * <p>The order is the backend's and cannot be changed: the most urgent first, then the earliest
 * date. With `TICKET_WRITE` rows are ticked — over several pages — and given to one person with
 * «Zuweisen an …», all of them or none. A ticket of an archived project has no box.
 *
 * <p>Narrowed to a project with phases, the same rows go into one phase with «In Phase verschieben
 * …». The phase of a row stands below customer and project, or, where no project is shown, in a column of
 * its own while a row of the page has one (backend ADR-0217).
 *
 * @param filter the filter as the backend is asked, the search settled
 * @param showsProject off where every row stands on the same project
 * @param origin what a ticket opened from here returns to
 * @param empty what stands in place of an empty list
 */
export function TicketTable({
  tenantId,
  filter,
  showsProject,
  origin,
  empty,
}: {
  tenantId: number
  filter: TicketFilter
  showsProject: boolean
  origin: OriginState
  empty: ReactNode
}) {
  const { can } = useAuth()
  const mayWrite = can(TICKET_RIGHTS.write)
  const [page, setPage] = useState(0)
  const [ticked, setTicked] = useState<ReadonlySet<string | number>>(new Set())
  const [assigning, setAssigning] = useState(false)
  const [moving, setMoving] = useState(false)
  // A phase belongs to one project: tickets are moved only where the list shows a single one.
  const { phases } = useTicketPhases(tenantId, filter.projectId)
  const movesToPhase = mayWrite && phases.length > 0
  // Counts the openings, so every one starts without a person; closing keeps the dialog mounted
  // for its fade.
  const [openings, setOpenings] = useState(0)
  // What the last assignment did; gone with the next tick and the next filter.
  const [done, setDone] = useState<string | null>(null)

  // Another filter starts at its first page. What is ticked may not be on any page of it, and
  // what cannot be seen must not be handed on.
  const question = ticketsQuery(filter, 0)
  const [asked, setAsked] = useState(question)
  if (asked !== question) {
    setAsked(question)
    setPage(0)
    setTicked(new Set())
    setDone(null)
  }

  const query = ticketsQuery(filter, page)
  const tickets = useQuery({
    queryKey: [...ticketsKey(tenantId), 'list', query],
    queryFn: () => api.get<Page<TicketRow>>(`${ticketsUrl(tenantId)}?${query}`),
    placeholderData: keepPreviousData,
  })
  const result = tickets.data ?? emptyPage<TicketRow>()

  // Handing on the last rows of a filter by person leaves its last page empty; the one before it
  // is the last one now.
  if (page > 0 && tickets.isSuccess && !tickets.isPlaceholderData && result.content.length === 0) {
    setPage(Math.max(0, result.totalPages - 1))
  }

  const projectColumn: Column<TicketRow> = {
    key: 'project',
    header: 'Kunde und Projekt',
    hideBelow: 'sm',
    render: (ticket) => (
      <span className="text-text-secondary">
        <TicketTarget ticket={ticket} />
        {ticket.phaseName && (
          <span className="block text-small text-text-tertiary">{ticket.phaseName}</span>
        )}
      </span>
    ),
  }
  // Only where it says something: a column empty for everybody would stand for nothing.
  const phaseColumn: Column<TicketRow> = {
    key: 'phase',
    header: 'Phase',
    width: 'w-column-md',
    hideBelow: 'sm',
    render: (ticket) => <span className="text-text-secondary">{ticket.phaseName ?? '-'}</span>,
  }
  const phased = !showsProject && result.content.some((ticket) => ticket.phaseName != null)
  const columns: Column<TicketRow>[] = [
    {
      key: 'number',
      header: 'Nummer',
      width: 'w-column-sm',
      render: (ticket) => (
        <Link
          to={`${TICKET_PATH}/${ticket.id}`}
          state={origin}
          className="font-mono text-small transition-colors hover:text-accent-text"
        >
          {ticket.ticketNumber}
        </Link>
      ),
    },
    {
      key: 'title',
      header: 'Titel',
      // Not squeezed by a long customer beside it.
      width: 'w-1/4',
      render: (ticket) => (
        <span className="inline-flex flex-wrap items-center gap-x-2.5 text-small">
          <span className="text-body font-medium break-words">{ticket.title}</span>
          <TicketCountMarks ticket={ticket} />
        </span>
      ),
    },
    ...(showsProject ? [projectColumn] : []),
    ...(phased ? [phaseColumn] : []),
    {
      key: 'status',
      header: 'Status',
      width: 'w-column-sm',
      render: (ticket) => <TicketStatusBadge status={ticket.status} />,
    },
    {
      key: 'priority',
      header: 'Priorität',
      width: 'w-column-sm',
      hideBelow: 'sm',
      render: (ticket) => <TicketPriorityMark priority={ticket.priority} />,
    },
    {
      key: 'assignee',
      header: 'Zugewiesen',
      width: 'w-column-lg',
      hideBelow: 'sm',
      render: (ticket) => <TicketAssigneeName ticket={ticket} />,
    },
    {
      key: 'dueDate',
      header: 'Termin',
      width: 'w-column-sm',
      render: (ticket) => <TicketDueDate ticket={ticket} />,
    },
  ]

  const counted = tickets.isSuccess
    ? `${ticketCountText(result.totalElements)}${
        ticked.size > 0 ? `, ${formatCount(ticked.size)} markiert` : ''
      }`
    : ''

  return (
    <>
      {tickets.isSuccess && (result.content.length > 0 || done !== null) && (
        <div className="flex min-h-button flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line-subtle px-5 py-2.5">
          <p role="status" aria-live="polite" className="text-small text-text-secondary">
            {done === null ? counted : `${done} ${counted}`}
          </p>
          {mayWrite && (
            <span className="flex flex-wrap gap-2">
              {movesToPhase && (
                <Button
                  variant="secondary"
                  disabled={ticked.size === 0}
                  onClick={() => {
                    setDone(null)
                    setOpenings((count) => count + 1)
                    setMoving(true)
                  }}
                >
                  <ListOrdered size={15} aria-hidden />
                  In Phase verschieben …
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={ticked.size === 0}
                onClick={() => {
                  setDone(null)
                  setOpenings((count) => count + 1)
                  setAssigning(true)
                }}
              >
                <UserRound size={15} aria-hidden />
                Zuweisen an …
              </Button>
            </span>
          )}
        </div>
      )}
      <DataTable
        columns={columns}
        rows={result.content}
        keyOf={(ticket) => ticket.id}
        rowTo={(ticket) => `${TICKET_PATH}/${ticket.id}`}
        rowState={origin}
        page={result}
        onPageChange={setPage}
        selected={mayWrite ? ticked : undefined}
        onSelectedChange={(next) => {
          setDone(null)
          setTicked(next)
        }}
        selectableRow={(ticket) => ticket.editable}
        selectionLabel={(ticket) => `Ticket ${ticket.ticketNumber} markieren`}
        loading={tickets.isPending}
        error={tickets.error}
        empty={empty}
      />
      {mayWrite && (
        <AssignTicketsDialog
          key={openings}
          tenantId={tenantId}
          ticketIds={[...ticked].map(Number)}
          open={assigning}
          onClose={() => setAssigning(false)}
          onAssigned={(count, name) => {
            setAssigning(false)
            setTicked(new Set())
            setDone(ticketsAssignedText(count, name))
          }}
        />
      )}
      {movesToPhase && (
        <MoveToPhaseDialog
          key={`phase-${openings}`}
          tenantId={tenantId}
          ticketIds={[...ticked].map(Number)}
          phases={phases}
          open={moving}
          onClose={() => setMoving(false)}
          onMoved={(count, phaseName) => {
            setMoving(false)
            setTicked(new Set())
            setDone(ticketsMovedText(count, phaseName))
          }}
        />
      )}
    </>
  )
}
