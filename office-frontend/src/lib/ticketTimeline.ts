import type { FieldErrors } from './fieldErrors'
import { formatCount, formatDate } from './format'
import {
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  isTicketPriority,
  isTicketStatus,
  ticketKey,
  ticketPersonName,
  ticketUrl,
} from './ticket'
import type {
  TicketComment,
  TicketFieldChange,
  TicketFieldValue,
  TicketTimelineEntry,
} from './types'

/**
 * The timeline of a ticket: its comments and the history of its fields and files (#192, #195,
 * backend ADR-0216 and ADR-0219, frontend ADR-0128).
 *
 * <p>The backend keeps codes and ids and names what they stand for; the sentences are made here.
 */

/** Longest comment the backend takes, its formatting included. */
export const TICKET_COMMENT_MAX_LENGTH = 4_000

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @returns address of its timeline
 */
export function ticketTimelineUrl(tenantId: number, ticketId: number): string {
  return `${ticketUrl(tenantId, ticketId)}/timeline`
}

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @param commentId a comment, nothing for writing a new one
 * @returns address of the comments of the ticket, or of that one
 */
export function ticketCommentsUrl(tenantId: number, ticketId: number, commentId?: number): string {
  const comments = `${ticketUrl(tenantId, ticketId)}/comments`
  return commentId === undefined ? comments : `${comments}/${commentId}`
}

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @returns cache key of its timeline
 */
export function ticketTimelineKey(tenantId: number, ticketId: number): readonly unknown[] {
  return [...ticketKey(tenantId, ticketId), 'timeline']
}

/**
 * The timeline after one of its comments was changed or deleted.
 *
 * @param entries the timeline
 * @param commentId the comment
 * @param now the comment as it is now, `null` once it is deleted
 * @returns the timeline with it in its place, or without it
 */
export function withComment(
  entries: readonly TicketTimelineEntry[],
  commentId: number,
  now: TicketComment | null,
): TicketTimelineEntry[] {
  return entries.flatMap((entry) => {
    if (entry.kind !== 'COMMENT' || entry.comment.id !== commentId) return [entry]
    return now === null ? [] : [{ ...entry, comment: now }]
  })
}

// --- the text of a comment -----------------------------------------------------------------

/** A line that starts a numbered list and has nothing in it. */
const BARE_NUMBER = /^\d{1,2}\.$/

/** A character that is neither formatting nor a blank, the invisible ones included. */
const READABLE = /[^*\-\\\s\p{Z}\p{Cc}\p{Cf}]/u

/**
 * What is wrong with a comment, by field: the rule of the backend, so a comment that shows nothing
 * is refused before it is sent.
 *
 * @param body the text as typed
 * @returns the complaint at `body`, empty when it can be sent
 */
export function ticketCommentComplaints(body: string): FieldErrors {
  const readable = body
    .split('\n')
    .some((line) => !BARE_NUMBER.test(line.trim()) && READABLE.test(line))
  return readable ? {} : { body: 'Ein Kommentar braucht einen Text.' }
}

/**
 * @param count how many comments
 * @returns «1 Kommentar» or «12 Kommentare»
 */
export function ticketCommentCountText(count: number): string {
  return count === 1 ? '1 Kommentar' : `${formatCount(count)} Kommentare`
}

// --- the sentences of the history ------------------------------------------------------------

/**
 * An entry of the history as a sentence.
 *
 * @param entry that the ticket was written down, or a change of it
 * @returns «Anna Meier hat den Status auf «Zu prüfen» gesetzt»
 */
export function ticketHistoryText(
  entry: Extract<TicketTimelineEntry, { kind: 'CREATED' | 'CHANGE' }>,
): string {
  const done = entry.kind === 'CREATED' ? 'das Ticket erfasst' : changeText(entry.change, entry.by.userId)
  return `${ticketPersonName(entry.by)} hat ${done}`
}

/** What somebody did to a field, as the end of «Anna Meier hat …». */
function changeText(change: TicketFieldChange, byUserId: number): string {
  const { field, from, to } = change
  switch (field) {
    case 'STATUS':
      return `den Status auf «${statusLabel(to)}» gesetzt`
    case 'PRIORITY':
      return `die Priorität auf «${priorityLabel(to)}» gesetzt`
    case 'ASSIGNEE':
      return assignmentText(from, to, String(byUserId))
    case 'DUE_DATE':
      return dueDateText(from, to)
    case 'CUSTOMER':
      return customerText(from, to)
    case 'PROJECT':
      if (to == null) return `das Ticket ${projectText(from, 'aus dem', 'aus einem gelöschten')} genommen`
      if (from == null) return `das Ticket ${projectText(to, 'ins', 'in ein gelöschtes')} verschoben`
      return `das Ticket ${projectText(from, 'aus dem', 'aus einem gelöschten')} ${projectText(to, 'ins', 'in ein gelöschtes')} verschoben`
    case 'ATTACHMENT':
      return to == null ? `den Anhang «${from?.code}» gelöscht` : `«${to.code}» angehängt`
  }
}

type Side = TicketFieldValue | null | undefined

/** Taken, given away or handed on: who did it to whom decides the word. */
function assignmentText(from: Side, to: Side, by: string): string {
  if (to == null) {
    return from == null || from.code === by
      ? 'das Ticket abgegeben'
      : `die Zuweisung an ${assigneeName(from)} aufgehoben`
  }
  if (to.code === by) {
    return from == null
      ? 'das Ticket übernommen'
      : `das Ticket von ${assigneeName(from)} übernommen`
  }
  if (from == null) return `das Ticket ${assigneeName(to)} zugewiesen`
  return from.code === by
    ? `das Ticket an ${assigneeName(to)} weitergegeben`
    : `das Ticket von ${assigneeName(from)} an ${assigneeName(to)} weitergegeben`
}

function dueDateText(from: Side, to: Side): string {
  if (to == null) return `den Termin vom ${formatDate(from?.code)} entfernt`
  if (from == null) return `den Termin auf den ${formatDate(to.code)} gesetzt`
  return `den Termin vom ${formatDate(from.code)} auf den ${formatDate(to.code)} verschoben`
}

/** Whom the ticket is for, before and after; no customer is an internal project. */
function customerText(from: Side, to: Side): string {
  if (to == null) return `den Kunden ${customerName(from)} entfernt`
  if (from == null) return `den Kunden ${customerName(to)} gesetzt`
  return `den Kunden von ${customerName(from)} auf ${customerName(to)} geändert`
}

/** «Muster AG», or that the customer is gone. */
function customerName(customer: Side): string {
  return customer?.name ?? '(gelöscht)'
}

function assigneeName({ code, name, active }: TicketFieldValue): string {
  return ticketPersonName({ userId: code, name, active })
}

/** «aus dem Projekt P-00012 Website», or «aus einem gelöschten Projekt» once it is gone. */
function projectText(project: Side, named: string, gone: string): string {
  return project?.name ? `${named} Projekt ${project.name}` : `${gone} Projekt`
}

function statusLabel(status: Side): string {
  const code = status?.code ?? ''
  return isTicketStatus(code) ? TICKET_STATUS_LABELS[code] : code
}

function priorityLabel(priority: Side): string {
  const code = priority?.code ?? ''
  return isTicketPriority(code) ? TICKET_PRIORITY_LABELS[code] : code
}
