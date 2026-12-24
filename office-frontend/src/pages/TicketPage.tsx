import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router'
import { Button } from '../components/Button'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { FormMask } from '../components/FormMask'
import { FormattedText } from '../components/FormattedText'
import { ErrorNotice, LoadingBlock } from '../components/Notice'
import { Panel } from '../components/Panel'
import { RichTextField } from '../components/RichTextField'
import { SelectField } from '../components/SelectField'
import { useFieldErrors } from '../components/useFieldErrors'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { ApiError, api } from '../lib/api'
import { isToldByFields } from '../lib/fieldErrors'
import { originOf } from '../lib/origin'
import {
  TICKET_DESCRIPTION_MAX_LENGTH,
  TICKET_FORM_FIELDS,
  TICKET_MODULE,
  TICKET_PATH,
  TICKET_RIGHTS,
  TICKET_STATUS_LABELS,
  areTicketDetailsChanged,
  isTicketFormChanged,
  isTicketStatus,
  rebaseTicketForm,
  savedTicketForm,
  ticketAssignmentsUrl,
  ticketChangerName,
  ticketComplaints,
  ticketKey,
  ticketProjectLabel,
  ticketStatusUrl,
  ticketUrl,
  ticketWriteScope,
  ticketsKey,
  toTicketForm,
  toTicketRequest,
  type TicketForm,
} from '../lib/ticket'
import { NO_TICKET_DRAFTS, hasTicketDrafts, type TicketDrafts } from '../lib/ticketDrafts'
import { timeEntriesKey, timerKey } from '../lib/timetracking'
import { ticketAttachmentsKey, ticketAttachmentsUrl } from '../lib/ticketAttachments'
import { ticketTimelineKey, ticketTimelineUrl } from '../lib/ticketTimeline'
import type {
  Ticket,
  TicketAssignmentRequest,
  TicketAttachment,
  TicketRow,
  TicketTimelineEntry,
} from '../lib/types'
import { focusDraft } from './ticket/draftFocus'
import { TicketAttachments } from './ticket/TicketAttachments'
import { TicketChecklist } from './ticket/TicketChecklist'
import {
  TicketAssigneeField,
  TicketDueDateField,
  TicketPriorityField,
  TicketTitleField,
  TicketTypeField,
} from './ticket/TicketFields'
import { TicketDueDate, TicketStatusBadge, TicketTime } from './ticket/TicketMarks'
import { TicketPhaseField } from './ticket/TicketPhaseField'
import { TicketProjectField } from './ticket/TicketProjectField'
import { TicketTimePanel } from './ticket/TicketTimePanel'
import { TicketTimeline } from './ticket/TicketTimeline'
import { useTicketPhases } from './ticket/useTicketPhases'
import { useTicketSeen } from './ticket/useTicketSeen'
import { useTicketUploads } from './ticket/useTicketUploads'

/**
 * One ticket: what is to be done on the left, where it stands and who does it on the right, and
 * below its checklist, its files, its comments and its history.
 *
 * <p>«Speichern» sends what was changed and leads back to where the ticket was opened from. The
 * status goes as a step of its own, naming where the ticket stood, so two people moving it at
 * once are told instead of overwriting each other. «Mir zuweisen» is the one thing that saves at
 * once, with a single press, and keeps the mask open with everything typed in it. The checklist,
 * the files and the comments save on their own as well: they are steps in the work and no field of
 * the ticket. So does the time beside them, for whoever tracks or reads it.
 *
 * <p>With `TICKET_READ` alone, and on an archived project, everything stands there to be read.
 */
export function TicketPage() {
  return (
    <RequireTenant permission={TICKET_RIGHTS.read} module={TICKET_MODULE}>
      {(tenantId) => <TicketLoader tenantId={tenantId} />}
    </RequireTenant>
  )
}

function TicketLoader({ tenantId }: { tenantId: number }) {
  const { id = '' } = useParams()
  const ticket = useQuery({
    queryKey: ticketKey(tenantId, id),
    queryFn: () => api.get<Ticket>(ticketUrl(tenantId, id)),
  })

  if (ticket.isPending) return <LoadingBlock label="Ticket wird geladen" />
  // A failed refetch keeps the mask with what was typed; only a ticket never read has none.
  if (ticket.data === undefined) {
    return (
      <div className="p-8">
        <ErrorNotice error={ticket.error} />
      </div>
    )
  }
  return <TicketMask key={ticket.data.id} tenantId={tenantId} ticket={ticket.data} />
}

