import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ActionMenu } from '../../components/ActionMenu'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { FormattedText } from '../../components/FormattedText'
import { ErrorNotice } from '../../components/Notice'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import { isToldByFields } from '../../lib/fieldErrors'
import { formatZurichDateTime } from '../../lib/format'
import { ticketPersonName, ticketsKey } from '../../lib/ticket'
import { isEdited, type CommentEdit } from '../../lib/ticketDrafts'
import {
  ticketCommentComplaints,
  ticketCommentsUrl,
  ticketTimelineKey,
  withComment,
} from '../../lib/ticketTimeline'
import type { TicketComment, TicketCommentRequest, TicketTimelineEntry } from '../../lib/types'
import { CommentField } from './CommentField'
import { useEditingFocus } from './draftFocus'
import { TicketPersonInitials, TicketTime } from './TicketMarks'

/**
 * One comment in the timeline. Whoever wrote it changes it in its place or deletes it; to
 * everybody else it is there to be read, whatever rights they have.
 *
 * @param own whether the signed-in user wrote it and may write on the ticket
 * @param edit the new text while it is edited, `undefined` while it is not
 * @param onDeleted after it was deleted, for a place to go on from
 * @param reminder said at the field while its text is not stored
 */
export function TicketCommentEntry({
  tenantId,
  ticketId,
  entry: { by, at, comment },
  own,
  edit,
  onEdit,
  onDeleted,
  reminder,
}: {
  tenantId: number
  ticketId: number
  entry: Extract<TicketTimelineEntry, { kind: 'COMMENT' }>
  own: boolean
  edit: CommentEdit | undefined
  onEdit: (edit: CommentEdit | null) => void
  onDeleted: () => void
  reminder?: string
}) {
  const queryClient = useQueryClient()
  const line = useRef<HTMLLIElement>(null)
  const [deleting, setDeleting] = useState(false)
  const editing = own && edit !== undefined
  useEditingFocus(line, editing)
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })

  // The comment as it is known now, or without it: the old text must not flash up until the
  // timeline has been read again.
  const show = (now: TicketComment | null) => {
    queryClient.setQueryData<TicketTimelineEntry[]>(
      ticketTimelineKey(tenantId, ticketId),
      (entries) => entries && withComment(entries, comment.id, now),
    )
    refresh()
  }

  const remove = useMutation({
    mutationFn: () => api.delete<void>(ticketCommentsUrl(tenantId, ticketId, comment.id)),
    onSuccess: () => {
      onDeleted()
      show(null)
    },
    onError: refresh,
  })

  return (
    <li ref={line} className="flex gap-3 py-1.5">
      <TicketPersonInitials person={by} />
      <div className="min-w-0 flex-1">
        <div className="flex min-h-6 items-center gap-2">
          <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-small text-text-secondary">
            <span className="text-body font-medium text-text-primary">{ticketPersonName(by)}</span>
            <TicketTime at={at} />
            {comment.editedAt && (
              <span title={`Bearbeitet ${formatZurichDateTime(comment.editedAt)}`}>bearbeitet</span>
            )}
          </p>
          {own && !editing && (
            <span className="-my-1">
              <ActionMenu
                label={`Aktionen zum Kommentar vom ${formatZurichDateTime(at)}`}
                groups={[
                  {
                    items: [
                      {
                        label: 'Bearbeiten',
                        onSelect: () => onEdit({ text: comment.body, from: comment }),
                      },
                      { label: 'Löschen', onSelect: () => setDeleting(true) },
                    ],
                  },
                ]}
              />
            </span>
          )}
        </div>
        {editing ? (
          <EditComment
            tenantId={tenantId}
            ticketId={ticketId}
            edit={edit}
            onEdit={onEdit}
            onSaved={(saved) => {
              onEdit(null)
              show(saved)
            }}
            reminder={reminder}
          />
        ) : (
          <FormattedText text={comment.body} className="text-body wrap-anywhere text-text-primary" />
        )}
      </div>

      <ConfirmDialog
        open={deleting}
        title="Kommentar löschen?"
        confirmLabel="Löschen"
        tone="danger"
        onConfirm={() => remove.mutate()}
        onCancel={() => {
          setDeleting(false)
          remove.reset()
        }}
        busy={remove.isPending}
        error={remove.error}
      >
        Er verschwindet ganz und lässt sich nicht zurückholen.
      </ConfirmDialog>
    </li>
  )
}

/** The text of a comment, open to be changed. What did not go through stays in the field. */
function EditComment({
  tenantId,
  ticketId,
  edit,
  onEdit,
  onSaved,
  reminder,
}: {
  tenantId: number
  ticketId: number
  edit: CommentEdit
  onEdit: (edit: CommentEdit | null) => void
  onSaved: (saved: TicketComment) => void
  reminder?: string
}) {
  const { text, from } = edit
  const changed = isEdited(edit)

  const save = useMutation({
    mutationFn: () => {
      const body: TicketCommentRequest = { body: text, lockVersion: from.lockVersion }
      return api.put<TicketComment>(ticketCommentsUrl(tenantId, ticketId, from.id), body)
    },
    onSuccess: onSaved,
  })
  const checks = useFieldErrors(() => ticketCommentComplaints(text), save.error)

  const submit = () => {
    if (save.isPending) return
    save.reset()
    if (!changed) onEdit(null)
    else if (checks.check()) save.mutate()
  }

  return (
    <div className="mt-1 grid gap-3">
      {save.error !== null && !isToldByFields(save.error, ['body']) && (
        <ErrorNotice error={save.error} />
      )}
      <CommentField
        label="Kommentar bearbeiten"
        value={text}
        onChange={(next) => onEdit({ text: next, from })}
        onSubmit={submit}
        // With a changed text Escape is left to the mask, which asks before it throws it away.
        onCancel={changed ? undefined : () => onEdit(null)}
        error={checks.errors.body}
        unsent={changed}
        reminder={reminder}
      >
        <Button variant="ghost" onClick={() => onEdit(null)} disabled={save.isPending}>
          Abbrechen
        </Button>
        <Button variant="secondary" onClick={submit} busy={save.isPending}>
          Übernehmen
        </Button>
      </CommentField>
    </div>
  )
}
