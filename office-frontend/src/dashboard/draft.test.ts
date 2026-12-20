import { describe, expect, it } from 'vitest'
import { at, drawn } from './fixtures'
import {
  addWidget,
  isChanged,
  moveBy,
  moveTo,
  removeWidget,
  resetDraft,
  resizeBy,
  startDraft,
  takeStep,
  widgetOf,
} from './draft'
import { LAST_ROW, MAX_WIDGETS, type SizeLimits } from './grid'

const LIMITS: SizeLimits = { min: { width: 2, height: 1 }, max: { width: 6, height: 4 } }

describe('startDraft', () => {
  it('startDraftTest', () => {
    const draft = startDraft([at('b', 3, 0), at('a', 0, 0)])

    expect(drawn(draft.placements)).toEqual(['a 0/0 3x2', 'b 3/0 3x2'])
    expect(isChanged(draft, true)).toBe(false)
  })
})

describe('moveTo', () => {
  it('moveToTest', () => {
    const draft = moveTo(startDraft([at('a', 0, 0), at('b', 3, 0)]), 'b', { column: 0, row: 0 })

    expect(drawn(draft.placements)).toEqual(['b 0/0 3x2', 'a 0/2 3x2'])
  })

  it('moveToOutsideTheGridStopsAtTheEdgeTest', () => {
    const start = startDraft([at('a', 4, 4)])

    expect(drawn(moveTo(start, 'a', { column: 40, row: -3 }).placements)).toEqual(['a 9/0 3x2'])
    expect(drawn(moveTo(start, 'a', { column: -1, row: 999 }).placements)).toEqual([
      `a 0/${LAST_ROW} 3x2`,
    ])
  })

  it('moveToWithoutTheWidgetTest', () => {
    const start = startDraft([at('a', 0, 0)])

    expect(moveTo(start, 'gone', { column: 1, row: 1 })).toBe(start)
  })
})

describe('moveBy', () => {
  it('moveByTest', () => {
    const draft = moveBy(startDraft([at('a', 3, 2)]), 'a', { columns: -1, rows: 1 })

    expect(drawn(draft.placements)).toEqual(['a 2/3 3x2'])
  })

  /** Whoever gave way goes back once the moving widget has passed. */
  it('moveByLetsADisplacedWidgetReturnTest', () => {
    let draft = startDraft([at('a', 0, 0), at('b', 0, 2)])

    draft = moveBy(draft, 'a', { columns: 0, rows: 1 })
    expect(drawn(draft.placements)).toEqual(['a 0/1 3x2', 'b 0/3 3x2'])
    draft = moveBy(draft, 'a', { columns: 0, rows: 1 })
    draft = moveBy(draft, 'a', { columns: 0, rows: 1 })
    draft = moveBy(draft, 'a', { columns: 0, rows: 1 })

    expect(drawn(draft.placements)).toEqual(['b 0/2 3x2', 'a 0/4 3x2'])
  })

  /** Work on another widget makes what is there now the arrangement to start from. */
  it('moveByAnotherWidgetKeepsWhatWasDisplacedTest', () => {
    let draft = startDraft([at('a', 0, 0), at('b', 0, 2), at('c', 9, 0)])

    draft = moveBy(draft, 'a', { columns: 0, rows: 1 })
    draft = moveBy(draft, 'c', { columns: -1, rows: 0 })
    draft = moveBy(draft, 'a', { columns: 3, rows: 0 })

    expect(drawn(draft.placements)).toEqual(['c 8/0 3x2', 'a 3/1 3x2', 'b 0/3 3x2'])
  })

  it('moveByAtTheEdgeGivesTheSameDraftTest', () => {
    const start = startDraft([at('a', 0, 0), at('b', 9, 0)])

    expect(moveBy(start, 'a', { columns: -1, rows: 0 })).toBe(start)
    expect(moveBy(start, 'a', { columns: 0, rows: -1 })).toBe(start)
    expect(moveBy(start, 'b', { columns: 1, rows: 0 })).toBe(start)
    expect(moveBy(start, 'gone', { columns: 1, rows: 0 })).toBe(start)
  })
})

describe('resizeBy', () => {
  it('resizeByTest', () => {
    const draft = resizeBy(
      startDraft([at('a', 0, 0), at('b', 3, 0)]),
      'a',
      { width: 1, height: 0 },
      LIMITS,
    )

    expect(drawn(draft.placements)).toEqual(['a 0/0 4x2', 'b 3/2 3x2'])
  })

  it('resizeByAtTheSmallestAndTheBiggestSizeTest', () => {
    const smallest = startDraft([at('a', 0, 0, 2, 1)])
    const biggest = startDraft([at('a', 0, 0, 6, 4)])

    expect(resizeBy(smallest, 'a', { width: -1, height: 0 }, LIMITS)).toBe(smallest)
    expect(resizeBy(smallest, 'a', { width: 0, height: -1 }, LIMITS)).toBe(smallest)
    expect(resizeBy(biggest, 'a', { width: 1, height: 0 }, LIMITS)).toBe(biggest)
    expect(resizeBy(biggest, 'a', { width: 0, height: 1 }, LIMITS)).toBe(biggest)
  })

  it('resizeByAtTheRightEdgeOfTheGridTest', () => {
    const start = startDraft([at('a', 9, 0)])

    expect(resizeBy(start, 'a', { width: 1, height: 0 }, LIMITS)).toBe(start)
  })

  /** A size stored under other limits shrinks and grows towards the limits, never away. */
  it('resizeByOutsideOfTheLimitsTest', () => {
    const big = startDraft([at('a', 0, 0, 8, 2)])
    const small = startDraft([at('a', 0, 0, 1, 1)])

    expect(resizeBy(big, 'a', { width: 1, height: 0 }, LIMITS)).toBe(big)
    expect(drawn(resizeBy(big, 'a', { width: -1, height: 0 }, LIMITS).placements)).toEqual([
      'a 0/0 7x2',
    ])
    expect(resizeBy(small, 'a', { width: -1, height: 0 }, LIMITS)).toBe(small)
    expect(drawn(resizeBy(small, 'a', { width: 1, height: 0 }, LIMITS).placements)).toEqual([
      'a 0/0 2x1',
    ])
  })
})

