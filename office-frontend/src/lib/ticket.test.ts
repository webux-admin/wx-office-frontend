// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { MODULE_NAMES } from './modules'
import {
  NO_TICKET_FILTER,
  TICKET_MODULE,
  TICKET_RIGHTS,
  areTicketDetailsChanged,
  isTicketFilterNarrowed,
  isTicketFormChanged,
  isTicketPriority,
  isTicketStatus,
  isTicketType,
  namedTicketView,
  newTicketForm,
  rebaseTicketForm,
  savedTicketForm,
  rememberTicketView,
  takesNewTickets,
  ticketAssigneeChoices,
  ticketAssigneeFilterChoices,
  ticketAssigneeFilterOf,
  ticketAssigneeFilterValue,
  ticketAssigneesUrl,
  ticketAssignmentsUrl,
  ticketBoardQuery,
  ticketBoardUrl,
  ticketBoardsKey,
  currentTicketPhase,
  ticketComplaints,
  ticketCountText,
  ticketFilterOf,
  ticketKey,
  ticketWriteScope,
  ticketListPath,
  ticketChangerName,
  ticketName,
  ticketPersonName,
  ticketPhaseBoardPath,
  ticketPhaseChoices,
  ticketPhaseFilterChoices,
  ticketPhaseFilterOf,
  ticketPhaseFilterValue,
  ticketPhaseLabel,
  ticketPhaseMoveUrl,
  ticketPhaseTotalsUrl,
  ticketPhasesKey,
  ticketPhasesUrl,
  ticketsMovedText,
  ticketProjectKey,
  ticketProjectLabel,
  ticketProjectUrl,
  ticketCustomerKey,
  ticketCustomerUrl,
  ticketCustomersUrl,
  ticketProjectsUrl,
  ticketSearchOf,
  ticketStatusFilterOf,
  ticketStatusFilterValue,
  ticketStatusUrl,
  ticketTargetText,
  ticketUrl,
  ticketViewOf,
  ticketsAssignedText,
  ticketsKey,
  ticketsQuery,
  ticketsUrl,
  toTicketForm,
  toTicketRequest,
  withTicketView,
  type TicketFilter,
} from './ticket'
import type { Ticket, TicketAssignee, TicketPhaseChoice } from './types'

const LOGO: Ticket = {
  id: 7,
  ticketNumber: 'T-00007',
  title: 'Logo ersetzen',
  description: 'Das **neue** Logo',
  type: 'TASK',
  status: 'OPEN',
  priority: 'HIGH',
  partnerId: 7,
  customerName: 'Muster AG',
  projectId: 12,
  projectNumber: 'P-00012',
  projectName: 'Website',
  assigneeUserId: 31,
  assigneeName: 'Anna Meier',
  assigneeActive: true,
  reporterUserId: 1,
  reporterName: 'Muster',
  dueDate: '2026-12-31',
  overdue: false,
  editable: true,
  deletable: true,
  checklist: [],
  checklistDone: 0,
  checklistTotal: 0,
  commentCount: 0,
  attachmentCount: 0,
  lockVersion: 3,
}

const ANNA: TicketAssignee = { userId: 31, name: 'Anna Meier', active: true, assignable: true }
/** Deactivated, and still on a ticket. */
const BEAT: TicketAssignee = { userId: 32, name: 'Beat Keller', active: false, assignable: false }
/** Lost the right and still has a ticket. */
const CLEA: TicketAssignee = { userId: 33, name: 'Clea Roth', active: true, assignable: false }

const NARROWED: TicketFilter = {
  search: 'logo',
  status: 'IN_REVIEW',
  assignee: 31,
  priority: 'URGENT',
  type: 'BUG',
  partnerId: 7,
  projectId: 12,
  phase: null,
  overdue: true,
}

const CONCEPT: TicketPhaseChoice = { phaseId: 41, name: 'Konzept', completed: true, current: false }
const BUILD: TicketPhaseChoice = { phaseId: 42, name: 'Umsetzung', completed: false, current: true }
const LAUNCH: TicketPhaseChoice = { phaseId: 43, name: 'Einführung', completed: false, current: false }

