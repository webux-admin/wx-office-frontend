import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorNotice } from '../../components/Notice'
import { TextField } from '../../components/TextField'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import { isToldByFields } from '../../lib/fieldErrors'
import {
  TICKET_TITLE_MAX_LENGTH,
  newTicketForm,
  ticketComplaints,
  ticketsKey,
  ticketsUrl,
  toTicketRequest,
} from '../../lib/ticket'
import type { Ticket, TicketPhaseChoice } from '../../lib/types'
import { TicketProjectField } from './TicketProjectField'

/**
 * A ticket in one line, written down at the head of the column «Offen»: a title and Enter.
 *
 * <p>Everything else stays at its default and is filled in on the ticket. It stays open for the
 * next one, with the project kept; Escape closes it.
 *
 * <p>On a board narrowed to a phase the ticket goes into that phase, and the line under the title
 * says so, so it stays on the board it was written on (frontend ADR-0129).
 *
 * @param projectId the project it starts with, `null` where the board shows several and none is
 *   chosen
 * @param asksProject whether the project is asked for; off on the board of one project
 * @param phase the phase the board is narrowed to; it holds while the project is the one it belongs
 *   to
 */
export function QuickTicket({
  tenantId,
  projectId: startingWith,
  asksProject,
  phase = null,
  onCreated,
  onClose,
}: {
  tenantId: number
  projectId: number | null
  asksProject: boolean
  phase?: TicketPhaseChoice | null
  onCreated: (ticket: Ticket) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const projectField = useRef<HTMLInputElement>(null)
  const titleField = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [projectId, setProjectId] = useState(startingWith)
  const phaseId = projectId === startingWith ? (phase?.phaseId ?? null) : null
  const form = { ...newTicketForm({ projectId, phaseId }), title }

  const save = useMutation<Ticket>({
    mutationFn: () => api.post<Ticket>(ticketsUrl(tenantId), toTicketRequest(form, null)),
    onSuccess: (ticket) => {
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
      onCreated(ticket)
      setTitle('')
      checks.reset()
      titleField.current?.focus()
    },
  })
  const checks = useFieldErrors(() => ticketComplaints(form), save.error)

  const startsWithTheProject = asksProject && startingWith === null
  useEffect(() => {
    const first = startsWithTheProject ? projectField.current : titleField.current
    first?.focus()
  }, [startsWithTheProject])

  const submit = () => {
    if (save.isPending) return
    save.reset()
    if (checks.check()) save.mutate()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    // Taken before by the list of the projects, which Escape shuts first.
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    onClose()
  }

  const shown = asksProject ? ['title', 'projectId'] : ['title']
  const into = phaseId === null || phase === null ? '' : `Kommt in die Phase «${phase.name}». `

  return (
    <div
      role="group"
      aria-label="Ticket direkt erfassen"
      onKeyDown={onKeyDown}
      className="mb-3 grid gap-3 px-1"
    >
      {save.error !== null && !isToldByFields(save.error, shown) && (
        <ErrorNotice error={save.error} />
      )}
      {asksProject && (
        <TicketProjectField
          tenantId={tenantId}
          projectId={projectId}
          takingNew
          onChange={setProjectId}
          error={checks.errors.projectId}
          required
          inputRef={projectField}
        />
      )}
      <TextField
        ref={titleField}
        label="Titel"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          // Enter also ends a word of an input method, which is not the end of the title.
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          submit()
        }}
        readOnly={save.isPending}
        maxLength={TICKET_TITLE_MAX_LENGTH}
        error={checks.errors.title}
        hint={`${into}Enter erfasst, Esc schliesst`}
        required
      />
    </div>
  )
}
