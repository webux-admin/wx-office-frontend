import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../../lib/api'
import {
  ticketBoardQuery,
  ticketBoardUrl,
  ticketBoardsKey,
  ticketStatusUrl,
  ticketUrl,
  ticketsKey,
  type TicketFilter,
} from '../../lib/ticket'
import {
  moveTicket,
  ticketMovedText,
  ticketOvertakenText,
  withTicket,
} from '../../lib/ticketBoard'
import type { Ticket, TicketBoard, TicketRow, TicketStatus, TicketStatusRequest } from '../../lib/types'

/** What the last step on the board came to: done, or refused with the reason. */
export type BoardNotice = { refused: boolean; text: string }

/** A step to another column. */
type Move = { ticket: TicketRow; to: TicketStatus }

/**
 * The board of a filter, and the way to move a ticket on it.
 *
 * <p>A moved ticket lies in its new column at once and is confirmed afterwards (frontend
 * ADR-0126). Until the backend has answered, the move is laid over whatever the board was read as,
 * so an answer that arrives in between cannot put the card back for a moment. When the backend
 * refuses, the move is taken off, the card is back by itself, and the board is read again.
 *
 * <p>Several moves go out one after the other: whoever sends a ticket on before the first step was
 * answered says where it stands after that step.
 *
 * @param filter the filter, the search settled; its status is not looked at
 * @returns the board as on screen, how reading it went, and what to do with it
 */
export function useTicketBoard(tenantId: number, filter: TicketFilter) {
  const queryClient = useQueryClient()
  const [moves, setMoves] = useState<ReadonlyMap<number, TicketStatus>>(new Map())
  const [notice, setNotice] = useState<BoardNotice | null>(null)

  const query = ticketBoardQuery(filter)
  const stored = useQuery({
    queryKey: [...ticketBoardsKey(tenantId), query],
    queryFn: () => api.get<TicketBoard>(ticketBoardUrl(tenantId, query)),
    placeholderData: keepPreviousData,
    // Somebody else moves tickets too. Nothing pushes that here, so coming back looks again.
    refetchOnWindowFocus: 'always',
  })

  /** Says why a card went back. Asked for apart from the move, which must not wait for it. */
  const explain = async (error: Error, { ticket }: Move) => {
    let text = error.message
    if (error instanceof ApiError && error.status === 404) {
      text = `${ticket.ticketNumber} gibt es nicht mehr.`
    } else if (error instanceof ApiError && error.status === 409) {
      const now = await api.get<Ticket>(ticketUrl(tenantId, ticket.id)).catch(() => null)
      // Refused for another reason, such as an archived project, it still stands where it did.
      if (now !== null && now.status !== ticket.status) text = ticketOvertakenText(now)
    }
    setNotice({ refused: true, text })
  }

  const moving = useMutation<Ticket, Error, Move>({
    scope: { id: `ticket-board-${tenantId}` },
    mutationFn: ({ ticket, to }) => {
      const body: TicketStatusRequest = { from: ticket.status, to }
      return api.post<Ticket>(ticketStatusUrl(tenantId, ticket.id), body)
    },
    onSuccess: (answer, { ticket, to }) => {
      queryClient.setQueriesData<TicketBoard>({ queryKey: ticketBoardsKey(tenantId) }, (board) =>
        board === undefined ? undefined : withTicket(board, answer),
      )
      setNotice({ refused: false, text: ticketMovedText(ticket, to) })
    },
    onError: (error, move) => void explain(error, move),
    onSettled: (_answer, _error, { ticket, to }) => {
      setMoves((current) => {
        // Sent on meanwhile, the later step still waits for its answer.
        if (current.get(ticket.id) !== to) return current
        const rest = new Map(current)
        rest.delete(ticket.id)
        return rest
      })
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
    },
  })

  let board = stored.data
  if (board !== undefined) {
    for (const [ticketId, to] of moves) board = moveTicket(board, ticketId, to)
  }

  return {
    board,
    error: stored.error,
    notice,
    /** Says what another step on the board came to. */
    say: (text: string) => setNotice({ refused: false, text }),
    /** Moves a ticket from where its card lies to another column. */
    move: (ticket: TicketRow, to: TicketStatus) => {
      setNotice(null)
      setMoves((current) => new Map(current).set(ticket.id, to))
      moving.mutate({ ticket, to })
    },
  }
}
