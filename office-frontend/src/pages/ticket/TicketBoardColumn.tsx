import { useId, type ReactNode } from 'react'
import { formatCount } from '../../lib/format'
import { TICKET_STATUS_LABELS } from '../../lib/ticket'
import { cutOffText } from '../../lib/ticketBoard'
import type { TicketColumn, TicketRow } from '../../lib/types'

/**
 * One column of the board: its status, how many tickets stand on it, and their cards.
 *
 * <p>A column that is cut off says so and leads to the list. «Erledigt» always does, because it
 * only holds the last 14 days.
 *
 * @param target whether a card would land here if it were let go now
 * @param onScreen whether it is the one that shows where the window has room for one only
 * @param action the button in its head, if any
 * @param children what stands above the cards, such as the line for a new ticket
 * @param renderCard draws one ticket as an item of the list
 * @param onShowInList opens the list on the status of this column
 */
export function TicketBoardColumn({
  column,
  target,
  onScreen,
  action,
  children,
  renderCard,
  onShowInList,
}: {
  column: TicketColumn
  target: boolean
  onScreen: boolean
  action?: ReactNode
  children?: ReactNode
  renderCard: (ticket: TicketRow) => ReactNode
  onShowInList: () => void
}) {
  const heading = useId()
  const { status, total, tickets } = column
  const isDone = status === 'DONE'
  const cutOff = cutOffText(column)
  return (
    <section
      data-column={status}
      aria-labelledby={heading}
      className={`min-h-60 min-w-60 flex-1 basis-0 border-line-subtle px-2.5 pb-4 transition-colors lg:border-l lg:first:border-l-0 ${
        target ? 'bg-accent/10' : ''
      } ${onScreen ? '' : 'max-lg:hidden'}`}
    >
      <header className="flex h-12 items-center gap-2 pl-1.5">
        <h2 id={heading} className="text-control font-semibold tracking-tight">
          {TICKET_STATUS_LABELS[status]}
        </h2>
        <span className="text-small tabular-nums text-text-secondary">
          {formatCount(total)}
          <span className="sr-only"> {total === 1 ? 'Ticket' : 'Tickets'}</span>
        </span>
        {isDone && (
          <span className="min-w-0 truncate text-small text-text-secondary">letzte 14 Tage</span>
        )}
        {action !== undefined && <span className="ml-auto">{action}</span>}
      </header>
      {children}
      {tickets.length === 0 ? (
        <p className="px-1.5 text-small text-text-secondary">Keine Tickets</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2">{tickets.map(renderCard)}</ul>
      )}
      {(isDone || cutOff !== null) && (
        <p className="mt-3 px-1.5 text-small text-text-secondary">
          {cutOff !== null && <>{cutOff}. </>}
          <button
            type="button"
            onClick={onShowInList}
            className="text-accent-text underline-offset-2 hover:underline"
          >
            {isDone ? 'Ältere in der Liste' : 'Alle in der Liste'}
          </button>
        </p>
      )}
    </section>
  )
}
