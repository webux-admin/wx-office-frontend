import { useState } from 'react'
import { useAuth } from '../../auth/useAuth'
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
  ticketPhaseFilterChoices,
  ticketPhaseFilterOf,
  ticketPhaseFilterValue,
  ticketStatusFilterOf,
  ticketStatusFilterValue,
  type TicketFilter,
  type TicketView,
} from '../../lib/ticket'
import { TicketCustomerField } from './TicketCustomerField'
import { TicketProjectField } from './TicketProjectField'
import { useTicketAssignees } from './useTicketAssignees'
import { useTicketPhases } from './useTicketPhases'

/** The columns of the list filters, by how many fields stand in the row; spelled out for Tailwind. */
const LIST_COLUMNS: Record<number, string> = {
  5: 'xl:grid-cols-5',
  6: 'xl:grid-cols-6',
  // Two rows of four: more in one row leave no room for a name.
  7: 'xl:grid-cols-4',
  8: 'xl:grid-cols-4',
}

/**
 * What the tickets are narrowed by, above the list and above the board. Every field holds at once;
 * nothing waits for a button.
 *
 * <p>Without a filter the list shows what is not closed. «Alle Tickets» keeps the filter in the
 * address, the register of a project keeps it for itself and has neither «Kunde» nor «Projekt».
 *
 * <p>«Phase» stands where a project is chosen or given and has phases, in the list and on the
 * board, with «Ohne Phase» as well: a phase belongs to one project. Another project starts without
 * it (backend ADR-0217).
 *
 * <p>«Kunde» finds the tickets on the projects of that customer and those without one (backend
 * ADR-0222), and «Projekt» then offers their projects only. Another customer gives the project up.
 *
 * <p>The board has the four quick filters only: search, person, «Nur meine» and priority. Its
 * columns are the status, so that field is gone. The others show where they narrow already, and
 * then stay until the view changes: nothing narrows a board without being seen, and no field goes
 * away under the hand that empties it.
 *
 * @param filter the filter as on screen, the search as typed
 * @param view what the filter stands above
 * @param showsProject whether customer and project are filters; off where the project is given
 * @param projectId the project that is given, whose phases the filter offers; absent where the
 *   filter chooses it
 * @param onChange takes the whole filter after a change
 * @param onSearch takes what was typed into the search, keystroke by keystroke
 */
