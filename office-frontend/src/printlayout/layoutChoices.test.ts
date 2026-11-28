import { describe, expect, it } from 'vitest'
import type { PrintLayout } from '../lib/types'
import { copyLayoutChoices, layoutChoice } from './layoutChoices'

/** A form, with only what the choices read spelled out. */
function form(fields: Partial<PrintLayout> & { id: number; name: string }): PrintLayout {
  return { code: `F${fields.id}`, system: false, active: true, designed: true, ...fields }
}

const STANDARD = form({ id: 1, name: 'Standard' })
const WITHOUT_PRICES = form({ id: 2, name: 'Ohne Preise' })
const RETIRED = form({ id: 3, name: 'Alt 2024', active: false })

describe('layoutChoice', () => {
  it('layoutChoiceTest', () => {
    expect(layoutChoice(WITHOUT_PRICES)).toEqual({ value: '2', label: 'Ohne Preise' })
  })

  it('layoutChoiceOfARetiredFormTest', () => {
    // Marked in words and in tone: a retired form must not read like one that still prints.
    expect(layoutChoice(RETIRED)).toEqual({ value: '3', label: 'Alt 2024 (deaktiviert)', quiet: true })
  })
})

describe('copyLayoutChoices', () => {
  it('copyLayoutChoicesTest', () => {
    expect(copyLayoutChoices([STANDARD, WITHOUT_PRICES, RETIRED], '2', 'Wie der Beleg')).toEqual([
      { value: '', label: 'Wie der Beleg', quiet: true },
      { value: '1', label: 'Standard' },
      { value: '2', label: 'Ohne Preise' },
    ])
  })

  it('copyLayoutChoicesWithoutFormsTest', () => {
    // Before the forms arrive, «as the document» is still a choice.
    expect(copyLayoutChoices([], '', 'Wie der Beleg')).toEqual([
      { value: '', label: 'Wie der Beleg', quiet: true },
    ])
  })

  it('copyLayoutChoicesKeepsTheRetiredFormACopyCarriesTest', () => {
    expect(copyLayoutChoices([STANDARD, RETIRED], '3', 'Wie der Beleg')).toEqual([
      { value: '', label: 'Wie der Beleg', quiet: true },
      { value: '1', label: 'Standard' },
      { value: '3', label: 'Alt 2024 (deaktiviert)', quiet: true },
    ])
  })

  it('copyLayoutChoicesLeavesOutARetiredFormNobodyCarriesTest', () => {
    expect(copyLayoutChoices([RETIRED], '', 'Wie der Beleg').map((choice) => choice.value)).toEqual([''])
  })
})
