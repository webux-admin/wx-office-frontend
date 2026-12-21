import { describe, expect, it } from 'vitest'
import { LOGO, TEXTS, mineOf, ticketOf } from '../pages/ticket/ticketTesting'
import {
  MY_TICKET_GROUP_LABELS,
  myTicketCountQuery,
  myTicketsQuery,
  withChangedTicket,
} from './myTickets'
import { ticketsKey } from './ticket'
import type { MyTicket, Page } from './types'

function pageOf(content: MyTicket[], totalElements = content.length): Page<MyTicket> {
  return { content, page: 0, size: 50, totalElements, totalPages: 1, sort: '' }
}

describe('MY_TICKET_GROUP_LABELS', () => {
  /** As the issue names them, in the order the backend sorts them in. */
  it('myTicketGroupLabelsTest', () => {
    expect(Object.entries(MY_TICKET_GROUP_LABELS)).toEqual([
      ['OVERDUE', 'Überfällig'],
      ['TODAY', 'Heute'],
      ['NEXT_DAYS', 'Nächste 7 Tage'],
      ['LATER', 'Später'],
      ['NO_DATE', 'Ohne Termin'],
    ])
  })
})

describe('the questions', () => {
  /** Whatever writes a ticket marks every key below the one of all tickets as stale. */
  it('myTicketKeysTest', () => {
    const all = ticketsKey(3)
    const page = myTicketsQuery(3, 6).queryKey
    const count = myTicketCountQuery(3).queryKey

    expect(page.slice(0, all.length)).toEqual(all)
    expect(count.slice(0, all.length)).toEqual(all)
    expect(page).not.toEqual(count)
  })

  it('myTicketsQueryPerPageAndSizeTest', () => {
    const keys = [myTicketsQuery(3, 6), myTicketsQuery(3, 50), myTicketsQuery(3, 50, 1)].map(
      ({ queryKey }) => queryKey.at(-1),
    )

    expect(keys).toEqual(['page=0&size=6', 'page=0&size=50', 'page=1&size=50'])
  })
})

describe('withChangedTicket', () => {
  const page = pageOf([mineOf(LOGO), mineOf(TEXTS, { group: 'LATER' })], 12)

  it('withChangedTicketTest', () => {
    const changed = ticketOf({ ...TEXTS, status: 'IN_PROGRESS' })

    const after = withChangedTicket(page, changed)

    expect(after.totalElements).toBe(12)
    expect(after.content[0]).toBe(page.content[0])
    // Worked on, it is not new any more; the block it stands in stays the backend's.
    expect(after.content[1]).toEqual({ ticket: changed, group: 'LATER', isNew: false })
  })

  it('withChangedTicketThatIsClosedTest', () => {
    for (const status of ['DONE', 'DISCARDED'] as const) {
      const after = withChangedTicket(page, ticketOf({ ...LOGO, status }))

      expect(after.content).toEqual([page.content[1]])
      expect(after.totalElements).toBe(11)
    }
  })

  it('withChangedTicketOfSomebodyElseTest', () => {
    const other = ticketOf({ ...LOGO, id: 99, status: 'DONE' })

    expect(withChangedTicket(page, other)).toBe(page)
    const empty = pageOf([])
    expect(withChangedTicket(empty, other)).toBe(empty)
  })
})
