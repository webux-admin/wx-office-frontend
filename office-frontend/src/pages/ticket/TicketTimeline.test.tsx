// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { TicketTimelineEntry } from '../../lib/types'
import { TicketPage } from '../TicketPage'
import {
  ANNA,
  BEAT,
  LOGO,
  ME,
  OLD,
  READ,
  WRITE,
  commentOf,
  ticketOf,
  ticketStage,
} from './ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

const MOVED: TicketTimelineEntry = {
  kind: 'CHANGE',
  at: '2027-01-12T13:05:00Z',
  by: { userId: BEAT.userId, name: BEAT.name, active: false },
  change: {
    field: 'STATUS',
    from: { code: 'OPEN', active: true },
    to: { code: 'IN_REVIEW', active: true },
  },
}

const render = (path = '/tickets/7', permissions = WRITE) =>
  stage.render(
    <Routes>
      <Route path="/tickets" element={<p>Liste</p>} />
      <Route path="/tickets/:id" element={<TicketPage />} />
    </Routes>,
    path,
    permissions,
  )

const timeline = () => document.querySelector('ol[aria-label="Kommentare und Verlauf"]')
const entries = () => [...(timeline()?.children ?? [])].map((entry) => entry.textContent)
const menus = () => timeline()?.querySelectorAll('[aria-haspopup="menu"]').length
const draft = () => stage.field('Neuer Kommentar').textContent
const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? ''
const sent = () => stage.written().map(({ method, url }) => `${method} ${url.split('/tickets')[1]}`)

/** Opens the menu of the own comment on screen and takes an entry of it. */
async function takeFromMenu(entry: string) {
  const menu = timeline()?.querySelector('[aria-haspopup="menu"]')?.getAttribute('aria-label')
  await stage.pressSign(menu ?? '')
  await stage.press(entry)
}

describe('TicketTimeline', () => {
  it('ticketTimelineTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([
      commentOf(5, ANNA, 'Das **neue** Logo\n- rot\n- blau'),
      MOVED,
      commentOf(6, ME, 'Passt', { editedAt: '2026-11-22T10:00:00Z' }),
    ])
    await render()

    expect(entries()).toEqual([
      'Mara Muster hat das Ticket erfasst, 20.11.2026, 10:00',
      'AMAnna Meier21.11.2026, 10:05Das neue Logorotblau',
      'Beat Keller (deaktiviert) hat den Status auf «Zu prüfen» gesetzt, 12.01.2027, 14:05',
      'MMMara Muster21.11.2026, 10:06bearbeitetPasst',
    ])
    expect(timeline()?.querySelector('strong')?.textContent).toBe('neue')
    expect(timeline()?.querySelectorAll('ul li')).toHaveLength(2)
    expect([...(timeline()?.querySelectorAll('time') ?? [])].map((time) => time.dateTime)).toEqual([
      '2026-11-20T09:00:00Z',
      '2026-11-21T09:05:00Z',
      '2027-01-12T13:05:00Z',
      '2026-11-21T09:06:00Z',
    ])
  })

  /** Markup that was typed is text. */
  it('ticketTimelineShowsNoHtmlTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(5, ANNA, '<img src=x onerror=alert(1)>')])
    await render()

    expect(timeline()?.querySelector('img')).toBeNull()
    expect(timeline()?.textContent).toContain('<img src=x onerror=alert(1)>')
  })

  /** Only the own comments have a menu, whatever else somebody may do. */
  it('ticketTimelineOffersTheOwnCommentsOnlyTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(5, ANNA, 'Eins'), commentOf(6, ME, 'Zwei')])
    await render()

    expect(menus()).toBe(1)
    expect(timeline()?.children[2].querySelector('[aria-haspopup="menu"]')).not.toBeNull()
  })

  it('ticketTimelineToAReaderTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Zwei')])
    await render('/tickets/7', READ)

    expect(entries()).toHaveLength(2)
    expect(menus()).toBe(0)
    expect(stage.buttons()).not.toContain('Senden')
    expect(document.querySelector('[contenteditable]')).toBeNull()
  })

  it('ticketTimelineOfAnArchivedProjectTest', async () => {
    stage.holds([ticketOf(OLD)])
    stage.holdsTimeline([commentOf(6, ME, 'Zwei')])
    await render('/tickets/9')

    expect(entries()).toHaveLength(2)
    expect(menus()).toBe(0)
    expect(stage.buttons()).not.toContain('Senden')
  })
})

