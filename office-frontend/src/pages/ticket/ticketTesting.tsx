import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { chooseOption, typeIntoField } from '../../components/choiceTesting'
import { fillRichText } from '../../components/richTextTesting'
import { TICKET_STATUS_LABELS } from '../../lib/ticket'
import { compareTickets } from '../../lib/ticketBoard'
import { timerKey } from '../../lib/timetracking'
import { withComment } from '../../lib/ticketTimeline'
import type {
  ChecklistEntry,
  ChecklistItem,
  MyTicket,
  Page,
  RunningTimer,
  TicketCustomerChoice,
  Ticket,
  TicketAssignee,
  TicketAttachment,
  TicketBoard,
  TicketComment,
  TicketPhaseChoice,
  TicketPhaseTotal,
  TicketProjectChoice,
  TicketRow,
  TicketTimeSum,
  TicketTimelineEntry,
  TimeServiceChoice,
} from '../../lib/types'
import { TestAddress } from './TestAddress'

/** For tests: the records, the session and a small server the ticket screens are rendered with. */

const TICKET_TENANT = 1

/** The signed-in user of {@link ticketSession}. */
export const ME: TicketAssignee = { userId: 1, name: 'Mara Muster', active: true, assignable: true }
export const ANNA: TicketAssignee = { userId: 31, name: 'Anna Meier', active: true, assignable: true }
/** Deactivated, and still on a ticket. */
export const BEAT: TicketAssignee = {
  userId: 32,
  name: 'Beat Keller',
  active: false,
  assignable: false,
}

export const WEBSITE: TicketProjectChoice = {
  projectId: 12,
  projectNumber: 'P-00012',
  name: 'Website',
  partnerId: 11,
  customerName: 'Muster AG',
  takesTickets: true,
}

/** Without a customer. */
export const BOOKKEEPING: TicketProjectChoice = {
  projectId: 31,
  projectNumber: 'P-00031',
  name: 'Jahresabschluss',
  partnerId: null,
  customerName: null,
  takesTickets: true,
}

/** The customer of {@link WEBSITE}. */
export const MUSTER: TicketCustomerChoice = {
  partnerId: 11,
  partnerNumber: 'K-00011',
  name: 'Muster AG',
  active: true,
}

/** A customer without a project. */
export const BEISPIEL: TicketCustomerChoice = {
  partnerId: 14,
  partnerNumber: 'K-00014',
  name: 'Beispiel GmbH',
  active: true,
}

/** The phases of {@link WEBSITE}, for a test that gives it some: done, current, still to come. */
export const CONCEPT: TicketPhaseChoice = { phaseId: 41, name: 'Konzept', completed: true, current: false }
export const BUILD: TicketPhaseChoice = { phaseId: 42, name: 'Umsetzung', completed: false, current: true }
export const LAUNCH: TicketPhaseChoice = {
  phaseId: 43,
  name: 'Einführung',
  completed: false,
  current: false,
}

/** Urgent, overdue and nobody's. */
export const LOGO: TicketRow = {
  id: 7,
  ticketNumber: 'T-00007',
  title: 'Logo ersetzen',
  type: 'BUG',
  status: 'OPEN',
  priority: 'URGENT',
  partnerId: 11,
  customerName: 'Muster AG',
  projectId: 12,
  projectNumber: 'P-00012',
  projectName: 'Website',
  assigneeUserId: null,
  assigneeName: null,
  assigneeActive: false,
  dueDate: '2026-12-01',
  overdue: true,
  closedAt: null,
  editable: true,
  checklistDone: 0,
  checklistTotal: 0,
  commentCount: 0,
  attachmentCount: 0,
  lockVersion: 3,
}

/** On somebody who was deactivated since, with a date to come. */
export const TEXTS: TicketRow = {
  ...LOGO,
  id: 8,
  ticketNumber: 'T-00008',
  title: 'Texte prüfen',
  type: 'TASK',
  status: 'IN_REVIEW',
  priority: 'NORMAL',
  assigneeUserId: 32,
  assigneeName: 'Beat Keller',
  dueDate: '2027-02-15',
  overdue: false,
}

