import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '../../components/Button'
import { Panel } from '../../components/Panel'
import { useDebouncedValue } from '../../components/useDebouncedValue'
import { useAuth } from '../../auth/useAuth'
import { originState } from '../../lib/origin'
import { projectRegisterPath } from '../../lib/project'
import {
  NO_TICKET_FILTER,
  TICKET_RIGHTS,
  isTicketFilterNarrowed,
  takesNewTickets,
  ticketProjectLabel,
  type TicketFilter,
} from '../../lib/ticket'
import type { Project } from '../../lib/types'
import { TicketEmptyState } from '../ticket/TicketEmptyState'
import { TicketFilters } from '../ticket/TicketFilters'
import { TicketTable } from '../ticket/TicketTable'
import { useNewTicket } from '../ticket/useNewTicket'

/**
 * The register «Tickets» of a project: the same list as «Alle Tickets», with this project given.
 *
 * <p>Shown with the module switched on and `TICKET_READ`, which the mask decides; it hangs on
 * neither `PROJECT_WRITE` nor the register «Zeiten». «Neues Ticket» stands while the project takes
 * new work: not on a completed one and not on an archived one, whose tickets can only be read
 * (backend ADR-0214).
 *
 * <p>The filter is kept here and not in the address, which belongs to the project.
 */
export function ProjectTickets({ tenantId, project }: { tenantId: number; project: Project }) {
  const { can } = useAuth()
  const [filter, setFilter] = useState<TicketFilter>(NO_TICKET_FILTER)
  const search = useDebouncedValue(filter.search.trim())
  const narrowed = isTicketFilterNarrowed({ ...filter, search })
  const label = ticketProjectLabel(project)
  const origin = originState(projectRegisterPath(project.id, 'tickets'), label)
  const newTicket = useNewTicket(tenantId, origin, { projectId: project.id, label })
  const mayAdd = can(TICKET_RIGHTS.write) && takesNewTickets(project.status)

  return (
    <>
      <Panel
        title="Tickets"
        description="Was auf diesem Projekt zu tun ist. Dringendes steht zuerst."
        padded={false}
        action={
          mayAdd ? (
            <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
              {newTicket.note}
              <Button variant="secondary" onClick={newTicket.open}>
                <Plus size={15} aria-hidden />
                Neues Ticket
              </Button>
            </span>
          ) : undefined
        }
      >
        <TicketFilters
          tenantId={tenantId}
          filter={filter}
          showsProject={false}
          onChange={setFilter}
          onSearch={(value) => setFilter((current) => ({ ...current, search: value }))}
        />
        <TicketTable
          tenantId={tenantId}
          filter={{ ...filter, search, projectId: project.id }}
          showsProject={false}
          origin={origin}
          empty={
            <TicketEmptyState narrowed={narrowed} onNew={mayAdd ? newTicket.open : undefined} />
          }
        />
      </Panel>
      {mayAdd && newTicket.dialog}
    </>
  )
}
