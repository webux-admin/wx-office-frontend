// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { rememberTicketView } from '../lib/ticket'
import { TicketListPage } from './TicketListPage'
import { LOGO, OLD, READ, TEXTS, WRITE, ticketStage } from './ticket/ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

// The board opens where nothing was chosen; it has a test file of its own.
beforeEach(() => rememberTicketView('liste'))

const render = (path = '/tickets', permissions = WRITE, modules?: string[]) =>
  stage.render(
    <Routes>
      <Route path="/tickets" element={<TicketListPage />} />
      <Route path="/tickets/:id" element={<p>Maske</p>} />
    </Routes>,
    path,
    permissions,
    modules,
  )

describe('the list', () => {
  it('ticketListPageTest', async () => {
    stage.holds([LOGO, TEXTS])
    await render('/tickets', READ)

    expect(stage.listAsked()).toBe('page=0&size=50')
    expect(stage.cells()).toEqual([
      ['T-00007', 'Logo ersetzen', 'Muster AGP-00012 Website', 'Offen', 'Dringend', 'Niemand', '01.12.2026überfällig'],
      ['T-00008', 'Texte prüfen', 'Muster AGP-00012 Website', 'Zu prüfen', 'Normal', 'Beat Keller (deaktiviert)', '15.02.2027'],
    ])
    expect(stage.text()).toContain('2 Tickets')
  })

  /** The backend has one order; a header that sorts would promise another. */
  it('ticketListPageHasNoSortingTest', async () => {
    stage.holds([LOGO])
    await render()

    expect(document.querySelectorAll('thead button')).toHaveLength(0)
  })

  it('ticketListPageWithoutTicketsTest', async () => {
    await render()

    expect(stage.text()).toContain('Nichts zu tun')
    await stage.press('Neues Ticket')
    expect(stage.dialog()?.textContent).toContain('Neues Ticket')
  })

  it('ticketListPageWithoutAHitTest', async () => {
    await render('/tickets?prioritaet=LOW')

    expect(stage.text()).toContain('Nichts gefunden')
  })

  /** Behind the title, and only where there are any: no column of their own. */
  it('ticketListPageWithWhatHangsOnATicketTest', async () => {
    stage.holds([LOGO, { ...TEXTS, checklistDone: 3, checklistTotal: 5, commentCount: 2, attachmentCount: 4 }])
    await render('/tickets', READ)

    expect(stage.cells().map((row) => row[1])).toEqual([
      'Logo ersetzen',
      'Texte prüfen3/5Checkliste: 3 von 5 erledigt22 Kommentare44 Anhänge',
    ])
  })

  it('ticketListPageWithAnErrorTest', async () => {
    const { fetch } = globalThis
    globalThis.fetch = (input, init) =>
      String(input).includes('/tickets?')
        ? Promise.resolve(new Response(JSON.stringify({ detail: 'Das ging schief.' }), { status: 500 }))
        : fetch(input, init)
    await render()

    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Das ging schief.')
  })

  it('ticketListPageWithoutTheRightTest', async () => {
    await render('/tickets', ['PROJECT_READ'])

    expect(stage.text()).toContain('TICKET_READ')
    expect(stage.requests()).toEqual([])
  })

  it('ticketListPageWithoutTheModuleTest', async () => {
    await render('/tickets', WRITE, ['PROJECT'])

    expect(stage.text()).toContain('Modul nicht eingeschaltet')
    expect(stage.requests()).toEqual([])
  })

  /** Nothing is offered that would answer 403. */
  it('ticketListPageWithReadOnlyTest', async () => {
    stage.holds([LOGO])
    await render('/tickets', READ)

    expect(stage.buttons()).not.toContain('Neues Ticket')
    expect(stage.buttons()).not.toContain('Zuweisen an …')
    expect(document.querySelectorAll('tbody input[type="checkbox"]')).toHaveLength(0)
  })

  /** A ticket needs a customer and no project; without the module the field is gone. */
  it('ticketListPageWithoutTheProjectModuleTest', async () => {
    stage.holds([LOGO])
    await render('/tickets', WRITE, ['TICKET'])
    expect(document.querySelectorAll('tbody input[type="checkbox"]')).toHaveLength(1)

    await stage.press('Neues Ticket')
    const dialog = stage.dialog()?.textContent ?? ''
    expect(dialog).toContain('Kunde')
    expect(dialog).not.toContain('Projekt')

  })

  it('ticketListPageOnTheBoardWithoutTheProjectModuleTest', async () => {
    stage.holds([LOGO])
    await render('/tickets?ansicht=board', WRITE, ['TICKET'])
    expect(stage.buttons()).toContain('Neues Ticket')
    expect(document.querySelector('[aria-label="Ticket direkt erfassen"]')).not.toBeNull()
    expect(document.querySelector('[aria-label="Aktionen zu T-00007"]')).not.toBeNull()
  })

  it('ticketListPageWithReadOnlyAndWithoutTicketsTest', async () => {
    await render('/tickets', READ)

    expect(stage.text()).toContain('Nichts zu tun')
    expect(stage.buttons()).not.toContain('Neues Ticket')
  })
})

