import { ChoiceField } from '../../components/ChoiceField'
import { ticketPhaseChoices, type TicketForm } from '../../lib/ticket'
import type { TicketPhaseChoice } from '../../lib/types'

/**
 * The phase of a ticket, among those of its project.
 *
 * <p>Not there at all on a project without phases, so such a ticket asks nothing and shows nothing.
 * A completed phase is no choice, except the one the ticket stands in.
 *
 * @param phases the phases of the project in the form, in their order
 * @param keptPhaseId the phase the stored ticket stands in, `null` for none and for a new ticket
 */
export function TicketPhaseField({
  phases,
  keptPhaseId,
  form,
  onChange,
  error,
  disabled,
}: {
  phases: readonly TicketPhaseChoice[]
  keptPhaseId: number | null
  form: TicketForm
  onChange: (phaseId: number | null) => void
  error?: string
  disabled?: boolean
}) {
  if (phases.length === 0) return null
  return (
    <ChoiceField
      label="Phase"
      choices={ticketPhaseChoices(phases, keptPhaseId)}
      value={form.phaseId === null ? '' : String(form.phaseId)}
      onChoose={(value) => onChange(value === '' ? null : Number(value))}
      placeholder="Ohne Phase"
      error={error}
      disabled={disabled}
    />
  )
}
