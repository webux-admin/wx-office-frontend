// @vitest-environment jsdom
import { focusManager } from '@tanstack/react-query'
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { MyTicket, TicketRow } from '../lib/types'
import { MyTicketsPage } from './MyTicketsPage'
import { TicketPage } from './TicketPage'
import { LOGO, READ, TEXTS, WRITE, mineOf, ticketStage } from './ticket/ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

const render = (permissions = WRITE, modules?: string[]) =>
  stage.render(
    <Routes>
      <Route path="/meine-tickets" element={<MyTicketsPage />} />
      <Route path="/tickets/:id" element={<TicketPage />} />
    </Routes>,
    '/meine-tickets',
    permissions,
    modules,
  )

const FAVICON: TicketRow = {
  ...LOGO,
  id: 5,
  ticketNumber: 'T-00005',
  title: 'Favicon',
  priority: 'LOW',
  dueDate: null,
  overdue: false,
}

/** One overdue and new, one for later that was opened, one without a date. */
const THREE: MyTicket[] = [
  mineOf(LOGO, { group: 'OVERDUE' }),
  mineOf(TEXTS, { group: 'LATER', isNew: false }),
  mineOf(FAVICON, { group: 'NO_DATE', isNew: false }),
]

/** The rows from top to bottom: a rule with its heading, or the number of a ticket. */
const lines = () =>
  [...document.querySelectorAll('tbody tr')].map(
    (row) => row.querySelector('th, td')?.textContent,
  )

/** What a phone shows under the title, because it has no room for the column. */
const PHONE_LINE = '[class~="sm:hidden"]'

/** The cells of the tickets as a wide screen shows them; the rule above a block has none. */
const cells = () =>
  [...document.querySelectorAll('tbody tr')]
    .map((row) =>
      [...row.querySelectorAll('td')].map((cell) => {
        const shown = cell.cloneNode(true) as HTMLElement
        shown.querySelectorAll(PHONE_LINE).forEach((line) => line.remove())
        return shown.textContent?.trim() ?? ''
      }),
    )
    .filter((row) => row.length > 0)