describe('the filter', () => {
  it('ticketListPageReadsTheFilterFromTheAddressTest', async () => {
    stage.holds([LOGO])
    await render('/tickets?suche=logo&status=OPEN&person=31&prioritaet=URGENT&art=BUG&projekt=12&ueberfaellig=ja')

    expect(stage.listAsked()).toBe(
      'projectId=12&status=OPEN&assigneeUserId=31&type=BUG&priority=URGENT&overdue=true&search=logo&page=0&size=50',
    )
    const value = (label: string) => (stage.field(label) as HTMLInputElement).value
    expect(value('Suchen')).toBe('logo')
    expect(value('Status')).toBe('OPEN')
    expect(value('Zugewiesen')).toBe('Anna Meier')
    expect(value('Projekt')).toBe('P-00012 Website')
    expect((stage.field('Nur überfällige') as HTMLInputElement).checked).toBe(true)
  })

  it('ticketListPageWritesTheFilterIntoTheAddressTest', async () => {
    await render()

    await stage.choose('Status', 'alle')
    await stage.choose('Zugewiesen', 'Niemand')
    await stage.choose('Priorität', 'HIGH')
    await stage.choose('Art', 'WISH')
    await stage.choose('Projekt', 'P-00012 Website')
    await stage.tick('Nur überfällige')

    expect(stage.address()).toBe(
      '/tickets?status=alle&person=niemand&prioritaet=HIGH&art=WISH&projekt=12&ueberfaellig=ja',
    )
    expect(stage.listAsked()).toBe(
      'projectId=12&status=OPEN&status=IN_PROGRESS&status=IN_REVIEW&status=DONE&status=DISCARDED&unassigned=true&type=WISH&priority=HIGH&overdue=true&page=0&size=50',
    )
  })

  it('ticketListPageSearchesOnceTheTypingStopsTest', async () => {
    await render()
    const before = stage.requests().length

    await stage.type('Suchen', 'lo')
    await stage.type('Suchen', 'logo')
    await stage.settle(400)

    expect(stage.address()).toBe('/tickets?suche=logo')
    expect(stage.requests().slice(before).map(({ url }) => url.split('?')[1])).toEqual([
      'search=logo&page=0&size=50',
    ])
  })

  it('ticketListPageResetsTheFilterTest', async () => {
    await render('/tickets?suche=logo&status=DONE')

    await stage.press('Filter zurücksetzen')
    await stage.settle(400)

    expect(stage.address()).toBe('/tickets')
    expect((stage.field('Suchen') as HTMLInputElement).value).toBe('')
    expect(stage.listAsked()).toBe('page=0&size=50')
    expect(stage.buttons()).not.toContain('Filter zurücksetzen')
  })

  /** A customer narrows the projects too, and gives a project of somebody else up. */
  it('ticketListPageFiltersByCustomerTest', async () => {
    await render('/tickets?projekt=12')

    await stage.choose('Kunde', 'Beispiel GmbH')

    expect(stage.address()).toBe('/tickets?kunde=14')
    expect(stage.listAsked()).toContain('partnerId=14')
    expect(stage.listAsked()).not.toContain('projectId')
    await stage.type('Kunde', '')
    expect(stage.address()).toBe('/tickets')
  })

  it('ticketListPageWithACustomerGoneTest', async () => {
    await render('/tickets?kunde=99')

    expect((stage.field('Kunde') as HTMLInputElement).value).toBe('Kunde 99')
  })

  /** Emptying the field is the way back to every project. */
  it('ticketListPageEmptiesTheProjectTest', async () => {
    await render('/tickets?projekt=12')

    await stage.type('Projekt', '')

    expect(stage.address()).toBe('/tickets')
  })

  /** Words nobody took are given up on leaving, and the project of the filter stands there again. */
  it('ticketListPageKeepsTheProjectWhileTypingTest', async () => {
    await render('/tickets?projekt=12')

    await stage.type('Projekt', 'xyz')
    act(() => stage.field('Projekt').blur())

    expect((stage.field('Projekt') as HTMLInputElement).value).toBe('P-00012 Website')
    expect(stage.address()).toBe('/tickets?projekt=12')
  })

  /** Gone since the link was made: the filter still holds it, and the field says so. */
  it('ticketListPageWithAProjectGoneTest', async () => {
    await render('/tickets?projekt=99')

    expect((stage.field('Projekt') as HTMLInputElement).value).toBe('Projekt 99')
    expect(stage.listAsked()).toContain('projectId=99')
  })

  /** An address can name somebody the list does not hold; «Alle» would be a lie. */
  it('ticketListPageWithAPersonNobodyKnowsTest', async () => {
    await render('/tickets?person=99')

    expect((stage.field('Zugewiesen') as HTMLInputElement).value).toBe('Benutzer 99')
  })
})

