import type { ChecklistItem, TicketComment, TicketTimelineEntry } from './types'

/**
 * What is typed on the mask of a ticket beside its own fields and not sent yet: a comment, the new
 * text of one, an item of the checklist (#192, frontend ADR-0128).
 *
 * <p>Held by the mask, so leaving it asks one question for all of it.
 */
export type TicketDrafts = {
  /** The new comment. */
  comment: string
  /** The comments being edited, by their id. */
  edits: Readonly<Record<number, CommentEdit>>
  /** The new item of the checklist. */
  item: string
  /** The items being renamed, by their id. */
  names: Readonly<Record<number, string>>
}

/** The text of a comment being edited, and the comment it is made from. */
export type CommentEdit = { text: string; from: TicketComment }

/** Nothing typed. */
export const NO_TICKET_DRAFTS: TicketDrafts = { comment: '', edits: {}, item: '', names: {} }

/**
 * Whether anything is typed that would be lost with the mask. A comment or an item that is gone
 * meanwhile has no field any more, and what was typed for it counts no longer.
 *
 * @param drafts what is typed
 * @param checklist the checklist as it stands
 * @param timeline the timeline as it stands
 * @returns true when something differs from what is stored
 */
export function hasTicketDrafts(
  drafts: TicketDrafts,
  checklist: readonly ChecklistItem[],
  timeline: readonly TicketTimelineEntry[],
): boolean {
  return (
    drafts.comment.trim() !== '' ||
    drafts.item.trim() !== '' ||
    checklist.some(({ id, text }) => isRenamed(drafts.names[id], text)) ||
    timeline.some((entry) => entry.kind === 'COMMENT' && isEdited(drafts.edits[entry.comment.id]))
  )
}

/**
 * @param edit the comment being edited, `undefined` when it is not
 * @returns whether its text differs from the one it was made from
 */
export function isEdited(edit: CommentEdit | undefined): boolean {
  return edit !== undefined && edit.text.trim() !== edit.from.body
}

function isRenamed(name: string | undefined, text: string): boolean {
  return name !== undefined && name.trim() !== text
}
