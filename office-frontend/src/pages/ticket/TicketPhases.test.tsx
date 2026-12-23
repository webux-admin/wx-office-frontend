// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { optionText, shownOptions } from '../../components/choiceTesting'
import { rememberTicketView } from '../../lib/ticket'
import type { Project, TicketRow } from '../../lib/types'
import { ProjectTickets } from '../project/ProjectTickets'
import { TicketListPage } from '../TicketListPage'
import { TicketPage } from '../TicketPage'
import { BUILD, CONCEPT, LAUNCH, LOGO, READ, TEXTS, WRITE, ticketStage } from './ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The tickets and the phases of a project: filter, choice, quick ticket and moving (#193). */

const stage = ticketStage()

const WEBSITE_PROJECT: Project = {
  id: 12,
  projectNumber: 'P-00012',
  name: 'Website',
  partnerId: 11,
  status: 'ACTIVE',
}

/** A ticket in the current phase. */
const IN_BUILD: TicketRow = {
  ...TEXTS,
  id: 10,
  ticketNumber: 'T-00010',
  title: 'Formular bauen',
  status: 'OPEN',
  phaseId: 42,
  phaseName: 'Umsetzung',
}

const renderList = (path: string, permissions = WRITE) =>
  stage.render(
    <Routes>
      <Route path="/tickets" element={<TicketListPage />} />
      <Route path="/tickets/:id" element={<p>Maske</p>} />
    </Routes>,
    path,
    permissions,
  )

const renderRegister = (permissions = WRITE) =>
  stage.render(
    <Routes>
      <Route
        path="/projekte/:id"
        element={<ProjectTickets tenantId={1} project={WEBSITE_PROJECT} />}
      />
    </Routes>,
    '/projekte/12?register=tickets',
    permissions,
  )

const renderMask = (id: number) =>
  stage.render(
    <Routes>
      <Route path="/tickets/:id" element={<TicketPage />} />
      <Route path="/tickets" element={<p>Liste</p>} />
    </Routes>,
    `/tickets/${id}`,
  )

const fieldNamed = (label: string) => {
  try {
    return stage.field(label)
  } catch {
    return null
  }
}

/** What a choice field offers, opened by typing nothing into it. */
async function offered(label: string): Promise<string[]> {
  await act(async () => {
    stage.field(label).focus()
    stage.field(label).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  await stage.settle()
  const shown = shownOptions().map(optionText)
  await stage.key('Escape')
  return shown
}

beforeEach(() => rememberTicketView('board'))

describe('the filter «Phase»', () => {
  /** A phase belongs to one project: without a chosen one there is nothing to choose from. */
  it('phaseFilterNeedsAProjectTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD, LAUNCH])
    stage.holds([LOGO])

    await renderList('/tickets')

    expect(fieldNamed('Phase')).toBeNull()
    expect(stage.requests().some(({ url }) => url.includes('/lookups/phases'))).toBe(false)
  })

  it('phaseFilterOnTheBoardTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD, LAUNCH])
    stage.holds([LOGO, IN_BUILD])
    await renderList('/tickets?projekt=12')

    await stage.choose('Phase', 'Umsetzung (aktuell)')

    expect(stage.boardAsked()).toBe('projectId=12&phaseId=42')
    expect(stage.address()).toBe('/tickets?projekt=12&phase=42')

    await stage.choose('Phase', 'Ohne Phase')
    expect(stage.boardAsked()).toBe('projectId=12&withoutPhase=true')
    expect(stage.address()).toBe('/tickets?projekt=12&phase=ohne')
  })

  it('phaseFilterOffersEveryPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD, LAUNCH])
    await renderList('/tickets?projekt=12')

    expect(await offered('Phase')).toEqual([
      'Alle',
      'Konzept (abgeschlossen)',
      'Umsetzung (aktuell)',
      'Einführung',
      'Ohne Phase',
    ])
  })

  /** The bar on the project links here: the address alone narrows the board. */
  it('phaseFilterFromTheAddressTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    await renderList('/tickets?projekt=12&phase=42&ansicht=board')

    expect(stage.boardAsked()).toBe('projectId=12&phaseId=42')
    expect((stage.field('Phase') as HTMLInputElement).value).toBe('Umsetzung (aktuell)')
  })

  /** Another project has other phases: the one chosen goes with the project it was chosen with. */
  it('phaseFilterClearedWithTheProjectTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    await renderList('/tickets?projekt=12&phase=42&ansicht=liste')

    await stage.press('Filter zurücksetzen')

    expect(stage.address()).toBe('/tickets?ansicht=liste')
    expect(fieldNamed('Phase')).toBeNull()
  })

  it('phaseFilterOnTheRegisterTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    stage.holds([LOGO, IN_BUILD])
    await renderRegister()

    await stage.choose('Phase', 'Ohne Phase')

    expect(stage.boardAsked()).toBe('projectId=12&withoutPhase=true')
    expect(stage.buttons()).toContain('Filter zurücksetzen')
  })

  /** A project without phases looks as before. */
  it('phaseFilterOfAProjectWithoutPhasesTest', async () => {
    stage.holds([LOGO])
    await renderRegister()

    expect(fieldNamed('Phase')).toBeNull()
  })
})