describe('constants', () => {
  it('ticketModuleTest', () => {
    // The code the backend spells the switch with, and one the module screen has a name for.
    expect(TICKET_MODULE).toBe('TICKET')
    expect(MODULE_NAMES[TICKET_MODULE]).toBe('Tickets')
  })

  it('ticketRightsTest', () => {
    expect(TICKET_RIGHTS).toEqual({ read: 'TICKET_READ', write: 'TICKET_WRITE' })
  })
})

describe('codes', () => {
  it('isTicketStatusTest', () => {
    expect(isTicketStatus('IN_REVIEW')).toBe(true)
    expect(isTicketStatus('')).toBe(false)
    expect(isTicketStatus('open')).toBe(false)
    // Not a key of the labels, only something every object has.
    expect(isTicketStatus('toString')).toBe(false)
  })

  it('isTicketTypeTest', () => {
    expect(isTicketType('BUG')).toBe(true)
    expect(isTicketType('STORY')).toBe(false)
  })

  it('isTicketPriorityTest', () => {
    expect(isTicketPriority('LOW')).toBe(true)
    expect(isTicketPriority('')).toBe(false)
  })

  it('takesNewTicketsTest', () => {
    expect(takesNewTickets('OPEN')).toBe(true)
    expect(takesNewTickets('ACTIVE')).toBe(true)
    expect(takesNewTickets('COMPLETED')).toBe(false)
    expect(takesNewTickets('ARCHIVED')).toBe(false)
  })
})

describe('addresses', () => {
  it('ticketUrlsTest', () => {
    expect(ticketsUrl(1)).toBe('/api/tenants/1/tickets')
    expect(ticketUrl(1, 7)).toBe('/api/tenants/1/tickets/7')
    expect(ticketStatusUrl(1, 7)).toBe('/api/tenants/1/tickets/7/status')
    expect(ticketAssignmentsUrl(1)).toBe('/api/tenants/1/tickets/assignments')
    expect(ticketProjectUrl(1, 12)).toBe('/api/tenants/1/tickets/lookups/projects/12')
    expect(ticketAssigneesUrl(1)).toBe('/api/tenants/1/tickets/lookups/assignees')
  })

  it('ticketProjectsUrlTest', () => {
    expect(ticketProjectsUrl(1, 'web & co', true)).toBe(
      '/api/tenants/1/tickets/lookups/projects?search=web+%26+co&takesTickets=true',
    )
    // The filter finds tickets of completed projects as well.
    expect(ticketProjectsUrl(1, '', false)).toBe('/api/tenants/1/tickets/lookups/projects')
  })

  it('ticketProjectsUrlOfACustomerTest', () => {
    expect(ticketProjectsUrl(1, '', true, 7)).toBe(
      '/api/tenants/1/tickets/lookups/projects?partnerId=7&takesTickets=true',
    )
  })

  it('ticketCustomersUrlTest', () => {
    expect(ticketCustomersUrl(1, 'web & co')).toBe(
      '/api/tenants/1/tickets/lookups/customers?search=web+%26+co',
    )
    expect(ticketCustomersUrl(1, '')).toBe('/api/tenants/1/tickets/lookups/customers')
    expect(ticketCustomerUrl(1, 7)).toBe('/api/tenants/1/tickets/lookups/customers/7')
    expect(ticketCustomerKey(1, 7)).not.toEqual(ticketCustomerKey(1, 8))
  })

  it('ticketTargetTextTest', () => {
    expect(ticketTargetText(LOGO)).toBe('Muster AG · Website')
    expect(ticketTargetText({ customerName: 'Muster AG' })).toBe('Muster AG')
    expect(ticketTargetText({ projectNumber: 'P-00031', projectName: null })).toBe('P-00031')
    expect(ticketTargetText({})).toBe('-')
  })

  it('ticketWriteScopeTest', () => {
    expect(ticketWriteScope(7)).toEqual(ticketWriteScope(7))
    expect(ticketWriteScope(7)).not.toEqual(ticketWriteScope(8))
  })

  it('ticketKeysTest', () => {
    // One invalidation of the first reaches the two others.
    expect(ticketKey(1, 7).slice(0, 2)).toEqual(ticketsKey(1))
    expect(ticketProjectKey(1, 12).slice(0, 2)).toEqual(ticketsKey(1))
    // The address names the ticket as text, the record as a number.
    expect(ticketKey(1, '7')).toEqual(ticketKey(1, 7))
  })
})

