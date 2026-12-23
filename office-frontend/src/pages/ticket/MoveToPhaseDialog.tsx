import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { ChoiceField } from '../../components/ChoiceField'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice } from '../../components/Notice'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import type { FieldErrors } from '../../lib/fieldErrors'
import { isToldByFields } from '../../lib/fieldErrors'
import {
  ticketCountText,
  ticketPhaseChoices,
  ticketPhaseMoveUrl,
  ticketsKey,
} from '../../lib/ticket'
import type { TicketPhaseChoice, TicketPhaseRequest, TicketRow } from '../../lib/types'

/** The field of this dialog that shows a refusal of the backend itself. */
const FIELDS: readonly string[] = ['phaseId']

/**
 * «In Phase verschieben …»: puts the ticked tickets of one project into one of its phases, or takes
 * them out of any.
 *
 * <p>All of them or none, like «Zuweisen an …»: when the backend refuses one, nothing was changed
 * and its sentence stands in the dialog. A completed phase is no choice (backend ADR-0217).
 *
 * @param ticketIds the tickets ticked when it opens; mounted anew for every opening
 * @param phases the phases of their project
 * @param onMoved told how many it was and the phase they stand in now, `null` for none
 */
export function MoveToPhaseDialog({
  tenantId,
  ticketIds,
  phases,
  open,
  onClose,
  onMoved,
}: {
  tenantId: number
  ticketIds: number[]
  phases: readonly TicketPhaseChoice[]
  open: boolean
  onClose: () => void
  onMoved: (count: number, phaseName: string | null) => void
}) {
  const queryClient = useQueryClient()
  // Held from the opening on: the list unticks its rows while the dialog still fades.
  const [moved] = useState(ticketIds)
  // Nothing chosen yet is not «Ohne Phase»: that one takes the tickets out of theirs.
  const [phase, setPhase] = useState<string | null>(null)

  const move = useMutation({
    mutationFn: (phaseId: number | null) => {
      const body: TicketPhaseRequest = { ticketIds: moved, phaseId }
      return api.post<TicketRow[]>(ticketPhaseMoveUrl(tenantId), body)
    },
    onSuccess: (tickets, phaseId) => {
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
      onMoved(tickets.length, phases.find((candidate) => candidate.phaseId === phaseId)?.name ?? null)
    },
  })

  const complaints = (): FieldErrors =>
    phase === null ? { phaseId: 'Eine Phase oder «Ohne Phase» wählen.' } : {}
  const { errors, check } = useFieldErrors(complaints, move.error)

  const submit = () => {
    if (move.isPending) return
    move.reset()
    if (check()) move.mutate(phase === null || phase === '' ? null : Number(phase))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`${ticketCountText(moved.length)} in eine Phase verschieben`}
      dirty={false}
      onSubmit={submit}
      footer={
        <>
          <DialogCancelButton />
          <Button onClick={submit} busy={move.isPending} shortcut>
            Verschieben
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {move.error !== null && !isToldByFields(move.error, FIELDS) && (
          <ErrorNotice error={move.error} />
        )}
        <ChoiceField
          label="Phase"
          choices={ticketPhaseChoices(phases, null)}
          value={phase ?? undefined}
          onChoose={setPhase}
          placeholder="Phase wählen"
          error={errors.phaseId}
          required
        />
      </div>
    </Dialog>
  )
}