describe('the quick ticket in a phase', () => {
  const add = () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Ticket direkt erfassen"]')

  it('quickTicketInThePhaseOfTheBoardTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    await renderList('/tickets?projekt=12&phase=42&ansicht=board')
    await act(async () => add()?.click())

    expect(stage.text()).toContain('Kommt in die Phase «Umsetzung».')
    await stage.type('Titel', 'Kontaktformular')
    await stage.key('Enter')

    expect(stage.written()[0].body).toMatchObject({ projectId: 12, phaseId: 42 })
  })

  it('quickTicketOnABoardWithoutPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    await renderList('/tickets?projekt=12&phase=ohne&ansicht=board')
    await act(async () => add()?.click())

    expect(stage.text()).not.toContain('Kommt in die Phase')
    await stage.type('Titel', 'Kontaktformular')
    await stage.key('Enter')

    expect(stage.written()[0].body).toMatchObject({ projectId: 12, phaseId: null })
  })

  /** A completed phase takes no new ticket: its board offers none rather than one refused. */
  it('quickTicketOnACompletedPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    await renderList('/tickets?projekt=12&phase=41&ansicht=board')

    expect(add()).toBeNull()
  })
})

describe('«Neues Ticket» and the phase', () => {
  it('newTicketStartsInTheCurrentPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD, LAUNCH])
    stage.holds([LOGO])
    await renderRegister()

    await stage.press('Neues Ticket')
    expect((stage.field('Phase') as HTMLInputElement).value).toBe('Umsetzung (aktuell)')
    // Opened from the project, the current phase is no change to lose: closing asks nothing.
    await stage.press('Abbrechen')
    expect(stage.text()).not.toContain('Änderungen verwerfen?')
  })

  /** A completed phase is no choice; whoever takes the phase out keeps it empty. */
  it('newTicketWithoutPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD, LAUNCH])
    await renderRegister()
    await stage.press('Neues Ticket')

    expect(await offered('Phase')).toEqual(['Ohne Phase', 'Umsetzung (aktuell)', 'Einführung'])
    await stage.choose('Phase', 'Ohne Phase')
    await stage.type('Titel', 'Favicon')
    await stage.press('Speichern und nächstes')
    await stage.type('Titel', 'Impressum')
    await stage.press('Speichern')

    expect(stage.written().map(({ body }) => (body as { phaseId: unknown }).phaseId)).toEqual([
      null,
      null,
    ])
  })

  it('newTicketChoosesTheProjectAndItsPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    await renderList('/tickets?ansicht=liste')
    await stage.press('Neues Ticket')
    expect(fieldNamed('Phase')).toBeNull()

    await stage.type('Titel', 'Favicon')
    await stage.choose('Projekt', 'P-00012 Website')
    await stage.press('Speichern')

    expect(stage.written()[0].body).toMatchObject({ projectId: 12, phaseId: 42 })
  })

  /** A project without phases asks nothing about them. */
  it('newTicketOnAProjectWithoutPhasesTest', async () => {
    await renderRegister()
    await stage.press('Neues Ticket')

    expect(fieldNamed('Phase')).toBeNull()
    await stage.type('Titel', 'Favicon')
    await stage.press('Speichern')
    expect(stage.written()[0].body).toMatchObject({ phaseId: null })
  })

  /** The backend refuses a phase completed since the dialog opened: at the field. */
  it('newTicketInAPhaseCompletedMeanwhileTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    await renderRegister()
    await stage.press('Neues Ticket')
    stage.refuse(400, {
      detail: 'Die Phase «Umsetzung» ist abgeschlossen und nimmt keine Tickets mehr auf.',
      errors: [{ field: 'phaseId', message: 'Die Phase «Umsetzung» ist abgeschlossen und nimmt keine Tickets mehr auf.' }],
    })

    await stage.type('Titel', 'Favicon')
    await stage.press('Speichern')

    expect(stage.field('Phase').getAttribute('aria-invalid')).toBe('true')
    expect(stage.dialog()?.textContent).toContain('ist abgeschlossen und nimmt keine Tickets mehr auf.')
  })
})