const statusButton = (number: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label^="Status von ${number}"]`)
const menuItems = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
const said = () => document.querySelector('[role="status"]')?.textContent
const refused = () => document.querySelector('[role="alert"]')?.textContent

async function choose(number: string, status: string) {
  await act(async () => statusButton(number)?.click())
  const item = menuItems().find(({ textContent }) => textContent === status)
  if (item === undefined) throw new Error(`no entry «${status}»`)
  await act(async () => item.click())
  await stage.settle()
}

/** Leaves the window and comes back to it. */
async function comeBack() {
  await act(async () => focusManager.setFocused(false))
  await act(async () => focusManager.setFocused(true))
  await stage.settle()
  focusManager.setFocused(undefined)
}

describe('«Meine Tickets»', () => {
  it('myTicketsPageTest', async () => {
    stage.holdsMine(THREE)
    await render()

    expect(lines()).toEqual([
      'Überfällig',
      'T-00007',
      'Später',
      'T-00008',
      'Ohne Termin',
      'T-00005',
    ])
    expect(cells()).toContainEqual([
      'T-00007',
      'Neu: Logo ersetzen',
      'Muster AGP-00012 Website',
      'Offen',
      'Dringend',
      '01.12.2026überfällig',
    ])
    expect(cells()).toContainEqual([
      'T-00008',
      'Texte prüfen',
      'Muster AGP-00012 Website',
      'Zu prüfen',
      'Normal',
      '15.02.2027',
    ])
    // The title is the link: a phone shows the row without its number.
    expect(document.querySelector('tbody a')?.textContent).toBe('Neu: Logo ersetzen')
    expect(stage.text()).toContain('3 Tickets')
    expect(stage.requests().map(({ url }) => url)).toEqual([
      '/api/tenants/1/tickets/mine?page=0&size=50',
    ])
  })

  /** On a phone the date stands under the title and the column is gone; no date, no line. */
  it('myTicketsPageOnAPhoneTest', async () => {
    stage.holdsMine(THREE)
    await render()

    const under = [...document.querySelectorAll('tbody tr')]
      .filter((row) => row.querySelector('td') !== null)
      .map((row) => row.querySelector(`td:nth-child(2) ${PHONE_LINE}`)?.textContent)
    expect(under).toEqual(['01.12.2026überfällig', '15.02.2027', undefined])
    const column = [...document.querySelectorAll('thead th')].find(
      ({ textContent }) => textContent === 'Termin',
    )
    expect(column?.className).toContain('hidden sm:table-cell')
  })

  /** Two tickets of one block stand under one heading. */
  it('myTicketsPageWithOneBlockTest', async () => {
    stage.holdsMine([mineOf(TEXTS), mineOf(FAVICON)])
    await render()

    expect(lines()).toEqual(['Heute', 'T-00008', 'T-00005'])
  })

  it('myTicketsPageWithoutTicketsTest', async () => {
    await render()

    expect(stage.text()).toContain('Nichts zu tun')
    expect(document.querySelector('a[href="/tickets"]')?.textContent).toBe('Alle Tickets')
    expect(document.querySelector('table')).toBeNull()
  })

  /** Opened here, a ticket is read as opened, and leads back to where it was opened from. */
  it('myTicketsPageOpensATicketTest', async () => {
    stage.holdsMine([mineOf(LOGO), mineOf(TEXTS)])
    await render()

    await act(async () => document.querySelector<HTMLElement>('tbody td:nth-child(2)')?.click())
    await stage.settle()
    expect(stage.address()).toBe('/tickets/7')
    expect(stage.opened()).toEqual([7])

    const back = [...document.querySelectorAll('a')].find(
      ({ textContent }) => textContent === 'Meine Tickets',
    )
    await act(async () => back?.click())
    await stage.settle()
    expect(stage.address()).toBe('/meine-tickets')
    expect(cells().map(([, title]) => title)).toEqual(['Logo ersetzen', 'Neu: Texte prüfen'])
  })

  it('myTicketsPageLooksAgainOnReturnTest', async () => {
    stage.holdsMine([mineOf(LOGO), mineOf(TEXTS)])
    await render()
    stage.changeElsewhere(7, { status: 'DONE' })

    await comeBack()

    expect(lines()).toEqual(['Heute', 'T-00008'])
  })

  it('myTicketsPageTurnsThePageTest', async () => {
    const many = Array.from({ length: 51 }, (_, index) =>
      mineOf({ ...FAVICON, id: index + 1, ticketNumber: `T-${index + 1}` }),
    )
    stage.holdsMine(many)
    await render()
    expect(cells()).toHaveLength(50)

    await act(async () =>
      document.querySelector<HTMLButtonElement>('button[aria-label="Nächste Seite"]')?.click(),
    )
    await stage.settle()
    expect(lines()).toEqual(['Heute', 'T-51'])

    // The last one of the last page is done: the page before is the last now.
    await choose('T-51', 'Erledigt')
    await stage.settle()
    expect(cells()).toHaveLength(50)
  })

  it('myTicketsPageWithoutTheRightTest', async () => {
    await render(['PROJECT_READ'])

    expect(stage.text()).toContain('Keine Berechtigung')
    expect(stage.requests()).toEqual([])
  })

  it('myTicketsPageWithoutTheModuleTest', async () => {
    await render(WRITE, ['PROJECT'])

    expect(stage.text()).toContain('Modul nicht eingeschaltet')
    expect(stage.requests()).toEqual([])
  })
})

describe('the status in the row', () => {
  it('myTicketStatusTest', async () => {
    stage.holdsMine(THREE)
    await render()

    await act(async () => statusButton('T-00007')?.click())
    expect(menuItems().map(({ textContent }) => textContent)).toEqual([
      'In Arbeit',
      'Zu prüfen',
      'Erledigt',
      'Verworfen',
    ])
    await act(async () => menuItems()[0].click())
    await stage.settle()

    expect(stage.written()).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/tickets/7/status',
        body: { from: 'OPEN', to: 'IN_PROGRESS' },
      },
    ])
    // It stays in its place, and whoever works on it has seen it.
    expect(lines()[1]).toBe('T-00007')
    expect(cells()[0].slice(1, 4)).toEqual(['Logo ersetzen', 'Muster AGP-00012 Website', 'In Arbeit'])
    expect(said()).toBe('T-00007 steht jetzt auf «In Arbeit».')
    expect(document.activeElement).toBe(statusButton('T-00007'))
  })

  /** The heading of the menu lies in the row for React, and must not open the ticket. */
  it('myTicketStatusMenuDoesNotOpenTheTicketTest', async () => {
    stage.holdsMine(THREE)
    await render()

    await act(async () => statusButton('T-00007')?.click())
    await act(async () => document.querySelector<HTMLElement>('[role="menu"] p')?.click())

    expect(stage.address()).toBe('/meine-tickets')
  })

  /** Shown at once and gone once it is confirmed; the focus goes on with the row that moves up. */
  it('myTicketStatusDoneTest', async () => {
    stage.holdsMine(THREE)
    await render()
    const release = stage.holdWrites()

    await choose('T-00007', 'Erledigt')
    expect(cells()[0][3]).toBe('Erledigt')
    expect(said()).toBe('')

    await release()
    expect(lines()).toEqual(['Später', 'T-00008', 'Ohne Termin', 'T-00005'])
    expect(said()).toBe('T-00007 steht jetzt auf «Erledigt».')
    expect(stage.text()).toContain('2 Tickets')
    expect(document.activeElement).toBe(statusButton('T-00008'))
  })

  it('myTicketStatusDoneOnTheLastRowTest', async () => {
    stage.holdsMine(THREE)
    await render()

    await choose('T-00005', 'Verworfen')

    expect(document.activeElement).toBe(statusButton('T-00008'))
  })

  it('myTicketStatusDoneOnTheOnlyTicketTest', async () => {
    stage.holdsMine([mineOf(LOGO)])
    await render()

    await choose('T-00007', 'Erledigt')

    expect(stage.text()).toContain('Nichts zu tun')
    expect(said()).toBe('T-00007 steht jetzt auf «Erledigt».')
    expect(document.activeElement).toBe(document.querySelector('a[href="/tickets"]'))
  })

  /** Whoever has gone on to something else keeps it. */
  it('myTicketStatusLeavesTheFocusElsewhereAloneTest', async () => {
    stage.holdsMine(THREE)
    await render()
    const release = stage.holdWrites()

    await choose('T-00007', 'Erledigt')
    act(() => (document.activeElement as HTMLElement).blur())
    await release()

    expect(document.activeElement).toBe(document.body)
  })

  /** Somebody was faster: the ticket stands where they put it, which is not in this list. */
  it('myTicketStatusOvertakenTest', async () => {
    stage.holdsMine(THREE)
    await render()
    stage.changeElsewhere(7, { status: 'DONE', changedBy: 'keller' })

    await choose('T-00007', 'In Arbeit')

    expect(refused()).toBe(
      'Jemand war schneller: T-00007 steht auf «Erledigt», zuletzt geändert von keller.',
    )
    expect(said()).toBe('')
    expect(lines()).not.toContain('T-00007')
    expect(document.activeElement).toBe(statusButton('T-00008'))
  })

  it('myTicketStatusRefusedTest', async () => {
    stage.holdsMine(THREE)
    await render()
    stage.refuse(409, { detail: 'Das Projekt ist archiviert.' })

    await choose('T-00008', 'Erledigt')

    expect(refused()).toBe('Das Projekt ist archiviert.')
    expect(cells()[1][3]).toBe('Zu prüfen')

    // The next step that goes through takes the refusal away.
    await choose('T-00008', 'In Arbeit')
    expect(refused()).toBeUndefined()
  })

  it('myTicketStatusWithoutTheRightToWriteTest', async () => {
    stage.holdsMine(THREE)
    await render(READ)

    expect(cells()[0][3]).toBe('Offen')
    expect(document.querySelector('[aria-haspopup="menu"]')).toBeNull()
  })

  it('myTicketStatusOnAnArchivedProjectTest', async () => {
    stage.holdsMine([mineOf({ ...LOGO, editable: false }), mineOf(TEXTS)])
    await render()

    expect(statusButton('T-00007')).toBeNull()
    expect(cells()[0][3]).toBe('Offen')
    expect(statusButton('T-00008')).not.toBeNull()
  })
})
