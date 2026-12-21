import { SegmentedControl } from '../../components/SegmentedControl'
import { TICKET_VIEW_LABELS, type TicketView } from '../../lib/ticket'

const VIEWS = [
  { value: 'board', label: TICKET_VIEW_LABELS.board },
  { value: 'liste', label: TICKET_VIEW_LABELS.liste },
] as const

/** Board or list: two views of the same tickets, with the same filter. */
export function TicketViewSwitch({
  view,
  onChange,
}: {
  view: TicketView
  onChange: (next: TicketView) => void
}) {
  return (
    <SegmentedControl label="Ansicht" labelHidden options={VIEWS} value={view} onChange={onChange} />
  )
}