describe('the filter in the address', () => {
  it('ticketFilterRoundTripTest', () => {
    const search = ticketSearchOf(NARROWED)

    expect(search).toBe(
      'suche=logo&status=IN_REVIEW&person=31&prioritaet=URGENT&art=BUG&kunde=7&projekt=12&ueberfaellig=ja',
    )
    expect(ticketFilterOf(new URLSearchParams(search))).toEqual(NARROWED)
  })

  it('ticketFilterWithoutParametersTest', () => {
    expect(ticketSearchOf(NO_TICKET_FILTER)).toBe('')
    expect(ticketFilterOf(new URLSearchParams())).toEqual(NO_TICKET_FILTER)
  })

  it('ticketFilterForEveryStatusAndNobodyTest', () => {
    const filter: TicketFilter = { ...NO_TICKET_FILTER, status: 'ALL', assignee: 'NONE' }

    expect(ticketSearchOf(filter)).toBe('status=alle&person=niemand')
    expect(ticketFilterOf(new URLSearchParams('status=alle&person=niemand'))).toEqual(filter)
  })

  /** An address can be typed by hand; what nobody knows must not reach the backend. */
  it('ticketFilterOfAForeignAddressTest', () => {
    expect(
      ticketFilterOf(
        new URLSearchParams(
          'status=FERTIG&person=anna&prioritaet=1&art=STORY&kunde=x&projekt=-4&ueberfaellig=nein',
        ),
      ),
    ).toEqual(NO_TICKET_FILTER)
  })

  it('ticketFilterWithAPhaseTest', () => {
    const filter: TicketFilter = { ...NO_TICKET_FILTER, projectId: 12, phase: 42 }

    expect(ticketSearchOf(filter)).toBe('projekt=12&phase=42')
    expect(ticketFilterOf(new URLSearchParams('projekt=12&phase=42'))).toEqual(filter)
    expect(ticketSearchOf({ ...filter, phase: 'NONE' })).toBe('projekt=12&phase=ohne')
    expect(ticketFilterOf(new URLSearchParams('projekt=12&phase=ohne')).phase).toBe('NONE')
  })

  /** A phase belongs to one project; without it the backend would refuse the address. */
  it('ticketFilterWithAPhaseAndNoProjectTest', () => {
    expect(ticketFilterOf(new URLSearchParams('phase=42'))).toEqual(NO_TICKET_FILTER)
    expect(ticketSearchOf({ ...NO_TICKET_FILTER, phase: 42 })).toBe('')
    expect(ticketFilterOf(new URLSearchParams('projekt=12&phase=alle')).phase).toBeNull()
  })

  it('ticketPhaseFilterTest', () => {
    expect(ticketPhaseFilterValue(null)).toBe('')
    expect(ticketPhaseFilterValue(42)).toBe('42')
    expect(ticketPhaseFilterValue('NONE')).toBe('ohne')
    expect(ticketPhaseFilterOf('ohne')).toBe('NONE')
    expect(ticketPhaseFilterOf('42')).toBe(42)
    expect(ticketPhaseFilterOf('')).toBeNull()
    expect(ticketPhaseFilterOf('-1')).toBeNull()
  })

  it('ticketPhaseBoardPathTest', () => {
    expect(ticketPhaseBoardPath(12, 42)).toBe('/tickets?projekt=12&phase=42&ansicht=board')
    expect(ticketPhaseBoardPath(12, 'NONE')).toBe('/tickets?projekt=12&phase=ohne&ansicht=board')
  })

  it('ticketFilterCutsAnEndlessSearchTest', () => {
    expect(ticketFilterOf(new URLSearchParams({ suche: 'x'.repeat(500) })).search).toHaveLength(200)
  })

  it('ticketListPathTest', () => {
    expect(ticketListPath(NO_TICKET_FILTER)).toBe('/tickets')
    expect(ticketListPath({ ...NO_TICKET_FILTER, overdue: true })).toBe('/tickets?ueberfaellig=ja')
  })

  it('ticketStatusFilterTest', () => {
    expect(ticketStatusFilterValue('ALL')).toBe('alle')
    expect(ticketStatusFilterOf('alle')).toBe('ALL')
    expect(ticketStatusFilterOf('DONE')).toBe('DONE')
    expect(ticketStatusFilterOf('ALL')).toBe('')
  })

  it('ticketAssigneeFilterTest', () => {
    expect(ticketAssigneeFilterValue(null)).toBe('')
    expect(ticketAssigneeFilterValue(31)).toBe('31')
    expect(ticketAssigneeFilterOf('niemand')).toBe('NONE')
    expect(ticketAssigneeFilterOf('0')).toBeNull()
  })

  it('isTicketFilterNarrowedTest', () => {
    expect(isTicketFilterNarrowed(NO_TICKET_FILTER)).toBe(false)
    expect(isTicketFilterNarrowed({ ...NO_TICKET_FILTER, search: '   ' })).toBe(false)
    expect(isTicketFilterNarrowed({ ...NO_TICKET_FILTER, status: 'ALL' })).toBe(true)
    expect(isTicketFilterNarrowed({ ...NO_TICKET_FILTER, phase: 'NONE' })).toBe(true)
  })
})

