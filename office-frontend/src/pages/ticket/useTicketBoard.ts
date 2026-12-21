import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import {
  ticketBoardQuery,
  ticketBoardUrl,
  ticketBoardsKey,
  type TicketFilter,
} from '../../lib/ticket'
import { moveTicket } from '../../lib/ticketBoard'
import type { TicketBoard } from '../../lib/types'
import { useTicketMoves } from './useTicketMoves'

/**
 * The board of a filter, and the way to move a ticket on it: a moved card lies in its new column
 * at once, see {@link useTicketMoves}.
 *
 * @param filter the filter, the search settled; its status is not looked at
 * @returns the board as on screen, how reading it went, and what to do with it
 */
export function useTicketBoard(tenantId: number, filter: TicketFilter) {
  const { moves, notice, say, move } = useTicketMoves(tenantId)

  const query = ticketBoardQuery(filter)
  const stored = useQuery({
    queryKey: [...ticketBoardsKey(tenantId), query],
    queryFn: () => api.get<TicketBoard>(ticketBoardUrl(tenantId, query)),
    placeholderData: keepPreviousData,
    // Somebody else moves tickets too. Nothing pushes that here, so coming back looks again.
    refetchOnWindowFocus: 'always',
  })

  let board = stored.data
  if (board !== undefined) {
    for (const [ticketId, to] of moves) board = moveTicket(board, ticketId, to)
  }

  return { board, error: stored.error, notice, say, move }
}
