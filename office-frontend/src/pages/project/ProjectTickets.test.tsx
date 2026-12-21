// @vitest-environment jsdom
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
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
