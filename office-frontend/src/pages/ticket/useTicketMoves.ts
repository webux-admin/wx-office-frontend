import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../../lib/api'
import { myTicketPagesKey, withChangedTicket } from '../../lib/myTickets'
import { ticketBoardsKey, ticketStatusUrl, ticketUrl, ticketsKey } from '../../lib/ticket'
import { ticketMovedText, ticketOvertakenText, withTicket } from '../../lib/ticketBoard'
import type {
  MyTicket,
  Page,
  Ticket,
  TicketBoard,
  TicketRow,
  TicketStatus,
  TicketStatusRequest,
} from '../../lib/types'

/** What the last step came to: done, or refused with the reason. */
export type MoveNotice = {
  refused: boolean
  text: string
  /** The stopwatch the text says is running; it holds only as long as that one does. */
  timerId?: number
}

/** A step to another status. */
type Move = { ticket: TicketRow; to: TicketStatus }

/**
 * Moving a ticket to another status where many of them stand: on the board and in «Meine Tickets».
 *
 * <p>A step shows at once and is confirmed afterwards (frontend ADR-0126). Until the backend has
 * answered, the screen lays `moves` over what it has read, so an answer that arrives in between
 * cannot put the ticket back for a moment. When the backend refuses, the step is taken off, the
 * ticket is back by itself, and everything is read again.
 *
 * <p>Several steps go out one after the other: whoever sends a ticket on before the first step was
 * answered says where it stands after that step.
 *
 * @returns the steps still under way by ticket, what the last one came to, and how to take one
 */
export function useTicketMoves(tenantId: number) {
  const queryClient = useQueryClient()
  const [moves, setMoves] = useState<ReadonlyMap<number, TicketStatus>>(new Map())
  const [notice, setNotice] = useState<MoveNotice | null>(null)

  /** Says why a ticket went back. Asked for apart from the step, which must not wait for it. */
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
    scope: { id: `ticket-moves-${tenantId}` },
    mutationFn: ({ ticket, to }) => {
      const body: TicketStatusRequest = { from: ticket.status, to }
      return api.post<Ticket>(ticketStatusUrl(tenantId, ticket.id), body)
    },
    onSuccess: (answer, { ticket, to }) => {
      queryClient.setQueriesData<TicketBoard>({ queryKey: ticketBoardsKey(tenantId) }, (board) =>
        board === undefined ? undefined : withTicket(board, answer),
      )
      queryClient.setQueriesData<Page<MyTicket>>({ queryKey: myTicketPagesKey(tenantId) }, (page) =>
        page === undefined ? undefined : withChangedTicket(page, answer),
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

  return {
    moves,
    notice,
    /** Says what another step on the screen came to: done, unless `refused` says otherwise. */
    say: (text: string, refused = false, timerId?: number) =>
      setNotice({ refused, text, timerId }),
    /** Moves a ticket from where the screen shows it to another status. */
    move: (ticket: TicketRow, to: TicketStatus) => {
      setNotice(null)
      setMoves((current) => new Map(current).set(ticket.id, to))
      moving.mutate({ ticket, to })
    },
  }
}
