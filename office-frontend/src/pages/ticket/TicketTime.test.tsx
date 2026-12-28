// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { TicketListPage } from '../TicketListPage'
import { MyTicketsPage } from '../MyTicketsPage'
import { TicketPage } from '../TicketPage'
import { LOGO, OLD, READ, TEXTS, WRITE, mineOf, ticketStage } from './ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()
const ALL_MODULES = ['TICKET', 'PROJECT', 'TIMETRACKING']
const TRACK = [...WRITE, 'TIME_TRACK']

const mask = (
  <Routes>
    <Route path="/tickets/:id" element={<TicketPage />} />
    <Route path="*" element={<p>anderswo</p>} />
  </Routes>
)
const openMask = (permissions = TRACK, modules = ALL_MODULES) =>
  stage.render(mask, '/tickets/7', permissions, modules)

const timeRequests = () => stage.requests().filter(({ url }) => url.includes('/time-entries'))
const timePosts = () => timeRequests().filter(({ method }) => method !== 'GET')

function button(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim().startsWith(label),
  )
}

/** Opens the menu of a ticket and answers what it offers. */
async function openMenu(ticketNumber: string): Promise<string[]> {
  await stage.pressSign(`Aktionen zu ${ticketNumber}`)
  return [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent ?? '')
}

async function choose(item: string) {
  const entry = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    ({ textContent }) => textContent === item,
  )
  await act(async () => entry?.click())
  await stage.settle()
}

