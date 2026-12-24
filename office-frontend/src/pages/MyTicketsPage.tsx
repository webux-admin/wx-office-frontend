import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ActionMenu } from '../components/ActionMenu'
import { DataTable, type Column } from '../components/DataTable'
import { LinkButton } from '../components/LinkButton'
import { EmptyState, ErrorNotice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Panel } from '../components/Panel'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { MY_TICKETS_PATH, MY_TICKET_GROUP_LABELS, myTicketsQuery } from '../lib/myTickets'
import { originState } from '../lib/origin'
import { PAGE_SIZE, emptyPage } from '../lib/paging'
import {
  TICKET_MODULE,
  TICKET_PATH,
  TICKET_RIGHTS,
  ticketCountText,
  ticketProjectLabel,
} from '../lib/ticket'
import type { MyTicket } from '../lib/types'
import {
  TicketDueDate,
  TicketNewMark,
  TicketPriorityMark,
  TicketStatusBadge,
  TicketTimerMark,
} from './ticket/TicketMarks'
import { TicketStatusMenu } from './ticket/TicketStatusMenu'
import { useRowFocus } from './ticket/useRowFocus'
import { useTicketClock } from './ticket/useTicketClock'
import { useTicketMoves } from './ticket/useTicketMoves'

/** What a ticket opened from here returns to. */
const ORIGIN = originState(MY_TICKETS_PATH, 'Meine Tickets')

/**
 * «Meine Tickets»: what the signed-in user has to do over every project, by its date (#191,
 * frontend ADR-0127).
 *
 * <p>The blocks and the order are the backend's: what is overdue first, then today, the next seven
 * days, later, and what has no date. The status changes in the row, and a ticket that is done
 * leaves the list. The menu of a row starts the stopwatch on it, for whoever tracks time. A ticket of an archived project, and every one without `TICKET_WRITE`, only
 * shows where it stands.
 */
export function MyTicketsPage() {
  return (
    <RequireTenant permission={TICKET_RIGHTS.read} module={TICKET_MODULE}>
      {(tenantId) => <MyTickets key={tenantId} tenantId={tenantId} />}
    </RequireTenant>
  )
}

