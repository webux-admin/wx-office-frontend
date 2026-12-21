import { Button } from '../../components/Button'
import { CheckboxField } from '../../components/CheckboxField'
import { ChoiceField } from '../../components/ChoiceField'
import { QuickSearchField } from '../../components/QuickSearch'
import { SelectField } from '../../components/SelectField'
import type { Choice } from '../../lib/choices'
import {
  NO_TICKET_FILTER,
  TICKET_PRIORITY_LABELS,
  TICKET_SEARCH_MAX_LENGTH,
  TICKET_STATUS_LABELS,
  TICKET_TYPE_LABELS,
  isTicketFilterNarrowed,
  isTicketPriority,
  isTicketType,
  ticketAssigneeFilterChoices,
  ticketAssigneeFilterOf,
  ticketAssigneeFilterValue,
  ticketStatusFilterOf,
  ticketStatusFilterValue,
  type TicketFilter,
} from '../../lib/ticket'
import { TicketProjectField } from './TicketProjectField'
import { useTicketAssignees } from './useTicketAssignees'

/**
 * What a ticket list is narrowed by, above the list. Every field holds at once; nothing waits for
 * a button.
 *
 * <p>Without a filter the list shows what is not closed. «Alle Tickets» keeps the filter in the
 * address, the register of a project keeps it for itself and has no field «Projekt».
 *
 * @param filter the filter as on screen, the search as typed
 * @param showsProject off where the project is given
 * @param onChange takes the whole filter after a change
 * @param onSearch takes what was typed into the search, keystroke by keystroke
 */
export function TicketFilters({
  tenantId,
  filter,
  showsProject,
  onChange,
  onSearch,
}: {
  tenantId: number
  filter: TicketFilter
  showsProject: boolean
  onChange: (next: TicketFilter) => void
  onSearch: (value: string) => void
}) {
  const people = useTicketAssignees(tenantId)
  const assignee = ticketAssigneeFilterValue(filter.assignee)
  const offered = ticketAssigneeFilterChoices(people)
  // An address can name somebody the list does not hold; the field must not look like «Alle».
  const choices: Choice[] =
    people.length === 0 || offered.some((choice) => choice.value === assignee)
      ? offered
      : [...offered, { value: assignee, label: `Benutzer ${assignee}`, quiet: true }]

  return (
    <div
      role="search"
      aria-label="Tickets filtern"
      className="grid gap-x-4 gap-y-3 border-b border-line-subtle px-5 py-4"
    >
      <div
        className={`grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 ${
          showsProject ? 'xl:grid-cols-6' : 'xl:grid-cols-5'
        }`}
      >
        <QuickSearchField
          value={filter.search}
          onChange={onSearch}
          placeholder="Nummer oder Titel"
          maxLength={TICKET_SEARCH_MAX_LENGTH}
          className=""
        />
        <SelectField
          label="Status"
          value={ticketStatusFilterValue(filter.status)}
          onChange={(event) =>
            onChange({ ...filter, status: ticketStatusFilterOf(event.target.value) })
          }
        >
          <option value="">Nicht abgeschlossen</option>
          {Object.entries(TICKET_STATUS_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
          <option value={ticketStatusFilterValue('ALL')}>Alle</option>
        </SelectField>
        <ChoiceField
          label="Zugewiesen"
          choices={choices}
          value={assignee}
          onChoose={(value) => onChange({ ...filter, assignee: ticketAssigneeFilterOf(value) })}
          placeholder="Alle"
        />
        {showsProject && (
          <TicketProjectField
            tenantId={tenantId}
            projectId={filter.projectId}
            takingNew={false}
            onChange={(projectId) => onChange({ ...filter, projectId })}
            placeholder="Alle"
          />
        )}
        <SelectField
          label="Priorität"
          value={filter.priority}
          onChange={(event) => {
            const value = event.target.value
            onChange({ ...filter, priority: isTicketPriority(value) ? value : '' })
          }}
        >
          <option value="">Alle</option>
          {Object.entries(TICKET_PRIORITY_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Art"
          value={filter.type}
          onChange={(event) => {
            const value = event.target.value
            onChange({ ...filter, type: isTicketType(value) ? value : '' })
          }}
        >
          <option value="">Alle</option>
          {Object.entries(TICKET_TYPE_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="flex min-h-button flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <CheckboxField
          label="Nur überfällige"
          checked={filter.overdue}
          onChange={(event) => onChange({ ...filter, overdue: event.target.checked })}
        />
        {isTicketFilterNarrowed(filter) && (
          <Button variant="ghost" onClick={() => onChange(NO_TICKET_FILTER)}>
            Filter zurücksetzen
          </Button>
        )}
      </div>
    </div>
  )
}
