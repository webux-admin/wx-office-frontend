// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { useNavCounters } from '../layout/useNavCounters'
import { TicketPage } from './TicketPage'
import {
  LOGO,
  OLD,
  READ,
  TEXTS,
  WRITE,
  mineOf,
  ticketOf,
  ticketStage,
} from './ticket/ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

const render = (path = '/tickets/7', permissions = WRITE) =>
  stage.render(
    <Routes>
      <Route path="/tickets" element={<p>Liste</p>} />
      <Route path="/tickets/:id" element={<TicketPage />} />
    </Routes>,
    path,
    permissions,
  )

const value = (label: string) => (stage.field(label) as HTMLInputElement).value
const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? ''

/** The number the menu shows, as it stands beside every page. */
function Menu() {
  return <output>{useNavCounters(1, 'MY_TICKETS').MY_TICKETS}</output>
}

describe('opening a ticket', () => {
  /** It is not new any more, and the number in the menu goes without a reload. */
  it('ticketPageTakesTheNumberAwayTest', async () => {
    stage.holdsMine([mineOf(LOGO), mineOf(TEXTS)])
    await stage.render(
      <>
        <Menu />
        <Routes>
          <Route path="/tickets/:id" element={<TicketPage />} />
        </Routes>
      </>,
      '/tickets/7',
      READ,
    )

    expect(stage.opened()).toEqual([7])
    expect(document.querySelector('output')?.textContent).toBe('1')
    // Opening it changed nothing about the ticket, and asked for nothing but the number again.
    expect(stage.written()).toEqual([])
    expect(stage.tickets()[0].lockVersion).toBe(LOGO.lockVersion)
    expect(stage.requests().filter(({ url }) => url.endsWith('/tickets/7'))).toHaveLength(1)
  })

  /** Sent whoever it belongs to: only the backend knows whose it is by now. */
  it('ticketPageOfSomebodyElseTest', async () => {
    stage.holds([TEXTS])
    await render('/tickets/8')

    expect(stage.opened()).toEqual([8])
  })

  it('ticketPageThatIsNotThereTest', async () => {
    await render()

    expect(stage.opened()).toEqual([])
    expect(alertText()).toContain('Nicht gefunden')
  })

  /** Nobody has to know: the ticket stays new until it is opened again. */
  it('ticketPageWhenOpeningIsNotNotedTest', async () => {
    const { fetch } = globalThis
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url.endsWith('/seen') ? Promise.reject(new Error('Netz weg')) : fetch(url, init),
    )
    stage.holds([LOGO])
    await render()

    expect(value('Titel')).toBe('Logo ersetzen')
    expect(alertText()).toBe('')
  })
})

