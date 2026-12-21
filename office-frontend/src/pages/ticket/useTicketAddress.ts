import { useState } from 'react'
import { useLocation, useNavigationType, useSearchParams } from 'react-router'
import { ticketFilterOf, ticketSearchOf, type TicketFilter } from '../../lib/ticket'

/** The router state a keystroke in the search writes the address with. */
const TYPED = { ticketSearchTyped: true }

function isTyped(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'ticketSearchTyped' in state
}

/**
 * The filter of «Alle Tickets», held in the address so a link passes it on, a reload keeps it and
 * a ticket leads back to it (frontend ADR-0125).
 *
 * <p>Every change replaces the address rather than pushing one: the back button belongs to the
 * screen somebody came from. The search field keeps its own value and follows the address only
 * when that moved under it — the menu, the back button, a reset. The router writes the address in
 * a transition, and a field fed back from there loses a letter typed meanwhile; the same way as
 * the evaluation of the times (frontend ADR-0086).
 *
 * @returns the filter as on screen, and the ways to change it
 */
export function useTicketAddress(): {
  filter: TicketFilter
  setFilter: (next: TicketFilter) => void
  setSearch: (value: string) => void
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

  return {
    filter: { ...fromAddress, search: field.value },
    setFilter: (next) => setParams(ticketSearchOf(next), { replace: true }),
    setSearch: (value) => {
      setField({ value, key: location.key })
      setParams(ticketSearchOf({ ...fromAddress, search: value }), { replace: true, state: TYPED })
    },
  }
}