describe('the phase on the mask', () => {
  it('ticketMaskShowsThePhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD, LAUNCH])
    stage.holds([IN_BUILD])
    await renderMask(10)

    expect((stage.field('Phase') as HTMLInputElement).value).toBe('Umsetzung (aktuell)')
    await stage.choose('Phase', 'Einführung')
    await stage.press('Speichern')

    expect(stage.written()[0].body).toMatchObject({ phaseId: 43, lockVersion: IN_BUILD.lockVersion })
  })

  /** One that stands in a completed phase keeps it, also when it is saved for another reason. */
  it('ticketMaskKeepsACompletedPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD])
    stage.holds([{ ...IN_BUILD, phaseId: 41, phaseName: 'Konzept' }])
    await renderMask(10)

    expect((stage.field('Phase') as HTMLInputElement).value).toBe('Konzept (abgeschlossen)')
    await stage.type('Titel', 'Formular bauen, neu')
    await stage.press('Speichern')

    expect(stage.written()[0].body).toMatchObject({ phaseId: 41 })
  })

  it('ticketMaskWithoutPhasesTest', async () => {
    stage.holds([LOGO])
    await renderMask(7)

    expect(fieldNamed('Phase')).toBeNull()
  })
})

describe('«In Phase verschieben …»', () => {
  beforeEach(() => rememberTicketView('liste'))

  it('moveToPhaseTest', async () => {
    stage.holdsPhases([CONCEPT, BUILD, LAUNCH])
    stage.holds([LOGO, IN_BUILD])
    await renderRegister()

    await stage.tick('Ticket T-00007 markieren')
    await stage.tick('Ticket T-00010 markieren')
    await stage.press('In Phase verschieben …')
    expect(await offered('Phase')).toEqual(['Ohne Phase', 'Umsetzung (aktuell)', 'Einführung'])
    await stage.choose('Phase', 'Einführung')
    await stage.press('Verschieben')

    expect(stage.written()).toEqual([
      { method: 'POST', url: '/api/tenants/1/tickets/phase', body: { ticketIds: [7, 10], phaseId: 43 } },
    ])
    expect(stage.text()).toContain('2 Tickets sind in der Phase «Einführung».')
  })

  it('moveToPhaseOutOfAnyTest', async () => {
    stage.holdsPhases([BUILD])
    stage.holds([IN_BUILD])
    await renderRegister()

    await stage.tick('Ticket T-00010 markieren')
    await stage.press('In Phase verschieben …')
    await stage.press('Verschieben')
    expect(stage.dialog()?.textContent).toContain('Eine Phase oder «Ohne Phase» wählen.')
    await stage.choose('Phase', 'Ohne Phase')
    await stage.press('Verschieben')

    expect(stage.written()[0].body).toEqual({ ticketIds: [10], phaseId: null })
    expect(stage.text()).toContain('1 Ticket ist ohne Phase.')
  })

  /** A phase belongs to one project: the list of every project offers no such step. */
  it('moveToPhaseNotAcrossProjectsTest', async () => {
    stage.holdsPhases([BUILD])
    stage.holds([LOGO, IN_BUILD])
    await renderList('/tickets?ansicht=liste')

    expect(stage.buttons()).not.toContain('In Phase verschieben …')
    expect(stage.buttons()).toContain('Zuweisen an …')
  })

  it('moveToPhaseWithoutTheRightTest', async () => {
    stage.holdsPhases([BUILD])
    stage.holds([IN_BUILD])
    await renderRegister(READ)

    expect(stage.buttons()).not.toContain('In Phase verschieben …')
  })

  /** On the register the phase has a column, as long as a row of the page stands in one. */
  it('phaseColumnTest', async () => {
    stage.holdsPhases([BUILD])
    stage.holds([LOGO, IN_BUILD])
    await renderRegister()

    expect(stage.cells().map((row) => row.includes('Umsetzung'))).toContain(true)
    expect([...document.querySelectorAll('th')].map((cell) => cell.textContent)).toContain('Phase')
  })

  it('phaseColumnWithoutAnyPhaseTest', async () => {
    stage.holdsPhases([BUILD])
    stage.holds([LOGO])
    await renderRegister()

    expect([...document.querySelectorAll('th')].map((cell) => cell.textContent)).not.toContain('Phase')
  })
})