/** On an archived project: to be read only. */
export const OLD: TicketRow = {
  ...LOGO,
  id: 9,
  ticketNumber: 'T-00009',
  title: 'Alte Seite sichern',
  status: 'DONE',
  priority: 'LOW',
  projectId: 3,
  projectNumber: 'P-00003',
  projectName: 'Altlast',
  dueDate: null,
  overdue: false,
  editable: false,
}

/** A ticket of the signed-in user, as «Meine Tickets» gets it; new and due today unless said. */
export function mineOf(row: TicketRow, more: Partial<Omit<MyTicket, 'ticket'>> = {}): MyTicket {
  const ticket = { ...row, assigneeUserId: ME.userId, assigneeName: ME.name, assigneeActive: true }
  return { ticket, group: 'TODAY', isNew: true, ...more }
}

/** The checklist of a ticket: every item open, unless its id is among the done ones. */
export function checklistOf(texts: string[], done: number[] = []): ChecklistItem[] {
  return texts.map((text, index) => ({ id: index + 1, text, done: done.includes(index + 1) }))
}

/** A comment in the timeline, written by this person. */
export function commentOf(
  id: number,
  by: TicketAssignee,
  body: string,
  more: Partial<TicketComment> = {},
): TicketTimelineEntry {
  return {
    kind: 'COMMENT',
    at: `2026-11-21T09:${String(id).padStart(2, '0')}:00Z`,
    by: { userId: by.userId, name: by.name, active: by.active },
    comment: { id, body, lockVersion: 0, ...more },
  }
}

/** A file on a ticket, added by this person; a picture unless its name says otherwise. */
export function attachmentOf(
  id: number,
  by: TicketAssignee,
  fileName: string,
  more: Partial<TicketAttachment> = {},
): TicketAttachment {
  return {
    id,
    fileName,
    mediaType: fileName.endsWith('.png') ? 'image/png' : 'application/pdf',
    sizeBytes: 131_072,
    uploadedByUserId: by.userId,
    uploadedByName: by.name,
    uploadedAt: '2026-11-21T09:00:00Z',
    ...more,
  }
}

/** The ticket behind a row, as its own mask reads it. */
export function ticketOf(row: TicketRow, more: Partial<Ticket> = {}): Ticket {
  return {
    ...row,
    checklist: [],
    description: null,
    reporterUserId: 1,
    reporterName: 'Mara Muster',
    readOnlyReason: null,
    deletable: row.status === 'OPEN' && row.editable,
    createdAt: '2026-11-20T09:00:00Z',
    createdBy: 'muster',
    ...more,
  }
}

/** One page holding these rows, out of as many as `totalElements` says. */
function ticketPage(content: TicketRow[], totalElements = content.length): Page<TicketRow> {
  return {
    content,
    page: 0,
    size: 50,
    totalElements,
    totalPages: Math.ceil(totalElements / 50),
    sort: '',
  }
}

