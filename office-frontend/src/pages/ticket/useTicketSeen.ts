import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { markTicketSeen, myTicketsKey } from '../../lib/myTickets'

/**
 * Tells the backend that a ticket was opened, so it is no longer new to whoever it is assigned to
 * and the number in the menu goes down without a reload.
 *
 * <p>Sent for everybody: the ticket on screen may have been read before it was assigned, and the
 * backend knows whose it is. When it does not go through, the ticket stays new until it is opened
 * the next time, which nobody has to be told.
 */
export function useTicketSeen(tenantId: number, ticketId: number): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    markTicketSeen(tenantId, ticketId).then(
      () => queryClient.invalidateQueries({ queryKey: myTicketsKey(tenantId) }),
      () => undefined,
    )
  }, [queryClient, tenantId, ticketId])
}