describe('ticketsQuery', () => {
  it('ticketsQueryTest', () => {
    expect(ticketsQuery({ ...NARROWED, search: ' logo ' }, 2)).toBe(
      'partnerId=7&projectId=12&status=IN_REVIEW&assigneeUserId=31&type=BUG&priority=URGENT&overdue=true&search=logo&page=2&size=50',
    )
  })

  /** Nothing narrows: the backend leaves out what is closed by itself. */
  it('ticketsQueryWithoutAFilterTest', () => {
    expect(ticketsQuery(NO_TICKET_FILTER, 0)).toBe('page=0&size=50')
  })

  it('ticketsQueryForEveryStatusTest', () => {
    const params = new URLSearchParams(ticketsQuery({ ...NO_TICKET_FILTER, status: 'ALL' }, 0))

    expect(params.getAll('status')).toEqual([
      'OPEN',
      'IN_PROGRESS',
      'IN_REVIEW',
      'DONE',
      'DISCARDED',
    ])
  })

  it('ticketsQueryOfAPhaseTest', () => {
    const phased: TicketFilter = { ...NO_TICKET_FILTER, projectId: 12, phase: 42 }

    expect(ticketsQuery(phased, 0)).toBe('projectId=12&phaseId=42&page=0&size=50')
    expect(ticketsQuery({ ...phased, phase: 'NONE' }, 0)).toBe(
      'projectId=12&withoutPhase=true&page=0&size=50',
    )
    expect(ticketBoardQuery(phased)).toBe('projectId=12&phaseId=42')
  })

  /** The register of a project holds a phase before the project is named in the filter. */
  it('ticketsQueryOfAPhaseWithoutAProjectTest', () => {
    expect(ticketsQuery({ ...NO_TICKET_FILTER, phase: 42 }, 0)).toBe('page=0&size=50')
    expect(ticketBoardQuery({ ...NO_TICKET_FILTER, phase: 'NONE' })).toBe('')
  })

  it('ticketsQueryOfACustomerTest', () => {
    const filter: TicketFilter = { ...NO_TICKET_FILTER, partnerId: 7 }

    expect(ticketsQuery(filter, 0)).toBe('partnerId=7&page=0&size=50')
    expect(ticketBoardQuery(filter)).toBe('partnerId=7')
    expect(isTicketFilterNarrowed(filter)).toBe(true)
  })

  /** A person and nobody at once is refused by the backend. */
  it('ticketsQueryForNobodyTest', () => {
    expect(ticketsQuery({ ...NO_TICKET_FILTER, assignee: 'NONE' }, 0)).toBe(
      'unassigned=true&page=0&size=50',
    )
  })
})