describe('writing a comment', () => {
  it('sendCommentTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.type('Neuer Kommentar', 'Passt so')
    await stage.press('Senden')

    expect(stage.written()).toEqual([
      {
        method: 'POST',
        url: '/api/tenants/1/tickets/7/comments',
        body: { body: 'Passt so', lockVersion: null },
      },
    ])
    expect(entries().at(-1)).toContain('Passt so')
    expect(draft()).toBe('')
    expect(stage.address()).toBe('/tickets/7')
  })

  /** The keys that save the mask send the comment while it is being written, and only that. */
  it.each([{ ctrlKey: true }, { metaKey: true }])('sendCommentWithTheKeyboardTest %j', async (held) => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Logo tauschen')

    await stage.type('Neuer Kommentar', 'Passt so')
    await stage.key('Enter', held)

    expect(sent()).toEqual(['POST /7/comments'])
    expect(stage.address()).toBe('/tickets/7')
    expect((stage.field('Titel') as HTMLInputElement).value).toBe('Logo tauschen')
  })

  it('sendCommentTwiceTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Neuer Kommentar', 'Passt so')
    const button = [...document.querySelectorAll('button')].find(
      ({ textContent }) => textContent === 'Senden',
    )

    await act(async () => {
      button?.click()
      button?.click()
    })
    await stage.settle()

    expect(sent()).toEqual(['POST /7/comments'])
  })

  it('sendCommentWithNothingToReadTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.type('Neuer Kommentar', '***')
    await stage.press('Senden')

    expect(sent()).toEqual([])
    expect(stage.text()).toContain('Ein Kommentar braucht einen Text.')
    expect(document.activeElement).toBe(stage.field('Neuer Kommentar'))
  })

  it('sendCommentWithoutTextTest', async () => {
    stage.holds([LOGO])
    await render()

    await expect(stage.press('Senden')).rejects.toThrow()
  })

  /** What did not go through is still there, to be sent again. */
  it('sendCommentRefusedTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Neuer Kommentar', 'Passt so')

    stage.refuse(500, { detail: 'Der Server antwortet nicht.' })
    await stage.press('Senden')
    expect(alertText()).toContain('Der Server antwortet nicht.')
    expect(draft()).toBe('Passt so')

    await stage.press('Senden')
    expect(alertText()).toBe('')
    expect(entries().at(-1)).toContain('Passt so')
  })
})

describe('changing a comment', () => {
  it('editCommentTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Passt')])
    await render()

    await takeFromMenu('Bearbeiten')
    expect(document.activeElement).toBe(stage.field('Kommentar bearbeiten'))
    await stage.type('Kommentar bearbeiten', 'Passt nicht')
    await stage.press('Übernehmen')

    expect(stage.written()).toEqual([
      {
        method: 'PUT',
        url: '/api/tenants/1/tickets/7/comments/6',
        body: { body: 'Passt nicht', lockVersion: 0 },
      },
    ])
    expect(entries().at(-1)).toContain('bearbeitetPasst nicht')
    expect(document.activeElement?.getAttribute('aria-haspopup')).toBe('menu')
  })

  it('editCommentWithoutAChangeTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Passt')])
    await render()

    await takeFromMenu('Bearbeiten')
    await stage.press('Übernehmen')

    expect(sent()).toEqual([])
    expect(entries().at(-1)).not.toContain('bearbeitet')
  })

  it('editCommentGivenUpTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Passt')])
    await render()

    await takeFromMenu('Bearbeiten')
    await stage.key('Escape')
    expect(() => stage.field('Kommentar bearbeiten')).toThrow()
    expect(stage.address()).toBe('/tickets/7')

    await takeFromMenu('Bearbeiten')
    await stage.type('Kommentar bearbeiten', 'Passt nicht')
    await stage.press('Abbrechen')
    expect(sent()).toEqual([])
    expect(entries().at(-1)).toContain('Passt')
    expect(entries().at(-1)).not.toContain('nicht')
  })

  /** Changed in another window: the text that was typed here is not lost. */
  it('editCommentOvertakenTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Passt')])
    await render()
    await takeFromMenu('Bearbeiten')
    await stage.type('Kommentar bearbeiten', 'Passt nicht')

    stage.refuse(409, { detail: 'Der Kommentar wurde inzwischen in einem anderen Fenster geändert.' })
    await stage.press('Übernehmen')

    expect(alertText()).toContain('in einem anderen Fenster geändert')
    expect(stage.field('Kommentar bearbeiten').textContent).toBe('Passt nicht')
  })

  it('deleteCommentTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Passt')])
    await render()

    await takeFromMenu('Löschen')
    expect(stage.dialog()?.textContent).toContain('Kommentar löschen?')
    expect(sent()).toEqual([])
    await stage.press('Löschen')

    expect(sent()).toEqual(['DELETE /7/comments/6'])
    expect(entries()).toHaveLength(1)
    expect(document.activeElement).toBe(stage.field('Neuer Kommentar'))
  })

  it('deleteCommentRefusedTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Passt')])
    await render()

    await takeFromMenu('Löschen')
    stage.refuse(409, { detail: 'Das Projekt P-00012 ist archiviert.' })
    await stage.press('Löschen')

    expect(stage.dialog()?.querySelector('[role="alert"]')?.textContent).toContain('archiviert')
    expect(entries()).toHaveLength(2)
  })
})