function MyTickets({ tenantId }: { tenantId: number }) {
  const mayWrite = useAuth().can(TICKET_RIGHTS.write)
  const { moves, notice: last, move, say } = useTicketMoves(tenantId)
  const clock = useTicketClock(tenantId, say)
  const notice = clock.stillTrue(last)
  const rowFocus = useRowFocus()
  const [page, setPage] = useState(0)
  const mine = useQuery({
    ...myTicketsQuery(tenantId, PAGE_SIZE, page),
    placeholderData: keepPreviousData,
    // Others assign and move tickets too. Nothing pushes that here, so coming back looks again.
    refetchOnWindowFocus: 'always',
  })
  const result = mine.data ?? emptyPage<MyTicket>()

  // Finishing the last ticket of the last page leaves it empty; the one before it is the last now.
  if (page > 0 && mine.isSuccess && !mine.isPlaceholderData && result.content.length === 0) {
    setPage(Math.max(0, result.totalPages - 1))
  }

  // A step under way shows at once, see `useTicketMoves`.
  const rows = result.content.map((entry) => {
    const to = moves.get(entry.ticket.id)
    return to === undefined ? entry : { ...entry, ticket: { ...entry.ticket, status: to } }
  })

  const columns: Column<MyTicket>[] = [
    {
      // Given up on a phone, so the status, which is changed right here, stays in sight.
      key: 'number',
      header: 'Nummer',
      width: 'w-column-sm',
      hideBelow: 'sm',
      render: ({ ticket }) => <span className="font-mono text-small">{ticket.ticketNumber}</span>,
    },
    {
      key: 'title',
      header: 'Titel',
      render: ({ ticket, isNew }) => (
        <>
          <Link
            to={`${TICKET_PATH}/${ticket.id}`}
            state={ORIGIN}
            className="relative block font-medium break-words transition-colors hover:text-accent-text"
          >
            {isNew && <TicketNewMark />}
            {ticket.title}
          </Link>
          {clock.runsOn(ticket) && (
            <div className="mt-0.5 text-small">
              <TicketTimerMark />
            </div>
          )}
          {/* A phone has no room for the column, and the date is what the blocks go by. */}
          {ticket.dueDate && (
            <div className="mt-0.5 text-small sm:hidden">
              <TicketDueDate ticket={ticket} />
            </div>
          )}
        </>
      ),
    },
    {
      key: 'project',
      header: 'Projekt',
      hideBelow: 'sm',
      render: ({ ticket }) => (
        <span className="text-text-secondary">
          {ticketProjectLabel({ projectNumber: ticket.projectNumber, name: ticket.projectName })}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-column-md',
      render: ({ ticket }) =>
        mayWrite && ticket.editable ? (
          <TicketStatusMenu ticket={ticket} onChoose={(to) => move(ticket, to)} />
        ) : (
          <TicketStatusBadge status={ticket.status} />
        ),
    },
    {
      key: 'priority',
      header: 'Priorität',
      width: 'w-column-sm',
      hideBelow: 'sm',
      render: ({ ticket }) => <TicketPriorityMark priority={ticket.priority} />,
    },
    {
      key: 'dueDate',
      header: 'Termin',
      width: 'w-column-sm',
      hideBelow: 'sm',
      render: ({ ticket }) => <TicketDueDate ticket={ticket} />,
    },
    // Whoever tracks no time finds no column that would stay empty.
    ...(clock.mayTrack
      ? [
          {
            key: 'time',
            header: '',
            label: 'Aktionen',
            width: 'w-14',
            render: ({ ticket }: MyTicket) => {
              const items = clock.menuItems(ticket)
              return items.length === 0 ? null : (
                <ActionMenu label={`Aktionen zu ${ticket.ticketNumber}`} groups={[{ items }]} />
              )
            },
          } satisfies Column<MyTicket>,
        ]
      : []),
  ]

  const done = notice?.refused === false ? notice.text : ''
  return (
    <>
      <PageHeader
        title="Meine Tickets"
        subtitle="Was Ihnen zugewiesen und noch nicht erledigt ist, über alle Projekte."
      />

      <div className="px-8 pb-12">
        <Panel padded={false}>
          {notice?.refused === true && (
            <div className="border-b border-line-subtle px-5 py-4">
              <ErrorNotice error={new Error(notice.text)} />
            </div>
          )}
          {mine.isSuccess && (rows.length > 0 || done !== '') && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line-subtle px-5 py-2.5 text-small text-text-secondary">
              {rows.length > 0 && <p>{ticketCountText(result.totalElements)}</p>}
              {/* Apart from the count, or a number that changes would be read out as well. */}
              <p role="status" aria-live="polite">
                {done}
              </p>
            </div>
          )}
          <div {...rowFocus}>
            <DataTable
              columns={columns}
              rows={rows}
              keyOf={({ ticket }) => ticket.id}
              rowTo={({ ticket }) => `${TICKET_PATH}/${ticket.id}`}
              rowState={ORIGIN}
              sectionTitle={({ group }) => MY_TICKET_GROUP_LABELS[group]}
              page={result}
              onPageChange={setPage}
              loading={mine.isPending}
              error={mine.error}
              empty={
                <EmptyState
                  title="Nichts zu tun"
                  description="Ihnen ist zurzeit kein unerledigtes Ticket zugewiesen."
                >
                  <LinkButton to={TICKET_PATH} variant="secondary">
                    Alle Tickets
                  </LinkButton>
                </EmptyState>
              }
            />
          </div>
        </Panel>
      </div>
      {clock.dialog}
    </>
  )
}
