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
  ticketAssigneeChoices,
  ticketAssignmentsUrl,
  ticketCountText,
  ticketsKey,
} from '../../lib/ticket'
import type { TicketAssignmentRequest, TicketRow } from '../../lib/types'
import { useTicketAssignees } from './useTicketAssignees'

/** The field of this dialog that shows a refusal of the backend itself. */
const FIELDS: readonly string[] = ['assigneeUserId']

/**
 * «Zuweisen an …»: gives the ticked tickets to one person, or takes them from whoever has them.
 *
 * <p>All of them or none: when the backend refuses one, nothing was changed and its sentence
 * stands in the dialog.
 *
 * @param ticketIds the tickets ticked when it opens; mounted anew for every opening
 * @param onAssigned told how many it was and who has them now, `null` for nobody
 */
export function AssignTicketsDialog({
  tenantId,
  ticketIds,
  open,
  onClose,
  onAssigned,
}: {
  tenantId: number
  ticketIds: number[]
  open: boolean
  onClose: () => void
  onAssigned: (count: number, name: string | null) => void
}) {
  const queryClient = useQueryClient()
  // Held from the opening on: the list unticks its rows while the dialog still fades.
  const [handed] = useState(ticketIds)
  const people = useTicketAssignees(tenantId)
  // Nothing chosen yet is not «Niemand»: that one takes the tickets away from somebody.
  const [person, setPerson] = useState<string | null>(null)

  const assign = useMutation({
    mutationFn: (assigneeUserId: number | null) => {
      const body: TicketAssignmentRequest = { ticketIds: handed, assigneeUserId }
      return api.post<TicketRow[]>(ticketAssignmentsUrl(tenantId), body)
    },
    onSuccess: (tickets, assigneeUserId) => {
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
      onAssigned(
        tickets.length,
        people.find((candidate) => candidate.userId === assigneeUserId)?.name ?? null,
      )
    },
  })

  const complaints = (): FieldErrors =>
    person === null ? { assigneeUserId: 'Eine Person oder «Niemand» wählen.' } : {}
  const { errors, check } = useFieldErrors(complaints, assign.error)

  const submit = () => {
    if (assign.isPending) return
    assign.reset()
    if (check()) assign.mutate(person === null || person === '' ? null : Number(person))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`${ticketCountText(handed.length)} zuweisen`}
      dirty={false}
      onSubmit={submit}
      footer={
        <>
          <DialogCancelButton />
          <Button onClick={submit} busy={assign.isPending} shortcut>
            Zuweisen
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {assign.error !== null && !isToldByFields(assign.error, FIELDS) && (
          <ErrorNotice error={assign.error} />
        )}
        <ChoiceField
          label="Zuweisen an"
          choices={ticketAssigneeChoices(people, null)}
          value={person ?? undefined}
          onChoose={setPerson}
          placeholder="Name eingeben"
          error={errors.assigneeUserId}
          required
        />
      </div>
    </Dialog>
  )
}
