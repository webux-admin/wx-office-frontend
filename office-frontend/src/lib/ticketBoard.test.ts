import { describe, expect, it } from 'vitest'
import {
  columnAt,
  compareTickets,
  cutOffText,
  moveTicket,
  neighbourOf,
  ticketMovedText,
  ticketOnBoard,
  ticketOvertakenText,
  withTicket,
  type ColumnSpan,
} from './ticketBoard'
import type { Ticket, TicketBoard, TicketRow, TicketStatus } from './types'

/** A ticket by its number; an ordinary one without a date where nothing else is said. */
function ticket(id: number, more: Partial<TicketRow> = {}): TicketRow {
  return {
    id,
    ticketNumber: `T-${String(id).padStart(5, '0')}`,
    title: `Ticket ${id}`,
    type: 'TASK',
    status: 'OPEN',
    priority: 'NORMAL',
    projectId: 12,
    assigneeActive: false,
    overdue: false,
    editable: true,
    checklistDone: 0,
    checklistTotal: 0,
    commentCount: 0,
    attachmentCount: 0,
    lockVersion: 0,
    ...more,
  }
}

function board(tickets: TicketRow[], more: Partial<Record<TicketStatus, number>> = {}): TicketBoard {
  return {
    columns: (['OPEN', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const).map((status) => {
      const own = tickets.filter((entry) => entry.status === status)
      return { status, total: more[status] ?? own.length, tickets: own }
    }),
  }
}

/** The numbers of the cards, column by column. */
const cards = ({ columns }: TicketBoard) => columns.map(({ tickets }) => tickets.map(({ id }) => id))
const totals = ({ columns }: TicketBoard) => columns.map(({ total }) => total)

const sorted = (tickets: TicketRow[]) => [...tickets].sort(compareTickets).map(({ id }) => id)

describe('compareTickets', () => {
  it('compareTicketsTest', () => {
    const urgent = ticket(9, { priority: 'URGENT' })
    const high = ticket(8, { priority: 'HIGH' })
    const early = ticket(7, { dueDate: '2026-12-24' })
    const late = ticket(6, { dueDate: '2027-01-08' })
    const someday = ticket(5)
    const low = ticket(4, { priority: 'LOW', dueDate: '2026-12-01' })

    expect(sorted([low, someday, late, early, high, urgent])).toEqual([9, 8, 7, 6, 5, 4])
  })

  it('compareTicketsWithTheSameDateTest', () => {
    const same = { dueDate: '2026-12-24' }
    expect(sorted([ticket(12, same), ticket(3, same), ticket(7, same)])).toEqual([3, 7, 12])
  })

  /** As text, T-100000 would come before T-99999. */
  it('compareTicketsWithALongNumberTest', () => {
    expect(sorted([ticket(100_000), ticket(99_999)])).toEqual([99_999, 100_000])
  })
})

describe('columnAt', () => {
  const COLUMNS: ColumnSpan[] = [
    { status: 'OPEN', left: 272, right: 552 },
    { status: 'IN_PROGRESS', left: 552, right: 832 },
    { status: 'IN_REVIEW', left: 832, right: 1112 },
    { status: 'DONE', left: 1112, right: 1392 },
  ]

  it('columnAtTest', () => {
    expect(columnAt(400, COLUMNS)).toBe('OPEN')
    expect(columnAt(700, COLUMNS)).toBe('IN_PROGRESS')
    expect(columnAt(1300, COLUMNS)).toBe('DONE')
  })

  it('columnAtTheEdgesTest', () => {
    expect(columnAt(272, COLUMNS)).toBe('OPEN')
    expect(columnAt(551.5, COLUMNS)).toBe('OPEN')
    expect(columnAt(552, COLUMNS)).toBe('IN_PROGRESS')
  })

  it('columnAtBesideTheBoardTest', () => {
    expect(columnAt(271, COLUMNS)).toBeNull()
    expect(columnAt(1392, COLUMNS)).toBeNull()
    expect(columnAt(400, [])).toBeNull()
  })
})

describe('moveTicket', () => {
  it('moveTicketTest', () => {
    const before = board([
      ticket(1),
      ticket(2, { dueDate: '2026-12-24' }),
      ticket(3, { status: 'IN_PROGRESS', priority: 'URGENT' }),
      ticket(4, { status: 'IN_PROGRESS' }),
    ])

    const after = moveTicket(before, 2, 'IN_PROGRESS')

    expect(cards(after)).toEqual([[1], [3, 2, 4], [], []])
    expect(totals(after)).toEqual([1, 3, 0, 0])
    expect(ticketOnBoard(after, 2)?.status).toBe('IN_PROGRESS')
    expect(cards(before)).toEqual([[1, 2], [3, 4], [], []])
  })

  it('moveTicketIntoAnEmptyColumnAndBackTest', () => {
    const before = board([ticket(1)])

    const there = moveTicket(before, 1, 'IN_REVIEW')
    expect(cards(there)).toEqual([[], [], [1], []])
    expect(cards(moveTicket(there, 1, 'OPEN'))).toEqual([[1], [], [], []])
  })

  it('moveTicketThatIsThereAlreadyOrGoneTest', () => {
    const before = board([ticket(1)])

    expect(moveTicket(before, 1, 'OPEN')).toBe(before)
    expect(moveTicket(before, 99, 'DONE')).toBe(before)
  })

  /** Done, nothing is late any more; taken back from there, only the backend knows. */
  it('moveTicketThatIsOverdueTest', () => {
    const before = board([ticket(1, { overdue: true })])

    expect(ticketOnBoard(moveTicket(before, 1, 'IN_PROGRESS'), 1)?.overdue).toBe(true)
    expect(ticketOnBoard(moveTicket(before, 1, 'DONE'), 1)?.overdue).toBe(false)
  })

  it('moveTicketBetweenColumnsThatAreCutOffTest', () => {
    const before = board([ticket(1), ticket(2, { status: 'DONE' })], { OPEN: 143, DONE: 101 })

    expect(totals(moveTicket(before, 1, 'DONE'))).toEqual([142, 0, 0, 102])
  })
})

describe('withTicket', () => {
  const answered = (row: TicketRow): Ticket => ({
    ...row,
    reporterUserId: 1,
    deletable: false,
    checklist: [],
  })

  it('withTicketTest', () => {
    const before = board([ticket(1), ticket(2)])

    const after = withTicket(before, answered(ticket(1, { status: 'DONE', lockVersion: 4 })))

    expect(cards(after)).toEqual([[2], [], [], [1]])
    expect(ticketOnBoard(after, 1)?.lockVersion).toBe(4)
  })

  it('withTicketInItsColumnTest', () => {
    const before = board([ticket(1), ticket(2)])

    const after = withTicket(before, answered(ticket(2, { priority: 'URGENT' })))

    expect(cards(after)).toEqual([[2, 1], [], [], []])
    expect(totals(after)).toEqual([2, 0, 0, 0])
  })

  /** A discarded ticket has no column. */
  it('withTicketThatWasDiscardedTest', () => {
    const after = withTicket(board([ticket(1)]), answered(ticket(1, { status: 'DISCARDED' })))

    expect(cards(after)).toEqual([[], [], [], []])
    expect(totals(after)).toEqual([0, 0, 0, 0])
  })

  /** Another board in the cache may be narrowed to somebody else's tickets. */
  it('withTicketThatIsNotOnTheBoardTest', () => {
    const before = board([ticket(1)])

    expect(withTicket(before, answered(ticket(2)))).toBe(before)
  })
})

describe('neighbourOf', () => {
  it('neighbourOfTest', () => {
    const three = board([ticket(1), ticket(2), ticket(3), ticket(4, { status: 'DONE' })])

    expect(neighbourOf(three, ticket(1))).toBe(2)
    expect(neighbourOf(three, ticket(2))).toBe(3)
    expect(neighbourOf(three, ticket(3))).toBe(2)
  })

  it('neighbourOfALonelyOrUnknownTicketTest', () => {
    expect(neighbourOf(board([ticket(1)]), ticket(1))).toBeNull()
    expect(neighbourOf(board([]), ticket(1))).toBeNull()
  })
})

describe('wording', () => {
  it('cutOffTextTest', () => {
    expect(cutOffText({ status: 'OPEN', total: 1284, tickets: [ticket(1), ticket(2)] })).toBe(
      '2 von 1’284 Tickets',
    )
    expect(cutOffText({ status: 'OPEN', total: 1, tickets: [ticket(1)] })).toBeNull()
    expect(cutOffText({ status: 'OPEN', total: 0, tickets: [] })).toBeNull()
  })

  it('ticketMovedTextTest', () => {
    expect(ticketMovedText(ticket(7), 'IN_REVIEW')).toBe('T-00007 steht jetzt auf «Zu prüfen».')
  })

  it('ticketOvertakenTextTest', () => {
    const now = { ticketNumber: 'T-00007', status: 'DONE', changedBy: 'keller' } as const

    expect(ticketOvertakenText({ ...now, changedByName: 'Beat Keller' })).toBe(
      'Jemand war schneller: T-00007 steht auf «Erledigt», zuletzt geändert von Beat Keller.',
    )
    // Changed last before the ticket kept who it was: the login name is all there is.
    expect(ticketOvertakenText(now)).toBe(
      'Jemand war schneller: T-00007 steht auf «Erledigt», zuletzt geändert von keller.',
    )
    expect(ticketOvertakenText({ ...now, changedBy: null })).toBe(
      'Jemand war schneller: T-00007 steht auf «Erledigt».',
    )
  })
})
