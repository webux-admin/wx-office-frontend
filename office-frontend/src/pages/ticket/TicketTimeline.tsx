import { useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { ErrorNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import { isToldByFields } from '../../lib/fieldErrors'
import { onMac } from '../../lib/shortcuts'
import { ticketsKey } from '../../lib/ticket'
import type { CommentEdit, TicketDrafts } from '../../lib/ticketDrafts'
import {
  ticketCommentComplaints,
  ticketCommentsUrl,
  ticketHistoryText,
} from '../../lib/ticketTimeline'
import type { TicketComment, TicketCommentRequest, TicketTimelineEntry } from '../../lib/types'
import { CommentField } from './CommentField'
import { focusText } from './draftFocus'
import { TicketCommentEntry } from './TicketCommentEntry'
import { TicketTime } from './TicketMarks'

/**
 * What happened on a ticket, oldest first: its comments and, smaller between them, the changes of
 * its fields. The field for the next comment stands at the end.
 *
 * <p>Whoever may only read sees the same entries and nothing to press.
 *
 * @param entries the timeline, `undefined` while it is not there
 * @param failure why it could not be read
 * @param userId the signed-in user, whose own comments can be changed
 * @param drafts what is typed on the mask and not saved
 * @param reminder said at a field that still holds something after the ticket was saved
 */
export function TicketTimeline({
  tenantId,
  ticketId,
  entries,
  failure,
  userId,
  editable,
  drafts,
  onDrafts,
  reminder,
  className,
}: {
  tenantId: number
  ticketId: number
  entries: readonly TicketTimelineEntry[] | undefined
  failure: Error | null
  userId: number | undefined
  editable: boolean
  drafts: TicketDrafts
  onDrafts: (change: (drafts: TicketDrafts) => TicketDrafts) => void
  reminder?: string
  className?: string
}) {
  const next = useRef<HTMLDivElement>(null)

  const setEdit = (commentId: number, edit: CommentEdit | null) =>
    onDrafts((current) => {
      const edits = { ...current.edits }
      if (edit === null) delete edits[commentId]
      else edits[commentId] = edit
      return { ...current, edits }
    })

  return (
    <Panel title="Kommentare und Verlauf" className={className}>
      <div className="grid gap-5">
        {entries === undefined && failure !== null && <ErrorNotice error={failure} />}
        {entries === undefined && failure === null && (
          <p role="status" className="text-small text-text-secondary">
            Verlauf wird geladen
          </p>
        )}
        {entries !== undefined && (
          <ol aria-label="Kommentare und Verlauf" className="grid gap-2.5">
            {entries.map((entry, index) =>
              entry.kind === 'COMMENT' ? (
                <TicketCommentEntry
                  key={`comment-${entry.comment.id}`}
                  tenantId={tenantId}
                  ticketId={ticketId}
                  entry={entry}
                  own={editable && entry.by.userId === userId}
                  edit={drafts.edits[entry.comment.id]}
                  onEdit={(edit) => setEdit(entry.comment.id, edit)}
                  onDeleted={() => focusText(next.current)}
                  reminder={reminder}
                />
              ) : (
                <li key={index} className="flex gap-3 text-small text-text-secondary">
                  <span aria-hidden className="grid h-4.5 w-6 shrink-0 place-items-center">
                    <span className="size-1.5 rounded-[var(--radius-full)] bg-line" />
                  </span>
                  <span className="min-w-0 wrap-anywhere">
                    {ticketHistoryText(entry)}, <TicketTime at={entry.at} />
                  </span>
                </li>
              ),
            )}
          </ol>
        )}
        {editable && (
          <div ref={next}>
            <NewComment
              tenantId={tenantId}
              ticketId={ticketId}
              text={drafts.comment}
              onText={(comment) => onDrafts((current) => ({ ...current, comment }))}
              reminder={reminder}
            />
          </div>
        )}
      </div>
    </Panel>
  )
}

/** The field for the next comment. What did not go through stays in it. */
function NewComment({
  tenantId,
  ticketId,
  text,
  onText,
  reminder,
}: {
  tenantId: number
  ticketId: number
  text: string
  onText: (text: string) => void
  reminder?: string
}) {
  const queryClient = useQueryClient()
  // A second press can come before the button has been drawn as busy.
  const underWay = useRef(false)
  const written = text.trim() !== ''

  const send = useMutation({
    mutationFn: () => {
      const body: TicketCommentRequest = { body: text, lockVersion: null }
      return api.post<TicketComment>(ticketCommentsUrl(tenantId, ticketId), body)
    },
    onSuccess: () => {
      onText('')
      checks.reset()
    },
    onSettled: () => {
      underWay.current = false
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
    },
  })
  const checks = useFieldErrors(() => ticketCommentComplaints(text), send.error)

  const submit = () => {
    if (underWay.current || !written) return
    send.reset()
    if (!checks.check()) return
    underWay.current = true
    send.mutate()
  }

  return (
    <div className="grid gap-3">
      {send.error !== null && !isToldByFields(send.error, ['body']) && (
        <ErrorNotice error={send.error} />
      )}
      <CommentField
        label="Neuer Kommentar"
        value={text}
        onChange={onText}
        onSubmit={submit}
        error={checks.errors.body}
        unsent={written}
        reminder={reminder}
      >
        <Button
          variant="secondary"
          onClick={submit}
          busy={send.isPending}
          disabled={!written}
          title={`Senden (${onMac() ? '⌘Enter' : 'Strg+Enter'})`}
        >
          Senden
        </Button>
      </CommentField>
    </div>
  )
}