describe('«Zeit» on the mask', () => {
  it('sumOfEverybodyTest', async () => {
    stage.holds([LOGO])
    stage.holdsTime({ minutes: 90 })
    await openMask()

    expect(stage.text()).toContain('1:30 Std.Erfasst von allen')
    expect(stage.buttons()).toEqual(expect.arrayContaining(['Zeit starten', 'Zeit erfassen']))
  })

  it('sumOfOnesOwnTest', async () => {
    stage.holds([LOGO])
    stage.holdsTime({ minutes: 60, everybody: false })
    await openMask()

    expect(stage.text()).toContain('1:00 Std.Ihre eigene Zeit')
  })

  /** TIME_READ alone reads the sum and records nothing. */
  it('readingTheSumWithoutTrackingTest', async () => {
    stage.holds([LOGO])
    await openMask([...READ, 'TIME_READ'])

    expect(stage.text()).toContain('0:00 Std.')
    expect(button('Zeit starten')).toBeUndefined()
    expect(button('Zeit erfassen')).toBeUndefined()
    expect(timeRequests().map(({ url }) => url)).toEqual(['/api/tenants/1/time-entries/tickets/7'])
  })

  it.each([
    ['without the module', TRACK, ['TICKET', 'PROJECT']],
    ['without a right to time', WRITE, ALL_MODULES],
  ])('nothingOfTimeTest %s', async (_, permissions, modules) => {
    stage.holds([LOGO])
    await openMask(permissions, modules)

    expect(stage.text()).not.toContain('Zeit')
    expect(timeRequests()).toEqual([])
  })

  it('projectThatTakesNoTimeTest', async () => {
    const refusal = 'P-00012 ist noch offen. Zeit gibt es nur auf aktiven Projekten.'
    stage.holds([LOGO])
    stage.holdsTime({ takesTime: false, refusal })
    await openMask()

    const start = button('Zeit starten')
    expect(start?.disabled).toBe(true)
    expect(button('Zeit erfassen')?.disabled).toBe(true)
    const reason = document.getElementById(start?.getAttribute('aria-describedby') ?? '')
    expect(reason?.textContent).toBe(refusal)
  })

  /** One press starts, says so, sends no title, and leaves what was typed on the mask. */
  it('startKeepsWhatIsTypedTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.type('Titel', 'Logo überall ersetzen')
    await stage.press('Zeit starten')

    expect(timePosts()).toEqual([
      expect.objectContaining({
        method: 'POST',
        url: '/api/tenants/1/time-entries/mine/timer',
        body: { ticketId: 7, productId: 31 },
      }),
    ])
    expect(stage.text()).toContain('Stoppuhr läuft: T-00007 Logo ersetzen')
    expect(button('Zeit anhalten')).toBeDefined()
    expect((stage.field('Titel') as HTMLInputElement).value).toBe('Logo überall ersetzen')
    expect(stage.address()).toContain('/tickets/7')
  })

  it('startRefusedTest', async () => {
    stage.holds([LOGO])
    await openMask()
    stage.refuse(400, { detail: 'Die laufende Stoppuhr lässt sich nicht anhalten: Leistung fehlt.' })
    await stage.press('Zeit starten')

    expect(stage.text()).toContain('Die laufende Stoppuhr lässt sich nicht anhalten')
    expect(button('Zeit anhalten')).toBeUndefined()
  })

  /** The title is read in the field first; left standing, it goes out before the stop. */
  it('stopShowsTheSuggestedTextTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.press('Zeit starten')
    await act(async () => button('Zeit anhalten')?.click())
    await stage.settle()

    expect(stage.field('Text').textContent).toBe('Logo ersetzen')
    expect(stage.dialog()?.textContent).toContain('So steht er auf der Rechnung.')
    await stage.press('Stopp')

    expect(timePosts().slice(1).map(({ method, body }) => [method, body])).toEqual([
      ['PUT', expect.objectContaining({ ticketId: 7, description: 'Logo ersetzen' })],
      ['POST', {}],
    ])
    expect(stage.text()).toContain('1:00 Std.')
    expect(button('Zeit starten')).toBeDefined()
  })

  /** Cleared and saved is decided, also for the next opening. */
  it('clearedTitleStaysAwayTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.press('Zeit starten')
    await act(async () => button('Zeit anhalten')?.click())
    await stage.settle()
    await stage.type('Text', '')
    await stage.press('Speichern')
    await stage.settle(500)
    await act(async () => button('Zeit anhalten')?.click())
    await stage.settle()

    expect(stage.field('Text').textContent).toBe('')
    await stage.press('Stopp')
    expect(timePosts().at(-1)?.url).toContain('/timer/stop')
    expect(timePosts().filter(({ body }) => JSON.stringify(body).includes('Logo ersetzen'))).toEqual([])
  })

  /** A stop refused after the change was saved fills the field anew, without the title. */
  it('refusedStopBringsNoTitleBackTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.press('Zeit starten')
    await act(async () => button('Zeit anhalten')?.click())
    await stage.settle()
    await stage.type('Text', '')
    await stage.type('Gestartet am', '2026-01-02')
    stage.refuse(400, { detail: 'Das Ende fehlt.', errors: [{ field: 'correctedEnd', message: 'Das Ende fehlt.' }] }, 1)
    await stage.press('Stopp')

    expect(timePosts().map(({ method }) => method)).toEqual(['POST', 'PUT', 'POST'])
    expect(stage.field('Text').textContent).toBe('')
  })

  /** Started elsewhere, nobody here knows whether its empty text was wanted. */
  it('timerOfAnotherDeviceGetsNoTitleTest', async () => {
    stage.holds([LOGO])
    stage.runsTimerOn(7)
    await openMask()
    await act(async () => button('Zeit anhalten')?.click())
    await stage.settle()

    expect(stage.field('Text').textContent).toBe('')
  })

  it('startIsForgottenOnceItWasStoppedElsewhereTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.press('Zeit starten')
    expect(stage.text()).toContain('Stoppuhr läuft: T-00007')
    stage.stopsTimerElsewhere()
    await stage.comeBack()

    expect(stage.text()).not.toContain('Stoppuhr läuft:')
    expect(button('Zeit starten')).toBeDefined()
  })

  /** The title as it was saved, not the one from before, although an unsent comment keeps the mask. */
  it('recordAfterRenamingTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.type('Neuer Kommentar', 'Angefangen')
    await stage.type('Titel', 'Logo für den Kunden')
    await stage.press('Speichern')
    await stage.press('Zeit erfassen')

    expect(stage.field('Text').textContent).toBe('Logo für den Kunden')
  })

  it('timeAfterMovingToAnotherProjectTest', async () => {
    stage.holds([{ ...LOGO, projectId: 3, projectNumber: 'P-00003', projectName: 'Altlast' }])
    await openMask()
    await stage.type('Neuer Kommentar', 'Angefangen')
    stage.holdsTime({ takesTime: false, refusal: 'P-00012 ist noch offen.' })
    await stage.choose('Projekt', 'Website')
    await stage.press('Speichern')

    expect(button('Zeit starten')?.disabled).toBe(true)
    expect(stage.text()).toContain('P-00012 ist noch offen.')
  })

  /** The service last used is asked anew; what is cached from before is not taken for it. */
  it('freshServiceIsSuggestedTest', async () => {
    stage.keepsAnswers()
    stage.holds([LOGO])
    await openMask()
    await stage.press('Zeit erfassen')
    expect((stage.field('Leistung') as HTMLInputElement).value).toBe('Konzeption')
    await stage.key('Escape')
    await stage.settle(500)

    stage.suggests({ productId: 32, productNumber: 'L-002', name: 'Support' })
    await stage.press('Zeit erfassen')
    expect((stage.field('Leistung') as HTMLInputElement).value).toBe('Support')
  })

  it('recordInTheDialogTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.type('Titel', 'Logo überall ersetzen')
    await stage.press('Zeit erfassen')

    expect(stage.dialog()?.textContent).toContain('Zeit auf T-00007 erfassen')
    await stage.type('Dauer', '1:30')
    await stage.type('Text', 'Entwürfe')
    await stage.press('Speichern')
    // The dialog fades out before the mask is all there is again.
    await stage.settle(500)

    expect(timePosts()).toHaveLength(1)
    expect(timePosts()[0]).toMatchObject({
      url: '/api/tenants/1/time-entries/mine',
      body: { ticketId: 7, projectId: null, durationMinutes: 90, productId: 31, description: 'Entwürfe' },
    })
    expect((stage.field('Titel') as HTMLInputElement).value).toBe('Logo überall ersetzen')
  })

  it('recordRefusedTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.press('Zeit erfassen')
    await stage.press('Speichern')
    expect(stage.dialog()?.textContent).toContain('Eine Dauer eingeben')
    expect(timePosts()).toEqual([])

    await stage.type('Dauer', '1')
    const message = 'Das Datum liegt in der Zukunft.'
    stage.refuse(400, { detail: message, errors: [{ field: 'workDate', message }] })
    await stage.press('Speichern')
    expect(stage.dialog()?.textContent?.split(message)).toHaveLength(2)
  })
})