describe('leaving with a comment that is not sent', () => {
  const REMINDER = 'Das Ticket ist gespeichert, dieser Text noch nicht.'

  /** One question, although the ticket and the comment are both changed. */
  it('leaveWithACommentTypedTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Logo tauschen')
    await stage.type('Neuer Kommentar', 'Halb')

    await stage.key('Escape')

    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(stage.dialog()?.textContent).toContain('Änderungen verwerfen?')
    expect(stage.address()).toBe('/tickets/7')
  })

  /** The ticket is saved, the mask stays, and the focus is where something is left to do. */
  it('saveWithACommentTypedTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Neuer Kommentar', 'Halb')
    await stage.type('Titel', ' Logo tauschen ')

    await stage.press('Speichern')

    expect(sent()).toEqual(['PUT /7'])
    expect(stage.address()).toBe('/tickets/7')
    expect(stage.text()).toContain(REMINDER)
    expect(draft()).toBe('Halb')
    expect(document.activeElement).toBe(stage.field('Neuer Kommentar'))

    // Sent, and nothing holds the mask any more: the ticket is not saved a second time.
    await stage.press('Senden')
    expect(stage.text()).not.toContain(REMINDER)
    await stage.press('Speichern')
    expect(sent()).toEqual(['PUT /7', 'POST /7/comments'])
    expect(stage.address()).toBe('/tickets')
  })

  it('saveWithNothingButACommentTypedTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Neuer Kommentar', 'Halb')

    await stage.key('s', { ctrlKey: true })
    expect(sent()).toEqual([])
    expect(stage.address()).toBe('/tickets/7')
    expect(stage.text()).toContain(REMINDER)

    // Gone as soon as somebody types on.
    await stage.type('Neuer Kommentar', 'Halb fertig')
    expect(stage.text()).not.toContain(REMINDER)
  })

  it('leaveWithACommentEditedTest', async () => {
    stage.holds([LOGO])
    stage.holdsTimeline([commentOf(6, ME, 'Passt')])
    await render()
    await takeFromMenu('Bearbeiten')
    await stage.type('Kommentar bearbeiten', 'Passt nicht')

    await stage.key('Escape')

    expect(stage.dialog()?.textContent).toContain('Änderungen verwerfen?')
  })
})

describe('the foot of the mask', () => {
  it('ticketFootTest', async () => {
    const changed = { changedAt: '2027-01-12T13:05:00Z', changedBy: 'keller' }
    stage.holds([ticketOf(LOGO, { ...changed, changedByName: 'Beat Keller' })])
    await render()

    expect(stage.text()).toContain(
      'Erfasst 20.11.2026, 10:00 von Mara Muster · geändert 12.01.2027, 14:05 von Beat Keller',
    )
  })

  /** Changed last before the ticket kept who it was. */
  it('ticketFootWithoutANameTest', async () => {
    stage.holds([ticketOf(LOGO, { changedAt: '2027-01-12T13:05:00Z', changedBy: 'keller' })])
    await render()

    expect(stage.text()).toContain('geändert 12.01.2027, 14:05 von keller')
  })
})
