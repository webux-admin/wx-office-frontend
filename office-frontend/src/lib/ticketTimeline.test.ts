import { describe, expect, it } from 'vitest'
import {
  ticketCommentComplaints,
  ticketCommentCountText,
  ticketCommentsUrl,
  ticketHistoryText,
  ticketTimelineKey,
  ticketTimelineUrl,
  withComment,
} from './ticketTimeline'
import type {
  TicketComment,
  TicketField,
  TicketFieldValue,
  TicketTimelineEntry,
  TicketTimelinePerson,
} from './types'

const ANNA: TicketTimelinePerson = { userId: 31, name: 'Anna Meier', active: true }
const AT = '2027-01-12T13:05:00Z'

/** A value the history kept: a code, and for a person or a project what it is called. */
const value = (code: string, name?: string, active = true): TicketFieldValue => ({ code, name, active })

/** What Anna Meier did, without her name in front. */
function did(field: TicketField, from: TicketFieldValue | null, to: TicketFieldValue | null): string {
  const text = ticketHistoryText({ kind: 'CHANGE', at: AT, by: ANNA, change: { field, from, to } })
  expect(text.startsWith('Anna Meier hat ')).toBe(true)
  return text.slice('Anna Meier hat '.length)
}

const comment = (id: number, body: string): TicketTimelineEntry & { kind: 'COMMENT' } => ({
  kind: 'COMMENT',
  at: AT,
  by: ANNA,
  comment: { id, body, lockVersion: 0 },
})

describe('addresses', () => {
  it('ticketTimelineUrlTest', () => {
    expect(ticketTimelineUrl(1, 7)).toBe('/api/tenants/1/tickets/7/timeline')
  })

  it('ticketCommentsUrlTest', () => {
    expect(ticketCommentsUrl(1, 7)).toBe('/api/tenants/1/tickets/7/comments')
    expect(ticketCommentsUrl(1, 7, 50)).toBe('/api/tenants/1/tickets/7/comments/50')
  })

  /** Every write on tickets invalidates what starts with `tickets` and the tenant. */
  it('ticketTimelineKeyTest', () => {
    expect(ticketTimelineKey(1, 7)).toEqual(['tickets', 1, 'one', '7', 'timeline'])
  })
})

describe('withComment', () => {
  const entries: TicketTimelineEntry[] = [
    { kind: 'CREATED', at: AT, by: ANNA },
    comment(50, 'Eins'),
    comment(51, 'Zwei'),
  ]
  const edited: TicketComment = { id: 50, body: 'Eins!', editedAt: AT, lockVersion: 1 }

  it('withCommentTest', () => {
    expect(withComment(entries, 50, edited)).toEqual([
      entries[0],
      { ...entries[1], comment: edited },
      entries[2],
    ])
  })

  it('withCommentDeletedTest', () => {
    expect(withComment(entries, 50, null)).toEqual([entries[0], entries[2]])
  })

  it('withCommentThatIsNotThereTest', () => {
    expect(withComment(entries, 99, edited)).toEqual(entries)
    expect(withComment([], 50, null)).toEqual([])
  })
})

describe('ticketCommentComplaints', () => {
  it('ticketCommentComplaintsTest', () => {
    expect(ticketCommentComplaints('Das **neue** Logo')).toEqual({})
    expect(ticketCommentComplaints('- \n- Punkt')).toEqual({})
    expect(ticketCommentComplaints('3')).toEqual({})
    expect(ticketCommentComplaints('😀')).toEqual({})
  })

  /** What would show nothing: blanks, the invisible ones too, and formatting around nothing. */
  it.each(['', '   \n ', '\u00a0\u200b', '**  **', '- \n- ', '1. \n2.', '\\*'])(
    'ticketCommentComplaintsWithNothingToReadTest %j',
    (body) => {
      expect(ticketCommentComplaints(body)).toEqual({ body: 'Ein Kommentar braucht einen Text.' })
    },
  )
})

describe('ticketCommentCountText', () => {
  it('ticketCommentCountTextTest', () => {
    expect(ticketCommentCountText(12)).toBe('12 Kommentare')
    expect(ticketCommentCountText(1)).toBe('1 Kommentar')
    expect(ticketCommentCountText(0)).toBe('0 Kommentare')
  })
})

