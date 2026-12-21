import { formatCount } from './format'
import { TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS, ticketChangerName } from './ticket'
import type { Ticket, TicketBoard, TicketColumn, TicketRow, TicketStatus } from './types'

/**
 * The ticket board in values: where a card belongs, and what the board looks like after a move
 * (#190, frontend ADR-0126).
 *
 * <p>Nothing here knows React or the browser. A moved card lies in its new column before the
 * backend has answered, so the one order of tickets stands here a second time; the next answer of
 * the backend replaces what was worked out here.
 */

/** Where a column lies on screen, in pixels of the window. */
export type ColumnSpan = { status: TicketStatus; left: number; right: number }

/** The priorities from the most to the least urgent. */
const PRIORITIES = Object.keys(TICKET_PRIORITY_LABELS)

/**
 * The one order of tickets, as the backend sorts them (backend ADR-0214): the most urgent first,
 * then the earliest date with none last, then the number.
 *
 * @param one a ticket
 * @param other another one
 * @returns below zero when `one` comes first
 */
export function compareTickets(one: TicketRow, other: TicketRow): number {
  return (
    PRIORITIES.indexOf(one.priority) - PRIORITIES.indexOf(other.priority) ||
    compareDates(one.dueDate, other.dueDate) ||
    // T-100000 follows T-99999, although the letters say otherwise.
    one.ticketNumber.length - other.ticketNumber.length ||
    compareText(one.ticketNumber, other.ticketNumber)
  )
}

/**
 * Which column the pointer is over. Only the horizontal place counts: a short column takes a card
 * that is held beside the end of a longer one.
 *
 * @param x the pointer, from the left edge of the window
 * @param columns where the columns lie
 * @returns the status of the column, `null` beside the board
 */
export function columnAt(x: number, columns: readonly ColumnSpan[]): TicketStatus | null {
  return columns.find(({ left, right }) => x >= left && x < right)?.status ?? null
}

/**
 * @param board the board
 * @param ticketId the ticket
 * @returns the ticket as its card shows it, `undefined` when it is not on the board
 */
export function ticketOnBoard(board: TicketBoard, ticketId: number): TicketRow | undefined {
  return board.columns
    .flatMap((column) => column.tickets)
    .find((ticket) => ticket.id === ticketId)
}

/**
 * The board with one ticket in another column, at the place the order gives it there.
 *
 * <p>Whether it is overdue is the backend's to say. Done, it no longer is; taken back from there,
 * it waits for the answer.
 *
 * @param board the board
 * @param ticketId the ticket
 * @param to the column it goes to
 * @returns the changed board, or `board` itself where nothing changes: a ticket that is not on it
 *   or lies there already
 */
export function moveTicket(board: TicketBoard, ticketId: number, to: TicketStatus): TicketBoard {
  const ticket = ticketOnBoard(board, ticketId)
  if (ticket === undefined || ticket.status === to) return board
  return placed(board, { ...ticket, status: to, overdue: ticket.overdue && to !== 'DONE' })
}

/**
 * The board with a ticket as the backend answered it.
 *
 * @param board the board
 * @param ticket the ticket as it stands now
 * @returns the board with it in its column, or without it when that is not on the board; `board`
 *   itself when it was not on it before, because its filter leaves it out
 */
export function withTicket(board: TicketBoard, ticket: Ticket): TicketBoard {
  return ticketOnBoard(board, ticket.id) === undefined ? board : placed(board, ticket)
}

/**
 * The card a reader goes on with when a ticket leaves its column: the one below it, or the one
 * above the last.
 *
 * @param board the board, with the ticket still in its place
 * @param ticket the ticket
 * @returns the ticket beside it, `null` when it stands there alone
 */
export function neighbourOf(board: TicketBoard, ticket: TicketRow): number | null {
  const tickets =
    board.columns.find((column) => column.tickets.some(({ id }) => id === ticket.id))?.tickets ?? []
  const at = tickets.findIndex(({ id }) => id === ticket.id)
  return (tickets[at + 1] ?? tickets[at - 1])?.id ?? null
}

/** The board with a ticket taken out where it was and put in where its status says. */
function placed(board: TicketBoard, ticket: TicketRow): TicketBoard {
  return {
    columns: board.columns.map((column) => {
      const rest = column.tickets.filter((other) => other.id !== ticket.id)
      const total = column.total - (column.tickets.length - rest.length)
      if (column.status !== ticket.status) {
        return rest.length === column.tickets.length ? column : { ...column, total, tickets: rest }
      }
      return { ...column, total: total + 1, tickets: [...rest, ticket].sort(compareTickets) }
    }),
  }
}

/**
 * @param column a column
 * @returns «100 von 1’284 Tickets» for one that is cut off, `null` for a whole one
 */
export function cutOffText({ total, tickets }: TicketColumn): string | null {
  if (total <= tickets.length) return null
  return `${formatCount(tickets.length)} von ${formatCount(total)} Tickets`
}

/**
 * What a move did, for whoever hears it instead of seeing it.
 *
 * @param ticket the ticket
 * @param to where it stands now
 * @returns «T-00007 steht jetzt auf «In Arbeit».»
 */
export function ticketMovedText(ticket: Pick<TicketRow, 'ticketNumber'>, to: TicketStatus): string {
  return `${ticket.ticketNumber} steht jetzt auf «${TICKET_STATUS_LABELS[to]}».`
}

/**
 * Why a card went back, when somebody else moved the ticket first.
 *
 * <p>Whoever changed a ticket last need not be the one who moved it, so this says no more about
 * them; the timeline of the ticket has it all.
 *
 * @param now the ticket as it stands now
 * @returns «Jemand war schneller: T-00007 steht auf «Erledigt», zuletzt geändert von Beat Keller.»
 */
export function ticketOvertakenText(
  now: Pick<Ticket, 'ticketNumber' | 'status' | 'changedBy' | 'changedByName'>,
): string {
  const name = ticketChangerName(now)
  const by = name === null ? '' : `, zuletzt geändert von ${name}`
  return `Jemand war schneller: ${now.ticketNumber} steht auf «${TICKET_STATUS_LABELS[now.status]}»${by}.`
}

/** ISO dates sort as text; a missing one comes last. */
function compareDates(one?: string | null, other?: string | null): number {
  if (one == null || other == null) return Number(one == null) - Number(other == null)
  return compareText(one, other)
}

function compareText(one: string, other: string): number {
  if (one === other) return 0
  return one < other ? -1 : 1
}
