import { useState } from 'react'
import { useLocation, useNavigationType, useSearchParams } from 'react-router'
import {
  namedTicketView,
  rememberTicketView,
  ticketFilterOf,
  ticketListPath,
  ticketSearchOf,
  ticketViewOf,
  type TicketFilter,
  type TicketView,
} from '../../lib/ticket'
import type { TicketStatus } from '../../lib/types'

/** The router state a keystroke in the search writes the address with. */
const TYPED = { ticketSearchTyped: true }

function isTyped(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'ticketSearchTyped' in state
}

/**
 * The filter of «Alle Tickets» and its view, held in the address so a link passes them on, a reload
 * keeps them and a ticket leads back to them (frontend ADR-0125, ADR-0126).
 *
 * <p>Every change replaces the address rather than pushing one: the back button belongs to the
 * screen somebody came from. The search field keeps its own value and follows the address only
 * when that moved under it — the menu, the back button, a reset. The router writes the address in
 * a transition, and a field fed back from there loses a letter typed meanwhile; the same way as
 * the evaluation of the times (frontend ADR-0086).
 *
 * <p>The board has no filter for the status: its columns are the status. Going there drops it, so
 * nothing narrows the tickets that is not on screen.
 *
 * @returns the filter and the view as on screen, the ways to change them, and the address that
 *   leads back here
 */
export function useTicketAddress(): {
  filter: TicketFilter
  setFilter: (next: TicketFilter) => void
  setSearch: (value: string) => void
  view: TicketView
  setView: (next: TicketView) => void
  /** Opens the list on one status, as a step the back button undoes. */
  showInList: (status: TicketStatus) => void
  path: string
} {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigationType = useNavigationType()
  const fromAddress = ticketFilterOf(params)

  const [field, setField] = useState({ value: fromAddress.search, key: location.key })
  if (field.key !== location.key) {
    const echo = navigationType !== 'POP' && isTyped(location.state)
    setField({ value: echo ? field.value : fromAddress.search, key: location.key })
  }

  const view = ticketViewOf(params)
  const named = namedTicketView(params)
  const filter: TicketFilter = {
    ...fromAddress,
    status: view === 'board' ? '' : fromAddress.status,
    search: field.value,
  }

  /** The address of a filter in this view. It names the view only where it would open another. */
  const searchOf = (next: TicketFilter) => {
    const plain = ticketSearchOf(next)
    const opens = named === null && ticketViewOf(new URLSearchParams(plain)) === view
    return opens ? plain : ticketSearchOf(next, view)
  }

  return {
    filter,
    setFilter: (next) => setParams(searchOf(next), { replace: true }),
    setSearch: (value) => {
      setField({ value, key: location.key })
      setParams(searchOf({ ...filter, search: value }), { replace: true, state: TYPED })
    },
    view,
    setView: (next) => {
      rememberTicketView(next)
      const status = next === 'board' ? '' : filter.status
      setParams(ticketSearchOf({ ...filter, status }, next), { replace: true })
    },
    showInList: (status) => setParams(ticketSearchOf({ ...filter, status }, 'liste')),
    path: ticketListPath(filter, named),
  }
}
