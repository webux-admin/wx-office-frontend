// @vitest-environment jsdom
import { focusManager } from '@tanstack/react-query'
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberTicketView } from '../../lib/ticket'
import type { TicketRow } from '../../lib/types'
import { TicketListPage } from '../TicketListPage'
import { LOGO, OLD, READ, TEXTS, WRITE, ticketStage } from './ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

const render = (path = '/tickets', permissions = WRITE) =>
  stage.render(
    <Routes>
      <Route path="/tickets" element={<TicketListPage />} />
      <Route path="/tickets/:id" element={<p>Maske</p>} />
    </Routes>,
    path,
    permissions,
  )

/** An ordinary ticket on «Offen», without a date and nobody's. */
const PLAIN: TicketRow = {
  ...LOGO,
  id: 5,
  ticketNumber: 'T-00005',
  title: 'Favicon',
  type: 'TASK',
  priority: 'NORMAL',
  dueDate: null,
  overdue: false,
}

const WORKED_ON: TicketRow = {
  ...PLAIN,
  id: 6,
  ticketNumber: 'T-00006',
  title: 'Menü',
  status: 'IN_PROGRESS',
}

const COLUMNS = ['Offen', 'In Arbeit', 'Zu prüfen', 'Erledigt']
const STATUS = ['OPEN', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']

function column(name: string): HTMLElement {
  const status = STATUS[COLUMNS.indexOf(name)]
  const found = document.querySelector<HTMLElement>(`[data-column="${status}"]`)
  if (found === null) throw new Error(`no column «${name}»`)
  return found
}

/** What lies in a column from top to bottom: ticket ids, and a slot where a card would land. */
const lying = (name: string) =>
  [...column(name).querySelectorAll('li')].map((card) => card.dataset.ticket ?? 'Platz')

const board = () => COLUMNS.map(lying)

function card(id: number): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-ticket="${id}"]`)
  if (found === null) throw new Error(`no card ${id}`)
  return found
}

const link = (id: number) => card(id).querySelector('a') as HTMLAnchorElement
const menuButton = (id: number) =>
  card(id).querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')
const menuItems = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
/** What the page announces; a dialog that fades away still says that it is sending. */
const said = () =>
  [...document.querySelectorAll('[role="status"]:not([role="dialog"] *)')]
    .map((line) => line.textContent)
    .filter(Boolean)
const refused = () => document.querySelector('[role="alert"]')?.textContent

async function choose(id: number, entry: string) {
  await act(async () => menuButton(id)?.click())
  const item = menuItems().find(({ textContent }) => textContent === entry)
  if (item === undefined) throw new Error(`no entry «${entry}»`)
  await act(async () => item.click())
}

/** Leaves the window and comes back to it. */
async function comeBack() {
  await act(async () => focusManager.setFocused(false))
  await act(async () => focusManager.setFocused(true))
  await stage.settle()
  focusManager.setFocused(undefined)
}

describe('the board', () => {
  it('ticketBoardTest', async () => {
    stage.holds([PLAIN, LOGO, WORKED_ON, TEXTS, OLD])
    await render()

    expect(stage.boardAsked()).toBe('')
    expect(stage.listAsked()).toBe('')
    expect(board()).toEqual([['7', '5'], ['6'], ['8'], ['9']])
    expect(
      [...document.querySelectorAll('[data-column] header')].map((head) => head.textContent),
    ).toEqual([
      'Offen2 Tickets',
      'In Arbeit1 Ticket',
      'Zu prüfen1 Ticket',
      'Erledigt1 Ticketletzte 14 Tage',
    ])
  })

  /** Number, project, title, priority, kind, date and person, and nothing else without more. */
  it('ticketBoardCardTest', async () => {
    stage.holds([LOGO, TEXTS])
    await render('/tickets', READ)

    expect(card(7).textContent).toBe(
      'T-00007Muster AG · WebsiteLogo ersetzenDringendFehler01.12.2026überfälligNiemandem zugewiesen',
    )
    expect(card(8).textContent).toBe(
      'T-00008Muster AG · WebsiteTexte prüfenNormalAufgabe15.02.2027BKZugewiesen an Beat Keller (deaktiviert)',
    )
    expect(link(7).getAttribute('href')).toBe('/tickets/7')
    expect(link(7).getAttribute('aria-label')).toBe('T-00007 Logo ersetzen')
    const facts = document.getElementById(link(7).getAttribute('aria-describedby') ?? '')
    expect(facts?.textContent).toContain('überfällig')
  })

  /** «3/5» and a number for the eye, the whole sentence for whoever hears the card. */
  it('ticketBoardCardWithWhatHangsOnATicketTest', async () => {
    stage.holds([
      { ...PLAIN, checklistDone: 3, checklistTotal: 5, commentCount: 2, attachmentCount: 4 },
      { ...LOGO, commentCount: 1 },
    ])
    await render('/tickets', READ)

    const marks = (id: number) =>
      [...card(id).querySelectorAll('[title]')].map((mark) => [
        mark.querySelector('[aria-hidden]:not(svg)')?.textContent,
        mark.querySelector('.sr-only')?.textContent,
      ])
    expect(marks(PLAIN.id)).toEqual([
      ['3/5', 'Checkliste: 3 von 5 erledigt'],
      ['2', '2 Kommentare'],
      ['4', '4 Anhänge'],
    ])
    expect(marks(LOGO.id)).toEqual([['1', '1 Kommentar']])
    const facts = document.getElementById(link(PLAIN.id).getAttribute('aria-describedby') ?? '')
    expect(facts?.textContent).toContain('3 von 5 erledigt')
  })

  it('ticketBoardWithoutTicketsTest', async () => {
    await render()

    expect(board()).toEqual([[], [], [], []])
    expect(COLUMNS.every((name) => column(name).textContent?.includes('Keine Tickets'))).toBe(true)
  })

  /** Cut off at a hundred, a column says so; «Erledigt» only ever holds the last 14 days. */
  it('ticketBoardLeadsToTheListTest', async () => {
    stage.holds([LOGO, TEXTS], 143)
    await render('/tickets?suche=o')

    expect(column('Offen').textContent).toContain('1 von 142 Tickets. Alle in der Liste')
    expect(column('Zu prüfen').textContent).not.toContain('in der Liste')

    await stage.press('Ältere in der Liste')
    expect(stage.address()).toBe('/tickets?suche=o&status=DONE&ansicht=liste')
    expect((stage.field('Status') as HTMLSelectElement).value).toBe('DONE')
    // A look at the older ones is no choice of a view.
    expect(localStorage.getItem('webux.tickets.view')).toBeNull()
  })

  it('ticketBoardWithAnErrorTest', async () => {
    const { fetch } = globalThis
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url.includes('/board')
        ? Promise.resolve(
            new Response(JSON.stringify({ detail: 'Das ging schief.' }), { status: 500 }),
          )
        : fetch(url, init),
    )
    await render()

    expect(refused()).toContain('Das ging schief.')
  })

  /** Nothing tells this window about the others, so it looks again when somebody returns. */
  it('ticketBoardLooksAgainOnReturnTest', async () => {
    stage.holds([LOGO])
    await render()
    stage.changeElsewhere(7, { status: 'IN_REVIEW' })

    await comeBack()

    expect(board()).toEqual([[], [], ['7'], []])
  })
})

describe('board or list', () => {
  async function switchTo(label: string) {
    const option = [...document.querySelectorAll('label')].find(
      (entry) => entry.textContent === label,
    )
    await act(async () => option?.click())
    await stage.settle()
  }

  it('ticketViewSwitchTest', async () => {
    stage.holds([LOGO])
    await render('/tickets?prioritaet=URGENT')

    await switchTo('Liste')
    expect(stage.address()).toBe('/tickets?prioritaet=URGENT&ansicht=liste')
    expect(stage.cells()).toHaveLength(1)
    expect(localStorage.getItem('webux.tickets.view')).toBe('liste')

    await switchTo('Board')
    expect(stage.address()).toBe('/tickets?prioritaet=URGENT&ansicht=board')
    expect(lying('Offen')).toEqual(['7'])
  })

  /** The columns are the status: the filter goes, and does not wait for the way back. */
  it('ticketViewSwitchDropsTheStatusTest', async () => {
    await render('/tickets?status=DONE')
    expect(document.querySelector('[data-column]')).toBeNull()

    await switchTo('Board')
    expect(stage.address()).toBe('/tickets?ansicht=board')
    await switchTo('Liste')
    expect((stage.field('Status') as HTMLSelectElement).value).toBe('')
  })

  it('ticketViewIsRememberedTest', async () => {
    rememberTicketView('liste')
    await render()

    expect(stage.boardAsked()).toBeUndefined()
    expect(stage.listAsked()).toBe('page=0&size=50')
  })
})

describe('the filter of the board', () => {
  it('ticketBoardFilterTest', async () => {
    await render()
    for (const label of ['Status', 'Kunde', 'Projekt', 'Art', 'Nur überfällige']) {
      expect(() => stage.field(label)).toThrow()
    }

    await stage.choose('Priorität', 'HIGH')
    await stage.choose('Zugewiesen', 'Anna Meier')

    expect(stage.boardAsked()).toBe('assigneeUserId=31&priority=HIGH')
    expect(stage.address()).toBe('/tickets?person=31&prioritaet=HIGH')
  })

  it('ticketBoardFilterMineTest', async () => {
    await render()

    await stage.tick('Nur meine')
    expect(stage.boardAsked()).toBe('assigneeUserId=1')
    expect((stage.field('Zugewiesen') as HTMLInputElement).value).toBe('Mara Muster')

    await stage.tick('Nur meine')
    expect(stage.address()).toBe('/tickets')
  })

  /** What narrows is on screen, also where the board has no field for it otherwise. */
  it('ticketBoardFilterFromTheListTest', async () => {
    await render('/tickets?projekt=12&art=BUG&ueberfaellig=ja&ansicht=board')

    expect((stage.field('Projekt') as HTMLInputElement).value).toBe('P-00012 Website')
    expect((stage.field('Art') as HTMLSelectElement).value).toBe('BUG')
    expect((stage.field('Nur überfällige') as HTMLInputElement).checked).toBe(true)

    await stage.choose('Art', '')
    expect((stage.field('Art') as HTMLSelectElement).value).toBe('')
    expect(stage.boardAsked()).toBe('projectId=12&overdue=true')
  })
})

describe('the menu of a card', () => {
  it('ticketMenuMoveTest', async () => {
    stage.holds([PLAIN, WORKED_ON])
    await render()

    await act(async () => menuButton(5)?.click())
    expect(menuItems().map(({ textContent }) => textContent)).toEqual([
      'In Arbeit',
      'Zu prüfen',
      'Erledigt',
      'Zuweisen an …',
    ])
    await act(async () => menuItems()[0].click())
    await stage.settle()

    expect(stage.written()).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/tickets/5/status',
        body: { from: 'OPEN', to: 'IN_PROGRESS' },
      },
    ])
    expect(board()).toEqual([[], ['5', '6'], [], []])
    expect(said()).toEqual(['T-00005 steht jetzt auf «In Arbeit».'])
    expect(document.activeElement).toBe(link(5))
  })

  it('ticketMenuAssignTest', async () => {
    stage.holds([PLAIN])
    await render()

    await choose(5, 'Zuweisen an …')
    await stage.choose('Zuweisen an', 'Anna Meier')
    await stage.press('Zuweisen')

    expect(stage.written()[0].body).toEqual({ ticketIds: [5], assigneeUserId: 31 })
    expect(card(5).textContent).toContain('Zugewiesen an Anna Meier')
    expect(said()).toEqual(['T-00005 ist Anna Meier zugewiesen.'])
  })

  /** A second step before the first was answered goes out after it, and from where that led. */
  it('ticketMenuMoveTwiceTest', async () => {
    stage.holds([PLAIN])
    await render()
    const release = stage.holdWrites()

    await choose(5, 'In Arbeit')
    await choose(5, 'Zu prüfen')
    expect(board()).toEqual([[], [], ['5'], []])
    await release()

    expect(stage.written().map(({ body }) => body)).toEqual([
      { from: 'OPEN', to: 'IN_PROGRESS' },
      { from: 'IN_PROGRESS', to: 'IN_REVIEW' },
    ])
    expect(board()).toEqual([[], [], ['5'], []])
    expect(refused()).toBeUndefined()
  })
})

describe('a move that is refused', () => {
  it('ticketMoveOvertakenTest', async () => {
    stage.holds([PLAIN])
    await render()
    stage.changeElsewhere(5, { status: 'DONE', changedBy: 'keller' })
    const release = stage.holdWrites()

    await choose(5, 'In Arbeit')
    expect(board()).toEqual([[], ['5'], [], []])

    await release()
    expect(board()).toEqual([[], [], [], ['5']])
    expect(refused()).toContain(
      'Jemand war schneller: T-00005 steht auf «Erledigt», zuletzt geändert von keller.',
    )
    expect(said()).toEqual([])
    expect(document.activeElement).toBe(link(5))
  })

  it('ticketMoveOvertakenByADiscardTest', async () => {
    stage.holds([PLAIN])
    await render()
    stage.changeElsewhere(5, { status: 'DISCARDED', changedBy: null })

    await choose(5, 'In Arbeit')
    await stage.settle()

    expect(refused()).toContain('Jemand war schneller: T-00005 steht auf «Verworfen».')
  })

  /** The project was archived meanwhile: nobody was faster, and the backend says what it is. */
  it('ticketMoveRefusedForAnotherReasonTest', async () => {
    stage.holds([PLAIN])
    await render()
    const detail = 'Das Projekt P-00012 ist archiviert. Seine Tickets lassen sich nur noch lesen.'
    stage.refuse(409, { detail })

    await choose(5, 'In Arbeit')
    await stage.settle()

    expect(board()).toEqual([['5'], [], [], []])
    expect(refused()).toContain(detail)
  })

  it('ticketMoveOfADeletedTicketTest', async () => {
    stage.holds([PLAIN])
    await render()
    stage.holds([])

    await choose(5, 'In Arbeit')
    await stage.settle()

    expect(board()).toEqual([[], [], [], []])
    expect(refused()).toContain('T-00005 gibt es nicht mehr.')
  })

  /** The next step takes the message away. */
  it('ticketMoveAfterARefusalTest', async () => {
    stage.holds([PLAIN])
    await render()
    stage.refuse(409, { detail: 'Abgewiesen.' })
    await choose(5, 'In Arbeit')
    await stage.settle()
    expect(refused()).toContain('Abgewiesen.')

    await choose(5, 'Erledigt')
    await stage.settle()

    expect(refused()).toBeUndefined()
    expect(lying('Erledigt')).toEqual(['5'])
  })
})

describe('dragging', () => {
  /** Four columns of 280 pixels from the left edge, and a card where it was taken. */
  beforeEach(() => {
    // jsdom does not know it. How the columns scroll along is the business of `followPointer`.
    HTMLElement.prototype.scrollBy = () => {}
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const at = STATUS.indexOf(this.dataset.column ?? '')
      return at < 0 ? new DOMRect(10, 60, 260, 110) : new DOMRect(at * 280, 0, 280, 700)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function point(type: string, on: Element, x: number, rest: PointerEventInit = {}) {
    await act(async () => {
      on.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          isPrimary: true,
          button: type === 'pointermove' ? -1 : 0,
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: x,
          clientY: 100,
          bubbles: true,
          cancelable: true,
          ...rest,
        }),
      )
    })
  }

  /** Takes a card in its column and pulls it to the middle of others, without letting go. */
  async function pull(id: number, ...names: string[]) {
    const from = COLUMNS.findIndex((name) => lying(name).includes(String(id)))
    await point('pointerdown', card(id), from * 280 + 140)
    for (const name of names) {
      await point('pointermove', document.body, COLUMNS.indexOf(name) * 280 + 140)
    }
  }

  const letGo = () => point('pointerup', document.body, 0)

  const lifted = () => document.querySelector<HTMLElement>('[data-lifted]')

  /** While it is held, the board shows where the order will put it. */
  it('ticketDragTest', async () => {
    stage.holds([PLAIN, { ...LOGO, status: 'IN_PROGRESS' }, { ...WORKED_ON, priority: 'LOW' }])
    await render()
    const release = stage.holdWrites()

    await pull(5, 'In Arbeit')
    expect(board()).toEqual([[], ['7', 'Platz', '6'], [], []])
    expect(lifted()?.textContent).toContain('Favicon')
    expect(lifted()?.style.translate).toBe('280px')
    expect(column('In Arbeit').className).toContain('bg-accent/10')
    expect(stage.written()).toEqual([])

    await letGo()
    expect(board()).toEqual([[], ['7', '5', '6'], [], []])
    expect(lifted()).toBeNull()
    expect(stage.written()[0].body).toEqual({ from: 'OPEN', to: 'IN_PROGRESS' })
    expect(document.activeElement).toBe(link(5))

    await release()
    expect(board()).toEqual([[], ['7', '5', '6'], [], []])
    expect(said()).toEqual(['T-00005 steht jetzt auf «In Arbeit».'])
  })

  it('ticketDragGivenUpTest', async () => {
    stage.holds([PLAIN, WORKED_ON])
    await render()

    await pull(5, 'Erledigt')
    expect(lying('Erledigt')).toEqual(['Platz'])
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    expect(board()).toEqual([['5'], ['6'], [], []])
    expect(lifted()).toBeNull()
    expect(stage.written()).toEqual([])
  })

  it('ticketDragBackToItsColumnOrBesideTheBoardTest', async () => {
    stage.holds([PLAIN])
    await render()

    await pull(5, 'In Arbeit', 'Offen')
    expect(column('Offen').className).not.toContain('bg-accent/10')
    await letGo()
    await pull(5)
    await point('pointermove', document.body, 5000)
    expect(lying('Offen')).toEqual(['Platz'])
    await letGo()

    expect(board()).toEqual([['5'], [], [], []])
    expect(stage.written()).toEqual([])
  })

  /** An answer in between must not take the card out of the hand. */
  it('ticketDragDuringARefetchTest', async () => {
    stage.holds([PLAIN, WORKED_ON])
    await render()

    await pull(5, 'In Arbeit')
    stage.changeElsewhere(5, { status: 'DONE', changedBy: 'keller' })
    stage.changeElsewhere(6, { status: 'IN_REVIEW' })
    await comeBack()
    expect(board()).toEqual([[], ['Platz', '6'], [], []])
    expect(lifted()).not.toBeNull()

    await letGo()
    await stage.settle()
    expect(stage.written()[0].body).toEqual({ from: 'OPEN', to: 'IN_PROGRESS' })
    expect(board()).toEqual([[], [], ['6'], ['5']])
    expect(refused()).toContain('Jemand war schneller')
  })

  /** A finger scrolls the page with the card and takes it by its grip. */
  it('ticketDragWithAFingerTest', async () => {
    stage.holds([PLAIN])
    await render()

    await point('pointerdown', card(5), 140, { pointerType: 'touch' })
    await point('pointermove', document.body, 420)
    expect(lifted()).toBeNull()

    const grip = card(5).querySelector('[data-grip]') as Element
    await point('pointerdown', grip, 140, { pointerType: 'touch' })
    await point('pointermove', document.body, 420)
    expect(lifted()).not.toBeNull()
    await letGo()
    expect(lying('In Arbeit')).toEqual(['5'])
  })

  /** Only the first pointer, only the main button, and never from the menu. */
  it('ticketDragIgnoresOtherPressesTest', async () => {
    stage.holds([PLAIN])
    await render()

    await point('pointerdown', card(5), 140, { button: 2 })
    await point('pointermove', document.body, 420)
    await point('pointerdown', card(5), 140, { isPrimary: false })
    await point('pointermove', document.body, 420)
    await point('pointerdown', menuButton(5) as Element, 140)
    await point('pointermove', document.body, 420)

    expect(lifted()).toBeNull()
  })

  it('ticketDragOfAReadOnlyTicketTest', async () => {
    stage.holds([PLAIN, OLD])
    await render()

    await pull(9, 'Offen')

    expect(lifted()).toBeNull()
    expect(card(9).textContent).toContain('Nur lesen, das Projekt ist archiviert')
    expect(menuButton(9)).toBeNull()
    expect(card(9).querySelector('[data-grip]')).toBeNull()
  })

  it('ticketDragWithoutTheRightTest', async () => {
    stage.holds([PLAIN])
    await render('/tickets', READ)

    await pull(5, 'In Arbeit')

    expect(lifted()).toBeNull()
    expect(menuButton(5)).toBeNull()
    expect(card(5).querySelector('[data-grip]')).toBeNull()
    expect(document.querySelector('[data-column] button')?.textContent).toBe('Ältere in der Liste')
  })

  /** One column on screen: there is nowhere to drag to. */
  it('ticketDragWithOneColumnTest', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.column === 'OPEN' ? new DOMRect(0, 0, 390, 700) : new DOMRect()
    })
    stage.holds([PLAIN])
    await render()

    await point('pointerdown', card(5), 140)
    await point('pointermove', document.body, 300)

    expect(lifted()).toBeNull()
  })
})

describe('one column at a time', () => {
  it('ticketColumnSwitchTest', async () => {
    const shown = () => COLUMNS.filter((name) => !column(name).className.includes('max-lg:hidden'))
    stage.holds([PLAIN, WORKED_ON])
    await render()
    expect(shown()).toEqual(['Offen'])

    const radio = document.querySelector<HTMLInputElement>('input[type="radio"][value="IN_PROGRESS"]')
    await act(async () => radio?.click())

    expect(shown()).toEqual(['In Arbeit'])
  })
})