describe('the board as the backend reads it', () => {
  it('ticketBoardQueryTest', () => {
    const filter = ticketFilterOf(
      new URLSearchParams('suche= logo &person=31&prioritaet=HIGH&art=BUG&projekt=12&ueberfaellig=ja'),
    )

    expect(ticketBoardQuery(filter)).toBe(
      'projectId=12&assigneeUserId=31&type=BUG&priority=HIGH&overdue=true&search=logo',
    )
    expect(ticketBoardUrl(4, ticketBoardQuery(filter))).toMatch(
      /^\/api\/tenants\/4\/tickets\/board\?projectId=12&/,
    )
  })

  /** The columns are the status. */
  it('ticketBoardQueryWithoutTheStatusTest', () => {
    expect(ticketBoardQuery({ ...NO_TICKET_FILTER, status: 'DONE' })).toBe('')
    expect(ticketBoardQuery({ ...NO_TICKET_FILTER, assignee: 'NONE' })).toBe('unassigned=true')
    expect(ticketBoardUrl(4, '')).toBe('/api/tenants/4/tickets/board')
  })

  it('ticketBoardsKeyTest', () => {
    expect(ticketBoardsKey(4).slice(0, 2)).toEqual(ticketsKey(4))
  })
})

describe('board or list', () => {
  afterEach(() => localStorage.clear())

  const opened = (search: string) => ticketViewOf(new URLSearchParams(search))

  it('ticketViewOfTest', () => {
    expect(opened('ansicht=board')).toBe('board')
    expect(opened('ansicht=liste&suche=logo')).toBe('liste')
    expect(opened('ansicht=board&status=DONE')).toBe('board')
  })

  it('ticketViewOfAnAddressWithoutAViewTest', () => {
    expect(opened('')).toBe('board')
    expect(opened('ansicht=kalender')).toBe('board')

    rememberTicketView('liste')
    expect(opened('')).toBe('liste')
    expect(opened('ansicht=board')).toBe('board')
  })

  /** A link from before there was a board means the list. */
  it('ticketViewOfAnAddressWithAStatusTest', () => {
    rememberTicketView('board')

    expect(opened('status=DONE')).toBe('liste')
    expect(opened('status=alle')).toBe('liste')
    expect(opened('status=unbekannt')).toBe('board')
  })

  it('ticketViewOfAForeignPreferenceTest', () => {
    localStorage.setItem('webux.tickets.view', 'kalender')

    expect(opened('')).toBe('board')
  })

  it('namedTicketViewTest', () => {
    rememberTicketView('liste')

    expect(namedTicketView(new URLSearchParams('ansicht=board'))).toBe('board')
    expect(namedTicketView(new URLSearchParams(''))).toBeNull()
  })

  it('ticketSearchOfWithAViewTest', () => {
    expect(ticketSearchOf({ ...NO_TICKET_FILTER, priority: 'HIGH' }, 'board')).toBe(
      'prioritaet=HIGH&ansicht=board',
    )
    expect(ticketListPath(NO_TICKET_FILTER, 'liste')).toBe('/tickets?ansicht=liste')
  })

  it('withTicketViewTest', () => {
    const params = new URLSearchParams('register=tickets')

    const viewed = withTicketView(params, 'liste')
    expect(viewed.toString()).toBe('register=tickets&ansicht=liste')
    expect(withTicketView(viewed, null).toString()).toBe('register=tickets')
    expect(params.toString()).toBe('register=tickets')
  })
})

describe('wording', () => {
  it('ticketProjectLabelTest', () => {
    expect(ticketProjectLabel({ projectNumber: 'P-00012', name: 'Website' })).toBe('P-00012 Website')
    expect(ticketProjectLabel({ projectNumber: null, name: null })).toBe('-')
  })

  it('ticketCountTextTest', () => {
    expect(ticketCountText(0)).toBe('0 Tickets')
    expect(ticketCountText(1)).toBe('1 Ticket')
    expect(ticketCountText(1284)).toMatch(/^1.284 Tickets$/)
  })

  it('ticketsAssignedTextTest', () => {
    expect(ticketsAssignedText(3, 'Anna Meier')).toBe('3 Tickets sind Anna Meier zugewiesen.')
    expect(ticketsAssignedText(1, null)).toBe('1 Ticket ist niemandem zugewiesen.')
  })

  it('ticketPersonNameTest', () => {
    expect(ticketPersonName(ANNA)).toBe('Anna Meier')
    expect(ticketPersonName(BEAT)).toBe('Beat Keller (deaktiviert)')
    expect(ticketPersonName({ userId: 32, name: null, active: false })).toBe('Benutzer 32')
  })

  it('ticketChangerNameTest', () => {
    expect(ticketChangerName({ changedBy: 'keller', changedByName: 'Beat Keller' })).toBe('Beat Keller')
    expect(ticketChangerName({ changedBy: 'keller' })).toBe('keller')
    expect(ticketChangerName({})).toBeNull()
  })

  it('ticketNameTest', () => {
    expect(ticketName(LOGO)).toBe('T-00007 «Logo ersetzen»')
  })
})

