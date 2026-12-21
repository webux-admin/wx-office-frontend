import { describe, expect, it } from 'vitest'
import {
  checklistEntries,
  checklistProgressText,
  checklistTickUrl,
  checklistUrl,
  withItem,
  withItemMoved,
  withItemText,
  withoutItem,
} from './ticketChecklist'

const ITEMS = [
  { id: 1, text: 'Entwurf' },
  { id: 2, text: 'Text' },
  { id: 3, text: 'Druck' },
]

const texts = (items: { text: string }[]) => items.map(({ text }) => text)

describe('addresses', () => {
  it('checklistUrlTest', () => {
    expect(checklistUrl(1, 7)).toBe('/api/tenants/1/tickets/7/checklist')
    expect(checklistTickUrl(1, 7, 3)).toBe('/api/tenants/1/tickets/7/checklist/3/done')
  })
})

describe('changes of the list', () => {
  /** The ticks stay with the backend: the list never says anything about them. */
  it('checklistEntriesTest', () => {
    expect(checklistEntries([{ id: 1, text: 'Entwurf', done: true }])).toEqual([
      { id: 1, text: 'Entwurf' },
    ])
    expect(checklistEntries([])).toEqual([])
  })

  it('withItemTest', () => {
    expect(withItem(' Freigabe ')(ITEMS)).toEqual([...ITEMS, { text: 'Freigabe' }])
    expect(withItem('Erster')([])).toEqual([{ text: 'Erster' }])
  })

  it('withItemTextTest', () => {
    expect(withItemText(2, ' Texte ')(ITEMS)[1]).toEqual({ id: 2, text: 'Texte' })
    expect(withItemText(9, 'Texte')(ITEMS)).toEqual(ITEMS)
  })

  it('withoutItemTest', () => {
    expect(texts(withoutItem(2)(ITEMS))).toEqual(['Entwurf', 'Druck'])
    expect(withoutItem(9)(ITEMS)).toEqual(ITEMS)
  })

  it('withItemMovedTest', () => {
    expect(texts(withItemMoved(2, -1)(ITEMS))).toEqual(['Text', 'Entwurf', 'Druck'])
    expect(texts(withItemMoved(2, 1)(ITEMS))).toEqual(['Entwurf', 'Druck', 'Text'])
  })

  it('withItemMovedAtTheEndTest', () => {
    expect(withItemMoved(1, -1)(ITEMS)).toEqual(ITEMS)
    expect(withItemMoved(3, 1)(ITEMS)).toEqual(ITEMS)
  })

  it('withItemMovedThatIsGoneTest', () => {
    expect(withItemMoved(9, -1)(ITEMS)).toEqual(ITEMS)
    expect(withItemMoved(9, 1)(ITEMS)).toEqual(ITEMS)
  })
})

describe('checklistProgressText', () => {
  it('checklistProgressTextTest', () => {
    expect(checklistProgressText(3, 5)).toBe('3 von 5 erledigt')
    expect(checklistProgressText(0, 50)).toBe('0 von 50 erledigt')
  })
})