describe('ticketHistoryText', () => {
  const beat = value('32', 'Beat Keller', false)
  const clea = value('33', 'Clea Roth')
  const herself = value('31', 'Anna Meier')

  it('ticketHistoryTextTest', () => {
    expect(did('STATUS', value('OPEN'), value('IN_REVIEW'))).toBe(
      'den Status auf «Zu prüfen» gesetzt',
    )
    expect(did('PRIORITY', value('NORMAL'), value('URGENT'))).toBe(
      'die Priorität auf «Dringend» gesetzt',
    )
  })

  it('ticketHistoryTextOfTheStartTest', () => {
    expect(ticketHistoryText({ kind: 'CREATED', at: AT, by: ANNA })).toBe(
      'Anna Meier hat das Ticket erfasst',
    )
  })

  it('ticketHistoryTextOfAnAssignmentTest', () => {
    expect(did('ASSIGNEE', null, clea)).toBe('das Ticket Clea Roth zugewiesen')
    expect(did('ASSIGNEE', beat, clea)).toBe(
      'das Ticket von Beat Keller (deaktiviert) an Clea Roth weitergegeben',
    )
    expect(did('ASSIGNEE', clea, null)).toBe('die Zuweisung an Clea Roth aufgehoben')
  })

  it('ticketHistoryTextOfWhatSomebodyTakesOrGivesAwayTest', () => {
    expect(did('ASSIGNEE', null, herself)).toBe('das Ticket übernommen')
    expect(did('ASSIGNEE', clea, herself)).toBe('das Ticket von Clea Roth übernommen')
    expect(did('ASSIGNEE', herself, clea)).toBe('das Ticket an Clea Roth weitergegeben')
    expect(did('ASSIGNEE', herself, null)).toBe('das Ticket abgegeben')
  })

  it('ticketHistoryTextOfADueDateTest', () => {
    const early = value('2027-01-15')
    const late = value('2027-02-01')

    expect(did('DUE_DATE', null, early)).toBe('den Termin auf den 15.01.2027 gesetzt')
    expect(did('DUE_DATE', early, late)).toBe(
      'den Termin vom 15.01.2027 auf den 01.02.2027 verschoben',
    )
    expect(did('DUE_DATE', early, null)).toBe('den Termin vom 15.01.2027 entfernt')
  })

  it('ticketHistoryTextOfAFileTest', () => {
    expect(did('ATTACHMENT', null, value('bild.png'))).toBe('«bild.png» angehängt')
    expect(did('ATTACHMENT', value('bild.png'), null)).toBe('den Anhang «bild.png» gelöscht')
  })

  it('ticketHistoryTextOfAProjectTest', () => {
    expect(did('PROJECT', value('12', 'P-00012 Website'), value('3', 'P-00003 Altlast'))).toBe(
      'das Ticket aus dem Projekt P-00012 Website ins Projekt P-00003 Altlast verschoben',
    )
  })

  it('ticketHistoryTextWithoutAProjectTest', () => {
    expect(did('PROJECT', null, value('12', 'P-00012 Website'))).toBe(
      'das Ticket ins Projekt P-00012 Website verschoben',
    )
    expect(did('PROJECT', value('12', 'P-00012 Website'), null)).toBe(
      'das Ticket aus dem Projekt P-00012 Website genommen',
    )
  })

  it('ticketHistoryTextOfACustomerTest', () => {
    expect(did('CUSTOMER', value('7', 'Muster AG'), value('8', 'Beispiel GmbH'))).toBe(
      'den Kunden von Muster AG auf Beispiel GmbH geändert',
    )
    expect(did('CUSTOMER', value('7', 'Muster AG'), null)).toBe('den Kunden Muster AG entfernt')
    expect(did('CUSTOMER', null, value('7'))).toBe('den Kunden (gelöscht) gesetzt')
  })

  /** Whoever or whatever is gone has no name any more, and the sentence still reads. */
  it('ticketHistoryTextOfWhatIsGoneTest', () => {
    expect(did('PROJECT', value('12'), value('3', 'P-00003 Altlast'))).toBe(
      'das Ticket aus einem gelöschten Projekt ins Projekt P-00003 Altlast verschoben',
    )
    expect(did('PROJECT', value('3', 'P-00003 Altlast'), value('12'))).toBe(
      'das Ticket aus dem Projekt P-00003 Altlast in ein gelöschtes Projekt verschoben',
    )
    expect(did('ASSIGNEE', null, value('99', undefined, false))).toBe(
      'das Ticket Benutzer 99 zugewiesen',
    )
    expect(ticketHistoryText({ kind: 'CREATED', at: AT, by: { userId: 99, active: false } })).toBe(
      'Benutzer 99 hat das Ticket erfasst',
    )
  })

  /** A code this version does not know yet is better than none. */
  it('ticketHistoryTextOfAnUnknownCodeTest', () => {
    expect(did('STATUS', value('OPEN'), value('PAUSED'))).toBe('den Status auf «PAUSED» gesetzt')
    expect(did('PRIORITY', value('LOW'), value('SOON'))).toBe('die Priorität auf «SOON» gesetzt')
  })
})
