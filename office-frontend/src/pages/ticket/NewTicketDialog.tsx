import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice } from '../../components/Notice'
import { RichTextField } from '../../components/RichTextField'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import { isToldByFields } from '../../lib/fieldErrors'
import {
  TICKET_DESCRIPTION_MAX_LENGTH,
  TICKET_FORM_FIELDS,
  currentTicketPhase,
  isTicketFormChanged,
  newTicketForm,
  ticketComplaints,
  ticketName,
  ticketsKey,
  ticketsUrl,
  toTicketRequest,
  type TicketForm,
} from '../../lib/ticket'
import type { Ticket } from '../../lib/types'
import {
  TicketAssigneeField,
  TicketDueDateField,
  TicketPriorityField,
  TicketTitleField,
  TicketTypeField,
} from './TicketFields'
import { TicketPhaseField } from './TicketPhaseField'
import { TicketProjectField, type NamedProject } from './TicketProjectField'
import { useTicketPhases } from './useTicketPhases'

/**
 * «Neues Ticket»: the title first, then what decides who does it and when.
 *
 * <p>«Speichern und nächstes» stays open for the next one. Project, phase and person stay,
 * everything else starts over, and the focus is back in the title — so three tickets on one
 * project are three titles and three presses.
 *
 * <p>A project with phases starts the ticket in its current phase. Whoever takes it out keeps it
 * empty; another project starts in its own current one (backend ADR-0217).
 *
 * @param project the project it is opened from; the dialog then names it instead of asking
 * @param onCreated told every ticket as it was stored, and whether the dialog is done
 */
export function NewTicketDialog({
  tenantId,
  project,
  open,
  onClose,
  onCreated,
}: {
  tenantId: number
  project?: NamedProject
  open: boolean
  onClose: () => void
  onCreated: (ticket: Ticket, finished: boolean) => void
}) {
  const queryClient = useQueryClient()
  const title = useRef<HTMLInputElement>(null)
  // What the form started from: a ticket kept project and person from is no change to lose.
  const [start, setStart] = useState<TicketForm>(() =>
    newTicketForm({ projectId: project?.projectId }),
  )
  const [form, setForm] = useState<TicketForm>(start)
  // The one written down just before, while the dialog stays open for the next.
  const [previous, setPrevious] = useState<Ticket | null>(null)

  const { phases, ready } = useTicketPhases(tenantId, form.projectId)
  // The project whose current phase was offered already: once, so «Ohne Phase» stays chosen.
  const [preset, setPreset] = useState<number | null>(null)
  if (ready && form.projectId !== null && preset !== form.projectId) {
    setPreset(form.projectId)
    const phaseId = currentTicketPhase(phases)
    if (phaseId !== null && form.phaseId === null) {
      setForm((current) => ({ ...current, phaseId }))
      // Given with the project the dialog was opened from, it is no change of the user's.
      if (start.projectId === form.projectId) setStart((current) => ({ ...current, phaseId }))
    }
  }

  // Called with whether another one follows.
  const save = useMutation<Ticket, Error, boolean>({
    mutationFn: () =>
      api.post<Ticket>(ticketsUrl(tenantId), toTicketRequest(form, null)),
    onSuccess: (ticket, next) => {
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
      onCreated(ticket, !next)
      if (!next) return
      const kept = newTicketForm(form)
      setStart(kept)
      setForm(kept)
      setPrevious(ticket)
      checks.reset()
      title.current?.focus()
    },
  })
  const checks = useFieldErrors(() => ticketComplaints(form), save.error)

  const change = (part: Partial<TicketForm>) => setForm((current) => ({ ...current, ...part }))
  const submit = (next: boolean) => {
    if (save.isPending) return
    save.reset()
    setPrevious(null)
    if (checks.check()) save.mutate(next)
  }

  // A refusal of the project has no field to stand at where the dialog only names it, and one of
  // the phase none where the project has no phases.
  const shown = TICKET_FORM_FIELDS.filter(
    (field) =>
      (field !== 'projectId' || project === undefined) && (field !== 'phaseId' || phases.length > 0),
  )
  const fields = { form, onChange: change, errors: checks.errors }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Neues Ticket"
      description={project?.label}
      dirty={isTicketFormChanged(form, start)}
      onSubmit={() => submit(false)}
      initialFocus={title}
      wide
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <DialogCancelButton label={previous === null ? 'Abbrechen' : 'Schliessen'} />
          <Button
            variant="secondary"
            onClick={() => submit(true)}
            busy={save.isPending && save.variables}
            disabled={save.isPending}
          >
            Speichern und nächstes
          </Button>
          <Button
            onClick={() => submit(false)}
            busy={save.isPending && !save.variables}
            disabled={save.isPending}
            shortcut
          >
            Speichern
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        {save.error !== null && !isToldByFields(save.error, shown) && (
          <ErrorNotice error={save.error} />
        )}
        <TicketTitleField {...fields} inputRef={title} />
        <div className="grid gap-4 sm:grid-cols-2">
          {project === undefined && (
            <TicketProjectField
              tenantId={tenantId}
              projectId={form.projectId}
              takingNew
              // A phase belongs to the project it was chosen with.
              onChange={(projectId) => change({ projectId, phaseId: null })}
              error={checks.errors.projectId}
              required
            />
          )}
          <TicketPhaseField
            phases={phases}
            keptPhaseId={null}
            form={form}
            onChange={(phaseId) => change({ phaseId })}
            error={checks.errors.phaseId}
          />
          <TicketAssigneeField {...fields} tenantId={tenantId} keptUserId={null} />
          <TicketPriorityField {...fields} />
          <TicketDueDateField {...fields} />
          <TicketTypeField {...fields} />
        </div>
        <RichTextField
          label="Beschreibung"
          value={form.description}
          onChange={(description) => change({ description })}
          maxLength={TICKET_DESCRIPTION_MAX_LENGTH}
          error={checks.errors.description}
          rows={4}
        />
        <p role="status" aria-live="polite" className="text-small text-text-secondary">
          {previous !== null && (
            <span className="inline-flex items-center gap-1.5">
              <Check size={13} className="shrink-0 text-accent-text" aria-hidden />
              {ticketName(previous)} ist erfasst.
            </span>
          )}
        </p>
      </div>
    </Dialog>
  )
}
