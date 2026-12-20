import { describe, expect, it } from 'vitest'
import { changeText, placeText } from './describe'
import { moveBy, removeWidget, startDraft } from './draft'
import { at } from './fixtures'

describe('placeText', () => {
  it('placeTextCountsFromOneTest', () => {
    expect(placeText(at('a', 0, 0))).toBe('Spalte 1, Zeile 1, 3 breit, 2 hoch')
    expect(placeText(at('a', 9, 4, 3, 1))).toBe('Spalte 10, Zeile 5, 3 breit, 1 hoch')
  })
})

describe('changeText', () => {
  it('changeTextTest', () => {
    const before = startDraft([at('a', 0, 0)])
    const after = moveBy(before, 'a', { columns: 1, rows: 0 })

    expect(changeText('Rechnungen', before, after, 'a')).toBe(
      'Rechnungen: Spalte 2, Zeile 1, 3 breit, 2 hoch.',
    )
  })

  it('changeTextNamesHowManyOthersMovedTest', () => {
    const one = startDraft([at('a', 0, 2), at('b', 0, 0)])
    const two = startDraft([at('a', 0, 2, 6, 2), at('b', 0, 0), at('c', 3, 0)])
    const up = { columns: 0, rows: -1 }

    expect(changeText('A', one, moveBy(one, 'a', up), 'a')).toContain(
      ' Ein anderes Widget ist verschoben.',
    )
    expect(changeText('A', two, moveBy(two, 'a', up), 'a')).toContain(
      ' 2 andere Widgets sind verschoben.',
    )
  })

  it('changeTextAtAnEdgeTest', () => {
    const draft = startDraft([at('a', 0, 0)])

    expect(changeText('A', draft, moveBy(draft, 'a', { columns: -1, rows: 0 }), 'a')).toBe(
      'A bleibt: weiter geht es nicht.',
    )
  })

  it('changeTextOfARemovedWidgetTest', () => {
    const draft = startDraft([at('a', 0, 0)])

    expect(changeText('A', draft, removeWidget(draft, 'a'), 'a')).toBe('A entfernt.')
  })
})
