import { describe, expect, it } from 'vitest'
import { splitByVisibility, standardArrangement, withHidden, type StandardWidget } from './arrangement'
import { at, drawn } from './fixtures'
import { LAST_ROW, MAX_WIDGETS } from './grid'

function tile(key: string): StandardWidget {
  return { key, kind: 'tile', size: { width: 3, height: 2 } }
}

function list(key: string, height = 4): StandardWidget {
  return { key, kind: 'list', size: { width: 6, height } }
}

describe('standardArrangement', () => {
  it('standardArrangementTest', () => {
    const widgets = [tile('a'), tile('b'), tile('c'), tile('d'), tile('e'), list('f'), list('g'), list('h')]

    expect(drawn(standardArrangement(widgets))).toEqual([
      'a 0/0 3x2',
      'b 3/0 3x2',
      'c 6/0 3x2',
      'd 9/0 3x2',
      'e 0/2 3x2',
      'f 0/4 6x4',
      'g 6/4 6x4',
      'h 0/8 6x4',
    ])
  })

  /** A missing right leaves no gap: what is left moves up. */
  it('standardArrangementWithoutSomeWidgetsTest', () => {
    expect(drawn(standardArrangement([tile('b'), tile('e'), list('g')]))).toEqual([
      'b 0/0 3x2',
      'e 3/0 3x2',
      'g 0/2 6x4',
    ])
  })

  it('standardArrangementWithListsOnlyTest', () => {
    expect(drawn(standardArrangement([list('f')]))).toEqual(['f 0/0 6x4'])
  })

  it('standardArrangementWithoutWidgetsTest', () => {
    expect(standardArrangement([])).toEqual([])
  })

  /** The row under two lists of different heights begins under the higher one. */
  it('standardArrangementUnderAHigherListTest', () => {
    expect(drawn(standardArrangement([list('f', 7), list('g'), list('h')]))).toEqual([
      'f 0/0 6x7',
      'g 6/0 6x4',
      'h 0/7 6x4',
    ])
  })
})

describe('splitByVisibility', () => {
  it('splitByVisibilityTest', () => {
    const stored = [at('lager', 3, 0), at('b', 0, 2), at('a', 0, 0), at('unknown', 6, 0)]

    const { shown, hidden } = splitByVisibility(stored, new Set(['a', 'b', 'c']))

    expect(drawn(shown)).toEqual(['a 0/0 3x2', 'b 0/2 3x2'])
    expect(drawn(hidden)).toEqual(['lager 3/0 3x2', 'unknown 6/0 3x2'])
  })

  it('splitByVisibilityWithoutWidgetsTest', () => {
    expect(splitByVisibility([], new Set(['a']))).toEqual({ shown: [], hidden: [] })
  })
})

describe('withHidden', () => {
  it('withHiddenInItsOldPlaceTest', () => {
    expect(drawn(withHidden([at('a', 0, 0)], [at('lager', 3, 0)]))).toEqual([
      'a 0/0 3x2',
      'lager 3/0 3x2',
    ])
  })

  /** What the user sees stays; the widget nobody sees is the one that gives way. */
  it('withHiddenWhereThePlaceIsTakenTest', () => {
    expect(
      drawn(withHidden([at('a', 3, 0), at('b', 3, 2)], [at('lager', 3, 0), at('x', 3, 2)])),
    ).toEqual(['a 3/0 3x2', 'b 3/2 3x2', 'lager 3/4 3x2', 'x 3/6 3x2'])
  })

  it('withHiddenWithoutARowLeftTest', () => {
    const last = at('a', 0, LAST_ROW)

    expect(drawn(withHidden([last], [at('lager', 0, LAST_ROW)]))).toEqual([`a 0/${LAST_ROW} 3x2`])
  })

  /** The server refuses more, and then nothing at all would be stored. */
  it('withHiddenOnAFullOverviewTest', () => {
    const full = Array.from({ length: MAX_WIDGETS - 1 }, (_, index) => at(`w${index}`, 0, index, 1, 1))

    const all = withHidden(full, [at('lager', 3, 0), at('x', 6, 0)])

    expect(all).toHaveLength(MAX_WIDGETS)
    expect(all.map(({ key }) => key)).toContain('lager')
  })

  it('withHiddenWithoutHiddenWidgetsTest', () => {
    expect(drawn(withHidden([at('a', 0, 0)], []))).toEqual(['a 0/0 3x2'])
  })
})
