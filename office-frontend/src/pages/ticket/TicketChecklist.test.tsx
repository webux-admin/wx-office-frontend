// @vitest-environment jsdom
import { act } from 'react'
import { Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { TicketPage } from '../TicketPage'
import { LOGO, OLD, READ, WRITE, checklistOf, ticketOf, ticketStage } from './ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

/** A ticket whose checklist holds «Entwurf», ticked, and two open items. */
const LISTED = ticketOf(LOGO, {
  checklist: checklistOf(['Entwurf', 'Text', 'Druck'], [1]),
  checklistDone: 1,
  checklistTotal: 3,
})

const render = (path = '/tickets/7', permissions = WRITE) =>
  stage.render(
    <Routes>
      <Route path="/tickets" element={<p>Liste</p>} />
      <Route path="/tickets/:id" element={<TicketPage />} />
    </Routes>,
    path,
    permissions,
  )

const list = () => document.querySelector('ul[aria-label="Checkliste"]')
const items = () => [...(list()?.querySelectorAll('li') ?? [])].map((item) => item.textContent)
const box = (label: string) => stage.field(label) as HTMLInputElement
const panel = () =>
  [...document.querySelectorAll('section')].find(
    (section) => section.querySelector('h2')?.textContent === 'Checkliste',
  )

describe('TicketChecklist', () => {
  it('ticketChecklistTest', async () => {
    stage.holds([LISTED])
    await render()

    expect(items()).toEqual(['Entwurf', 'Text', 'Druck'])
    expect(box('Entwurf').checked).toBe(true)
    expect(box('Text').checked).toBe(false)
    expect(panel()?.querySelector('header')?.textContent).toBe('Checkliste1 von 3 erledigt')
  })

  it('ticketChecklistWithoutItemsTest', async () => {
    stage.holds([LOGO])
    await render()

    expect(list()).toBeNull()
    expect(panel()?.textContent).not.toContain('erledigt')
    expect(box('Neuer Punkt').value).toBe('')
  })

  /** There is nothing to read and nothing to press. */
  it('ticketChecklistWithoutItemsToAReaderTest', async () => {
    stage.holds([LOGO])
    await render('/tickets/7', READ)

    expect(panel()).toBeUndefined()
  })

  it('ticketChecklistToAReaderTest', async () => {
    stage.holds([LISTED])
    await render('/tickets/7', READ)

    expect(items()).toEqual(['Entwurf', 'Text', 'Druck'])
    expect(box('Text').disabled).toBe(true)
    expect(panel()?.querySelectorAll('button')).toHaveLength(0)
    expect(panel()?.querySelectorAll('input:not([type="checkbox"])')).toHaveLength(0)
  })

  it('ticketChecklistOfAnArchivedProjectTest', async () => {
    stage.holds([ticketOf(OLD, { checklist: checklistOf(['Entwurf']) })])
    await render('/tickets/9')

    expect(box('Entwurf').disabled).toBe(true)
    expect(panel()?.querySelectorAll('button')).toHaveLength(0)
  })
})

describe('adding an item', () => {
  /** Enter adds it and leaves the field ready for the next one. */
  it('addItemsTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.type('Neuer Punkt', ' Freigabe ')
    await stage.key('Enter')
    await stage.type('Neuer Punkt', 'Versand')
    await stage.key('Enter')

    expect(items()).toEqual(['Entwurf', 'Text', 'Druck', 'Freigabe', 'Versand'])
    expect(box('Neuer Punkt').value).toBe('')
    expect(document.activeElement).toBe(box('Neuer Punkt'))
    // The second names the state the first one left, and nothing says a word about the ticks.
    expect(stage.written().map(({ body }) => body)).toEqual([
      {
        lockVersion: 3,
        items: [
          { id: 1, text: 'Entwurf' },
          { id: 2, text: 'Text' },
          { id: 3, text: 'Druck' },
          { text: 'Freigabe' },
        ],
      },
      expect.objectContaining({ lockVersion: 4 }),
    ])
    expect(box('Entwurf').checked).toBe(true)
  })

  it('addItemWithTheSignTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.type('Neuer Punkt', 'Entwurf')
    await stage.pressSign('Punkt hinzufügen')

    expect(items()).toEqual(['Entwurf'])
  })

  it('addItemWithoutTextTest', async () => {
    stage.holds([LOGO])
    await render()

    await stage.type('Neuer Punkt', '  ')
    await stage.key('Enter')

    expect(stage.written()).toEqual([])
  })

  /** What was typed in the fields of the ticket stays, and is saved on the new state. */
  it('addItemKeepsWhatIsTypedTest', async () => {
    stage.holds([LOGO])
    await render()
    await stage.type('Titel', 'Logo tauschen')

    await stage.type('Neuer Punkt', 'Entwurf')
    await stage.key('Enter')

    expect(box('Titel').value).toBe('Logo tauschen')
    await stage.press('Speichern')
    expect(stage.written().at(-1)?.body).toMatchObject({ title: 'Logo tauschen', lockVersion: 4 })
    expect(stage.address()).toBe('/tickets')
  })

  /** Somebody else was faster: the text is still there, and the next Enter goes through. */
  it('addItemToAnOlderStateTest', async () => {
    stage.holds([LOGO])
    await render()
    stage.changeElsewhere(7, { priority: 'LOW' })

    await stage.type('Neuer Punkt', 'Entwurf')
    await stage.key('Enter')
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain('inzwischen geändert')
    expect(box('Neuer Punkt').value).toBe('Entwurf')

    await stage.key('Enter')
    expect(items()).toEqual(['Entwurf'])
    expect(panel()?.querySelector('[role="alert"]')).toBeNull()
  })

  it('addItemToAFullListTest', async () => {
    const texts = Array.from({ length: 50 }, (_, index) => `Punkt ${index + 1}`)
    stage.holds([ticketOf(LOGO, { checklist: checklistOf(texts) })])
    await render()

    expect(items()).toHaveLength(50)
    expect(() => stage.field('Neuer Punkt')).toThrow()
    expect(panel()?.textContent).toContain('Eine Checkliste hat höchstens 50 Punkte.')
  })
})