describe('«Zuweisen an …»', () => {
  it('assignSeveralTicketsTest', async () => {
    stage.holds([LOGO, TEXTS])
    await render()

    await stage.tick('Ticket T-00007 markieren')
    await stage.tick('Ticket T-00008 markieren')
    expect(stage.text()).toContain('2 Tickets, 2 markiert')
    await stage.press('Zuweisen an …')
    expect(stage.dialog()?.textContent).toContain('2 Tickets zuweisen')
    await stage.choose('Zuweisen an', 'Anna Meier')
    await stage.press('Zuweisen')

    expect(stage.written()).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/tickets/assignments',
        body: { ticketIds: [7, 8], assigneeUserId: 31 },
      },
    ])
    expect(stage.text()).toContain('2 Tickets sind Anna Meier zugewiesen.')
    expect(stage.cells().map((row) => row[6])).toEqual(['Anna Meier', 'Anna Meier'])
    // What was handed on is no longer ticked.
    expect(document.querySelectorAll('tbody input:checked')).toHaveLength(0)
  })

  it('assignToNobodyTest', async () => {
    stage.holds([TEXTS])
    await render()

    await stage.tick('Ticket T-00008 markieren')
    await stage.press('Zuweisen an …')
    await stage.choose('Zuweisen an', 'Niemand')
    await stage.press('Zuweisen')

    expect(stage.written()[0].body).toEqual({ ticketIds: [8], assigneeUserId: null })
    expect(stage.text()).toContain('1 Ticket ist niemandem zugewiesen.')
  })

  /** Nothing chosen is not «Niemand», which takes the work away from somebody. */
  it('assignWithoutAChoiceTest', async () => {
    stage.holds([TEXTS])
    await render()

    await stage.tick('Ticket T-00008 markieren')
    await stage.press('Zuweisen an …')
    await stage.press('Zuweisen')

    expect(stage.written()).toEqual([])
    expect(stage.dialog()?.textContent).toContain('Eine Person oder «Niemand» wählen.')
  })

  /** All or none: the refusal stands in the dialog, and the rows stay ticked. */
  it('assignRefusedTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.tick('Ticket T-00007 markieren')
    await stage.press('Zuweisen an …')
    await stage.choose('Zuweisen an', 'Anna Meier')

    stage.refuse(409, { detail: 'Das Projekt P-00012 ist archiviert. Seine Tickets lassen sich nur noch lesen.' })
    await stage.press('Zuweisen')

    expect(stage.dialog()?.querySelector('[role="alert"]')?.textContent).toContain('P-00012 ist archiviert')
    expect(document.querySelectorAll('tbody input:checked')).toHaveLength(1)
  })

  it('assignIsOffWithoutATickedTicketTest', async () => {
    stage.holds([LOGO])
    await render()

    const button = [...document.querySelectorAll('button')].find(
      (entry) => entry.textContent === 'Zuweisen an …',
    )
    expect(button?.disabled).toBe(true)
  })

  /** A ticket of an archived project can only be read, so it has no box. */
  it('assignLeavesOutWhatIsReadOnlyTest', async () => {
    stage.holds([LOGO, OLD])
    await render()

    expect([...document.querySelectorAll('tbody tr')].map((row) => row.querySelector('input') !== null)).toEqual([
      true,
      false,
    ])
  })

  /** What cannot be seen any more must not be handed on. */
  it('assignForgetsWhatWasTickedUnderAnotherFilterTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.tick('Ticket T-00007 markieren')

    await stage.choose('Status', 'OPEN')

    expect(document.querySelectorAll('tbody input:checked')).toHaveLength(0)
  })
})