describe('takeStep', () => {
  it('takeStepTest', () => {
    const start = startDraft([at('a', 3, 0)])

    expect(
      drawn(takeStep(start, 'a', { move: { columns: -1, rows: 2 } }, LIMITS).placements),
    ).toEqual(['a 2/2 3x2'])
    expect(
      drawn(takeStep(start, 'a', { grow: { width: 1, height: -1 } }, LIMITS).placements),
    ).toEqual(['a 3/0 4x1'])
  })

  it('takeStepAtALimitTest', () => {
    const start = startDraft([at('a', 0, 0, 6, 4)])

    expect(takeStep(start, 'a', { grow: { width: 1, height: 0 } }, LIMITS)).toBe(start)
  })
})

describe('removeWidget', () => {
  it('removeWidgetKeepsTheGapTest', () => {
    const draft = removeWidget(startDraft([at('a', 0, 0), at('b', 3, 0), at('c', 0, 2)]), 'a')

    expect(drawn(draft.placements)).toEqual(['b 3/0 3x2', 'c 0/2 3x2'])
  })

  it('removeWidgetWithoutTheWidgetTest', () => {
    const start = startDraft([at('a', 0, 0)])

    expect(removeWidget(start, 'gone')).toBe(start)
  })
})

describe('addWidget', () => {
  it('addWidgetIntoTheFirstGapTest', () => {
    const draft = addWidget(
      startDraft([at('a', 0, 0), at('b', 6, 0, 6, 2)]),
      'c',
      { width: 3, height: 2 },
    )

    expect(drawn(draft.placements)).toEqual(['a 0/0 3x2', 'c 3/0 3x2', 'b 6/0 6x2'])
  })

  it('addWidgetThatIsThereAlreadyTest', () => {
    const start = startDraft([at('a', 0, 0)])

    expect(addWidget(start, 'a', { width: 3, height: 2 })).toBe(start)
  })

  it('addWidgetToAFullOverviewTest', () => {
    const full = startDraft(
      Array.from({ length: MAX_WIDGETS }, (_, index) => at(`w${index}`, 0, index, 1, 1)),
    )

    expect(addWidget(full, 'more', { width: 1, height: 1 })).toBe(full)
  })

  it('addWidgetWithoutAFreePlaceTest', () => {
    const start = startDraft(
      Array.from({ length: 17 }, (_, index) => at(`w${index}`, 0, index * 12, 12, 12)),
    )

    expect(addWidget(start, 'more', { width: 1, height: 1 })).toBe(start)
  })
})

describe('resetDraft', () => {
  it('resetDraftTest', () => {
    const changed = moveBy(startDraft([at('a', 0, 0)]), 'a', { columns: 1, rows: 0 })

    const draft = resetDraft(changed, [at('b', 3, 0), at('a', 0, 0)])

    expect(drawn(draft.placements)).toEqual(['a 0/0 3x2', 'b 3/0 3x2'])
    expect(draft.reset).toBe(true)
  })

  it('resetDraftIsOverWithTheNextChangeTest', () => {
    const reset = resetDraft(startDraft([at('a', 4, 0)]), [at('a', 0, 0)])

    expect(moveBy(reset, 'a', { columns: 1, rows: 0 }).reset).toBe(false)
    expect(removeWidget(reset, 'a').reset).toBe(false)
    expect(addWidget(reset, 'b', { width: 3, height: 2 }).reset).toBe(false)
  })
})

describe('isChanged', () => {
  it('isChangedTest', () => {
    const start = startDraft([at('a', 0, 0)])
    const moved = moveBy(start, 'a', { columns: 1, rows: 0 })

    expect(isChanged(moved, false)).toBe(true)
    expect(isChanged(moveBy(moved, 'a', { columns: -1, rows: 0 }), false)).toBe(false)
  })

  /** A stored arrangement that looks like the standard is still taken away by a reset. */
  it('isChangedByAResetTest', () => {
    const reset = resetDraft(startDraft([at('a', 0, 0)]), [at('a', 0, 0)])

    expect(isChanged(reset, true)).toBe(true)
    expect(isChanged(reset, false)).toBe(false)
  })
})

describe('widgetOf', () => {
  it('widgetOfTest', () => {
    const draft = startDraft([at('a', 0, 0), at('b', 3, 0)])

    expect(widgetOf(draft, 'b')).toEqual(at('b', 3, 0))
    expect(widgetOf(draft, 'gone')).toBeUndefined()
  })
})