describe('changing items', () => {
  it('renameItemTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.pressSign('Aktionen zu «Text»')
    await stage.press('Umbenennen')
    expect(document.activeElement).toBe(box('«Text» umbenennen'))
    await stage.type('«Text» umbenennen', 'Texte')
    await stage.key('Enter')

    expect(items()).toEqual(['Entwurf', 'Texte', 'Druck'])
    expect(stage.tickets()[0].checklist[1]).toEqual({ id: 2, text: 'Texte', done: false })
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Aktionen zu «Texte»')
  })

  it('renameItemGivenUpTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.pressSign('Aktionen zu «Text»')
    await stage.press('Umbenennen')
    await stage.type('«Text» umbenennen', 'Texte')
    await stage.key('Escape')

    expect(items()).toEqual(['Entwurf', 'Text', 'Druck'])
    expect(stage.written()).toEqual([])
    // Escape ended the renaming and nothing else.
    expect(stage.dialog()).toBeUndefined()
    expect(stage.address()).toBe('/tickets/7')
  })

  it('renameItemWithoutTextTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.pressSign('Aktionen zu «Text»')
    await stage.press('Umbenennen')
    await stage.type('«Text» umbenennen', ' ')
    await stage.pressSign('Übernehmen')

    expect(stage.written()).toEqual([])
    expect(panel()?.textContent).toContain('Ein Punkt braucht einen Text.')
  })

  it('renameItemWithoutAChangeTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.pressSign('Aktionen zu «Text»')
    await stage.press('Umbenennen')
    await stage.key('Enter')

    expect(stage.written()).toEqual([])
    expect(items()).toEqual(['Entwurf', 'Text', 'Druck'])
  })

  it('moveItemTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.pressSign('Druck nach oben')
    await stage.pressSign('Entwurf nach unten')

    expect(items()).toEqual(['Druck', 'Entwurf', 'Text'])
    expect(box('Entwurf').checked).toBe(true)
  })

  it('moveItemAtTheEndTest', async () => {
    stage.holds([LISTED])
    await render()

    await expect(stage.pressSign('Entwurf nach oben')).rejects.toThrow()
    await expect(stage.pressSign('Druck nach unten')).rejects.toThrow()
  })

  it('removeItemTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.pressSign('Aktionen zu «Text»')
    await stage.press('Löschen')

    expect(items()).toEqual(['Entwurf', 'Druck'])
    expect(document.activeElement).toBe(box('Neuer Punkt'))
  })
})

