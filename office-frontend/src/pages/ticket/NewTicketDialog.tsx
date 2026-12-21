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
import { TicketProjectField, type NamedProject } from './TicketProjectField'

/**
 * «Neues Ticket»: the title first, then what decides who does it and when.
 *
 * <p>«Speichern und nächstes» stays open for the next one. Project and person stay, everything
 * else starts over, and the focus is back in the title — so three tickets on one project are
 * three titles and three presses.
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

  // A refusal of the project has no field to stand at where the dialog only names it.
  const shown = TICKET_FORM_FIELDS.filter((field) => field !== 'projectId' || project === undefined)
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
              onChange={(projectId) => change({ projectId })}
              error={checks.errors.projectId}
              required
            />
          )}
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
