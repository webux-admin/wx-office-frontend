import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice } from '../../components/Notice'
import { RichTextField } from '../../components/RichTextField'
import { TextField } from '../../components/TextField'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import { DURATION_FORMS, formatDuration, readDuration } from '../../lib/duration'
import { isToldByFields } from '../../lib/fieldErrors'
import { toIsoDate } from '../../lib/format'
import {
  TIME_ENTRY_DESCRIPTION_MAX_LENGTH,
  defaultServiceKey,
  emptyTimeEntryForm,
  fetchSuggestedService,
  formChanged,
  isToldByLine,
  lineErrors,
  suggestedTextHint,
  timeEntriesKey,
  timeEntryComplaints,
  timeEntryWriteUrl,
  toTimeEntryRequest,
  withSuggestedService,
  withTarget,
} from '../../lib/timetracking'
import type { TimeEntry, TimeEntryRequest, TimeTargetChoice } from '../../lib/types'
import { dayTitle } from '../../lib/week'
import { BillableField, ServiceField } from '../../timetracking/AssignmentFields'
import { enterSubmits } from '../../timetracking/enterSubmits'
import { useBillableDefault } from '../../timetracking/useBillableDefault'

/**
 * «Zeit erfassen» on a ticket: day, duration, service, text and «verrechenbar», the fields of the
 * quick line without the first one, which is the ticket.
 *
 * <p>A dialog and not the way to «Meine Zeiten», which is what a project has: the mask of a ticket
 * is a form, and whoever has typed on it keeps it (frontend ADR-0130). The title of the ticket
 * stands in the text as a suggestion, to be read before it is saved.
 *
 * @param target the ticket as the quick line offers it
 * @param onRecorded receives what was saved, in a sentence
 */
export function TicketTimeDialog({
  tenantId,
  target,
  open,
  onClose,
  onRecorded,
}: {
  tenantId: number
  target: TimeTargetChoice
  open: boolean
  onClose: () => void
  onRecorded: (sentence: string) => void
}) {
  const queryClient = useQueryClient()
  const today = toIsoDate()
  const [initial] = useState(() => withTarget(emptyTimeEntryForm(), target, true))
  const [form, setForm] = useState(initial)
  const [workDate, setWorkDate] = useState(today)
  const duration = useRef<HTMLInputElement>(null)
  const rule = useBillableDefault(tenantId, form.target, open)

  // The service taken on this project last, else the user's default one, as in the quick line. Asked
  // anew for every opening, and only that answer counts: a cached one is from before the last entry.
  const suggested = useQuery({
    queryKey: defaultServiceKey(tenantId, target),
    queryFn: () => fetchSuggestedService(tenantId, target),
    enabled: open,
    staleTime: 0,
  })
  const answered = suggested.isSuccess && suggested.isFetchedAfterMount && !suggested.isFetching
  const [suggestionTaken, setSuggestionTaken] = useState(false)
  if (!suggestionTaken && answered) {
    setSuggestionTaken(true)
    setForm((current) => withSuggestedService(current, target, suggested.data))
  }

  const record = useMutation({
    mutationFn: (body: TimeEntryRequest) =>
      api.post<TimeEntry>(timeEntryWriteUrl(tenantId, 'mine'), body),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: timeEntriesKey(tenantId) })
      onRecorded(
        `Gespeichert: ${formatDuration(saved.durationMinutes)} am ${dayTitle(saved.workDate)}.`,
      )
      onClose()
    },
  })
  const checks = useFieldErrors(
    () => ({
      ...timeEntryComplaints(form, rule),
      ...(workDate === '' ? { workDate: 'Einen Tag wählen.' } : {}),
    }),
    record.error,
  )
  const errors = lineErrors(checks.errors)
  const submit = () => {
    if (record.isPending) return
    record.reset()
    if (!checks.check()) return
    const reading = readDuration(form.duration)
    if (reading.state !== 'read') return
    record.mutate(toTimeEntryRequest(form, reading.duration, workDate))
  }
  // A refusal of the ticket or of its project has no field here to stand at.
  const targetRefused = errors.target !== undefined
  const told =
    record.error !== null &&
    !targetRefused &&
    (isToldByLine(record.error) || isToldByFields(record.error, ['workDate']))

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Zeit auf ${target.ticketNumber} erfassen`}
      description={target.ticketTitle ?? undefined}
      dirty={
        workDate !== today ||
        form.duration !== '' ||
        form.description !== initial.description ||
        (form.servicePicked && formChanged(form, initial)) ||
        form.billable !== null
      }
      onSubmit={submit}
      initialFocus={duration}
      footer={
        <>
          <DialogCancelButton />
          <Button onClick={submit} busy={record.isPending} shortcut>
            Speichern
          </Button>
        </>
      }
    >
      <form
        aria-label="Zeit erfassen"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        onKeyDown={enterSubmits(submit, record.isPending)}
        className="grid gap-4"
      >
        {record.error !== null && !told && <ErrorNotice error={record.error} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Datum"
            type="date"
            value={workDate}
            max={today}
            onChange={(event) => setWorkDate(event.target.value)}
            required
            error={checks.errors.workDate}
          />
          <TextField
            ref={duration}
            label="Dauer"
            value={form.duration}
            onChange={(event) => {
              const typed = event.target.value
              setForm((current) => ({ ...current, duration: typed }))
            }}
            placeholder="1:30"
            autoComplete="off"
            required
            error={errors.duration}
            tooltip={DURATION_FORMS}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <ServiceField tenantId={tenantId} form={form} onChange={setForm} error={errors.service} />
          {/* Without a label of its own the box starts where the input beside it does. */}
          <div className="flex h-control items-center sm:mt-6">
            <BillableField form={form} onChange={setForm} rule={rule} projectsOn />
          </div>
        </div>
        <RichTextField
          label="Text"
          value={form.description}
          onChange={(description) => setForm((current) => ({ ...current, description }))}
          placeholder="Was wurde gemacht?"
          maxLength={TIME_ENTRY_DESCRIPTION_MAX_LENGTH}
          error={errors.description}
          hint={suggestedTextHint(form, rule)}
        />
      </form>
    </Dialog>
  )
}