describe('ticking', () => {
  it('tickTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.tick('Text')
    await stage.tick('Entwurf')

    expect(stage.written()).toEqual([
      { method: 'POST', url: '/api/tenants/1/tickets/7/checklist/2/done', body: { done: true } },
      { method: 'POST', url: '/api/tenants/1/tickets/7/checklist/1/done', body: { done: false } },
    ])
    expect(panel()?.textContent).toContain('1 von 3')
    expect(stage.tickets()[0].lockVersion).toBe(LOGO.lockVersion)
  })

  /** It shows before the answer is there, twice in a row as well. */
  it('tickShowsAtOnceTest', async () => {
    stage.holds([LISTED])
    await render()
    const answer = stage.holdWrites()

    await stage.tick('Text')
    await stage.tick('Druck')
    expect(panel()?.textContent).toContain('3 von 3')

    await answer()
    expect(stage.tickets()[0].checklistDone).toBe(3)
    expect(panel()?.textContent).toContain('3 von 3')
  })

  it('tickRefusedTest', async () => {
    stage.holds([LISTED])
    await render()

    stage.refuse(404, { detail: 'Diesen Punkt gibt es nicht mehr.' })
    await stage.tick('Text')

    expect(box('Text').checked).toBe(false)
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain('gibt es nicht mehr')
  })

  /** Open items hold nothing up. */
  it('ticketIsDoneWithOpenItemsTest', async () => {
    stage.holds([LISTED])
    await render()

    await stage.choose('Status', 'DONE')
    await stage.press('Speichern')

    expect(stage.tickets()[0].status).toBe('DONE')
    expect(stage.address()).toBe('/tickets')
  })
})

describe('saving the ticket while a step is on its way', () => {
  /** Both move the ticket on, so «Speichern» waits and goes on from the state the step left. */
  it('saveWhileAnItemMovesTest', async () => {
    stage.holds([LISTED])
    await render()
    await stage.type('Titel', 'Logo tauschen')
    const answer = stage.holdWrites()

    await stage.pressSign('Druck nach oben')
    await stage.press('Speichern')
    expect(stage.written()).toHaveLength(1)

    await answer()
    expect(stage.written().map(({ body }) => body)).toEqual([
      expect.objectContaining({ lockVersion: 3 }),
      expect.objectContaining({ title: 'Logo tauschen', lockVersion: 4 }),
    ])
    expect(stage.tickets()[0].checklist.map(({ text }) => text)).toEqual(['Entwurf', 'Druck', 'Text'])
    expect(stage.address()).toBe('/tickets')
  })

  /** Somebody else was faster than the step: the mask stays and says so, for both of them. */
  it('saveWhileAStepIsRefusedTest', async () => {
    stage.holds([LISTED])
    await render()
    await stage.type('Titel', 'Logo tauschen')
    const answer = stage.holdWrites()

    await stage.pressSign('Druck nach oben')
    await stage.press('Speichern')
    stage.changeElsewhere(7, { title: 'Logo erneuern' })
    await answer()

    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain('inzwischen geändert')
    expect(stage.address()).toBe('/tickets/7')
    expect(stage.tickets()[0].title).toBe('Logo erneuern')
    expect(box('Titel').value).toBe('Logo tauschen')
  })
})

describe('leaving with an item that is not added', () => {
  it('leaveWithAnItemTypedTest', async () => {
    stage.holds([LISTED])
    await render()
    await stage.type('Neuer Punkt', 'Freigabe')

    await act(async () => (document.activeElement as HTMLElement).blur())
    await stage.key('Escape')

    expect(stage.text()).toContain('Änderungen verwerfen?')
    expect(stage.address()).toBe('/tickets/7')
  })
})