describe('TicketPage', () => {
  it('ticketPageTest', async () => {
    stage.holds([ticketOf(LOGO, { description: 'Das **neue** Logo' })])
    await render()

    expect(document.querySelector('h1')?.textContent).toBe('Logo ersetzen')
    expect(stage.text()).toContain('T-00007')
    expect(stage.text()).toContain('überfällig')
    expect(value('Titel')).toBe('Logo ersetzen')
    expect(value('Status')).toBe('OPEN')
    expect(value('Zugewiesen')).toBe('Niemand')
    expect(value('Priorität')).toBe('URGENT')
    expect(value('Termin')).toBe('2026-12-01')
    expect(value('Art')).toBe('BUG')
    expect(value('Kunde')).toBe('Muster AG')
    expect(value('Projekt')).toBe('P-00012 Website')
    expect(stage.text()).toContain('von Mara Muster')
  })

  it('ticketPageSavesTheDetailsTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.type('Titel', 'Logo tauschen')
    await stage.type('Beschreibung', 'Aus dem neuen Handbuch')
    await stage.choose('Zugewiesen', 'Anna Meier')
    await stage.type('Termin', '')
    await stage.press('Speichern')

    expect(stage.written()).toEqual([
      {
        method: 'PUT',
        url: '/api/tenants/1/tickets/7',
        body: {
          partnerId: null,
          projectId: 12,
          phaseId: null,
          title: 'Logo tauschen',
          description: 'Aus dem neuen Handbuch',
          type: 'BUG',
          priority: 'URGENT',
          assigneeUserId: 31,
          dueDate: null,
          lockVersion: 3,
        },
      },
    ])
    expect(stage.address()).toBe('/tickets')
  })

  /** Another customer gives the project up, which is not theirs. */
  it('ticketPageOfAnotherCustomerTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.choose('Kunde', 'Beispiel GmbH')
    expect(value('Projekt')).toBe('')
    await stage.press('Speichern')

    expect(stage.written()).toHaveLength(1)
    expect(stage.written()[0].body).toMatchObject({ partnerId: 14, projectId: null, phaseId: null })
  })

  /** Without its project the ticket stays with the customer it was for. */
  it('ticketPageLeavesTheProjectTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.type('Projekt', '')
    expect(value('Kunde')).toBe('Muster AG')
    await stage.press('Speichern')

    expect(stage.written()[0].body).toMatchObject({ partnerId: 11, projectId: null })
  })

  it('ticketPageOfAnInternalProjectTest', async () => {
    stage.holds([
      {
        ...LOGO,
        partnerId: null,
        customerName: null,
        projectId: 31,
        projectNumber: 'P-00031',
        projectName: 'Jahresabschluss',
      },
    ])
    await render()

    expect(value('Projekt')).toBe('P-00031 Jahresabschluss')
    expect(value('Kunde')).toBe('')
    expect((stage.field('Kunde') as HTMLInputElement).placeholder).toBe('Internes Projekt, kein Kunde')
  })

  /** The status is a step of its own and says where the ticket stood. */
  it('ticketPageSavesTheStatusAloneTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.choose('Status', 'DONE')
    expect(stage.written()).toEqual([])
    await stage.press('Speichern')

    expect(stage.written()).toEqual([
      { method: 'POST', url: '/api/tenants/1/tickets/7/status', body: { from: 'OPEN', to: 'DONE' } },
    ])
    expect(stage.address()).toBe('/tickets')
  })

  it('ticketPageSavesDetailsAndStatusTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.choose('Priorität', 'LOW')
    await stage.choose('Status', 'IN_PROGRESS')
    await stage.press('Speichern')

    expect(stage.written().map(({ method, url }) => `${method} ${url}`)).toEqual([
      'PUT /api/tenants/1/tickets/7',
      'POST /api/tenants/1/tickets/7/status',
    ])
    expect(stage.tickets()[0]).toMatchObject({ priority: 'LOW', status: 'IN_PROGRESS' })
  })

  it('ticketPageWithNothingChangedTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.press('Speichern')

    expect(stage.written()).toEqual([])
    expect(stage.address()).toBe('/tickets')
  })

  it('ticketPageWithoutATitleTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.type('Titel', ' ')
    await stage.press('Speichern')

    expect(stage.written()).toEqual([])
    expect(stage.text()).toContain('Ein Ticket braucht einen Titel.')
    expect(document.activeElement).toBe(stage.field('Titel'))
  })

  it('ticketPageAsksBeforeThrowingAwayTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Halb')

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await stage.settle()

    expect(stage.text()).toContain('Änderungen verwerfen?')
    expect(stage.address()).toBe('/tickets/7')
  })

  it('ticketPageOfNoTicketTest', async () => {
    await render('/tickets/99')

    expect(alertText()).toContain('Nicht gefunden.')
  })
})

describe('«Mir zuweisen»', () => {
  /** One press, stored at once; the title half typed stays where it is. */
  it('takeTicketTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Logo tauschen')

    await stage.press('Mir zuweisen')

    expect(stage.written()).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/tickets/assignments',
        body: { ticketIds: [7], assigneeUserId: 1 },
      },
    ])
    expect(stage.address()).toBe('/tickets/7')
    expect(value('Zugewiesen')).toBe('Mara Muster')
    expect(value('Titel')).toBe('Logo tauschen')
    expect(stage.buttons()).not.toContain('Mir zuweisen')

    // And the title is saved on the state the press left behind.
    await stage.press('Speichern')
    expect(stage.written().at(-1)?.body).toMatchObject({
      title: 'Logo tauschen',
      assigneeUserId: 1,
      lockVersion: 4,
    })
  })

  it('takeTicketRefusedTest', async () => {
    stage.holds([LOGO])
    await render()

    stage.refuse(400, { detail: 'Diese Person gibt es nicht.' })
    await stage.press('Mir zuweisen')

    expect(alertText()).toContain('Diese Person gibt es nicht.')
    expect(value('Zugewiesen')).toBe('Niemand')
  })
})

describe('somebody was faster', () => {
  const FASTER = 'Das Ticket T-00007 wurde inzwischen geändert. Neu laden und die Änderung wiederholen.'

  /** The other one changed another field: it is taken over, and the next press saves both. */
  it('ticketPageAfterAConflictElsewhereTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Logo tauschen')

    stage.changeElsewhere(7, { priority: 'LOW' })
    stage.refuse(409, { detail: FASTER })
    await stage.press('Speichern')

    expect(alertText()).toContain(FASTER)
    expect(value('Titel')).toBe('Logo tauschen')
    expect(value('Priorität')).toBe('LOW')
    await stage.press('Speichern')
    expect(stage.written().at(-1)?.body).toMatchObject({
      title: 'Logo tauschen',
      priority: 'LOW',
      lockVersion: 4,
    })
  })

  /** Both changed the title: what was typed stays, and only a deliberate press gives it up. */
  it('ticketPageAfterAConflictOnTheSameFieldTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Logo tauschen')

    stage.changeElsewhere(7, { title: 'Logo entfernen' })
    stage.refuse(409, { detail: FASTER })
    await stage.press('Speichern')
    expect(value('Titel')).toBe('Logo tauschen')

    await stage.press('Verwerfen und neu laden')
    expect(value('Titel')).toBe('Logo entfernen')
    expect(alertText()).toBe('')
  })

  /** Moved meanwhile: the mask shows where the ticket stands now. */
  it('ticketPageAfterAStatusConflictTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.choose('Status', 'IN_PROGRESS')

    stage.changeElsewhere(7, { status: 'DONE' })
    stage.refuse(409, { detail: 'Das Ticket T-00007 steht inzwischen auf «Erledigt».' })
    await stage.press('Speichern')

    expect(alertText()).toContain('steht inzwischen auf «Erledigt»')
    expect(stage.address()).toBe('/tickets/7')
  })
})