/** The board of these rows; whatever `totalElements` counts beyond them stands on «Offen». */
function ticketBoard(rows: TicketRow[], totalElements = rows.length): TicketBoard {
  return {
    columns: (['OPEN', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const).map((status) => {
      const tickets = rows.filter((row) => row.status === status).sort(compareTickets)
      const unseen = status === 'OPEN' ? totalElements - rows.length : 0
      return { status, total: tickets.length + unseen, tickets }
    }),
  }
}

/** A session of Mara Muster with these rights, on a tenant running these modules. */
function ticketSession(permissions: string[], modules = ['TICKET', 'PROJECT']): AuthState {
  return {
    user: {
      userId: ME.userId,
      username: 'muster',
      activeTenantId: TICKET_TENANT,
      superuser: false,
      tenants: [{ id: TICKET_TENANT, code: 'WX', name: 'Webux', isDefault: true, modules }],
      permissions,
    },
    loading: false,
    signIn: () => Promise.reject(new Error('nicht gebraucht')),
    completeSecondFactor: () => Promise.reject(new Error('nicht gebraucht')),
    sendSecondFactorCode: () => Promise.resolve(),
    adoptSession: () => {},
    signOut: () => Promise.resolve(),
    switchTenant: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    can: (permission: string) => permissions.includes(permission),
  }
}

/** The service the time tracking suggests unless a test says otherwise. */
const CONCEPTION: TimeServiceChoice = { productId: 31, productNumber: 'L-001', name: 'Konzeption' }

/** Only looking. */
export const READ = ['TICKET_READ']
/** Working on them. */
export const WRITE = ['TICKET_READ', 'TICKET_WRITE']

/** What a write says that was made to an older state of the ticket. */
const OVERTAKEN = 'Das Ticket wurde inzwischen geändert.'

/** An upload a screen started: what `XMLHttpRequest` is to it, and the hands of the test on it. */
export type SentUpload = {
  url: string
  file: File
  /** Lets this share of the file leave the browser. */
  progress: (share: number) => Promise<void>
  /** Answers with this status; without one the file is stored. */
  answer: (status?: number, body?: unknown) => Promise<void>
  /** Cuts the connection. */
  cut: () => Promise<void>
  aborted: boolean
}

/** One request a screen sent. */
type SentRequest = { method: string; url: string; body: unknown }

/** What an upload needs of `XMLHttpRequest`, without a network behind it. */
class FakeUploadRequest {
  url = ''
  status = 0
  responseText = ''
  withCredentials = false
  headers: Record<string, string> = {}
  upload: { onprogress?: (event: object) => void } = {}
  onload?: () => void
  onerror?: () => void
  onabort?: () => void
  onloadend?: () => void
  onAbort = () => {}
  open(_method: string, url: string) {
    this.url = url
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  abort() {
    this.onAbort()
    this.end(this.onabort)
  }
  respond(status: number, body: unknown) {
    this.status = status
    this.responseText = JSON.stringify(body)
    this.end(this.onload)
  }
  end(how?: () => void) {
    how?.()
    this.onloadend?.()
  }
}

/**
 * For tests: a ticket screen on a page of its own, with a server that keeps the tickets it is
 * given. Called once at the top of a test file, it sets itself up and clears away around each
 * test.
 *
 * @returns the stage: what the server holds and was asked, and the ways a user works the page
 */
export function ticketStage() {
  let container: HTMLDivElement
  let root: Root
  let requests: SentRequest[] = []
  let tickets: Ticket[] = []
  let total: number | undefined
  /** What the server says of a ticket to whoever it is assigned to, and to nobody else. */
  let own = new Map<number, Pick<MyTicket, 'group' | 'isNew'>>()
  /** The timeline of the ticket on the mask, without the entry that it was written down. */
  let timeline: TicketTimelineEntry[] = []
  /** The files of the ticket on the mask, and the uploads that were started. */
  let attachments: TicketAttachment[] = []
  let uploads: SentUpload[] = []
  let refusal: { status: number; body: unknown; after: number } | null = null
  /** The phases of {@link WEBSITE}; none unless a test gives it some. */
  let phases: TicketPhaseChoice[] = []
  /** The stopwatch of the signed-in user, and what the time tracking says of every ticket. */
  let timer: RunningTimer | null = null
  let time: Partial<TicketTimeSum> = {}
  let suggested: TimeServiceChoice = CONCEPTION
  let client: QueryClient | null = null
  let staleTime = 0
  /** What every write waits for, while a test holds the answers back. */
  let gate: Promise<void> | null = null

  function answer(body: unknown, status = 200) {
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  }

  function store(id: number, change: Partial<Ticket>): Ticket {
    const at = tickets.findIndex((ticket) => ticket.id === id)
    const changed = { ...tickets[at], ...change, lockVersion: tickets[at].lockVersion + 1 }
    tickets = tickets.with(at, changed)
    return changed
  }

  /** How far the tickets of each phase are, and last those without one; discarded count nowhere. */
  function phaseTotals(): TicketPhaseTotal[] {
    const counted = tickets.filter((ticket) => ticket.status !== 'DISCARDED')
    const of = (phaseId: number | null) => {
      const inside = counted.filter((ticket) => (ticket.phaseId ?? null) === phaseId)
      return { tickets: inside.length, done: inside.filter(({ status }) => status === 'DONE').length }
    }
    return [
      ...phases.map(({ phaseId, name }) => ({ phaseId, name, ...of(phaseId) })),
      of(null),
    ]
  }

  /** The tickets of the signed-in user that are not closed, in the order they were given. */
  function mine(): MyTicket[] {
    return tickets
      .filter(({ status, assigneeUserId }) =>
        assigneeUserId === ME.userId && status !== 'DONE' && status !== 'DISCARDED')
      .map((ticket) => ({ ticket, group: 'NO_DATE', isNew: false, ...own.get(ticket.id) }))
  }

  function noteSeen(id: number) {
    const entry = own.get(id)
    if (entry !== undefined) own.set(id, { ...entry, isNew: false })
  }

  /** The checklist with its counts, as every answer about a ticket carries them. */
  function counted(checklist: ChecklistItem[]) {
    const checklistDone = checklist.filter((item) => item.done).length
    return { checklist, checklistDone, checklistTotal: checklist.length }
  }

  /** What belongs to one ticket: its timeline, its comments and its checklist. */
  function handlePart(method: string, ticket: Ticket, part: string[], body: Record<string, unknown>) {
    const [name, itemId] = part
    const at = tickets.indexOf(ticket)
    if (name === 'timeline') {
      const by = { userId: ticket.reporterUserId, name: ticket.reporterName, active: true }
      return answer([{ kind: 'CREATED', at: ticket.createdAt, by }, ...timeline])
    }
    if (name === 'attachments') {
      if (itemId === undefined) return answer(attachments)
      if (method === 'GET') return Promise.resolve(new Response(`bytes ${itemId}`))
      attachments = attachments.filter(({ id }) => id !== Number(itemId))
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    if (name === 'checklist' && itemId === undefined) {
      if (body.lockVersion !== ticket.lockVersion) return answer({ detail: OVERTAKEN }, 409)
      const kept = new Map(ticket.checklist.map((item) => [item.id, item]))
      const checklist = (body.items as ChecklistEntry[]).map(({ id, text }, index) => ({
        id: id ?? 100 + requests.length + index,
        text,
        done: id !== undefined && (kept.get(id)?.done ?? false),
      }))
      return answer(store(ticket.id, counted(checklist)))
    }
    if (name === 'checklist') {
      const checklist = ticket.checklist.map((item) =>
        item.id === Number(itemId) ? { ...item, done: body.done as boolean } : item)
      // A tick leaves the version of the ticket where it is.
      tickets = tickets.with(at, { ...ticket, ...counted(checklist) })
      return answer(tickets[at])
    }
    if (itemId === undefined) {
      const entry = commentOf(50 + requests.length, ME, body.body as string)
      timeline = [...timeline, entry]
      return answer(entry.kind === 'COMMENT' ? entry.comment : null, 201)
    }
    if (method === 'DELETE') {
      timeline = withComment(timeline, Number(itemId), null)
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    const changed: TicketComment = {
      id: Number(itemId),
      body: body.body as string,
      editedAt: '2026-11-22T10:00:00Z',
      lockVersion: (body.lockVersion as number) + 1,
    }
    timeline = withComment(timeline, changed.id, changed)
    return answer(changed)
  }

  /** The time tracking, as far as a ticket screen asks it. */
  function handleTime(method: string, path: string, body: Record<string, unknown>) {
    const ofTicket = /^\/tickets\/(\d+)$/.exec(path)
    if (ofTicket !== null) return answer({ ...timeOf(Number(ofTicket[1])), ...time })
    if (path.startsWith('/mine/default-service')) {
      return answer(suggested)
    }
    if (path.startsWith('/lookups/default-billable')) {
      return answer({ billable: true, locked: false, billingMode: 'BY_EFFORT' })
    }
    if (path === '/mine/recent') return answer([])
    if (method !== 'GET' && refusal !== null) {
      const { status, body: refused, after } = refusal
      refusal = after === 0 ? null : { ...refusal, after: after - 1 }
      if (after === 0) return answer(refused, status)
    }
    if (path === '/mine/timer' && method === 'GET') {
      return timer === null ? Promise.resolve(new Response(null, { status: 204 })) : answer(timer)
    }
    if (path === '/mine/timer' && method === 'POST') {
      timer = runningOn(body.ticketId as number)
      return answer({ timer, started: true, stoppedEntries: [] }, 201)
    }
    if (path === '/mine/timer' && timer !== null) {
      // A field left out is cleared, as on the server.
      timer = { ...timer, description: null, ...body, lockVersion: timer.lockVersion + 1 }
      return answer(timer)
    }
    if (path === '/mine/timer/stop') {
      const entry = { ...timer, durationMinutes: 60, workDate: '2026-12-22' }
      timer = null
      time = { ...time, minutes: (time.minutes ?? 0) + 60 }
      return answer([entry])
    }
    return answer({ id: 900, ...body }, 201)
  }

  function timeOf(ticketId: number): TicketTimeSum {
    const row = tickets.find(({ id }) => id === ticketId)
    return {
      ticketId,
      minutes: 0,
      everybody: true,
      takesTime: true,
      target: {
        kind: 'TICKET',
        projectId: row?.projectId,
        projectNumber: row?.projectNumber,
        projectName: row?.projectName,
        partnerId: row?.partnerId ?? null,
        customerName: row?.customerName,
        ticketId,
        ticketNumber: row?.ticketNumber,
        ticketTitle: row?.title,
        ticketClosed: false,
      },
    }
  }

  function runningOn(ticketId: number): RunningTimer {
    const target = timeOf(ticketId).target
    return {
      id: 3,
      userId: ME.userId,
      startedAt: new Date(Date.now() - 42 * 60_000).toISOString(),
      projectId: target?.projectId,
      projectNumber: target?.projectNumber,
      projectName: target?.projectName,
      partnerId: 11,
      customerName: 'Muster AG',
      ticketId,
      ticketNumber: target?.ticketNumber,
      ticketTitle: target?.ticketTitle,
      productId: 31,
      serviceName: 'Konzeption',
      description: null,
      billable: true,
      elapsedMinutes: 42,
      longRunning: false,
      endRequired: false,
      lockVersion: 0,
    }
  }

  /** Customer and project by name, as the server reads them back: with a project the customer is its. */
  function placeOf(body: Record<string, unknown>) {
    const project = [WEBSITE, BOOKKEEPING].find(({ projectId }) => projectId === body.projectId)
    const customer = [MUSTER, BEISPIEL].find(({ partnerId }) => partnerId === body.partnerId)
    return {
      partnerId: project === undefined ? customer?.partnerId : project.partnerId,
      customerName: project === undefined ? customer?.name : project.customerName,
      projectId: project?.projectId,
      projectNumber: project?.projectNumber,
      projectName: project?.name,
    }
  }

  function handle(method: string, path: string, body: Record<string, unknown>) {
    if (path === '/mine/count') {
      const all = mine()
      const overdue = all.filter(({ ticket }) => ticket.overdue).length
      return answer({ open: all.length, overdue, unseen: all.filter(({ isNew }) => isNew).length })
    }
    if (path.startsWith('/mine?')) {
      const query = new URLSearchParams(path.split('?')[1])
      const [page, size] = [Number(query.get('page')), Number(query.get('size'))]
      const all = mine()
      const content = all.slice(page * size, (page + 1) * size)
      const totalPages = Math.ceil(all.length / size)
      return answer({ content, page, size, totalElements: all.length, totalPages, sort: '' })
    }
    // Opening a ticket is reading it: it goes through while a write is refused.
    if (path.endsWith('/seen')) {
      noteSeen(Number(path.split('/')[1]))
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    if (method !== 'GET' && refusal !== null) {
      const { status, body: refused, after } = refusal
      refusal = after === 0 ? null : { ...refusal, after: after - 1 }
      if (after === 0) return answer(refused, status)
    }
    if (path === '/board' || path.startsWith('/board?')) return answer(ticketBoard(tickets, total))
    if (path === '/lookups/assignees') return answer([ANNA, BEAT, ME])
    if (path === '/lookups/projects/12') return answer(WEBSITE)
    if (path === '/lookups/projects/31') return answer(BOOKKEEPING)
    const customer = [MUSTER, BEISPIEL].find(({ partnerId }) => path === `/lookups/customers/${partnerId}`)
    if (customer !== undefined) return answer(customer)
    if (path.startsWith('/lookups/customers/')) return answer({ detail: 'Nicht gefunden.' }, 404)
    if (path.startsWith('/lookups/customers')) return answer([MUSTER, BEISPIEL])
    if (path.startsWith('/lookups/projects/')) return answer({ detail: 'Nicht gefunden.' }, 404)
    if (path.startsWith('/lookups/projects')) {
      const of = new URLSearchParams(path.split('?')[1]).get('partnerId')
      return answer(
        [WEBSITE, BOOKKEEPING].filter(({ partnerId }) => of === null || String(partnerId) === of),
      )
    }
    if (path === `/lookups/phases?projectId=${WEBSITE.projectId}`) return answer(phases)
    if (path.startsWith('/lookups/phases')) return answer({ detail: 'Nicht gefunden.' }, 404)
    if (path.startsWith('/totals/by/phase')) return answer(phaseTotals())
    if (path === '/phase') {
      const phaseId = body.phaseId as number | null
      const name = phases.find((phase) => phase.phaseId === phaseId)?.name ?? null
      return answer((body.ticketIds as number[]).map((id) => store(id, { phaseId, phaseName: name })))
    }
    if (path === '/assignments') {
      const ids = body.ticketIds as number[]
      const assigneeUserId = body.assigneeUserId as number | null
      const person = [ANNA, BEAT, ME].find((candidate) => candidate.userId === assigneeUserId)
      return answer(
        ids.map((id) =>
          store(id, {
            assigneeUserId,
            assigneeName: person?.name ?? null,
            assigneeActive: person?.active ?? false,
          }),
        ),
      )
    }
    if (path === '' || path.startsWith('?')) {
      if (method === 'GET') return answer(ticketPage(tickets, total))
      const id = 20 + requests.filter((request) => request.method === 'POST').length
      const created = ticketOf(
        { ...LOGO, ...body, ...placeOf(body), id, ticketNumber: `T-000${id}`, status: 'OPEN', overdue: false },
      )
      tickets = [...tickets, created]
      return answer(created, 201)
    }
    const id = Number(path.split('/')[1])
    const stored = tickets.find((ticket) => ticket.id === id)
    if (stored === undefined) return Promise.resolve(new Response(null, { status: 404 }))
    const part = path.split('/').slice(2)
    if (/^(timeline|comments|checklist|attachments)$/.test(part[0] ?? '')) {
      return handlePart(method, stored, part, body)
    }
    if (method === 'GET') return answer(stored)
    if (method === 'PUT') {
      if (body.lockVersion !== stored.lockVersion) return answer({ detail: OVERTAKEN }, 409)
      return answer(store(id, { ...body, ...placeOf(body) }))
    }
    if (method === 'DELETE') {
      tickets = tickets.filter((ticket) => ticket.id !== id)
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    if (body.from !== stored.status) {
      const label = TICKET_STATUS_LABELS[stored.status]
      return answer({ detail: `Das Ticket ${stored.ticketNumber} steht inzwischen auf «${label}».` }, 409)
    }
    noteSeen(id)
    return answer(store(id, { status: body.to as Ticket['status'] }))
  }

  beforeEach(() => {
    requests = []
    tickets = []
    total = undefined
    own = new Map()
    timeline = []
    attachments = []
    uploads = []
    refusal = null
    gate = null
    timer = null
    time = {}
    suggested = CONCEPTION
    staleTime = 0
    phases = []
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      requests.push({ method, url, body })
      const times = `/api/tenants/${TICKET_TENANT}/time-entries`
      if (url.startsWith(times)) {
        return handleTime(method, url.slice(times.length), (body ?? {}) as Record<string, unknown>)
      }
      const answered = () =>
        handle(
          method,
          url.replace(`/api/tenants/${TICKET_TENANT}/tickets`, ''),
          (body ?? {}) as Record<string, unknown>,
        )
      const waits = method !== 'GET' && !url.endsWith('/seen')
      return waits && gate !== null ? gate.then(answered) : answered()
    })
    vi.stubGlobal('XMLHttpRequest', class extends FakeUploadRequest {
      send(form: FormData) {
        const file = form.get('file') as File
        const settled = async (respond: () => void) => {
          await act(async () => respond())
          await settle()
        }
        const upload: SentUpload = {
          url: this.url,
          file,
          aborted: false,
          progress: (share) =>
            settled(() =>
              this.upload.onprogress?.({ lengthComputable: true, loaded: share * 100, total: 100 })),
          answer: (status = 201, body) =>
            settled(() => {
              const stored = attachmentOf(900 + uploads.length, ME, file.name, { sizeBytes: file.size })
              if (status === 201) attachments = [...attachments, stored]
              this.respond(status, body ?? stored)
            }),
          cut: () => settled(() => this.end(this.onerror)),
        }
        this.onAbort = () => {
          upload.aborted = true
        }
        uploads.push(upload)
      }
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    // The view chosen last belongs to the test that chose it.
    localStorage.clear()
    sessionStorage.clear()
    vi.unstubAllGlobals()
  })

  /** Lets answers arrive and a search settle. */
  async function settle(ms = 0) {
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))))
    for (let round = 0; round < 3; round += 1) {
      await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
    }
  }

  /** The control a label points at, in the dialog on top or on the page. */
  function field(label: string): HTMLElement {
    const scope = [...document.querySelectorAll('[role="dialog"]')].at(-1) ?? document
    const caption = [...scope.querySelectorAll('label')].find(
      (entry) => entry.textContent?.replace('*', '').trim() === label,
    )
    const found = caption ? document.getElementById(caption.htmlFor) : null
    if (found === null) throw new Error(`no field «${label}»`)
    return found
  }

  return {
    /** Every request so far, in its order. */
    requests: () => requests,
    /** What was written, without the reading; that a ticket was opened is no writing. */
    written: () => requests.filter(({ method, url }) => method !== 'GET' && !url.endsWith('/seen')),
    /** The tickets the server was told were opened, in their order. */
    opened: () =>
      requests
        .filter(({ url }) => url.endsWith('/seen'))
        .map(({ url }) => Number(url.split('/').at(-2))),
    /** The last board that was asked for, by its query string; undefined without one. */
    boardAsked: () => {
      const url = requests.filter((request) => request.url.includes('/tickets/board')).at(-1)?.url
      return url === undefined ? undefined : (url.split('?')[1] ?? '')
    },
    /** The last page of the list that was asked for. */
    listAsked: () =>
      requests.filter(({ url }) => /\/tickets\?/.test(url)).at(-1)?.url.split('?')[1] ?? '',
    /** What the server holds. */
    tickets: () => tickets,
    holds: (rows: TicketRow[], all?: number) => {
      tickets = rows.map((row) => ('createdAt' in row ? (row as Ticket) : ticketOf(row)))
      total = all
    },
    /** Lets the stopwatch of the signed-in user run on a ticket, since 42 minutes. */
    runsTimerOn: (ticketId: number) => {
      timer = runningOn(ticketId)
    },
    /** Ends the stopwatch behind the back of the screen, as another device would. */
    stopsTimerElsewhere: () => {
      timer = null
    },
    /** Reads the stopwatch anew, as coming back to the tab does. */
    async comeBack() {
      await act(async () => void (await client?.invalidateQueries({ queryKey: timerKey(TICKET_TENANT) })))
      await settle()
    },
    /** Takes an answer for fresh as long as the application does, from the next render on. */
    keepsAnswers: () => {
      staleTime = 30_000
    },
    /** The service the time tracking suggests from now on. */
    suggests: (service: TimeServiceChoice) => {
      suggested = service
    },
    /** What the time tracking says of a ticket. */
    holdsTime: (given: Partial<TicketTimeSum>) => {
      time = given
    },
    /** Gives the project {@link WEBSITE} these phases. */
    holdsPhases: (given: TicketPhaseChoice[]) => {
      phases = given
    },
    /** What the timeline of the ticket on the mask holds, after the entry that starts it. */
    holdsTimeline: (entries: TicketTimelineEntry[]) => {
      timeline = entries
    },
    /** The files of the ticket on the mask. */
    holdsAttachments: (given: TicketAttachment[]) => {
      attachments = given
    },
    /** The uploads that were started, in their order; each waits for the test to answer it. */
    uploads: () => uploads,
    /** Holds tickets of the signed-in user, in the order the server gives them. */
    holdsMine: (entries: MyTicket[]) => {
      tickets = entries.map(({ ticket }) => ticketOf(ticket))
      own = new Map(entries.map(({ ticket, group, isNew }) => [ticket.id, { group, isNew }]))
    },
    /** Changes a ticket behind the back of the screen, as somebody else would. */
    changeElsewhere: (id: number, change: Partial<Ticket>) => void store(id, change),
    /** Refuses one write: the next, or the one after as many that go through. */
    refuse: (status: number, body: unknown, after = 0) => {
      refusal = { status, body, after }
    },

    /** Holds the answer to every write back until the returned function is called. */
    holdWrites: (): (() => Promise<void>) => {
      let open = () => {}
      gate = new Promise((resolve) => {
        open = resolve
      })
      return async () => {
        gate = null
        await act(async () => open())
        await settle()
      }
    },

    async render(screen: ReactNode, path: string, permissions = WRITE, modules?: string[]) {
      const queries = { retry: false, staleTime }
      const fresh = new QueryClient({ defaultOptions: { queries } })
      client = fresh
      await act(async () => {
        root.render(
          <MemoryRouter initialEntries={[path]}>
            <AuthContext.Provider value={ticketSession(permissions, modules)}>
              <QueryClientProvider client={fresh}>
                {screen}
                <TestAddress />
              </QueryClientProvider>
            </AuthContext.Provider>
          </MemoryRouter>,
        )
      })
      await settle()
    },
    settle,
    field,

    text: () => document.body.textContent ?? '',
    address: () => container.querySelector('[data-address]')?.textContent ?? '',
    dialog: () => [...document.querySelectorAll('[role="dialog"]')].at(-1),
    /** The cells of the list, row by row. */
    cells: () =>
      [...container.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim() ?? ''),
      ),
    /** What the buttons say, in the dialog on top or on the page. */
    buttons: () => {
      const scope = [...document.querySelectorAll('[role="dialog"]')].at(-1) ?? document
      return [...scope.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '')
    },

    /** Presses the last button that says exactly this, so a dialog wins over the page. */
    async press(label: string) {
      const button = [...document.querySelectorAll('button')]
        .filter((entry) => entry.textContent?.trim() === label && !entry.disabled)
        .at(-1)
      if (button === undefined) throw new Error(`no button «${label}» to press`)
      await act(async () => button.click())
      await settle()
    },
    /** Presses the button that shows a sign only, by the name it is read out with. */
    async pressSign(label: string) {
      const button = [...document.querySelectorAll('button')].find(
        (entry) => entry.getAttribute('aria-label') === label && !entry.disabled,
      )
      if (button === undefined) throw new Error(`no sign «${label}» to press`)
      await act(async () => button.click())
      await settle()
    },
    /** Presses a key where the focus is. */
    async key(key: string, more: KeyboardEventInit = {}) {
      const target = document.activeElement ?? document.body
      await act(async () => {
        target.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }),
        )
      })
      await settle()
    },
    async tick(label: string) {
      await act(async () => field(label).click())
      await settle()
    },
    async type(label: string, value: string) {
      const input = field(label)
      await act(async () => {
        input.focus()
        if (input instanceof HTMLInputElement) typeIntoField(input, value)
        else fillRichText(input, value)
      })
      await settle()
    },
    /** Takes an option of a select by its value, and of a search field by what it reads. */
    async choose(label: string, option: string) {
      const control = field(label)
      if (control instanceof HTMLSelectElement) {
        await act(async () => {
          control.value = option
          control.dispatchEvent(new Event('change', { bubbles: true }))
        })
      } else {
        await chooseOption(control, option)
      }
      await settle()
    },
  }
}
