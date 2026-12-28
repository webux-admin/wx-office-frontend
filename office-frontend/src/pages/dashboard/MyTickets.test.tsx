// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { MyTicket } from '../../lib/types'
import { LOGO, TEXTS, mineOf } from '../ticket/ticketTesting'
import { MyTickets } from './MyTickets'
import { widgetStage } from './widgetTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** What the backend answers: these tickets, out of as many as `totalElements` says. */
const page = (content: MyTicket[], totalElements = content.length) => ({
  content,
  page: 0,
  size: content.length,
  totalElements,
  totalPages: 1,
  sort: '',
})

/** That many tickets, their ids from 1. */
const many = (count: number) =>
  Array.from({ length: count }, (_, index) => mineOf({ ...TEXTS, id: index + 1 }))

describe('MyTickets', () => {
  const stage = widgetStage()
  const rows = () => stage.page().querySelectorAll('li')
  const note = () => stage.find('h2')?.nextElementSibling?.textContent

  /** Priority, title, project and date; what is new and what is overdue is read out as well. */
  it('myTicketsTest', async () => {
    const none = { ...TEXTS, id: 9, dueDate: null, projectName: null }
    stage.answerWith(
      page([mineOf(LOGO), mineOf(TEXTS, { isNew: false }), mineOf(none, { isNew: false })]),
    )
    await stage.render(<MyTickets tenantId={1} height={4} />)

    expect([...rows()].map(({ textContent }) => textContent)).toEqual([
      'DringendNeu: Logo ersetzen · Muster AG · Website01.12.2026überfällig',
      'NormalTexte prüfen · Muster AG · Website15.02.2027',
      'NormalTexte prüfen · Muster AG · P-00012',
    ])
    expect(stage.visible()).toContain('Logo ersetzen · Muster AG · Website01.12.2026Texte prüfen')
    expect(rows()[0].querySelector('.text-danger svg')).not.toBeNull()
    expect(rows()[0].querySelector('a')?.getAttribute('href')).toBe('/tickets/7')
    expect(stage.find('h2 a')?.getAttribute('href')).toBe('/meine-tickets')
    expect(note()).toBeUndefined()
  })

  /** As small as it gets, it shows what comes first and says how many there are. */
  it('myTicketsSmallTest', async () => {
    stage.answerWith(page(many(2), 12))
    await stage.render(<MyTickets tenantId={1} height={2} />)

    expect(stage.asked()).toEqual(['/api/tenants/1/tickets/mine?page=0&size=2'])
    expect(rows()).toHaveLength(2)
    expect(note()).toBe('2 von 12')
  })

  it('myTicketsLargeTest', async () => {
    stage.answerWith(page(many(24), 1284))
    await stage.render(<MyTickets tenantId={1} height={12} />)

    expect(stage.asked()).toEqual(['/api/tenants/1/tickets/mine?page=0&size=24'])
    expect(rows()).toHaveLength(24)
    expect(stage.text()).toContain("24 von 1'284")
  })

  /** Placed by hand it keeps its place, and says why there is nothing in it. */
  it('myTicketsWithoutATicketTest', async () => {
    stage.answerWith(page([]))
    await stage.render(<MyTickets tenantId={1} height={4} />)

    expect(rows()).toHaveLength(0)
    expect(stage.text()).toBe('Meine TicketsIhnen ist zurzeit kein unerledigtes Ticket zugewiesen.')
  })

  it('myTicketsWhileLoadingTest', async () => {
    await stage.render(<MyTickets tenantId={1} height={4} />)

    expect(stage.find('section')?.getAttribute('aria-busy')).toBe('true')
    expect(stage.text()).toContain('Meine Tickets wird geladen')
  })

  it('myTicketsWithAnErrorTest', async () => {
    stage.fail()
    await stage.render(<MyTickets tenantId={1} height={4} />)
    expect(stage.find('[role="alert"]')?.textContent).toBe('Die Liste liess sich nicht laden.')

    stage.answerWith(page([mineOf(LOGO)]))
    await stage.click('Erneut versuchen')
    expect(rows()).toHaveLength(1)
  })
})
