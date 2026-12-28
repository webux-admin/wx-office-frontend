import { api } from '../../lib/api'
import { ticketProjectKey, ticketProjectUrl } from '../../lib/ticket'
import type { TicketProjectChoice } from '../../lib/types'

/**
 * One project of the lookup, shared by the field that shows it and by whoever asks whose it is.
 *
 * @param tenantId the tenant
 * @param projectId the project; ask only where there is one
 */
export function ticketProjectQuery(tenantId: number, projectId: number | null) {
  return {
    queryKey: ticketProjectKey(tenantId, projectId),
    queryFn: () => api.get<TicketProjectChoice>(ticketProjectUrl(tenantId, projectId ?? 0)),
  }
}
