import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useLocation, useSearchParams } from 'react-router'
import { Button } from '../../components/Button'
import { Panel } from '../../components/Panel'
import { useDebouncedValue } from '../../components/useDebouncedValue'
import { useAuth } from '../../auth/useAuth'
import { originState } from '../../lib/origin'
import { PROJECT_REGISTER_PARAM, projectRegisterPath } from '../../lib/project'
import {
  NO_TICKET_FILTER,
  TICKET_RIGHTS,
  isTicketFilterNarrowed,
  namedTicketView,
  rememberTicketView,
  takesNewTickets,
  ticketProjectLabel,
  ticketViewOf,
  withTicketView,
  type TicketFilter,
  type TicketView,
} from '../../lib/ticket'
import type { Project } from '../../lib/types'
import { TicketBoard } from '../ticket/TicketBoard'
import { TicketEmptyState } from '../ticket/TicketEmptyState'
import { TicketFilters } from '../ticket/TicketFilters'
import { TicketTable } from '../ticket/TicketTable'
import { TicketViewSwitch } from '../ticket/TicketViewSwitch'
import { useNewTicket } from '../ticket/useNewTicket'

/**
 * The register «Tickets» of a project: the same board and the same list as «Alle Tickets», with
 * this project given.
 *
 * <p>Shown with the module switched on and `TICKET_READ`, which the mask decides; it hangs on
 * neither `PROJECT_WRITE` nor the register «Zeiten». «Neues Ticket» stands while the project takes
 * new work: not on a completed one and not on an archived one, whose tickets can only be read
 * (backend ADR-0214).
 *
 * <p>The filter is kept here and not in the address, which belongs to the project. The view stands
 * there once somebody chose it, beside the register it means.
 */
export function ProjectTickets({ tenantId, project }: { tenantId: number; project: Project }) {
  const { can } = useAuth()
  const [filter, setFilter] = useState<TicketFilter>(NO_TICKET_FILTER)
  const search = useDebouncedValue(filter.search.trim())
  const asked = { ...filter, search, projectId: project.id }
  const narrowed = isTicketFilterNarrowed({ ...filter, search })
  const label = ticketProjectLabel(project)

  const { state: arrival } = useLocation()
  const [params, setParams] = useSearchParams()
  const view = ticketViewOf(params)
  const named = namedTicketView(params)
  /** Shows a view, on a status where one is asked for. The way back to the list stays. */
  const show = (next: TicketView, status: TicketFilter['status'], replace: boolean) => {
    const updated = withTicketView(params, next)
    updated.set(PROJECT_REGISTER_PARAM, 'tickets')
    setFilter((current) => ({ ...current, status }))
    setParams(updated, { replace, state: arrival })
  }

  const register = projectRegisterPath(project.id, 'tickets')
  const viewed = named === null ? '' : `&${withTicketView(new URLSearchParams(), named)}`
  const origin = originState(`${register}${viewed}`, label)
  const newTicket = useNewTicket(tenantId, origin, { projectId: project.id, label })
  const mayAdd = can(TICKET_RIGHTS.write) && takesNewTickets(project.status)

  return (
    <>
      <Panel
        title="Tickets"
        description="Was auf diesem Projekt zu tun ist. Dringendes steht zuerst."
        padded={false}
        action={
          <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
            {mayAdd && newTicket.note}
            <TicketViewSwitch
              view={view}
              onChange={(next) => {
                rememberTicketView(next)
                show(next, '', true)
              }}
            />
            {mayAdd && (
              <Button variant="secondary" className="whitespace-nowrap" onClick={newTicket.open}>
                <Plus size={15} aria-hidden />
                Neues Ticket
              </Button>
            )}
          </span>
        }
      >
        <TicketFilters
          tenantId={tenantId}
          filter={filter}
          view={view}
          showsProject={false}
          projectId={project.id}
          onChange={setFilter}
          onSearch={(value) => setFilter((current) => ({ ...current, search: value }))}
        />
        {view === 'board' ? (
          <TicketBoard
            tenantId={tenantId}
            filter={asked}
            showsProject={false}
            origin={origin}
            onCreated={mayAdd ? newTicket.noteCreated : undefined}
            onShowInList={(status) => show('liste', status, false)}
          />
        ) : (
          <TicketTable
            tenantId={tenantId}
            filter={asked}
            showsProject={false}
            origin={origin}
            empty={
              <TicketEmptyState narrowed={narrowed} onNew={mayAdd ? newTicket.open : undefined} />
            }
          />
        )}
      </Panel>
      {mayAdd && newTicket.dialog}
    </>
  )
}
