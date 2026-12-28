import type { BadgeTone } from '../components/Badge'
import type { Choice } from './choices'
import type { FieldErrors } from './fieldErrors'
import { formatCount } from './format'
import { PAGE_SIZE, listQuery } from './paging'
import { readText, writeText } from './preferences'
import type {
  ProjectStatus,
  Ticket,
  TicketAssignee,
  TicketPhaseChoice,
  TicketPriority,
  TicketRequest,
  TicketRow,
  TicketStatus,
  TicketType,
} from './types'

/**
 * The ticket module: its addresses, its rights, the filter in the address and the rules of its
 * form (#189, backend ADR-0214, frontend ADR-0125).
 *
 * <p>Its own building block, like `project.ts`: the menu entry, the screens and the widget read
 * the same codes, and a right spelled out twice is a right that drifts in one of them. Whether a
 * ticket is overdue and in which order a list stands is the backend's answer; nothing here counts
 * days or sorts tickets.
 */

/** Name of the backend `LicensedModule` value. */
export const TICKET_MODULE = 'TICKET'

/** Path of «Alle Tickets» within the application; a ticket stands under it by its id. */
export const TICKET_PATH = '/tickets'

/**
 * The two rights of the module.
 *
 * <p>`read` opens every ticket of the tenant, with its customer and its project by name and
 * without `PARTNER_READ` or `PROJECT_READ`. Handing a ticket to somebody comes with `write`: in a small team
 * everybody passes work on and takes some, so no third right separates it.
 */
export const TICKET_RIGHTS = {
  read: 'TICKET_READ',
  write: 'TICKET_WRITE',
} as const

/** What each status is called on screen, in the order the work runs through them. */
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: 'Offen',
  IN_PROGRESS: 'In Arbeit',
  IN_REVIEW: 'Zu prüfen',
  DONE: 'Erledigt',
  DISCARDED: 'Verworfen',
}

/** Work under way stands out, work put away steps back. The label always says it as well. */
export const TICKET_STATUS_TONES: Record<TicketStatus, BadgeTone> = {
  OPEN: 'neutral',
  IN_PROGRESS: 'accent',
  IN_REVIEW: 'accent',
  DONE: 'success',
  DISCARDED: 'muted',
}

/** What each kind of work is called, the usual one first. */
export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  TASK: 'Aufgabe',
  BUG: 'Fehler',
  WISH: 'Wunsch',
}

/** What each priority is called, the most urgent first, as the lists are sorted. */
export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  URGENT: 'Dringend',
  HIGH: 'Hoch',
  NORMAL: 'Normal',
  LOW: 'Niedrig',
}

/**
 * Whether a value from a select or the address is one of the five status codes.
 *
 * @param value what the select or the address holds
 * @returns true for a status, false for anything else, the empty string included
 */
export function isTicketStatus(value: string): value is TicketStatus {
  return Object.hasOwn(TICKET_STATUS_LABELS, value)
}

/**
 * @param value what a select or the address holds
 * @returns whether it is one of the three kinds of work
 */
export function isTicketType(value: string): value is TicketType {
  return Object.hasOwn(TICKET_TYPE_LABELS, value)
}

/**
 * @param value what a select or the address holds
 * @returns whether it is one of the four priorities
 */
export function isTicketPriority(value: string): value is TicketPriority {
  return Object.hasOwn(TICKET_PRIORITY_LABELS, value)
}

/** Longest title the backend takes. */
export const TICKET_TITLE_MAX_LENGTH = 200

/** Longest description the backend takes, its formatting included. */
export const TICKET_DESCRIPTION_MAX_LENGTH = 10_000

/** Longest search term that can match anything: as wide as the title. */
export const TICKET_SEARCH_MAX_LENGTH = TICKET_TITLE_MAX_LENGTH

/**
 * @param status where a project stands
 * @returns whether it takes a new ticket: a completed or archived one does not (backend ADR-0214)
 */
export function takesNewTickets(status: ProjectStatus): boolean {
  return status === 'OPEN' || status === 'ACTIVE'
}

// --- addresses of the backend --------------------------------------------------------

/**
 * @param tenantId the tenant
 * @returns address of the ticket list and of writing a ticket down
 */