describe('the people', () => {
  it('ticketAssigneeChoicesTest', () => {
    expect(ticketAssigneeChoices([ANNA, BEAT, CLEA], null).map(({ label }) => label)).toEqual([
      'Niemand',
      'Anna Meier',
    ])
  })

  /** Whoever has the ticket stays on it, although nobody could give it to them any more. */
  it('ticketAssigneeChoicesKeepsWhoHasItTest', () => {
    expect(ticketAssigneeChoices([ANNA, BEAT, CLEA], 32).map(({ label }) => label)).toEqual([
      'Niemand',
      'Anna Meier',
      'Beat Keller (deaktiviert)',
    ])
  })

  it('ticketAssigneeFilterChoicesTest', () => {
    expect(ticketAssigneeFilterChoices([ANNA, BEAT, CLEA])).toEqual([
      { value: '', label: 'Alle', quiet: true },
      { value: 'niemand', label: 'Niemand', quiet: true },
      { value: '31', label: 'Anna Meier', quiet: false },
      { value: '32', label: 'Beat Keller (deaktiviert)', quiet: true },
      { value: '33', label: 'Clea Roth', quiet: false },
    ])
  })
})

describe('the phases of a ticket', () => {
  it('ticketPhaseUrlsTest', () => {
    expect(ticketPhasesUrl(4, 12)).toBe('/api/tenants/4/tickets/lookups/phases?projectId=12')
    expect(ticketPhaseTotalsUrl(4, 12)).toBe('/api/tenants/4/tickets/totals/by/phase?projectId=12')
    expect(ticketPhaseMoveUrl(4)).toBe('/api/tenants/4/tickets/phase')
  })

  it('ticketPhasesKeyTest', () => {
    expect(ticketPhasesKey(4, 12)).toEqual([...ticketsKey(4), 'phases', 12])
    expect(ticketPhasesKey(4, null).at(-1)).toBeNull()
  })

  it('ticketPhaseLabelTest', () => {
    expect(ticketPhaseLabel(BUILD)).toBe('Umsetzung (aktuell)')
    expect(ticketPhaseLabel(CONCEPT)).toBe('Konzept (abgeschlossen)')
    expect(ticketPhaseLabel(LAUNCH)).toBe('Einführung')
  })

  /** A completed phase takes no new ticket; the one a ticket stands in stays chosen. */
  it('ticketPhaseChoicesTest', () => {
    expect(ticketPhaseChoices([CONCEPT, BUILD, LAUNCH], null)).toEqual([
      { value: '', label: 'Ohne Phase', quiet: true },
      { value: '42', label: 'Umsetzung (aktuell)', quiet: false },
      { value: '43', label: 'Einführung', quiet: false },
    ])
    expect(ticketPhaseChoices([CONCEPT, BUILD], 41).map(({ value }) => value)).toEqual([
      '',
      '41',
      '42',
    ])
  })

  it('ticketPhaseChoicesWithoutPhasesTest', () => {
    expect(ticketPhaseChoices([], null)).toEqual([{ value: '', label: 'Ohne Phase', quiet: true }])
  })

  it('ticketPhaseFilterChoicesTest', () => {
    expect(ticketPhaseFilterChoices([CONCEPT, BUILD])).toEqual([
      { value: '', label: 'Alle', quiet: true },
      { value: '41', label: 'Konzept (abgeschlossen)', quiet: true },
      { value: '42', label: 'Umsetzung (aktuell)', quiet: false },
      { value: 'ohne', label: 'Ohne Phase', quiet: true },
    ])
  })

  it('currentTicketPhaseTest', () => {
    expect(currentTicketPhase([CONCEPT, BUILD, LAUNCH])).toBe(42)
    expect(currentTicketPhase([CONCEPT])).toBeNull()
    expect(currentTicketPhase([])).toBeNull()
  })

  it('ticketsMovedTextTest', () => {
    expect(ticketsMovedText(3, 'Umsetzung')).toBe('3 Tickets sind in der Phase «Umsetzung».')
    expect(ticketsMovedText(1, null)).toBe('1 Ticket ist ohne Phase.')
  })
})

