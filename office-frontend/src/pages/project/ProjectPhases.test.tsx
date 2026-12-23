// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { typeIntoField } from '../../components/choiceTesting'
import type { Project, ProjectPhase, TicketPhaseTotal } from '../../lib/types'
import { ProjectPage } from '../ProjectPage'
import { TestAddress } from '../ticket/TestAddress'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The bar «Phasen» on the mask of a project, and keeping its phases (#193). */

const TENANT = 1

const PROJECT: Project = {
  id: 5,
  projectNumber: 'P-00005',
  name: 'Website',
  partnerId: 11,
  customerName: 'Bäckerei Huber AG',
  status: 'ACTIVE',
}

const CONCEPT: ProjectPhase = {
  id: 41,
  name: 'Konzept',
  startDate: '2026-11-02',
  endDate: '2026-11-27',
  completedAt: '2026-11-27T15:00:00Z',
  current: false,
  overdue: false,
  lockVersion: 1,
}
const BUILD: ProjectPhase = {
  id: 42,
  name: 'Umsetzung',
  startDate: '2026-11-30',
  endDate: '2026-12-18',
  current: true,
  overdue: true,
  lockVersion: 0,
}
const LAUNCH: ProjectPhase = { id: 43, name: 'Einführung', current: false, overdue: false, lockVersion: 0 }

const WRITER = ['PROJECT_READ', 'PROJECT_WRITE']
const READER = ['PROJECT_READ']

function session(permissions: string[], modules: string[]): AuthState {
  return {
    user: {
      userId: 1,
      username: 'muster',
      activeTenantId: TENANT,
      superuser: false,
      tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules }],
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

let container: HTMLDivElement
let root: Root
let phases: ProjectPhase[]
let totals: TicketPhaseTotal[]
let project: Project
let requests: { url: string; method: string; body: unknown }[]
/** What the next write answers instead of success, once. */
let refusal: { status: number; body: unknown } | null

function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

/** The phases again, with the one the backend works out as current. */
function renumbered(list: ProjectPhase[]): ProjectPhase[] {
  const current = list.find((phase) => !phase.completedAt)
  return list.map((phase) => ({ ...phase, current: phase === current }))
}

function writePhases(url: string, method: string, body: Record<string, unknown>) {
  const [, phaseId, step] = /\/phases(?:\/(\d+|order))?(?:\/(\w+))?$/.exec(url) ?? []
  if (method === 'POST' && phaseId === undefined) {
    const added = { id: 50 + phases.length, name: (body.name as string).trim(), current: false, overdue: false, lockVersion: 0 }
    phases = renumbered([...phases, added])
    return json(phases, 201)
  }
  if (phaseId === 'order') {
    const ids = body.phaseIds as number[]
    phases = renumbered(ids.map((id) => phases.find((phase) => phase.id === id) as ProjectPhase))
    return json(phases)
  }
  const id = Number(phaseId)
  if (method === 'DELETE') {
    phases = renumbered(phases.filter((phase) => phase.id !== id))
    return json(phases)
  }
  const change =
    step === 'complete'
      ? { completedAt: '2026-12-21T09:00:00Z', overdue: false }
      : step === 'reopen'
        ? { completedAt: null }
        : { name: body.name as string, startDate: body.startDate as string, endDate: body.endDate as string }
  phases = renumbered(
    phases.map((phase) => (phase.id === id ? { ...phase, ...change, lockVersion: phase.lockVersion + 1 } : phase)),
  )
  return json(phases)
}

beforeEach(() => {
  phases = []
  totals = []
  project = PROJECT
  requests = []
  refusal = null
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    requests.push({ url, method, body })
    if (method !== 'GET' && refusal !== null) {
      const { status, body: answer } = refusal
      refusal = null
      return json(answer, status)
    }
    if (url.includes('/projects/5/phases')) {
      return method === 'GET' ? json(phases) : writePhases(url, method, body)
    }
    if (url.endsWith('/projects/5')) return method === 'GET' ? json(project) : json({ ...project, ...body })
    if (url.includes('/tickets/totals/by/phase')) return json(totals)
    return json([])
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function settle() {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
  }
}

async function render(permissions = WRITER, modules = ['PROJECT']) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/projekte/5']}>
        <AuthContext.Provider value={session(permissions, modules)}>
          <QueryClientProvider client={client}>
            <Routes>
              <Route path="/projekte/:id" element={<ProjectPage />} />
              <Route path="/projekte" element={<p>Liste</p>} />
            </Routes>
            <TestAddress />
          </QueryClientProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  await settle()
}

const text = () => container.textContent ?? ''
const bar = () => container.querySelector<HTMLOListElement>('ol[aria-label="Phasen"]')
const steps = () => [...(bar()?.querySelectorAll(':scope > li') ?? [])]
const buttons = () => [...document.querySelectorAll('button')].map((entry) => entry.textContent?.trim() ?? '')
const written = () => requests.filter(({ method }) => method !== 'GET')

function control(label: string): HTMLInputElement {
  const caption = [...document.querySelectorAll('label')].find(
    (entry) => entry.textContent?.replace('*', '').trim() === label,
  )
  const found = caption ? document.getElementById(caption.htmlFor) : null
  if (found === null) throw new Error(`no field «${label}»`)
  return found as HTMLInputElement
}

async function type(label: string, value: string) {
  await act(async () => {
    const input = control(label)
    input.focus()
    typeIntoField(input, value)
  })
  await settle()
}

async function press(label: string) {
  const button = [...document.querySelectorAll('button')]
    .filter((entry) => (entry.getAttribute('aria-label') ?? entry.textContent?.trim()) === label)
    .filter((entry) => !entry.disabled)
    .at(-1)
  if (button === undefined) throw new Error(`no button «${label}»; there are ${JSON.stringify(buttons())}`)
  await act(async () => button.click())
  await settle()
}

/** Opens the menu of a phase in the list that changes them, and takes an entry. */
async function fromMenu(phase: string, entry: string) {
  await press(`Aktionen zu «${phase}»`)
  const item = [...document.querySelectorAll('[role="menuitem"]')].find(
    (candidate) => candidate.textContent?.trim() === entry,
  )
  if (item === undefined) throw new Error(`no entry «${entry}»`)
  await act(async () => (item as HTMLElement).click())
  await settle()
}

describe('the bar', () => {
  /** A project without phases looks as before: a reader sees nothing of them at all. */
  it('phaseBarWithoutPhasesForAReaderTest', async () => {
    await render(READER, ['PROJECT', 'TICKET'])

    expect(text()).not.toContain('Phase')
    expect(buttons()).not.toContain('Phasen einteilen')
  })

  /** Whoever may change the project gets one quiet way to the first phase. */
  it('phaseBarWithoutPhasesForAWriterTest', async () => {
    await render()

    expect(bar()).toBeNull()
    expect(buttons()).toContain('Phasen einteilen')
    expect(text()).not.toContain('Fertig')
  })

  it('phaseBarWithOnePhaseTest', async () => {
    phases = [{ ...LAUNCH, current: true }]
    await render(READER)

    expect(steps()).toHaveLength(1)
    expect(steps()[0].getAttribute('aria-current')).toBe('step')
    expect(text()).toContain('Aktuell: Einführung · 0 von 1 abgeschlossen')
  })

  /** Ticked, current, overdue: each in words, so nothing hangs on a colour. */
  it('phaseBarWithThreePhasesTest', async () => {
    phases = [CONCEPT, BUILD, LAUNCH]
    await render(READER)

    expect(steps().map((step) => step.textContent)).toEqual([
      'KonzeptAbgeschlossen · 02.11. – 27.11.2026',
      'UmsetzungAktuell, überfällig · 30.11. – 18.12.2026',
      'EinführungOffen',
    ])
    expect(steps().map((step) => step.getAttribute('aria-current'))).toEqual([null, 'step', null])
    expect(bar()?.tagName).toBe('OL')
    expect(buttons()).not.toContain('Bearbeiten')
  })

  /** Eight phases, and every one completed: then there is no current one, and it says so. */
  it('phaseBarWithEightPhasesTest', async () => {
    phases = Array.from({ length: 8 }, (_, index) => ({
      ...CONCEPT,
      id: 100 + index,
      name: `Etappe ${index + 1}`,
    }))
    await render(READER)

    expect(steps()).toHaveLength(8)
    expect(steps().at(-1)?.textContent).toContain('Etappe 8')
    expect(text()).toContain('Alle 8 Phasen abgeschlossen')
    expect(container.querySelector('[aria-current="step"]')).toBeNull()
  })

  /** Without the ticket module nothing about tickets is asked, and a phase leads nowhere. */
  it('phaseBarWithoutTheTicketModuleTest', async () => {
    phases = [CONCEPT, BUILD]
    await render(['PROJECT_READ', 'TICKET_READ'], ['PROJECT'])

    expect(requests.some(({ url }) => url.includes('/tickets/'))).toBe(false)
    expect(bar()?.querySelector('a')).toBeNull()
    expect(text()).not.toContain('erledigt')
  })

  it('phaseBarWithoutTheRightOnTicketsTest', async () => {
    phases = [CONCEPT, BUILD]
    await render(READER, ['PROJECT', 'TICKET'])

    expect(requests.some(({ url }) => url.includes('/tickets/'))).toBe(false)
  })

  /** With both, each phase counts its tickets and leads to the board of them. */
  it('phaseBarWithTicketsTest', async () => {
    phases = [CONCEPT, BUILD]
    totals = [
      { phaseId: 41, name: 'Konzept', tickets: 4, done: 4 },
      { phaseId: 42, name: 'Umsetzung', tickets: 5, done: 3 },
      { tickets: 3, done: 0 },
    ]
    await render(['PROJECT_READ', 'TICKET_READ'], ['PROJECT', 'TICKET'])

    expect(steps()[1].textContent).toContain('3 von 5 erledigt')
    expect(text()).toContain('7 von 12 Tickets erledigt')
    const links = [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'))
    expect(links).toContain('/tickets?projekt=5&phase=42&ansicht=board')
    expect(links).toContain('/tickets?projekt=5&phase=ohne&ansicht=board')
    expect(text()).toContain('3 Tickets ohne Phase')
  })

  /** A project without a single ticket says nothing about tickets, not «Keine Tickets» each time. */
  it('phaseBarWithoutAnyTicketTest', async () => {
    phases = [CONCEPT, BUILD]
    totals = [
      { phaseId: 41, name: 'Konzept', tickets: 0, done: 0 },
      { phaseId: 42, name: 'Umsetzung', tickets: 0, done: 0 },
      { tickets: 0, done: 0 },
    ]
    await render(['PROJECT_READ', 'TICKET_READ'], ['PROJECT', 'TICKET'])

    expect(text()).not.toContain('Keine Tickets')
    expect(text()).not.toContain('erledigt')
    expect(bar()?.querySelectorAll('a')).toHaveLength(2)
  })

  /** An archived project is read only, its phases as well. */
  it('phaseBarOfAnArchivedProjectTest', async () => {
    phases = [CONCEPT, BUILD]
    project = { ...PROJECT, status: 'ARCHIVED' }
    await render()

    expect(steps()).toHaveLength(2)
    expect(buttons()).not.toContain('Bearbeiten')
  })
})

describe('keeping the phases', () => {
  it('addPhasesTest', async () => {
    await render()
    await press('Phasen einteilen')

    expect(document.activeElement).toBe(control('Neue Phase'))
    await type('Neue Phase', 'Konzept')
    await type('Ende', '2026-11-27')
    await press('Hinzufügen')
    await type('Neue Phase', 'Umsetzung')
    await act(async () => {
      control('Neue Phase').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await settle()

    expect(written().map(({ body }) => body)).toEqual([
      { name: 'Konzept', startDate: null, endDate: '2026-11-27', lockVersion: null },
      { name: 'Umsetzung', startDate: null, endDate: null, lockVersion: null },
    ])
    expect(control('Neue Phase').value).toBe('')
    await press('Fertig')
    expect(steps()).toHaveLength(2)
    expect(document.activeElement?.textContent).toBe('Bearbeiten')
  })

  it('addPhaseWithoutANameTest', async () => {
    await render()
    await press('Phasen einteilen')

    await press('Hinzufügen')

    expect(written()).toEqual([])
    expect(control('Neue Phase').getAttribute('aria-invalid')).toBe('true')
    expect(text()).toContain('Eine Phase braucht einen Namen.')
  })

  /** A name that is taken is the backend's to say, at the field. */
  it('addPhaseWithATakenNameTest', async () => {
    phases = [CONCEPT]
    refusal = {
      status: 400,
      body: {
        detail: 'Die Phase «Konzept» gibt es an diesem Projekt schon.',
        errors: [{ field: 'name', message: 'Die Phase «Konzept» gibt es an diesem Projekt schon.' }],
      },
    }
    await render()
    await press('Bearbeiten')

    await type('Neue Phase', 'konzept')
    await press('Hinzufügen')

    expect(control('Neue Phase').getAttribute('aria-invalid')).toBe('true')
    expect(text()).toContain('Die Phase «Konzept» gibt es an diesem Projekt schon.')
    expect(control('Neue Phase').value).toBe('konzept')
  })

  /** Thirty is the most; the fields for another are gone. */
  it('addPhaseAtTheLimitTest', async () => {
    phases = Array.from({ length: 30 }, (_, index) => ({ ...LAUNCH, id: 100 + index, name: `P${index}` }))
    await render()
    await press('Bearbeiten')

    expect(text()).toContain('Ein Projekt hat höchstens 30 Phasen.')
    expect(buttons()).not.toContain('Hinzufügen')
  })

  it('renamePhaseTest', async () => {
    phases = [CONCEPT, BUILD]
    await render()
    await press('Bearbeiten')

    await fromMenu('Umsetzung', 'Bearbeiten')
    await type('Name der Phase «Umsetzung»', 'Bau')
    await press('Übernehmen')

    expect(written()).toEqual([
      {
        url: '/api/tenants/1/projects/5/phases/42',
        method: 'PUT',
        body: { name: 'Bau', startDate: '2026-11-30', endDate: '2026-12-18', lockVersion: 0 },
      },
    ])
    expect(text()).toContain('Bau')
  })

  /** Somebody else changed the phase meanwhile: the conflict is said, nothing typed is lost. */
  it('renamePhaseOnAStaleStateTest', async () => {
    phases = [BUILD]
    refusal = { status: 409, body: { detail: 'Die Phase «Umsetzung» wurde inzwischen geändert.' } }
    await render()
    await press('Bearbeiten')
    await fromMenu('Umsetzung', 'Bearbeiten')
    await type('Name der Phase «Umsetzung»', 'Bau')

    await press('Übernehmen')

    expect(text()).toContain('Die Phase «Umsetzung» wurde inzwischen geändert.')
    expect(control('Name der Phase «Umsetzung»').value).toBe('Bau')
  })

  it('completeAndReopenPhaseTest', async () => {
    phases = [CONCEPT, BUILD]
    await render()
    await press('Bearbeiten')

    await press('«Umsetzung» abschliessen')
    await press('«Konzept» wieder öffnen')

    expect(written().map(({ url, body }) => [url.split('/phases/')[1], body])).toEqual([
      ['42/complete', { lockVersion: 0 }],
      ['41/reopen', { lockVersion: 1 }],
    ])
  })

  /** Completing holds nothing up; whoever may know is told what is still open. */
  it('completePhaseWithOpenTicketsTest', async () => {
    phases = [CONCEPT, BUILD]
    totals = [
      { phaseId: 41, name: 'Konzept', tickets: 1, done: 1 },
      { phaseId: 42, name: 'Umsetzung', tickets: 5, done: 3 },
      { tickets: 0, done: 0 },
    ]
    await render([...WRITER, 'TICKET_READ'], ['PROJECT', 'TICKET'])
    await press('Bearbeiten')

    await press('«Umsetzung» abschliessen')

    expect(text()).toContain('«Umsetzung» ist abgeschlossen. 2 Tickets darin sind noch nicht erledigt.')
  })

  it('completePhaseWithoutKnowingTheTicketsTest', async () => {
    phases = [BUILD]
    await render()
    await press('Bearbeiten')

    await press('«Umsetzung» abschliessen')

    expect(text()).not.toContain('noch nicht erledigt')
  })

  it('movePhaseTest', async () => {
    phases = [CONCEPT, BUILD, LAUNCH]
    await render()
    await press('Bearbeiten')

    await press('Einführung nach oben')
    await press('Einführung nach oben')

    expect(written().map(({ body }) => body)).toEqual([
      { phaseIds: [41, 43, 42] },
      { phaseIds: [43, 41, 42] },
    ])
  })

  /** The first one moves no further to the front. */
  it('movePhaseAtTheEndsTest', async () => {
    phases = [CONCEPT, BUILD]
    await render()
    await press('Bearbeiten')

    const up = document.querySelector<HTMLButtonElement>('button[aria-label="Konzept nach oben"]')
    const down = document.querySelector<HTMLButtonElement>('button[aria-label="Umsetzung nach unten"]')
    expect(up?.disabled).toBe(true)
    expect(down?.disabled).toBe(true)
  })

  it('deletePhaseTest', async () => {
    phases = [CONCEPT, BUILD]
    await render()
    await press('Bearbeiten')

    await fromMenu('Konzept', 'Löschen')
    await press('Löschen')

    expect(written()).toEqual([{ url: '/api/tenants/1/projects/5/phases/41', method: 'DELETE', body: {} }])
    expect(bar()?.textContent).not.toContain('Konzept')
    expect(bar()?.textContent).toContain('Umsetzung')
  })

  /** Tickets hold the phase: the sentence of the backend says how many and what to do. */
  it('deletePhaseWithTicketsTest', async () => {
    phases = [CONCEPT, BUILD]
    const said =
      'An dieser Phase hängen 3 Tickets, davon 1 verworfen. Erst in eine andere Phase oder auf «Ohne Phase» verschieben, dann löschen.'
    refusal = { status: 409, body: { detail: said } }
    await render()
    await press('Bearbeiten')

    await fromMenu('Konzept', 'Löschen')
    await press('Löschen')

    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(said)
  })
})

describe('what is typed and not saved', () => {
  /** «Fertig» does not throw a typed phase away: it points at it. */
  it('finishWithATypedPhaseTest', async () => {
    await render()
    await press('Phasen einteilen')
    await type('Neue Phase', 'Konzept')

    await press('Fertig')

    expect(text()).toContain('Diese Phase ist noch nicht gespeichert.')
    expect(document.activeElement).toBe(control('Neue Phase'))
  })

  /** «Speichern» saves the project and stays while a phase is typed: one question for the mask. */
  it('saveTheProjectWithATypedPhaseTest', async () => {
    await render()
    await type('Name', 'Website neu')
    await press('Phasen einteilen')
    await type('Neue Phase', 'Konzept')

    await press('Speichern')

    expect(written().map(({ url, method }) => [method, url])).toEqual([['PUT', '/api/tenants/1/projects/5']])
    expect(text()).toContain('Das Projekt ist gespeichert, diese Phase noch nicht.')
    expect(container.querySelector('[data-address]')?.textContent).toBe('/projekte/5')
  })

  it('leaveWithATypedPhaseTest', async () => {
    await render()
    await press('Phasen einteilen')
    await type('Neue Phase', 'Konzept')

    const back = [...container.querySelectorAll('a')].find((link) => link.textContent?.includes('Projekte'))
    await act(async () => back?.click())
    await settle()

    expect(text()).toContain('Änderungen verwerfen?')
  })

  it('leaveWithNothingTypedTest', async () => {
    phases = [CONCEPT]
    await render()
    await press('Bearbeiten')

    const back = [...container.querySelectorAll('a')].find((link) => link.textContent?.includes('Projekte'))
    await act(async () => back?.click())
    await settle()

    expect(text()).not.toContain('Änderungen verwerfen?')
  })
})
