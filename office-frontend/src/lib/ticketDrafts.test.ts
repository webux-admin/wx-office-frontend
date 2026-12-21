import { describe, expect, it } from 'vitest'
import { NO_TICKET_DRAFTS, hasTicketDrafts, isEdited } from './ticketDrafts'
import type { ChecklistItem, TicketComment, TicketTimelineEntry } from './types'

const COMMENT: TicketComment = { id: 50, body: 'Eins', lockVersion: 0 }
const CHECKLIST: ChecklistItem[] = [{ id: 1, text: 'Entwurf', done: false }]
const TIMELINE: TicketTimelineEntry[] = [
  { kind: 'CREATED', at: '2027-01-12T13:05:00Z', by: { userId: 31, active: true } },
  { kind: 'COMMENT', at: '2027-01-12T13:06:00Z', by: { userId: 31, active: true }, comment: COMMENT },
]

const typed = (more: Partial<typeof NO_TICKET_DRAFTS>) =>
  hasTicketDrafts({ ...NO_TICKET_DRAFTS, ...more }, CHECKLIST, TIMELINE)

describe('hasTicketDrafts', () => {
  it('hasTicketDraftsTest', () => {
    expect(typed({ comment: 'Zwei' })).toBe(true)
    expect(typed({ item: 'Druck' })).toBe(true)
    expect(typed({ names: { 1: 'Entwürfe' } })).toBe(true)
    expect(typed({ edits: { 50: { text: 'Eins!', from: COMMENT } } })).toBe(true)
  })

  it('hasTicketDraftsWithNothingTypedTest', () => {
    expect(typed({})).toBe(false)
    expect(typed({ comment: ' \n', item: '  ' })).toBe(false)
    expect(typed({ names: { 1: 'Entwurf ' } })).toBe(false)
    expect(typed({ edits: { 50: { text: 'Eins', from: COMMENT } } })).toBe(false)
  })

  /** Deleted in another window: there is no field left that could hold the text. */
  it('hasTicketDraftsForWhatIsGoneTest', () => {
    expect(typed({ names: { 9: 'Druck' } })).toBe(false)
    expect(typed({ edits: { 99: { text: 'Weg', from: { ...COMMENT, id: 99 } } } })).toBe(false)
  })
})

describe('isEdited', () => {
  it('isEditedTest', () => {
    expect(isEdited({ text: 'Eins!', from: COMMENT })).toBe(true)
    expect(isEdited({ text: ' Eins ', from: COMMENT })).toBe(false)
    expect(isEdited(undefined)).toBe(false)
  })
})