describe('saving details and status', () => {
  /** Text and status are two requests: when the second is refused, the first is stored. */
  it('ticketPageWithTheStatusRefusedAfterTheDetailsTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Logo tauschen')
    await stage.choose('Status', 'IN_PROGRESS')

    stage.refuse(409, { detail: 'Das Ticket T-00007 wurde inzwischen geändert.' }, 1)
    await stage.press('Speichern')

    expect(alertText()).toContain('T-00007 wurde inzwischen geändert')
    expect(stage.address()).toBe('/tickets/7')
    expect(stage.tickets()[0]).toMatchObject({ title: 'Logo tauschen', status: 'OPEN' })

    // What is stored is not sent a second time.
    await stage.press('Speichern')
    expect(stage.written().map(({ method }) => method)).toEqual(['PUT', 'POST', 'POST'])
    expect(stage.tickets()[0].status).toBe('IN_PROGRESS')
  })
})

describe('to be read only', () => {
  it('ticketPageWithReadOnlyTest', async () => {
    stage.holds([ticketOf(LOGO, { description: 'Das **neue** Logo' })])
    await render('/tickets/7', READ)

    for (const label of ['Titel', 'Status', 'Zugewiesen', 'Priorität', 'Termin', 'Art', 'Kunde', 'Projekt']) {
      expect((stage.field(label) as HTMLInputElement).disabled, label).toBe(true)
    }
    expect(document.querySelector('strong')?.textContent).toBe('neue')
    expect(document.querySelector('[contenteditable]')).toBeNull()
    for (const label of ['Speichern', 'Löschen', 'Mir zuweisen']) {
      expect(stage.buttons()).not.toContain(label)
    }
  })

  /** An archived project closes its tickets for everybody, and the mask says why. */
  it('ticketPageOfAnArchivedProjectTest', async () => {
    const reason = 'Das Projekt P-00003 ist archiviert. Seine Tickets lassen sich nur noch lesen.'
    stage.holds([ticketOf(OLD, { readOnlyReason: reason })])
    await render('/tickets/9')

    expect(stage.text()).toContain(reason)
    expect(stage.text()).toContain('Keine Beschreibung erfasst.')
    expect(stage.buttons()).not.toContain('Speichern')
    expect(stage.buttons()).not.toContain('Mir zuweisen')
  })
})

describe('deleting', () => {
  it('deleteTicketTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.press('Löschen')
    expect(stage.dialog()?.textContent).toContain('T-00007 löschen?')
    await stage.press('Löschen')

    expect(stage.written().map(({ method, url }) => `${method} ${url}`)).toEqual([
      'DELETE /api/tenants/1/tickets/7',
    ])
    expect(stage.address()).toBe('/tickets')
  })

  /** Started work is discarded, not deleted. */
  it('deleteIsNotOfferedOnceItStartedTest', async () => {
    stage.holds([TEXTS])
    await render('/tickets/8')

    expect(stage.buttons()).toContain('Speichern')
    expect(stage.buttons()).not.toContain('Löschen')
  })

  /** Somebody wrote on it: it is discarded as well, which the status offers. */
  it('deleteIsNotOfferedWithCommentsTest', async () => {
    stage.holds([ticketOf(LOGO, { commentCount: 1, deletable: false })])
    await render()

    expect(stage.buttons()).not.toContain('Löschen')
    expect(stage.field('Status').textContent).toContain('Verworfen')
  })

  /** A comment that came in between: the reason stands there, and the button is gone after it. */
  it('deleteRefusedByACommentTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.press('Löschen')

    stage.changeElsewhere(7, { commentCount: 1, deletable: false })
    stage.refuse(409, { detail: 'Das Ticket T-00007 hat Kommentare.' })
    await stage.press('Löschen')
    expect(stage.dialog()?.querySelector('[role="alert"]')?.textContent).toContain('hat Kommentare')

    await stage.press('Abbrechen')
    await stage.settle(300)
    expect(stage.dialog()).toBeUndefined()
    expect(stage.buttons()).not.toContain('Löschen')
  })

  it('deleteRefusedTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.press('Löschen')

    stage.refuse(409, { detail: 'Das Ticket T-00007 steht auf «In Arbeit».' })
    await stage.press('Löschen')

    expect(stage.dialog()?.querySelector('[role="alert"]')?.textContent).toContain('In Arbeit')
    expect(stage.address()).toBe('/tickets/7')
  })
})