describe('the form', () => {
  it('newTicketFormTest', () => {
    expect(newTicketForm()).toEqual({
      title: '',
      partnerId: null,
      projectId: null,
      phaseId: null,
      assigneeUserId: '',
      priority: 'NORMAL',
      dueDate: '',
      type: 'TASK',
      description: '',
      status: 'OPEN',
    })
  })

  /** «Speichern und nächstes»: project, phase and person go on, everything else starts over. */
  it('newTicketFormKeepsProjectAndPersonTest', () => {
    const next = newTicketForm(
      toTicketForm({ ...LOGO, phaseId: 42, priority: 'URGENT', type: 'BUG' }),
    )

    expect(next).toEqual({ ...newTicketForm(), projectId: 12, phaseId: 42, assigneeUserId: '31' })
  })

  it('toTicketFormTest', () => {
    expect(toTicketForm(LOGO)).toEqual({
      title: 'Logo ersetzen',
      // With a project the customer is the one of the project.
      partnerId: null,
      projectId: 12,
      phaseId: null,
      assigneeUserId: '31',
      priority: 'HIGH',
      dueDate: '2026-12-31',
      type: 'TASK',
      description: 'Das **neue** Logo',
      status: 'OPEN',
    })
  })

  it('toTicketFormWithoutWhatIsOptionalTest', () => {
    const form = toTicketForm({ ...LOGO, assigneeUserId: null, dueDate: null, description: null })

    expect(form).toMatchObject({ assigneeUserId: '', dueDate: '', description: '' })
  })

  it('ticketComplaintsTest', () => {
    expect(ticketComplaints(toTicketForm(LOGO))).toEqual({})
  })

  it('ticketComplaintsWithoutTitleAndCustomerTest', () => {
    expect(ticketComplaints({ ...newTicketForm(), title: '   ' })).toEqual({
      title: 'Ein Ticket braucht einen Titel.',
      partnerId: 'Ein Ticket braucht einen Kunden oder ein internes Projekt.',
    })
  })

  /** A customer is enough, and so is a project: it says whose it is, or that it is internal. */
  it('ticketComplaintsWithACustomerOrAProjectTest', () => {
    expect(ticketComplaints({ ...newTicketForm({ partnerId: 7 }), title: 'Logo' })).toEqual({})
    expect(ticketComplaints({ ...newTicketForm({ projectId: 31 }), title: 'Logo' })).toEqual({})
  })

  it('ticketFormWithoutAProjectTest', () => {
    const form = toTicketForm({ ...LOGO, projectId: null, projectNumber: null, projectName: null })

    expect(form).toMatchObject({ partnerId: 7, projectId: null })
    expect(toTicketRequest(form, 3)).toMatchObject({ partnerId: 7, projectId: null })
    expect(newTicketForm(form)).toMatchObject({ partnerId: 7, projectId: null })
  })

  it('toTicketRequestTest', () => {
    expect(toTicketRequest({ ...toTicketForm(LOGO), title: ' Logo ersetzen ' }, 3)).toEqual({
      partnerId: null,
      projectId: 12,
      phaseId: null,
      title: 'Logo ersetzen',
      description: 'Das **neue** Logo',
      type: 'TASK',
      priority: 'HIGH',
      assigneeUserId: 31,
      dueDate: '2026-12-31',
      lockVersion: 3,
    })
  })

  it('toTicketRequestOfANewTicketTest', () => {
    const form = { ...newTicketForm({ projectId: 12 }), title: 'Logo' }

    expect(toTicketRequest(form, null)).toMatchObject({
      description: null,
      assigneeUserId: null,
      dueDate: null,
      lockVersion: null,
    })
  })

  it('isTicketFormChangedTest', () => {
    const before = toTicketForm(LOGO)

    expect(isTicketFormChanged({ ...before }, before)).toBe(false)
    expect(isTicketFormChanged({ ...before, status: 'DONE' }, before)).toBe(true)
  })

  /** The status is a step of its own and no reason for a PUT. */
  it('areTicketDetailsChangedTest', () => {
    const before = toTicketForm(LOGO)

    expect(areTicketDetailsChanged({ ...before, status: 'DONE' }, before)).toBe(false)
    expect(areTicketDetailsChanged({ ...before, dueDate: '' }, before)).toBe(true)
    expect(areTicketDetailsChanged({ ...before, phaseId: 42 }, before)).toBe(true)
  })
})

