import { Plus } from 'lucide-react'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/Notice'

/**
 * What stands in place of a list without tickets: that the filter finds none, or that there is
 * nothing to do.
 *
 * @param narrowed whether a filter holds
 * @param onNew opens «Neues Ticket»; left out for whoever may not write one, or where none can be
 */
export function TicketEmptyState({ narrowed, onNew }: { narrowed: boolean; onNew?: () => void }) {
  return (
    <EmptyState
      title={narrowed ? 'Nichts gefunden' : 'Nichts zu tun'}
      description={
        narrowed
          ? 'Mit diesem Filter gibt es kein Ticket.'
          : 'Es gibt kein Ticket, das nicht abgeschlossen ist. Erledigte und verworfene zeigt der Filter «Status».'
      }
    >
      {onNew !== undefined && (
        <Button variant="secondary" onClick={onNew}>
          <Plus size={15} aria-hidden />
          Neues Ticket
        </Button>
      )}
    </EmptyState>
  )
}