describe('«Neues Ticket»', () => {
  it('newTicketTest', async () => {
    await render()

    await stage.press('Neues Ticket')
    expect(document.activeElement).toBe(stage.field('Titel'))
    await stage.type('Titel', 'Favicon fehlt')
    await stage.choose('Projekt', 'P-00012 Website')
    await stage.choose('Zugewiesen', 'Anna Meier')
    await stage.choose('Priorität', 'HIGH')
    await stage.type('Termin', '2027-01-15')
    await stage.choose('Art', 'BUG')
    await stage.type('Beschreibung', 'Auf jeder Seite')
    await stage.press('Speichern')

    expect(stage.written()).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/tickets',
        body: {
          partnerId: null,
          projectId: 12,
          phaseId: null,
          title: 'Favicon fehlt',
          description: 'Auf jeder Seite',
          type: 'BUG',
          priority: 'HIGH',
          assigneeUserId: 31,
          dueDate: '2027-01-15',
          lockVersion: null,
        },
      },
    ])
    // Read anew, and named with a link: under a filter it may not be among the rows.
    expect(stage.cells()).toHaveLength(1)
    const link = [...document.querySelectorAll('[role="status"] a')].at(0)
    expect(link?.textContent).toBe('T-00021 «Favicon fehlt»')
    expect(link?.getAttribute('href')).toBe('/tickets/21')
  })

  /** The customer is enough. */
  it('newTicketWithoutAProjectTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Rückruf')
    await stage.choose('Kunde', 'Beispiel GmbH')
    await stage.press('Speichern')

    expect(stage.written()[0].body).toMatchObject({ partnerId: 14, projectId: null })
    expect(stage.cells()[0]).toContain('Beispiel GmbH')
  })

  /** A project says whose it is, and with a customer only their projects are offered. */
  it('newTicketFillsInTheCustomerOfTheProjectTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    const value = (label: string) => (stage.field(label) as HTMLInputElement).value

    await stage.choose('Projekt', 'P-00012 Website')
    await stage.settle()
    expect(value('Kunde')).toBe('Muster AG')

    await stage.choose('Kunde', 'Beispiel GmbH')
    expect(value('Projekt')).toBe('')
    await stage.type('Projekt', 'x')
    await stage.settle()
    expect(
      stage.requests().some(({ url }) => url.includes('/lookups/projects?') && url.includes('partnerId=14')),
    ).toBe(true)
  })

  it('newTicketOnAnInternalProjectTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Bilanz')
    await stage.choose('Projekt', 'P-00031 Jahresabschluss')
    await stage.settle()
    const customer = stage.field('Kunde') as HTMLInputElement
    expect(customer.value).toBe('')
    expect(customer.placeholder).toBe('Internes Projekt, kein Kunde')

    await stage.press('Speichern')
    expect(stage.written()[0].body).toMatchObject({ partnerId: null, projectId: 31 })
  })

  it('newTicketRefusedAtTheCustomerTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Rückruf')
    await stage.choose('Kunde', 'Beispiel GmbH')
    const message = 'Der Kunde ist nicht mehr aktiv.'
    stage.refuse(400, { detail: message, errors: [{ field: 'partnerId', message }] })
    await stage.press('Speichern')

    expect(stage.dialog()?.textContent).toContain(message)
    expect(document.activeElement).toBe(stage.field('Kunde'))
  })

  /** Three tickets in a row on one project: the project and the person are chosen once. */
  it('newTicketsInARowTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Eins')
    await stage.choose('Projekt', 'P-00012 Website')
    await stage.choose('Zugewiesen', 'Anna Meier')
    await stage.choose('Priorität', 'URGENT')

    await stage.press('Speichern und nächstes')
    expect(stage.dialog()?.textContent).toContain('T-00021 «Eins» ist erfasst.')
    expect(document.activeElement).toBe(stage.field('Titel'))
    expect((stage.field('Titel') as HTMLInputElement).value).toBe('')
    expect((stage.field('Priorität') as HTMLSelectElement).value).toBe('NORMAL')
    await stage.type('Titel', 'Zwei')
    await stage.press('Speichern und nächstes')
    await stage.type('Titel', 'Drei')
    await stage.press('Speichern')

    expect(stage.written().map(({ body }) => body)).toMatchObject([
      { title: 'Eins', projectId: 12, assigneeUserId: 31, priority: 'URGENT' },
      { title: 'Zwei', projectId: 12, assigneeUserId: 31, priority: 'NORMAL' },
      { title: 'Drei', projectId: 12, assigneeUserId: 31, priority: 'NORMAL' },
    ])
    expect(stage.cells().map((row) => row[2])).toEqual(['Eins', 'Zwei', 'Drei'])
  })

  /** Project and person kept from the last one are no work that could be lost. */
  it('newTicketClosesAfterTheLastOneWithoutAQuestionTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Eins')
    await stage.choose('Projekt', 'P-00012 Website')
    await stage.press('Speichern und nächstes')

    await stage.press('Schliessen')

    expect(stage.text()).not.toContain('Änderungen verwerfen?')
  })

  it('newTicketAsksBeforeThrowingAwayTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Halb')

    await stage.press('Abbrechen')

    expect(stage.text()).toContain('Änderungen verwerfen?')
  })

  it('newTicketWithoutTitleAndCustomerTest', async () => {
    await render()
    await stage.press('Neues Ticket')

    await stage.press('Speichern')

    expect(stage.written()).toEqual([])
    expect(stage.dialog()?.textContent).toContain('Ein Ticket braucht einen Titel.')
    expect(stage.dialog()?.textContent).toContain('Ein Ticket braucht einen Kunden oder ein internes Projekt.')
    expect(document.activeElement).toBe(stage.field('Titel'))
  })

  /** Completed meanwhile: the sentence of the backend stands at the project. */
  it('newTicketRefusedAtTheProjectTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Zu spät')
    await stage.choose('Projekt', 'P-00012 Website')

    const message = 'Das Projekt P-00012 ist abgeschlossen und nimmt keine neuen Tickets an.'
    stage.refuse(400, { detail: message, errors: [{ field: 'projectId', message }] })
    await stage.press('Speichern')

    expect(stage.dialog()?.querySelector('[role="alert"]')?.textContent ?? '').not.toContain('Zu spät')
    expect(stage.dialog()?.textContent).toContain(message)
    expect(document.activeElement).toBe(stage.field('Projekt'))
    expect((stage.field('Titel') as HTMLInputElement).value).toBe('Zu spät')
  })

  /** Ctrl+Enter saves, as in every dialog. */
  it('newTicketWithTheKeyboardTest', async () => {
    await render()
    await stage.press('Neues Ticket')
    await stage.type('Titel', 'Mit Tasten')
    await stage.choose('Projekt', 'P-00012 Website')

    await act(async () => {
      stage
        .field('Titel')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))
    })
    await stage.settle()

    expect(stage.written()).toHaveLength(1)
  })
})
