import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { ticketKey, ticketWriteScope, ticketsKey } from '../../lib/ticket'
import {
  checklistEntries,
  checklistTickUrl,
  checklistUrl,
  type ChecklistChange,
} from '../../lib/ticketChecklist'
import type { ChecklistRequest, ChecklistTickRequest, Ticket } from '../../lib/types'

/** One step on the checklist: a tick, or a change of the list. */
type Step = { itemId: number; done: boolean } | { change: ChecklistChange }

/**
 * The checklist of a ticket on its mask. Every step is saved at once, apart from «Speichern».
 *
 * <p>The steps go out one after the other, and each is worked out from the ticket as it stands
 * when its turn comes: a second item written while the first is on its way does not run into the
 * state the first one left behind. «Speichern» stands in the same line. The answer is the ticket, so the mask goes on with the new
 * state and keeps what is typed in its fields (`rebaseTicketForm`).
 *
 * <p>A tick shows at once; when it is refused, it is off again and the reason stands there.
 *
 * @returns the items as they show, why the last step was refused, and the two kinds of step;
 *   `save` answers whether the change went through
 */
export function useChecklist(tenantId: number, ticket: Ticket) {
  const queryClient = useQueryClient()
  const [ticks, setTicks] = useState<ReadonlyMap<number, boolean>>(new Map())
  const [failure, setFailure] = useState<Error | null>(null)

  const steps = useMutation<Ticket, Error, Step>({
    scope: ticketWriteScope(ticket.id),
    mutationFn: (step) => {
      if ('itemId' in step) {
        const body: ChecklistTickRequest = { done: step.done }
        return api.post<Ticket>(checklistTickUrl(tenantId, ticket.id, step.itemId), body)
      }
      const now = queryClient.getQueryData<Ticket>(ticketKey(tenantId, ticket.id)) ?? ticket
      const body: ChecklistRequest = {
        lockVersion: now.lockVersion,
        items: step.change(checklistEntries(now.checklist)),
      }
      return api.put<Ticket>(checklistUrl(tenantId, ticket.id), body)
    },
    onSuccess: (answer) => queryClient.setQueryData(ticketKey(tenantId, ticket.id), answer),
    onError: setFailure,
    onSettled: (_answer, _error, step) => {
      if ('itemId' in step) {
        setTicks((current) => {
          // Pressed again meanwhile, the later step still waits for its answer.
          if (current.get(step.itemId) !== step.done) return current
          const rest = new Map(current)
          rest.delete(step.itemId)
          return rest
        })
      }
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
    },
  })

  return {
    items: ticket.checklist.map((item) => ({ ...item, done: ticks.get(item.id) ?? item.done })),
    failure,
    tick: (itemId: number, done: boolean) => {
      setFailure(null)
      setTicks((current) => new Map(current).set(itemId, done))
      steps.mutate({ itemId, done })
    },
    save: (change: ChecklistChange): Promise<boolean> => {
      setFailure(null)
      return steps.mutateAsync({ change }).then(
        () => true,
        () => false,
      )
    },
  }
}