describe('the project of a ticket with time', () => {
  it('projectChangeRefusedAtItsFieldTest', async () => {
    const message = 'Auf diesem Ticket ist Zeit erfasst oder läuft eine. Es bleibt darum auf seinem Projekt.'
    stage.holds([{ ...LOGO, projectId: 3, projectNumber: 'P-00003', projectName: 'Altlast' }])
    await openMask()
    await stage.choose('Projekt', 'Website')
    stage.refuse(400, { detail: message, errors: [{ field: 'projectId', message }] })
    await stage.press('Speichern')

    const project = stage.field('Projekt')
    const described = (project.getAttribute('aria-describedby') ?? '').split(' ')
    expect(described.map((id) => document.getElementById(id)?.textContent).join(' ')).toContain(message)
    expect(stage.text().split(message)).toHaveLength(2)
  })

  it('deletionRefusedInTheQuestionTest', async () => {
    stage.holds([LOGO])
    await openMask()
    await stage.press('Löschen')
    stage.refuse(409, { detail: 'Auf diesem Ticket ist Zeit erfasst oder läuft eine.' })
    await stage.press('Löschen')

    expect(stage.dialog()?.textContent).toContain('Zeit erfasst oder läuft eine')
  })
})

describe('board and «Meine Tickets»', () => {
  const board = (permissions = TRACK, modules = ALL_MODULES) =>
    stage.render(<TicketListPage />, '/tickets?ansicht=board', permissions, modules)
  const card = (id: number) => document.querySelector(`[data-ticket="${id}"]`)

  it('startFromTheMenuOfACardTest', async () => {
    stage.holds([LOGO, TEXTS])
    await board()
    expect(card(7)?.textContent).not.toContain('Ihre Stoppuhr läuft')
    expect(await openMenu('T-00007')).toContain('Zeit starten')
    await choose('Zeit starten')

    expect(timePosts()[0].body).toEqual({ ticketId: 7, productId: 31 })
    expect(card(7)?.textContent).toContain('Ihre Stoppuhr läuft auf diesem Ticket')
    expect(card(8)?.textContent).not.toContain('Ihre Stoppuhr läuft')
    // The one the stopwatch runs on offers to stop, every other one to start.
    expect(await openMenu('T-00007')).toContain('Zeit anhalten …')
    await stage.key('Escape')
    expect(await openMenu('T-00008')).toContain('Zeit starten')
  })

  /** One request for the board, whatever number of cards it has. */
  it('oneRequestForTheBoardTest', async () => {
    stage.holds([LOGO, TEXTS, OLD])
    await board()

    expect(timeRequests().map(({ url }) => url)).toEqual(['/api/tenants/1/time-entries/mine/timer'])
  })

  it('trackingWithoutWritingTicketsTest', async () => {
    stage.holds([LOGO, OLD])
    await board([...READ, 'TIME_TRACK'])

    expect(await openMenu('T-00007')).toEqual(['Zeit starten'])
    expect(card(9)?.querySelector('button')).toBeNull()
  })

  it.each([
    ['without the module', TRACK, ['TICKET', 'PROJECT']],
    ['without the right', WRITE, ALL_MODULES],
  ])('noTimeOnTheBoardTest %s', async (_, permissions, modules) => {
    stage.holds([LOGO])
    await board(permissions, modules)

    expect(await openMenu('T-00007')).not.toContain('Zeit starten')
    expect(timeRequests()).toEqual([])
  })

  /** A ticket without a project takes time with the projects off: its customer is enough. */
  it('startWithoutAProjectTest', async () => {
    stage.holds([{ ...LOGO, projectId: null, projectNumber: null, projectName: null }])
    await board(TRACK, ['TICKET', 'TIMETRACKING'])

    expect(await openMenu('T-00007')).toContain('Zeit starten')
    await choose('Zeit starten')

    expect(timeRequests().some(({ url }) => url.includes('partnerId=11'))).toBe(true)
    expect(stage.text()).toContain('Stoppuhr läuft: T-00007')
  })

  /** Without projects every start would be refused on a project, on the board and in «Meine Tickets». */
  it('noStartWithoutProjectsTest', async () => {
    const modules = ['TICKET', 'TIMETRACKING']
    stage.holds([LOGO])
    await board(TRACK, modules)
    expect(await openMenu('T-00007')).not.toContain('Zeit starten')

    stage.holdsMine([mineOf(LOGO)])
    await stage.render(<MyTicketsPage />, '/meine-tickets', TRACK, modules)
    expect(document.querySelector('[aria-label="Aktionen zu T-00007"]')).toBeNull()
  })

  it('noticeGoesWithTheTimerTest', async () => {
    stage.holdsMine([mineOf(LOGO)])
    await stage.render(<MyTicketsPage />, '/meine-tickets', TRACK, ALL_MODULES)
    await openMenu('T-00007')
    await choose('Zeit starten')
    expect(stage.text()).toContain('Stoppuhr läuft: T-00007')
    stage.stopsTimerElsewhere()
    await stage.comeBack()

    expect(stage.text()).not.toContain('Stoppuhr läuft:')
  })

  it('refusedStartIsToldTest', async () => {
    stage.holds([LOGO])
    await board()
    await openMenu('T-00007')
    stage.refuse(400, { detail: 'P-00012 ist noch offen.' })
    await choose('Zeit starten')

    expect(stage.text()).toContain('P-00012 ist noch offen.')
  })

  it('startFromMyTicketsTest', async () => {
    stage.holdsMine([mineOf(LOGO), mineOf(TEXTS)])
    await stage.render(<MyTicketsPage />, '/meine-tickets', TRACK, ALL_MODULES)
    expect(await openMenu('T-00008')).toEqual(['Zeit starten'])
    await choose('Zeit starten')

    const row = [...document.querySelectorAll('tbody tr')].find(({ textContent }) =>
      textContent?.includes('T-00008'),
    )
    expect(row?.textContent).toContain('Ihre Stoppuhr läuft auf diesem Ticket')
    expect(stage.text()).toContain('Stoppuhr läuft: T-00008 Texte prüfen')
  })

  it('myTicketsWithoutTimeTest', async () => {
    stage.holdsMine([mineOf(LOGO)])
    await stage.render(<MyTicketsPage />, '/meine-tickets', WRITE, ALL_MODULES)

    expect(document.querySelectorAll('thead th')).toHaveLength(6)
    expect(timeRequests()).toEqual([])
  })
})
