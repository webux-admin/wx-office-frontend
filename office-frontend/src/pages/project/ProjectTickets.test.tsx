// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { rememberTicketView } from '../../lib/ticket'
import type { Project, ProjectStatus } from '../../lib/types'
import { LOGO, READ, TEXTS, WRITE, ticketStage } from '../ticket/ticketTesting'
import { ProjectTickets } from './ProjectTickets'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const PROJECT: Project = {
  id: 12,
  projectNumber: 'P-00012',
  name: 'Website',
  partnerId: 11,
  customerName: 'Bäckerei Huber AG',
  status: 'ACTIVE',
}

const stage = ticketStage()

beforeEach(() => rememberTicketView('liste'))

const render = (status: ProjectStatus = 'ACTIVE', permissions = WRITE) =>
  stage.render(
    <Routes>
      <Route
        path="/projekte/:id"
        element={<ProjectTickets tenantId={1} project={{ ...PROJECT, status }} />}
      />
      <Route path="/tickets/:id" element={<p>Maske</p>} />
    </Routes>,
    '/projekte/12?register=tickets',
    permissions,
  )

describe('ProjectTickets', () => {
  /** The same list for one project: no column and no filter for what is given. */
  it('projectTicketsTest', async () => {
    stage.holds([LOGO, TEXTS])
    await render()

    expect(stage.listAsked()).toBe('projectId=12&page=0&size=50')
    expect(document.querySelector('thead')?.textContent).not.toContain('Projekt')
    expect(stage.cells().map((row) => row[2])).toEqual(['Logo ersetzen', 'Texte prüfen'])
    expect(() => stage.field('Projekt')).toThrow()
  })

  /** The filter stays with the register; the address belongs to the project. */
  it('projectTicketsFilterTest', async () => {
    await render()

    await stage.choose('Status', 'alle')
    await stage.type('Suchen', 'logo')
    await stage.settle(400)

    expect(stage.listAsked()).toBe(
      'projectId=12&status=OPEN&status=IN_PROGRESS&status=IN_REVIEW&status=DONE&status=DISCARDED&search=logo&page=0&size=50',
    )
    expect(stage.address()).toBe('/projekte/12?register=tickets')
    expect(stage.text()).toContain('Nichts gefunden')
  })

  /** Resetting keeps the project, which nobody chose here. */
  it('projectTicketsResetTest', async () => {
    await render()
    await stage.choose('Priorität', 'LOW')

    await stage.press('Filter zurücksetzen')

    expect(stage.listAsked()).toBe('projectId=12&page=0&size=50')
  })

  it('projectTicketsNewTicketTest', async () => {
    await render()

    await stage.press('Neues Ticket')
    expect(stage.dialog()?.textContent).toContain('P-00012 Website')
    await stage.type('Titel', 'Favicon fehlt')
    await stage.press('Speichern')

    expect(stage.written()).toHaveLength(1)
    expect(stage.written()[0].body).toMatchObject({ projectId: 12, title: 'Favicon fehlt' })
    expect(stage.text()).toContain('T-00021 «Favicon fehlt» ist erfasst.')
  })

  it('projectTicketsAssignTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.tick('Ticket T-00007 markieren')
    await stage.press('Zuweisen an …')
    await stage.choose('Zuweisen an', 'Anna Meier')
    await stage.press('Zuweisen')

    expect(stage.written()[0].body).toEqual({ ticketIds: [7], assigneeUserId: 31 })
  })

  /** A completed project takes no new ticket; what stands on it is still worked on. */
  it('projectTicketsOfACompletedProjectTest', async () => {
    stage.holds([LOGO])
    await render('COMPLETED')

    expect(stage.buttons()).not.toContain('Neues Ticket')
    expect(stage.buttons()).toContain('Zuweisen an …')
  })

  it('projectTicketsWithReadOnlyTest', async () => {
    await render('ACTIVE', READ)

    expect(stage.text()).toContain('Nichts zu tun')
    expect(stage.buttons()).not.toContain('Neues Ticket')
    expect(stage.buttons()).not.toContain('Zuweisen an …')
  })
})

describe('the board of a project', () => {
  beforeEach(() => rememberTicketView('board'))

  const columns = () => document.querySelectorAll('[data-column]').length

  async function switchTo(label: string) {
    const option = [...document.querySelectorAll('label')].find(
      (entry) => entry.textContent === label,
    )
    await act(async () => option?.click())
    await stage.settle()
  }

  /** No card and no field says which project it is: the page does. */
  it('projectTicketsBoardTest', async () => {
    stage.holds([LOGO])
    await render()

    expect(stage.boardAsked()).toBe('projectId=12')
    expect(columns()).toBe(4)
    expect(document.querySelector('[data-ticket="7"]')?.textContent).not.toContain('Website')
    expect(() => stage.field('Projekt')).toThrow()

    await act(async () => {
      document.querySelector<HTMLButtonElement>('[aria-label="Ticket direkt erfassen"]')?.click()
    })
    await stage.type('Titel', 'Favicon fehlt')
    await act(async () => {
      stage
        .field('Titel')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await stage.settle()
    expect(stage.written()[0].body).toMatchObject({ projectId: 12, title: 'Favicon fehlt' })
  })

  /** The view stands beside the register, so a reload opens both again. */
  it('projectTicketsSwitchTest', async () => {
    await render()

    await switchTo('Liste')
    expect(stage.address()).toBe('/projekte/12?register=tickets&ansicht=liste')
    expect(columns()).toBe(0)

    await switchTo('Board')
    expect(stage.address()).toBe('/projekte/12?register=tickets&ansicht=board')
    expect(columns()).toBe(4)
  })

  it('projectTicketsOlderOnesTest', async () => {
    await render()

    await stage.press('Ältere in der Liste')

    expect(stage.address()).toBe('/projekte/12?register=tickets&ansicht=liste')
    expect(stage.listAsked()).toBe('projectId=12&status=DONE&page=0&size=50')
    expect((stage.field('Status') as HTMLSelectElement).value).toBe('DONE')
  })

  /** A completed project takes nothing new; its cards still move. */
  it('projectTicketsBoardOfACompletedProjectTest', async () => {
    stage.holds([LOGO])
    await render('COMPLETED')

    expect(document.querySelector('[aria-label="Ticket direkt erfassen"]')).toBeNull()
    expect(document.querySelector('[aria-label="Aktionen zu T-00007"]')).not.toBeNull()
  })

  it('projectTicketsBoardWithReadOnlyTest', async () => {
    stage.holds([LOGO])
    await render('ACTIVE', READ)

    expect(columns()).toBe(4)
    expect(document.querySelector('[aria-label="Aktionen zu T-00007"]')).toBeNull()
  })
})
