import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { ticketAssigneesUrl, ticketsKey } from '../../lib/ticket'
import type { TicketAssignee } from '../../lib/types'

/**
 * The people a ticket can be given to, and whoever still has one although they no longer can.
 *
 * <p>From the ticket module, so nobody needs a right on the users to hand work on.
 *
 * @param tenantId the tenant
 * @returns the people by name, empty until the answer is there
 */
export function useTicketAssignees(tenantId: number): readonly TicketAssignee[] {
  const people = useQuery({
    queryKey: [...ticketsKey(tenantId), 'assignees'],
    queryFn: () => api.get<TicketAssignee[]>(ticketAssigneesUrl(tenantId)),
  })
  return people.data ?? []
}
