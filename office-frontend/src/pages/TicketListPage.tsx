import { Plus } from 'lucide-react'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { Panel } from '../components/Panel'
import { useDebouncedValue } from '../components/useDebouncedValue'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { originState } from '../lib/origin'
import { TICKET_MODULE, TICKET_RIGHTS, isTicketFilterNarrowed, ticketListPath } from '../lib/ticket'
import { TicketEmptyState } from './ticket/TicketEmptyState'
import { TicketFilters } from './ticket/TicketFilters'
import { TicketTable } from './ticket/TicketTable'
import { useNewTicket } from './ticket/useNewTicket'
import { useTicketAddress } from './ticket/useTicketAddress'

/**
 * «Alle Tickets»: the tickets of every project, the most urgent first.
 *
 * <p>With `TICKET_READ` everybody sees all of them. «Neues Ticket», the boxes of the rows and
 * «Zuweisen an …» stand only with `TICKET_WRITE`. The filter lives in the address, so a view goes
 * on as a link, and a ticket opened from here leads back to it.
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
  const mayWrite = can(TICKET_RIGHTS.write)
  const { filter, setFilter, setSearch } = useTicketAddress()
  // Everything but the search goes out at once; the search waits until the typing stops.
  const asked = { ...filter, search: useDebouncedValue(filter.search.trim()) }
  const origin = originState(ticketListPath(filter), 'Alle Tickets')
  const newTicket = useNewTicket(tenantId, origin)

  return (
    <>
      <PageHeader title="Alle Tickets" subtitle="Was zu tun ist, über alle Projekte. Dringendes steht zuerst.">
        {mayWrite && (
          <>
            {newTicket.note}
            <Button onClick={newTicket.open}>
              <Plus size={15} aria-hidden />
              Neues Ticket
            </Button>
          </>
        )}
      </PageHeader>

      <div className="px-8 pb-12">
        <Panel padded={false}>
          <TicketFilters
            tenantId={tenantId}
            filter={filter}
            showsProject
            onChange={setFilter}
            onSearch={setSearch}
          />
          <TicketTable
            tenantId={tenantId}
            filter={asked}
            showsProject
            origin={origin}
            empty={
              <TicketEmptyState
                narrowed={isTicketFilterNarrowed(asked)}
                onNew={mayWrite ? newTicket.open : undefined}
              />
            }
          />
        </Panel>
      </div>
      {mayWrite && newTicket.dialog}
    </>
  )
}
