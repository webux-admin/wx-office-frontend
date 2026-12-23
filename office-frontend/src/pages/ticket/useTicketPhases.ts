import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { ticketPhasesKey, ticketPhasesUrl } from '../../lib/ticket'
import type { TicketPhaseChoice } from '../../lib/types'

/**
 * The phases of a project as the tickets know them: from the ticket module, so nobody needs
 * `PROJECT_READ` to put a ticket into one (backend ADR-0217).
 *
 * @param tenantId the tenant
 * @param projectId the project, `null` where none is chosen and nothing is asked
 * @returns `phases` in their order, empty for none, while the answer is on its way and for a
 *   project that cannot be read; and `ready` once the answer for this project is there
 */
export function useTicketPhases(
  tenantId: number,
  projectId: number | null,
): { phases: readonly TicketPhaseChoice[]; ready: boolean } {
  const phases = useQuery({
    queryKey: ticketPhasesKey(tenantId, projectId),
    queryFn: () => api.get<TicketPhaseChoice[]>(ticketPhasesUrl(tenantId, projectId ?? 0)),
    enabled: projectId !== null,
  })
  if (projectId === null) return { phases: [], ready: false }
  return { phases: phases.data ?? [], ready: phases.isSuccess }
}