export function ticketsUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/tickets`
}

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @returns address of one ticket
 */
export function ticketUrl(tenantId: number, ticketId: number | string): string {
  return `${ticketsUrl(tenantId)}/${ticketId}`
}

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @returns address that moves the ticket to another status
 */
export function ticketStatusUrl(tenantId: number, ticketId: number): string {
  return `${ticketUrl(tenantId, ticketId)}/status`
}

/**
 * @param tenantId the tenant
 * @param query the query string of {@link ticketBoardQuery}
 * @returns address of the board
 */
export function ticketBoardUrl(tenantId: number, query: string): string {
  return `${ticketsUrl(tenantId)}/board${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @returns address that gives one or several tickets to a person, all of them or none
 */
export function ticketAssignmentsUrl(tenantId: number): string {
  return `${ticketsUrl(tenantId)}/assignments`
}

/**
 * The customers a ticket can be for, narrowed by what was typed. Asks the ticket module, so no
 * `PARTNER_READ` is needed to choose one (backend ADR-0222).
 *
 * @param tenantId the tenant
 * @param search part of a number or a name, empty for the first ones
 * @returns address of the customer lookup
 */
export function ticketCustomersUrl(tenantId: number, search: string): string {
  const query = listQuery({ search })
  return `${ticketsUrl(tenantId)}/lookups/customers${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param partnerId the customer
 * @returns address of one customer, for showing the one already chosen
 */
export function ticketCustomerUrl(tenantId: number, partnerId: number): string {
  return `${ticketsUrl(tenantId)}/lookups/customers/${partnerId}`
}

/**
 * The projects a ticket can stand on, narrowed by what was typed.
 *
 * <p>Asks the ticket module and not the project module: whoever works on tickets needs no
 * `PROJECT_READ` to choose one (backend ADR-0213).
 *
 * @param tenantId the tenant
 * @param search part of a number or a name, empty for the newest ones
 * @param takingNew only projects that take a new ticket; all of them for a filter
 * @param partnerId only the projects of this customer, `null` for those of everybody
 * @returns address of the project lookup
 */
export function ticketProjectsUrl(
  tenantId: number,
  search: string,
  takingNew: boolean,
  partnerId: number | null = null,
): string {
  const query = listQuery({ search, partnerId, takesTickets: takingNew ? true : undefined })
  return `${ticketsUrl(tenantId)}/lookups/projects${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @returns address of one project, for showing the one already chosen
 */
export function ticketProjectUrl(tenantId: number, projectId: number): string {
  return `${ticketsUrl(tenantId)}/lookups/projects/${projectId}`
}

/**
 * The phases of a project, for whoever puts a ticket into one or looks for its tickets, without
 * `PROJECT_READ` (backend ADR-0217).
 *
 * @param tenantId the tenant
 * @param projectId the project
 * @returns address of the phase lookup
 */
export function ticketPhasesUrl(tenantId: number, projectId: number): string {
  return `${ticketsUrl(tenantId)}/lookups/phases?projectId=${projectId}`
}

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @returns address of how far the tickets of each phase are, and those without one
 */
export function ticketPhaseTotalsUrl(tenantId: number, projectId: number): string {
  return `${ticketsUrl(tenantId)}/totals/by/phase?projectId=${projectId}`
}

/**
 * @param tenantId the tenant
 * @returns address that puts tickets of one project into one phase, or into none, all or nothing
 */
export function ticketPhaseMoveUrl(tenantId: number): string {
  return `${ticketsUrl(tenantId)}/phase`
}

/**
 * @param tenantId the tenant
 * @returns address of the people a ticket can be given to
 */
export function ticketAssigneesUrl(tenantId: number): string {
  return `${ticketsUrl(tenantId)}/lookups/assignees`
}

/**
 * @param tenantId the tenant
 * @returns cache key every ticket query starts with, so one invalidation refreshes them all
 */
export function ticketsKey(tenantId: number): readonly unknown[] {
  return ['tickets', tenantId]
}

/**
 * @param tenantId the tenant
 * @returns cache key every board starts with, whatever it is narrowed by
 */
export function ticketBoardsKey(tenantId: number): readonly unknown[] {
  return [...ticketsKey(tenantId), 'board']
}

/**
 * @param tenantId the tenant
 * @param ticketId the ticket, as the address or the record names it
 * @returns cache key of one ticket
 */
export function ticketKey(tenantId: number, ticketId: number | string): readonly unknown[] {
  return [...ticketsKey(tenantId), 'one', String(ticketId)]
}

/**
 * @param tenantId the tenant
 * @param projectId the project, `null` where none is chosen
 * @returns cache key of its phases as the tickets know them
 */
export function ticketPhasesKey(tenantId: number, projectId: number | null): readonly unknown[] {
  return [...ticketsKey(tenantId), 'phases', projectId]
}

/**
 * The queue of everything the mask of a ticket writes on its `lockVersion`: «Speichern» and the
 * steps on the checklist. Each moves the version the next one names, so they go out one after the
 * other.
 *
 * @param ticketId the ticket
 * @returns the scope their mutations share
 */
export function ticketWriteScope(ticketId: number): { id: string } {
  return { id: `ticket-write-${ticketId}` }
}

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @returns cache key of one project of the lookup, by which a field shows the one it holds
 */
export function ticketProjectKey(tenantId: number, projectId: number | null): readonly unknown[] {
  return [...ticketsKey(tenantId), 'project', projectId]
}

/**
 * @param tenantId the tenant
 * @param partnerId the customer
 * @returns cache key of one customer of the lookup, by which a field shows the one it holds
 */
export function ticketCustomerKey(tenantId: number, partnerId: number | null): readonly unknown[] {
  return [...ticketsKey(tenantId), 'customer', partnerId]
}

// --- the filter and the address --------------------------------------------------------

/** What the filter «Status» holds: one status, all of them, or the default «nicht abgeschlossen». */
export type TicketStatusFilter = TicketStatus | 'ALL' | ''

/** Whose tickets: a person by id, nobody's (`'NONE'`), or everybody's (`null`). */
export type TicketAssigneeFilter = number | 'NONE' | null

/**
 * Which phase: one by id, the tickets without one (`'NONE'`), or all (`null`). It narrows only
 * together with a project, because a phase belongs to one.
 */
export type TicketPhaseFilter = number | 'NONE' | null

/** What a ticket list is narrowed by. Its order is the backend's and no part of it. */
export type TicketFilter = {
  /** As typed; the request trims it. */
  search: string
  status: TicketStatusFilter
  assignee: TicketAssigneeFilter
  priority: TicketPriority | ''
  type: TicketType | ''
  /** Whose tickets, on their projects and without one. */
  partnerId: number | null
  projectId: number | null
  /** Asked only while a project is chosen; another project starts without it. */
  phase: TicketPhaseFilter
  /** Only tickets past their date, as the backend counts it. */
  overdue: boolean
}

/** Everything that is not closed: what a list opens with. */
export const NO_TICKET_FILTER: TicketFilter = {
  search: '',
  status: '',
  assignee: null,
  priority: '',
  type: '',
  partnerId: null,
  projectId: null,
  phase: null,
  overdue: false,
}

/**
 * The names of the parameters in the address.
 *
 * <p>German, like every other address of the application, and a promise once a link has been
 * passed on: a renamed parameter turns every link that went out into the unfiltered list.
 */
const PARAM = {
  search: 'suche',
  status: 'status',
  assignee: 'person',
  priority: 'prioritaet',
  type: 'art',
  customer: 'kunde',
  project: 'projekt',
  phase: 'phase',
  overdue: 'ueberfaellig',
  view: 'ansicht',
} as const

/** What stands in `status` for every status; none at all means «nicht abgeschlossen». */
const ALL_STATUS_PARAM = 'alle'

/** What stands in `person` for the tickets nobody takes care of. */
const NOBODY_PARAM = 'niemand'

/** What stands in `phase` for the tickets without one. */
const NO_PHASE_PARAM = 'ohne'

/** What stands in `ueberfaellig` while the box is ticked. */
const YES_PARAM = 'ja'

/**
 * Reads the filter out of the address.
 *
 * <p>Forgiving, because an address can be typed by hand or come from an older link: a value the
 * filter does not know is left out rather than sent, so a mistyped status never ends in a 400.
 *
 * @param params the search part of the address
 * @returns the filter
 */
export function ticketFilterOf(params: URLSearchParams): TicketFilter {
  const priority = params.get(PARAM.priority) ?? ''
  const type = params.get(PARAM.type) ?? ''
  const projectId = idOf(params.get(PARAM.project))
  return {
    search: (params.get(PARAM.search) ?? '').slice(0, TICKET_SEARCH_MAX_LENGTH),
    status: ticketStatusFilterOf(params.get(PARAM.status) ?? ''),
    assignee: ticketAssigneeFilterOf(params.get(PARAM.assignee) ?? ''),
    priority: isTicketPriority(priority) ? priority : '',
    type: isTicketType(type) ? type : '',
    partnerId: idOf(params.get(PARAM.customer)),
    projectId,
    // Without a project the backend refuses a phase; such an address shows every phase.
    phase: projectId === null ? null : ticketPhaseFilterOf(params.get(PARAM.phase) ?? ''),
    overdue: params.get(PARAM.overdue) === YES_PARAM,
  }
}

/**
 * Writes the filter into the address; what does not narrow stays out.
 *
 * @param filter the filter
 * @param view the view the address names, `null` where it names none
 * @returns the search part, without `?`; empty for the tickets as they open
 */
export function ticketSearchOf(filter: TicketFilter, view: TicketView | null = null): string {
  const params = new URLSearchParams()
  if (filter.search !== '') params.set(PARAM.search, filter.search)
  setUnlessEmpty(params, PARAM.status, ticketStatusFilterValue(filter.status))
  setUnlessEmpty(params, PARAM.assignee, ticketAssigneeFilterValue(filter.assignee))
  setUnlessEmpty(params, PARAM.priority, filter.priority)
  setUnlessEmpty(params, PARAM.type, filter.type)
  if (filter.partnerId !== null) params.set(PARAM.customer, String(filter.partnerId))
  if (filter.projectId !== null) {
    params.set(PARAM.project, String(filter.projectId))
    setUnlessEmpty(params, PARAM.phase, ticketPhaseFilterValue(filter.phase))
  }
  if (filter.overdue) params.set(PARAM.overdue, YES_PARAM)
  if (view !== null) params.set(PARAM.view, view)
  return params.toString()
}

/**
 * @param filter the filter
 * @param view the view the address names, `null` where it names none
 * @returns the address of «Alle Tickets» asking exactly this, to link and to come back to
 */
export function ticketListPath(filter: TicketFilter, view: TicketView | null = null): string {
  const search = ticketSearchOf(filter, view)
  return search === '' ? TICKET_PATH : `${TICKET_PATH}?${search}`
}

/**
 * The value of the select «Status» for a filter; the way back of {@link ticketStatusFilterOf}.
 *
 * @param status the filter
 * @returns the code, `'alle'` for every status, `''` for «nicht abgeschlossen»
 */
export function ticketStatusFilterValue(status: TicketStatusFilter): string {
  return status === 'ALL' ? ALL_STATUS_PARAM : status
}

/**
 * @param value what the select or the address holds
 * @returns the filter; «nicht abgeschlossen» for a value it does not know
 */
export function ticketStatusFilterOf(value: string): TicketStatusFilter {
  if (value === ALL_STATUS_PARAM) return 'ALL'
  return isTicketStatus(value) ? value : ''
}

/**
 * The value of the field «Zugewiesen» for a filter; the way back of
 * {@link ticketAssigneeFilterOf}.
 *
 * @param assignee the filter
 * @returns the id, `'niemand'` for tickets nobody has, `''` for all
 */
export function ticketAssigneeFilterValue(assignee: TicketAssigneeFilter): string {
  if (assignee === null) return ''
  return assignee === 'NONE' ? NOBODY_PARAM : String(assignee)
}

/**
 * @param value what the field or the address holds
 * @returns the filter; everybody for anything that is neither `niemand` nor an id
 */
export function ticketAssigneeFilterOf(value: string): TicketAssigneeFilter {
  return value === NOBODY_PARAM ? 'NONE' : idOf(value)
}

/**
 * The value of the field «Phase» for a filter; the way back of {@link ticketPhaseFilterOf}.
 *
 * @param phase the filter
 * @returns the id, `'ohne'` for the tickets without a phase, `''` for all
 */
export function ticketPhaseFilterValue(phase: TicketPhaseFilter): string {
  if (phase === null) return ''
  return phase === 'NONE' ? NO_PHASE_PARAM : String(phase)
}

/**
 * @param value what the field or the address holds
 * @returns the filter; every phase for anything that is neither `ohne` nor an id
 */
export function ticketPhaseFilterOf(value: string): TicketPhaseFilter {
  return value === NO_PHASE_PARAM ? 'NONE' : idOf(value)
}

/**
 * The board of one phase of a project, where the bar on the project leads.
 *
 * @param projectId the project
 * @param phase the phase, or `'NONE'` for the tickets without one
 * @returns the address of «Alle Tickets» on the board, narrowed to both
 */
export function ticketPhaseBoardPath(projectId: number, phase: number | 'NONE'): string {
  return ticketListPath({ ...NO_TICKET_FILTER, projectId, phase }, 'board')
}

/**
 * @param filter the filter of a list
 * @returns whether anything narrows it, so an empty list can say which emptiness it is
 */
export function isTicketFilterNarrowed(filter: TicketFilter): boolean {
  // The register of a project holds a phase while its own filter names no project.
  return ticketSearchOf({ ...filter, search: filter.search.trim() }) !== '' || filter.phase !== null
}

/**
 * One page of the list as the backend reads it.
 *
 * <p>There is no order among the parameters: the most urgent first, then the earliest date, is
 * the order of every ticket list (backend ADR-0214).
 *
 * @param filter the filter
 * @param page zero based
 * @returns the query string, without `?`
 */
export function ticketsQuery(filter: TicketFilter, page: number): string {
  return listQuery({
    partnerId: filter.partnerId,
    projectId: filter.projectId,
    // Without a status the backend leaves out what is closed, so «alle» has to name them all.
    status: filter.status === 'ALL' ? Object.keys(TICKET_STATUS_LABELS) : [filter.status],
    ...narrowing(filter),
    page,
    size: PAGE_SIZE,
  })
}

/**
 * The board as the backend reads it: the filter of the list without its status, because the
 * columns are the status, and without a page.
 *
 * @param filter the filter
 * @returns the query string, without `?`; empty for the whole board
 */
export function ticketBoardQuery(filter: TicketFilter): string {
  return listQuery({
    partnerId: filter.partnerId,
    projectId: filter.projectId,
    ...narrowing(filter),
  })
}

/** What list and board are narrowed by in the same way. */
function narrowing(filter: TicketFilter) {
  const phased = filter.projectId !== null
  return {
    phaseId: phased && typeof filter.phase === 'number' ? filter.phase : undefined,
    withoutPhase: phased && filter.phase === 'NONE' ? true : undefined,
    assigneeUserId: typeof filter.assignee === 'number' ? filter.assignee : undefined,
    unassigned: filter.assignee === 'NONE' ? true : undefined,
    type: filter.type,
    priority: filter.priority,
    overdue: filter.overdue ? true : undefined,
    search: filter.search.trim(),
  }
}

function setUnlessEmpty(params: URLSearchParams, name: string, value: string): void {
  if (value !== '') params.set(name, value)
}

function idOf(value: string | null): number | null {
  if (value === null || !/^\d{1,15}$/.test(value)) return null
  const id = Number(value)
  return id > 0 ? id : null
}

// --- board or list -----------------------------------------------------------------------

/** The two views of the same tickets, spelled as the address names them. */
export type TicketView = 'board' | 'liste'

/** What each view is called, in the order they are offered. */
export const TICKET_VIEW_LABELS: Record<TicketView, string> = { board: 'Board', liste: 'Liste' }

/** Under what the browser remembers the view chosen last, for every ticket screen. */
const VIEW_PREFERENCE = 'tickets.view'

/**
 * @param params the search part of the address
 * @returns the view it names, `null` where it names none
 */
export function namedTicketView(params: URLSearchParams): TicketView | null {
  return ticketViewFrom(params.get(PARAM.view))
}

/**
 * Which view an address opens.
 *
 * <p>The view it names. An address with a status but no view opens the list: the board has no
 * filter for the status, and the links that went out before there was a board mean the list. All
 * others open what was chosen last in this browser, and the board where nothing was.
 *
 * @param params the search part of the address
 * @returns the view to show
 */
export function ticketViewOf(params: URLSearchParams): TicketView {
  const named = namedTicketView(params)
  if (named !== null) return named
  if (ticketFilterOf(params).status !== '') return 'liste'
  return ticketViewFrom(readText(VIEW_PREFERENCE)) ?? 'board'
}

/**
 * Remembers the view for the next time tickets are opened in this browser.
 *
 * @param view the view that was chosen
 */
export function rememberTicketView(view: TicketView): void {
  writeText(VIEW_PREFERENCE, view)
}

/**
 * Writes the view into an address that belongs to another screen, such as the mask of a project.
 *
 * @param params the search part of that address
 * @param view the view, `null` to take it out
 * @returns the search part with it; `params` itself stays as it was
 */
export function withTicketView(params: URLSearchParams, view: TicketView | null): URLSearchParams {
  const next = new URLSearchParams(params)
  if (view === null) next.delete(PARAM.view)
  else next.set(PARAM.view, view)
  return next
}

function ticketViewFrom(value: string | null): TicketView | null {
  return value === 'board' || value === 'liste' ? value : null
}

// --- wording ---------------------------------------------------------------------------

/**
 * @param project number and name; either is missing once the project is gone
 * @returns «P-00012 Website», or a dash
 */
export function ticketProjectLabel(project: {
  projectNumber?: string | null
  name?: string | null
}): string {
  const label = [project.projectNumber, project.name].filter(Boolean).join(' ')
  return label === '' ? '-' : label
}

/**
 * What a ticket belongs to, on one line: its customer first, then its project.
 *
 * @param ticket the ticket
 * @returns «Muster AG · Website», «Muster AG» without a project, «Website» on an internal one
 */
export function ticketTargetText(
  ticket: Pick<TicketRow, 'customerName' | 'projectNumber' | 'projectName'>,
): string {
  const project = ticket.projectName ?? ticket.projectNumber
  return [ticket.customerName, project].filter(Boolean).join(' · ') || '-'
}

/**
 * @param count how many tickets
 * @returns «1 Ticket» or «1’284 Tickets»
 */
export function ticketCountText(count: number): string {
  return count === 1 ? '1 Ticket' : `${formatCount(count)} Tickets`
}

/**
 * What moving tickets into a phase did, for the line above the list.
 *
 * @param count how many tickets it was
 * @param phaseName the phase they stand in now, `null` for none
 * @returns «3 Tickets sind in der Phase «Umsetzung».» or «1 Ticket ist ohne Phase.»
 */
export function ticketsMovedText(count: number, phaseName: string | null): string {
  const where = phaseName === null ? 'ohne Phase' : `in der Phase «${phaseName}»`
  return `${ticketCountText(count)} ${count === 1 ? 'ist' : 'sind'} ${where}.`
}

/**
 * What a phase is called in a choice: the current one says so, a completed one as well.
 *
 * @param phase the phase
 * @returns «Umsetzung (aktuell)», «Konzept (abgeschlossen)» or the name
 */
export function ticketPhaseLabel(phase: TicketPhaseChoice): string {
  if (phase.completed) return `${phase.name} (abgeschlossen)`
  return phase.current ? `${phase.name} (aktuell)` : phase.name
}

/** The choice «Ohne Phase» of every field that names the phase of a ticket. */
const NO_PHASE: Choice = { value: '', label: 'Ohne Phase', quiet: true }

/**
 * The phases a ticket can be put into, «Ohne Phase» first.
 *
 * <p>A completed phase takes no new ticket and is left out — except the one the ticket stands in:
 * it stays chosen until somebody picks another (backend ADR-0217).
 *
 * @param phases the phases of the project, in their order
 * @param keptPhaseId the phase the ticket stands in now, `null` for none and for a new ticket
 * @returns the choices of the field
 */
export function ticketPhaseChoices(
  phases: readonly TicketPhaseChoice[],
  keptPhaseId: number | null,
): Choice[] {
  return [
    NO_PHASE,
    ...phases
      .filter((phase) => !phase.completed || phase.phaseId === keptPhaseId)
      .map((phase) => ({
        value: String(phase.phaseId),
        label: ticketPhaseLabel(phase),
        quiet: phase.completed,
      })),
  ]
}

/**
 * The choices of the filter «Phase»: every phase, completed ones as well, and those without one.
 *
 * @param phases the phases of the project, in their order
 * @returns the choices, their values as {@link ticketPhaseFilterOf} reads them
 */
export function ticketPhaseFilterChoices(phases: readonly TicketPhaseChoice[]): Choice[] {
  return [
    { value: '', label: 'Alle', quiet: true },
    ...phases.map((phase) => ({
      value: String(phase.phaseId),
      label: ticketPhaseLabel(phase),
      quiet: phase.completed,
    })),
    { ...NO_PHASE, value: NO_PHASE_PARAM },
  ]
}

/**
 * The phase a new ticket starts in: the current one of its project, where it has one.
 *
 * @param phases the phases of the project
 * @returns the id of the current phase, `null` for none
 */
export function currentTicketPhase(phases: readonly TicketPhaseChoice[]): number | null {
  return phases.find((phase) => phase.current)?.phaseId ?? null
}

/**
 * What a bulk assignment did, for the line above the list.
 *
 * @param count how many tickets it was
 * @param name who has them now, `null` for nobody
 * @returns «3 Tickets sind Beat Keller zugewiesen.»
 */
export function ticketsAssignedText(count: number, name: string | null): string {
  return `${ticketCountText(count)} ${count === 1 ? 'ist' : 'sind'} ${name ?? 'niemandem'} zugewiesen.`
}

/** The choice «Niemand» of every field that names who takes care of a ticket. */
const NOBODY: Choice = { value: '', label: 'Niemand', quiet: true }

/**
 * Who a ticket can be given to, «Niemand» first.
 *
 * <p>Whoever can be given no ticket is left out — except the person the ticket stands on: that
 * one stays chosen until somebody picks another, and says so when the account was deactivated.
 *
 * @param people the people of the lookup
 * @param keptUserId who has the ticket now, `null` for nobody and for a new ticket
 * @returns the choices of the field
 */
export function ticketAssigneeChoices(
  people: readonly TicketAssignee[],
  keptUserId: number | null,
): Choice[] {
  return [
    NOBODY,
    ...people
      .filter((person) => person.assignable || person.userId === keptUserId)
      .map(personChoice),
  ]
}

/**
 * The choices of the filter «Zugewiesen»: everybody, nobody, and each person with a ticket or
 * able to get one.
 *
 * @param people the people of the lookup
 * @returns the choices, their values as {@link ticketAssigneeFilterOf} reads them
 */
export function ticketAssigneeFilterChoices(people: readonly TicketAssignee[]): Choice[] {
  return [
    { value: '', label: 'Alle', quiet: true },
    { ...NOBODY, value: NOBODY_PARAM },
    ...people.map(personChoice),
  ]
}

function personChoice(person: TicketAssignee): Choice {
  return {
    value: String(person.userId),
    label: ticketPersonName(person),
    quiet: !person.active,
  }
}

// --- the form --------------------------------------------------------------------------

/**
 * The ticket form as it lives in the browser: every input a string.
 *
 * <p>`status` belongs to the mask of a stored ticket. A new one always starts on «Offen», so the
 * dialog neither shows nor sends it.
 */
export type TicketForm = {
  title: string
  /** The customer of a ticket without a project; with one it is the customer of the project. */
  partnerId: number | null
  projectId: number | null
  /** A phase of the project, `null` for none; another project leaves it behind. */
  phaseId: number | null
  /** The person by id, `''` for nobody. */
  assigneeUserId: string
  priority: TicketPriority
  /** ISO date, `''` for none. */
  dueDate: string
  type: TicketType
  /** Small Markdown, see `lib/markdownLite`. */
  description: string
  status: TicketStatus
}

/**
 * The fields of the form as the backend names them in a refusal. Its sentence then stands at the
 * field and not above the form as well.
 */
export const TICKET_FORM_FIELDS: readonly string[] = [
  'title',
  'partnerId',
  'projectId',
  'phaseId',
  'assigneeUserId',
  'priority',
  'dueDate',
  'type',
  'description',
]

/**
 * The form of a new ticket.
 *
 * @param kept customer, project, phase and person of the ticket written down just before, which «Speichern
 *   und nächstes» carries on; nothing for the first one
 * @returns the form with everything else at its default
 */
export function newTicketForm(
  kept: Partial<Pick<TicketForm, 'partnerId' | 'projectId' | 'phaseId' | 'assigneeUserId'>> = {},
): TicketForm {
  return {
    title: '',
    partnerId: kept.partnerId ?? null,
    projectId: kept.projectId ?? null,
    phaseId: kept.phaseId ?? null,
    assigneeUserId: kept.assigneeUserId ?? '',
    priority: 'NORMAL',
    dueDate: '',
    type: 'TASK',
    description: '',
    status: 'OPEN',
  }
}

/**
 * @param ticket the ticket as the backend sent it
 * @returns the form filled in with it
 */
export function toTicketForm(ticket: Ticket): TicketForm {
  return {
    title: ticket.title,
    partnerId: ticket.projectId == null ? (ticket.partnerId ?? null) : null,
    projectId: ticket.projectId ?? null,
    phaseId: ticket.phaseId ?? null,
    assigneeUserId: ticket.assigneeUserId == null ? '' : String(ticket.assigneeUserId),
    priority: ticket.priority,
    dueDate: ticket.dueDate ?? '',
    type: ticket.type,
    description: ticket.description ?? '',
    status: ticket.status,
  }
}

/**
 * What is wrong with the form, by field, in the words the user reads.
 *
 * <p>The rules a browser can keep; the backend keeps them all anyway, and answers what only it
 * can know, such as a project completed meanwhile, at the same fields.
 *
 * @param form the form as filled in
 * @returns the complaints, empty when it can be sent
 */
export function ticketComplaints(form: TicketForm): FieldErrors {
  return {
    ...(form.title.trim() === '' ? { title: 'Ein Ticket braucht einen Titel.' } : {}),
    ...(form.partnerId === null && form.projectId === null
      ? { partnerId: 'Ein Ticket braucht einen Kunden oder ein internes Projekt.' }
      : {}),
  }
}

/**
 * What the form sends.
 *
 * @param form the form as filled in, already free of complaints
 * @param lockVersion the state the change was made to, `null` for a new ticket
 * @returns the request body, empty fields as `null`
 */
export function toTicketRequest(form: TicketForm, lockVersion: number | null): TicketRequest {
  const description = form.description.trim()
  return {
    partnerId: form.projectId === null ? form.partnerId : null,
    projectId: form.projectId,
    phaseId: form.phaseId,
    title: form.title.trim(),
    description: description === '' ? null : description,
    type: form.type,
    priority: form.priority,
    assigneeUserId: form.assigneeUserId === '' ? null : Number(form.assigneeUserId),
    dueDate: form.dueDate === '' ? null : form.dueDate,
    lockVersion,
  }
}

/**
 * @param form the form as it stands
 * @param before the form it started from
 * @returns whether anything was changed, status included
 */
export function isTicketFormChanged(form: TicketForm, before: TicketForm): boolean {
  return changedFields(form, before).length > 0
}

/**
 * Whether a change goes out with the `PUT`. The status does not: it is a step of its own, which
 * says where the ticket stood and is refused when somebody was faster.
 *
 * @param form the form as it stands
 * @param before the form it started from
 * @returns whether anything but the status was changed
 */
export function areTicketDetailsChanged(form: TicketForm, before: TicketForm): boolean {
  return changedFields(form, before).some(([field]) => field !== 'status')
}

/** The entries of the form that differ from the one it started from. */
function changedFields(form: TicketForm, before: TicketForm) {
  const old = new Map<string, unknown>(Object.entries(before))
  return Object.entries(form).filter(([field, value]) => value !== old.get(field))
}

/**
 * Moves a form that is being filled in onto a newer state of its ticket.
 *
 * <p>«Mir zuweisen» saves at once while a title is half typed, and somebody else may have changed
 * the ticket in between. What nobody typed here follows the new state; what was typed stays. Only
 * when the same field was changed on both sides does the form stay on its old state: saving then
 * answers 409 instead of overwriting the other change without a word. Customer and project count as
 * one field.
 *
 * @param form the form as it stands
 * @param basis the ticket it was filled from
 * @param next the ticket as it stands now
 * @returns the form to go on with, and the ticket its changes are made to
 */
export function rebaseTicketForm(
  form: TicketForm,
  basis: Ticket,
  next: Ticket,
): { form: TicketForm; basis: Ticket } {
  const before = toTicketForm(basis)
  const after = toTicketForm(next)
  const typed = changedFields(form, before)
  const elsewhere = new Map<string, unknown>(changedFields(after, before))
  const clash = typed.some(([field, value]) => elsewhere.has(field) && elsewhere.get(field) !== value)
  // Customer and project are one answer in two fields: taken from both sides they would be mixed.
  const places = [form, before, after].map((state) => `${state.partnerId}/${state.projectId}`)
  if (clash || new Set(places).size === 3) return { form, basis }
  return { form: { ...after, ...Object.fromEntries(typed) }, basis: next }
}

/**
 * The form after it was saved without leaving the mask.
 *
 * @param form the form as it stands by now
 * @param sent the form that was saved
 * @param saved the ticket as the backend answered it
 * @returns the form filled in with the ticket, and with whatever was typed since it was sent
 */
export function savedTicketForm(form: TicketForm, sent: TicketForm, saved: Ticket): TicketForm {
  return { ...toTicketForm(saved), ...Object.fromEntries(changedFields(form, sent)) }
}

/**
 * Who changed a ticket last.
 *
 * @param ticket the ticket
 * @returns the name, the login name for a ticket changed last before it kept who it was, `null`
 *   where neither is known
 */
export function ticketChangerName(
  ticket: Pick<Ticket, 'changedBy' | 'changedByName'>,
): string | null {
  return ticket.changedByName ?? ticket.changedBy ?? null
}

/**
 * What a ticket calls a person.
 *
 * @param person the person; without a name once the user is gone
 * @returns «Anna Meier», «Beat Keller (deaktiviert)» or «Benutzer 32»
 */
export function ticketPersonName(person: {
  userId: number | string
  name?: string | null
  active: boolean
}): string {
  if (!person.name) return `Benutzer ${person.userId}`
  return person.active ? person.name : `${person.name} (deaktiviert)`
}

/**
 * A ticket by number and title, for the line that says it was written down.
 *
 * @param ticket number and title
 * @returns «T-00012 «Logo ersetzen»»
 */
export function ticketName(ticket: Pick<TicketRow, 'ticketNumber' | 'title'>): string {
  return `${ticket.ticketNumber} «${ticket.title}»`
}