function TicketMask({ tenantId, ticket }: { tenantId: number; ticket: Ticket }) {
  const { can, user } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const origin = originOf(useLocation().state, { from: TICKET_PATH, label: 'Alle Tickets' })
  const [deleting, setDeleting] = useState(false)
  useTicketSeen(tenantId, ticket.id)

  // The form, and the ticket it was filled from. A newer state of the ticket — after «Mir
  // zuweisen», or because somebody else changed it — is taken over around what was typed.
  const [work, setWork] = useState({ form: toTicketForm(ticket), basis: ticket })
  const [seen, setSeen] = useState(ticket)
  if (seen !== ticket) {
    setSeen(ticket)
    setWork(rebaseTicketForm(work.form, work.basis, ticket))
  }
  const { form, basis } = work
  const before = toTicketForm(basis)
  // A project without phases asks nothing about them (backend ADR-0217).
  const { phases } = useTicketPhases(tenantId, form.projectId)

  const timeline = useQuery({
    queryKey: ticketTimelineKey(tenantId, ticket.id),
    queryFn: () => api.get<TicketTimelineEntry[]>(ticketTimelineUrl(tenantId, ticket.id)),
  })
  const attachments = useQuery({
    queryKey: ticketAttachmentsKey(tenantId, ticket.id),
    queryFn: () => api.get<TicketAttachment[]>(ticketAttachmentsUrl(tenantId, ticket.id)),
  })
  const uploads = useTicketUploads(tenantId, ticket.id, attachments.data?.length ?? 0)
  // What is typed below the fields of the ticket and goes out on its own. Kept here, so leaving
  // the mask asks one question for everything on it.
  const [drafts, setDrafts] = useState(NO_TICKET_DRAFTS)
  const typed = hasTicketDrafts(drafts, ticket.checklist, timeline.data ?? [])
  const unsent = typed || uploads.open
  // Said at the field that kept the mask open after «Speichern», until somebody types on.
  const [reminded, setReminded] = useState(false)
  const changeDrafts = (next: (drafts: TicketDrafts) => TicketDrafts) => {
    setReminded(false)
    setDrafts(next)
  }
  const stay = () => {
    setReminded(true)
    if (typed) focusDraft()
    else document.querySelector<HTMLElement>('[data-uploads]')?.focus()
  }

  const change = (part: Partial<TicketForm>) =>
    setWork((current) => ({ ...current, form: { ...current.form, ...part } }))

  const mayWrite = can(TICKET_RIGHTS.write)
  const editable = mayWrite && ticket.editable
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })

  const save = useMutation({
    // Waits for a step on the checklist that is still on its way: whichever came second would be
    // refused, and a refused step would be gone with the mask.
    scope: ticketWriteScope(ticket.id),
    mutationFn: async (pressed: TicketForm) => {
      // The step it waited for has moved the ticket on.
      const now = queryClient.getQueryData<Ticket>(ticketKey(tenantId, ticket.id)) ?? basis
      const { form: sent, basis: from } = rebaseTicketForm(pressed, basis, now)
      const before = toTicketForm(from)
      let saved = from
      const store = (answer: Ticket) => {
        saved = answer
        queryClient.setQueryData(ticketKey(tenantId, ticket.id), answer)
      }
      // Stored from here on, also when the step after it is refused.
      if (areTicketDetailsChanged(sent, before)) {
        store(
          await api.put<Ticket>(
            ticketUrl(tenantId, ticket.id),
            toTicketRequest(sent, from.lockVersion),
          ),
        )
      }
      if (sent.status !== before.status) {
        store(
          await api.post<Ticket>(ticketStatusUrl(tenantId, ticket.id), {
            from: before.status,
            to: sent.status,
          }),
        )
      }
      return saved
    },
    // Saving finishes the mask and gives way to the screen it came from. Replaced instead of
    // pushed: a saved mask is not a place to return to with the back button. A comment that was
    // started is neither sent unasked nor thrown away: it keeps the mask open.
    onSuccess: (saved, sent) => {
      refresh()
      // Entries and the stopwatch name the ticket and its project, and what may be recorded on it
      // follows the project.
      for (const queryKey of [timeEntriesKey(tenantId), timerKey(tenantId)]) {
        void queryClient.invalidateQueries({ queryKey })
      }
      if (!unsent) {
        void navigate(origin.from, { replace: true })
        return
      }
      setWork((current) => ({ form: savedTicketForm(current.form, sent, saved), basis: saved }))
      stay()
    },
    // After a refusal because somebody was faster, the mask reads the ticket as it stands now.
    onError: refresh,
  })

  const take = useMutation({
    mutationFn: (userId: number) => {
      const body: TicketAssignmentRequest = { ticketIds: [ticket.id], assigneeUserId: userId }
      return api.post<TicketRow[]>(ticketAssignmentsUrl(tenantId), body)
    },
    onSuccess: (_, userId) => {
      // Whoever was chosen and not saved gives way to the press that was.
      change({ assigneeUserId: String(userId) })
      refresh()
    },
  })

  const remove = useMutation({
    mutationFn: () => api.delete<void>(ticketUrl(tenantId, ticket.id)),
    onSuccess: () => {
      uploads.stopAll()
      void navigate(origin.from, { replace: true })
      refresh()
    },
    // Somebody commented on it or added a file meanwhile, and it cannot be deleted any more.
    onError: refresh,
  })

  const { errors, check } = useFieldErrors(() => ticketComplaints(form), save.error)
  const submit = () => {
    if (save.isPending) return
    save.reset()
    take.reset()
    if (!isTicketFormChanged(form, before)) {
      if (unsent) stay()
      else void navigate(origin.from, { replace: true })
      return
    }
    if (check()) save.mutate(form)
  }

  // A refusal of the phase has no field to stand at where the project has no phases on screen.
  const shownFields = TICKET_FORM_FIELDS.filter((field) => field !== 'phaseId' || phases.length > 0)
  const failure =
    save.error !== null && !isToldByFields(save.error, shownFields) ? save.error : take.error
  const outdated = save.error instanceof ApiError && save.error.status === 409
  const signedIn = user?.userId
  // A file of somebody else keeps a ticket from being deleted; the ticket itself does not say so.
  const deletable =
    ticket.deletable &&
    (attachments.data ?? []).every(({ uploadedByUserId }) => uploadedByUserId === signedIn)
  const mayTake = editable && signedIn !== undefined && basis.assigneeUserId !== signedIn
  const fields = { form, onChange: change, errors, disabled: !editable }
  const below = {
    tenantId,
    editable,
    drafts,
    onDrafts: changeDrafts,
    reminder: reminded ? 'Das Ticket ist gespeichert, dieser Text noch nicht.' : undefined,
  }

  return (
    <FormMask
      title={ticket.title}
      back={{ to: origin.from, label: origin.label }}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-small">{ticket.ticketNumber}</span>
          <TicketStatusBadge status={ticket.status} />
          {ticket.overdue && <TicketDueDate ticket={ticket} />}
        </span>
      }
      actions={
        editable && (
          <>
            {deletable && (
              <Button variant="secondary" onClick={() => setDeleting(true)}>
                Löschen
              </Button>
            )}
            <Button onClick={submit} busy={save.isPending} shortcut>
              Speichern
            </Button>
          </>
        )
      }
      dirty={editable && (isTicketFormChanged(form, before) || unsent)}
      onDiscard={uploads.stopAll}
      onSubmit={editable && !save.isPending ? submit : undefined}
    >
      {failure !== null && (
        <div className="mb-6">
          <ErrorNotice error={failure}>
            {outdated && (
              <Button
                variant="secondary"
                onClick={() => {
                  save.reset()
                  setWork({ form: toTicketForm(ticket), basis: ticket })
                }}
              >
                Verwerfen und neu laden
              </Button>
            )}
          </ErrorNotice>
        </div>
      )}
      {ticket.readOnlyReason && (
        <p className="mb-6 rounded-[var(--radius-md)] border border-line-subtle bg-surface px-4 py-3 text-body text-text-secondary">
          {ticket.readOnlyReason}
        </p>
      )}

      {/* The right column runs beside everything on the left; the last row takes what it is longer. */}
      <div className="grid items-start gap-6 lg:grid-cols-3 lg:grid-rows-[auto_auto_auto_1fr]">
        <Panel title="Was zu tun ist" className="lg:col-span-2">
          <div className="grid gap-4">
            <TicketTitleField {...fields} />
            {editable ? (
              <RichTextField
                label="Beschreibung"
                value={form.description}
                onChange={(description) => change({ description })}
                maxLength={TICKET_DESCRIPTION_MAX_LENGTH}
                error={errors.description}
                rows={8}
              />
            ) : (
              <ReadDescription text={form.description} />
            )}
          </div>
        </Panel>

        <div className="grid gap-6 lg:col-start-3 lg:row-span-4 lg:row-start-1">
          <Panel title="Stand und Zuständigkeit">
            <div className="grid gap-4">
              <SelectField
                label="Status"
                value={form.status}
                onChange={(event) => {
                  const status = event.target.value
                  if (isTicketStatus(status)) change({ status })
                }}
                disabled={!editable}
              >
                {Object.entries(TICKET_STATUS_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <div className="grid justify-items-start gap-2">
                <TicketAssigneeField
                  {...fields}
                  tenantId={tenantId}
                  keptUserId={basis.assigneeUserId ?? null}
                  className="w-full"
                />
                {mayTake && (
                  <Button
                    variant="secondary"
                    onClick={() => take.mutate(signedIn)}
                    busy={take.isPending}
                  >
                    Mir zuweisen
                  </Button>
                )}
              </div>
              <TicketPriorityField {...fields} />
              <TicketDueDateField {...fields} />
              <TicketTypeField {...fields} />
              <TicketProjectField
                tenantId={tenantId}
                projectId={form.projectId}
                known={{
                  projectId: basis.projectId,
                  label: ticketProjectLabel({
                    projectNumber: basis.projectNumber,
                    name: basis.projectName,
                  }),
                }}
                takingNew
                // Another project leaves the phase behind, unless one of its own is chosen.
                onChange={(projectId) => change({ projectId, phaseId: null })}
                error={errors.projectId}
                disabled={!editable}
                required
              />
              <TicketPhaseField
                phases={phases}
                keptPhaseId={form.projectId === basis.projectId ? (basis.phaseId ?? null) : null}
                form={form}
                onChange={(phaseId) => change({ phaseId })}
                error={errors.phaseId}
                disabled={!editable}
              />
            </div>
          </Panel>
          <TicketTimePanel tenantId={tenantId} ticket={ticket} />
        </div>

        {(editable || ticket.checklist.length > 0) && (
          <TicketChecklist {...below} ticket={ticket} className="lg:col-span-2" />
        )}
        <TicketAttachments
          tenantId={tenantId}
          ticketId={ticket.id}
          attachments={attachments.data}
          failure={attachments.error}
          uploads={uploads}
          editable={editable}
          reminder={reminded ? 'Das Ticket ist gespeichert, diese Datei noch nicht.' : undefined}
          className="lg:col-span-2"
        />
        <TicketTimeline
          {...below}
          ticketId={ticket.id}
          entries={timeline.data}
          failure={timeline.error}
          userId={signedIn}
          className="lg:col-span-2"
        />
      </div>

      <TicketFoot ticket={ticket} />

      <ConfirmDialog
        open={deleting}
        title={`${ticket.ticketNumber} löschen?`}
        confirmLabel="Löschen"
        tone="danger"
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleting(false)}
        busy={remove.isPending}
        error={remove.error}
      >
        Das Ticket verschwindet ganz{attachments.data?.length ? ', mit seinen Anhängen' : ''}. Seine Nummer wird nicht wieder vergeben.
      </ConfirmDialog>
    </FormMask>
  )
}

/** Who wrote the ticket down and who changed it last. A tick and a comment are no change of it. */
function TicketFoot({ ticket }: { ticket: Ticket }) {
  const changer = ticketChangerName(ticket)
  return (
    <p className="mt-6 text-small text-text-tertiary">
      Erfasst {ticket.createdAt && <TicketTime at={ticket.createdAt} />}
      {ticket.reporterName && ` von ${ticket.reporterName}`}
      {ticket.changedAt && (
        <>
          {' · geändert '}
          <TicketTime at={ticket.changedAt} />
          {changer !== null && ` von ${changer}`}
        </>
      )}
      {ticket.closedAt && (
        <>
          {' · abgeschlossen '}
          <TicketTime at={ticket.closedAt} />
        </>
      )}
    </p>
  )
}

/** The description as it was set, for whoever may only read it. */
function ReadDescription({ text }: { text: string }) {
  return (
    <div>
      <h3 className="text-small font-medium text-text-secondary">Beschreibung</h3>
      {text === '' ? (
        <p className="mt-1.5 text-body text-text-tertiary">Keine Beschreibung erfasst.</p>
      ) : (
        <FormattedText text={text} className="mt-1.5 text-body break-words text-text-primary" />
      )}
    </div>
  )
}