describe('savedTicketForm', () => {
  const sent = { ...toTicketForm(LOGO), title: '  Logo tauschen ' }
  const saved: Ticket = { ...LOGO, title: 'Logo tauschen', lockVersion: 4 }

  /** What the backend made of it counts, not what was typed: the blanks are gone. */
  it('savedTicketFormTest', () => {
    expect(savedTicketForm(sent, sent, saved)).toEqual(toTicketForm(saved))
  })

  it('savedTicketFormWithSomethingTypedMeanwhileTest', () => {
    const now = { ...sent, description: 'Noch ein Satz' }

    expect(savedTicketForm(now, sent, saved)).toEqual({
      ...toTicketForm(saved),
      description: 'Noch ein Satz',
    })
  })
})

describe('rebaseTicketForm', () => {
  /** «Mir zuweisen» while the title is half typed: the title stays, the person follows. */
  it('rebaseTicketFormTest', () => {
    const next = { ...LOGO, assigneeUserId: 1, lockVersion: 4 }

    const moved = rebaseTicketForm({ ...toTicketForm(LOGO), title: 'Logo tauschen' }, LOGO, next)

    expect(moved.form).toEqual({ ...toTicketForm(LOGO), title: 'Logo tauschen', assigneeUserId: '1' })
    expect(moved.basis).toBe(next)
  })

  it('rebaseTicketFormWithNothingTypedTest', () => {
    const next: Ticket = { ...LOGO, title: 'Neu', status: 'DONE', lockVersion: 4 }

    expect(rebaseTicketForm(toTicketForm(LOGO), LOGO, next)).toEqual({
      form: toTicketForm(next),
      basis: next,
    })
  })

  /** Both changed the title: the old state stays, so saving is refused and nothing is lost. */
  it('rebaseTicketFormWithAClashTest', () => {
    const form = { ...toTicketForm(LOGO), title: 'Logo tauschen' }
    const next = { ...LOGO, title: 'Logo entfernen', lockVersion: 4 }

    expect(rebaseTicketForm(form, LOGO, next)).toEqual({ form, basis: LOGO })
  })

  /** One chose another customer, the other a project: neither goes away without a word. */
  it('rebaseTicketFormWithCustomerAndProjectTest', () => {
    const basis: Ticket = { ...LOGO, projectId: null, projectNumber: null, projectName: null }
    const form = { ...toTicketForm(basis), partnerId: 14 }
    const next: Ticket = { ...LOGO, lockVersion: 4 }

    expect(rebaseTicketForm(form, basis, next)).toEqual({ form, basis })
    expect(rebaseTicketForm({ ...toTicketForm(basis), title: 'Neu' }, basis, next).form).toMatchObject({
      title: 'Neu',
      partnerId: null,
      projectId: 12,
    })
  })

  /** Somebody put the ticket into a phase while the title was typed: both stay. */
  it('rebaseTicketFormWithAPhaseFromElsewhereTest', () => {
    const next: Ticket = { ...LOGO, phaseId: 42, lockVersion: 4 }

    const moved = rebaseTicketForm({ ...toTicketForm(LOGO), title: 'Logo tauschen' }, LOGO, next)

    expect(moved.form).toMatchObject({ title: 'Logo tauschen', phaseId: 42 })
  })

  /** Both chose the same: nothing to argue about. */
  it('rebaseTicketFormWithTheSameChangeTest', () => {
    const next: Ticket = { ...LOGO, priority: 'LOW', lockVersion: 4 }

    expect(rebaseTicketForm({ ...toTicketForm(LOGO), priority: 'LOW' }, LOGO, next)).toEqual({
      form: toTicketForm(next),
      basis: next,
    })
  })
})
