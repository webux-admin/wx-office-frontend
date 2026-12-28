// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { TicketListPage } from '../TicketListPage'
import { READ, WRITE, ticketStage } from './ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

const add = () =>
  document.querySelector<HTMLButtonElement>('button[aria-label="Ticket direkt erfassen"]')
const line = () =>
  document.querySelector<HTMLElement>('[role="group"][aria-label="Ticket direkt erfassen"]')
const title = () => stage.field('Titel') as HTMLInputElement

/** The board with the line open; under `projekt=12` the project is known already. */
async function open(path: string) {
  await stage.render(
    <Routes>
      <Route path="/tickets" element={<TicketListPage />} />
    </Routes>,
    path,
    WRITE,
  )
  await act(async () => add()?.click())
}

async function press(key: string) {
  await act(async () => {
    title().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
  await stage.settle()
}

describe('QuickTicket', () => {
  it('quickTicketTest', async () => {
    await open('/tickets?projekt=12')
    expect(document.activeElement).toBe(title())

    await stage.type('Titel', 'Favicon fehlt')
    await press('Enter')

    expect(stage.written()).toHaveLength(1)
    expect(stage.written()[0].body).toMatchObject({
      title: 'Favicon fehlt',
      projectId: 12,
      type: 'TASK',
      priority: 'NORMAL',
      assigneeUserId: null,
    })
    const column = document.querySelector('[data-column="OPEN"]')
    expect(column?.querySelector('[data-ticket="21"]')).not.toBeNull()
    expect(stage.text()).toContain('T-00021 «Favicon fehlt» ist erfasst.')
  })

  /** It stays for the next one, with the project kept and nothing complained about. */
  it('quickTicketsInARowTest', async () => {
    await open('/tickets?projekt=12')

    await stage.type('Titel', 'Favicon fehlt')
    await press('Enter')
    expect(title().value).toBe('')
    expect(document.activeElement).toBe(title())
    expect(line()?.querySelector('[aria-invalid="true"]')).toBeNull()

    await stage.type('Titel', 'Impressum')
    await press('Enter')
    expect(stage.written().map(({ body }) => body)).toMatchObject([
      { title: 'Favicon fehlt', projectId: 12 },
      { title: 'Impressum', projectId: 12 },
    ])
  })

  /** Across everything the customer is asked for first. */
  it('quickTicketWithoutACustomerTest', async () => {
    await open('/tickets')
    const customer = stage.field('Kunde')
    expect(document.activeElement).toBe(customer)

    await stage.type('Titel', 'Favicon fehlt')
    await press('Enter')
    expect(stage.written()).toEqual([])
    expect(customer.getAttribute('aria-invalid')).toBe('true')

    await stage.choose('Kunde', 'Muster AG')
    await press('Enter')
    expect(stage.written()[0].body).toMatchObject({
      partnerId: 11,
      projectId: null,
      title: 'Favicon fehlt',
    })
  })

  /** The board of one customer says whom the ticket is for. */
  it('quickTicketOnTheBoardOfACustomerTest', async () => {
    await open('/tickets?kunde=11')
    expect(document.activeElement).toBe(title())

    await stage.type('Titel', 'Rückruf')
    await stage.choose('Projekt', 'P-00012 Website')
    await press('Enter')

    expect(stage.written()[0].body).toMatchObject({ partnerId: null, projectId: 12 })
  })

  it('quickTicketWithoutATitleTest', async () => {
    await open('/tickets?projekt=12')

    await press('Enter')

    expect(stage.written()).toEqual([])
    expect(title().getAttribute('aria-invalid')).toBe('true')
  })

  it('quickTicketRefusedTest', async () => {
    await open('/tickets?projekt=12')
    stage.refuse(409, { detail: 'Das Projekt P-00012 ist abgeschlossen.' })

    await stage.type('Titel', 'Favicon fehlt')
    await press('Enter')

    expect(line()?.textContent).toContain('Das Projekt P-00012 ist abgeschlossen.')
    expect(title().value).toBe('Favicon fehlt')
  })

  it('quickTicketClosesWithEscapeTest', async () => {
    await open('/tickets?projekt=12')

    await press('Escape')

    expect(line()).toBeNull()
    expect(document.activeElement).toBe(add())
  })

  it('quickTicketWithoutTheRightTest', async () => {
    await stage.render(<TicketListPage />, '/tickets', READ)

    expect(document.querySelector('[data-column="OPEN"]')).not.toBeNull()
    expect(add()).toBeNull()
  })
})
