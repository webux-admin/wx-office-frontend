import { Plus } from 'lucide-react'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { Panel } from '../components/Panel'
import { useDebouncedValue } from '../components/useDebouncedValue'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { useRunsModule } from '../lib/modules'
import { originState } from '../lib/origin'
import { PROJECT_MODULE } from '../lib/project'
import { TICKET_MODULE, TICKET_RIGHTS, isTicketFilterNarrowed } from '../lib/ticket'
import { TicketBoard } from './ticket/TicketBoard'
import { TicketEmptyState } from './ticket/TicketEmptyState'
import { TicketFilters } from './ticket/TicketFilters'
import { TicketTable } from './ticket/TicketTable'
import { TicketViewSwitch } from './ticket/TicketViewSwitch'
import { useNewTicket } from './ticket/useNewTicket'
import { useTicketAddress } from './ticket/useTicketAddress'

/**
 * «Alle Tickets»: the tickets of every project, the most urgent first, on a board or in a list.
 *
 * <p>With `TICKET_READ` everybody sees all of them. «Neues Ticket», the boxes of the rows,
 * «Zuweisen an …» and moving a card stand only with `TICKET_WRITE`, and a new ticket needs the
 * project module as well. The filter and the view live in the address, so what is on screen goes on
 * as a link, and a ticket opened from here leads back to it.
 */
export function TicketListPage() {
  return (
    <RequireTenant permission={TICKET_RIGHTS.read} module={TICKET_MODULE}>
      {/* Keyed: what is ticked and typed belongs to the tenant it was done in. */}
      {(tenantId) => <TicketList key={tenantId} tenantId={tenantId} />}
    </RequireTenant>
  )
}

function TicketList({ tenantId }: { tenantId: number }) {
  const { can } = useAuth()
  // Without the project module nothing takes a new ticket; those that are there still move.
  const mayCreate = useRunsModule()(PROJECT_MODULE) && can(TICKET_RIGHTS.write)
  const { filter, setFilter, setSearch, view, setView, showInList, path } = useTicketAddress()
  // Everything but the search goes out at once; the search waits until the typing stops.
  const asked = { ...filter, search: useDebouncedValue(filter.search.trim()) }
  const origin = originState(path, 'Alle Tickets')
  const newTicket = useNewTicket(tenantId, origin)

  return (
    <>
      <PageHeader title="Alle Tickets" subtitle="Was zu tun ist, über alle Projekte. Dringendes steht zuerst.">
        {mayCreate && newTicket.note}
        <TicketViewSwitch view={view} onChange={setView} />
        {mayCreate && (
          <Button onClick={newTicket.open}>
            <Plus size={15} aria-hidden />
            Neues Ticket
          </Button>
        )}
      </PageHeader>

      <div className="px-8 pb-12">
        <Panel padded={false}>
          <TicketFilters
            tenantId={tenantId}
            filter={filter}
            view={view}
            showsProject
            onChange={setFilter}
            onSearch={setSearch}
          />
          {view === 'board' ? (
            <TicketBoard
              tenantId={tenantId}
              filter={asked}
              showsProject
              origin={origin}
              onCreated={mayCreate ? newTicket.noteCreated : undefined}
              onShowInList={showInList}
            />
          ) : (
            <TicketTable
              tenantId={tenantId}
              filter={asked}
              showsProject
              origin={origin}
              empty={
                <TicketEmptyState
                  narrowed={isTicketFilterNarrowed(asked)}
                  onNew={mayCreate ? newTicket.open : undefined}
                />
              }
            />
          )}
        </Panel>
      </div>
      {mayCreate && newTicket.dialog}
    </>
  )
}