export function TicketFilters({
  tenantId,
  filter,
  view,
  showsProject,
  projectId: givenProjectId,
  onChange,
  onSearch,
}: {
  tenantId: number
  filter: TicketFilter
  view: TicketView
  showsProject: boolean
  projectId?: number
  onChange: (next: TicketFilter) => void
  onSearch: (value: string) => void
}) {
  const { user } = useAuth()
  const onBoard = view === 'board'
  const [kept, setKept] = useState({ view, customer: false, project: false, type: false, overdue: false })
  const shows = {
    view,
    customer: filter.partnerId !== null || (kept.view === view && kept.customer),
    project: filter.projectId !== null || (kept.view === view && kept.project),
    type: filter.type !== '' || (kept.view === view && kept.type),
    overdue: filter.overdue || (kept.view === view && kept.overdue),
  }
  if (
    shows.view !== kept.view ||
    shows.customer !== kept.customer ||
    shows.project !== kept.project ||
    shows.type !== kept.type ||
    shows.overdue !== kept.overdue
  ) {
    setKept(shows)
  }

  const { phases } = useTicketPhases(tenantId, filter.projectId ?? givenProjectId ?? null)
  // Stays while it narrows, so it never goes away under the hand that empties it.
  const showsPhase = phases.length > 0 || filter.phase !== null

  const people = useTicketAssignees(tenantId)
  const assignee = ticketAssigneeFilterValue(filter.assignee)
  const offered = ticketAssigneeFilterChoices(people)
  // An address can name somebody the list does not hold; the field must not look like «Alle».
  const choices: Choice[] =
    people.length === 0 || offered.some((choice) => choice.value === assignee)
      ? offered
      : [...offered, { value: assignee, label: `Benutzer ${assignee}`, quiet: true }]

  const search = (
    <QuickSearchField
      value={filter.search}
      onChange={onSearch}
      placeholder="Nummer oder Titel"
      maxLength={TICKET_SEARCH_MAX_LENGTH}
      className=""
    />
  )
  const person = (
    <ChoiceField
      label="Zugewiesen"
      choices={choices}
      value={assignee}
      onChoose={(value) => onChange({ ...filter, assignee: ticketAssigneeFilterOf(value) })}
      placeholder="Alle"
    />
  )
  const customer = (
    <TicketCustomerField
      tenantId={tenantId}
      partnerId={filter.partnerId}
      onChange={(partnerId) =>
        onChange(
          partnerId === null
            ? { ...filter, partnerId }
            : { ...filter, partnerId, projectId: null, phase: null },
        )
      }
      placeholder="Alle"
    />
  )
  const project = (
    <TicketProjectField
      tenantId={tenantId}
      projectId={filter.projectId}
      partnerId={filter.partnerId}
      takingNew={false}
      // A phase belongs to the project it was chosen with.
      onChange={(projectId) => onChange({ ...filter, projectId, phase: null })}
      placeholder="Alle"
    />
  )
  const phaseValue = ticketPhaseFilterValue(filter.phase)
  const phaseChoices = ticketPhaseFilterChoices(phases)
  const phase = (
    <ChoiceField
      label="Phase"
      choices={
        phases.length === 0 || phaseChoices.some((choice) => choice.value === phaseValue)
          ? phaseChoices
          : [...phaseChoices, { value: phaseValue, label: `Phase ${phaseValue}`, quiet: true }]
      }
      value={phaseValue}
      onChoose={(value) => onChange({ ...filter, phase: ticketPhaseFilterOf(value) })}
      placeholder="Alle"
    />
  )
  const priority = (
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
  )
  const type = (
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
  )
  const overdue = (
    <CheckboxField
      label="Nur überfällige"
      checked={filter.overdue}
      onChange={(event) => onChange({ ...filter, overdue: event.target.checked })}
    />
  )
  const reset = isTicketFilterNarrowed(filter) && (
    <Button variant="ghost" onClick={() => onChange(NO_TICKET_FILTER)}>
      Filter zurücksetzen
    </Button>
  )

  if (onBoard) {
    return (
      <div
        role="search"
        aria-label="Tickets filtern"
        className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-line-subtle px-5 py-4"
      >
        {[
          search,
          person,
          showsProject && shows.customer && customer,
          showsProject && shows.project && project,
          showsPhase && phase,
          priority,
          shows.type && type,
        ].map(
          (field, index) =>
            field !== false && (
              // The place in the row is what a field is known by; it never holds another one.
              <div key={index} className="min-w-0 basis-full sm:flex-1 sm:basis-36 sm:first:basis-52">
                {field}
              </div>
            ),
        )}
        <div className="flex min-h-control flex-wrap items-center gap-x-4 gap-y-2">
          <CheckboxField
            label="Nur meine"
            checked={user !== null && filter.assignee === user.userId}
            onChange={(event) =>
              onChange({
                ...filter,
                assignee: event.target.checked ? (user?.userId ?? null) : null,
              })
            }
          />
          {shows.overdue && overdue}
          {reset}
        </div>
      </div>
    )
  }

  return (
    <div
      role="search"
      aria-label="Tickets filtern"
      className="grid gap-x-4 gap-y-3 border-b border-line-subtle px-5 py-4"
    >
      <div
        className={`grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 ${
          LIST_COLUMNS[5 + 2 * Number(showsProject) + Number(showsPhase)]
        }`}
      >
        {search}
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
        {person}
        {showsProject && customer}
        {showsProject && project}
        {showsPhase && phase}
        {priority}
        {type}
      </div>
      <div className="flex min-h-button flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {overdue}
        {reset}
      </div>
    </div>
  )
}
