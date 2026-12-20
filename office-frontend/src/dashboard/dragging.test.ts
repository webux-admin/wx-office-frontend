import { describe, expect, it } from 'vitest'
import { dragTo, edgeScroll, gridMetrics, nearestCell, type GridMetrics } from './dragging'
import { isChanged, moveBy, startDraft } from './draft'
import { at, drawn } from './fixtures'
import type { SizeLimits } from './grid'

/** A cell every 100 pixels to the right and every 88 down. */
const METRICS: GridMetrics = { columnWidth: 84, rowHeight: 72, gap: 16 }

const LIMITS: SizeLimits = { min: { width: 2, height: 1 }, max: { width: 6, height: 4 } }

/** The lower right corner of a widget of so many columns and rows that begins at the first cell. */
function cornerAfter(columns: number, rows: number) {
  return { x: columns * 100 - 16, y: rows * 88 - 16 }
}

describe('gridMetrics', () => {
  const columns = Array.from({ length: 12 }, () => '78.6562px').join(' ')

  it('gridMetricsTest', () => {
    expect(
      gridMetrics({ gridTemplateColumns: columns, gridAutoRows: '72px', columnGap: '16px' }),
    ).toEqual({ columnWidth: 78.6562, rowHeight: 72, gap: 16 })
  })

  /** Below 1024 px two widgets stand side by side and nothing lies in cells. */
  it('gridMetricsInANarrowWindowTest', () => {
    expect(
      gridMetrics({ gridTemplateColumns: '300px 300px', gridAutoRows: 'auto', columnGap: '16px' }),
    ).toBeNull()
  })

  it('gridMetricsWithoutALayoutTest', () => {
    expect(gridMetrics({ gridTemplateColumns: '', gridAutoRows: '', columnGap: '' })).toBeNull()
    expect(
      gridMetrics({ gridTemplateColumns: columns, gridAutoRows: 'auto', columnGap: '16px' }),
    ).toBeNull()
    expect(
      gridMetrics({ gridTemplateColumns: columns, gridAutoRows: '72px', columnGap: 'normal' }),
    ).toBeNull()
  })
})

describe('nearestCell', () => {
  it('nearestCellTest', () => {
    expect(nearestCell({ x: 310, y: 170 }, METRICS)).toEqual({ column: 3, row: 2 })
  })

  it('nearestCellAtHalfACellTest', () => {
    expect(nearestCell({ x: 349.9, y: 131.9 }, METRICS)).toEqual({ column: 3, row: 1 })
    expect(nearestCell({ x: 350, y: 132 }, METRICS)).toEqual({ column: 4, row: 2 })
  })

  it('nearestCellOutsideOfTheGridTest', () => {
    expect(nearestCell({ x: -260, y: -90 }, METRICS)).toEqual({ column: -3, row: -1 })
    expect(nearestCell({ x: 1500, y: 880 }, METRICS)).toEqual({ column: 15, row: 10 })
  })
})

describe('dragTo moving', () => {
  const start = startDraft([at('a', 0, 0), at('b', 3, 0), at('c', 0, 2)])

  it('dragToTest', () => {
    const draft = dragTo(start, 'a', 'move', { x: 590, y: 100 }, METRICS, LIMITS)

    expect(drawn(draft.placements)).toEqual(['b 3/0 3x2', 'a 6/1 3x2', 'c 0/2 3x2'])
  })

  it('dragToOntoAnotherWidgetTest', () => {
    const draft = dragTo(start, 'a', 'move', { x: 280, y: -10 }, METRICS, LIMITS)

    expect(drawn(draft.placements)).toEqual(['a 3/0 3x2', 'c 0/2 3x2', 'b 3/2 3x2'])
  })

  it('dragToOutsideOfTheGridStopsAtTheEdgeTest', () => {
    const rightAndUp = dragTo(start, 'a', 'move', { x: 5000, y: -5000 }, METRICS, LIMITS)

    expect(drawn(rightAndUp.placements)[1]).toBe('a 9/0 3x2')
  })

  /** Two free rows lie under the last widget, and the lower one is as far as it goes. */
  it('dragToBelowTheLastWidgetTest', () => {
    const down = dragTo(start, 'a', 'move', { x: 0, y: 5000 }, METRICS, LIMITS)

    expect(drawn(down.placements).at(-1)).toBe('a 0/5 3x2')
  })

  it('dragToThereAndBackTest', () => {
    const there = dragTo(start, 'a', 'move', { x: 300, y: 0 }, METRICS, LIMITS)
    const back = dragTo(start, 'a', 'move', { x: 20, y: -30 }, METRICS, LIMITS)

    expect(isChanged(there, false)).toBe(true)
    expect(back).toBe(start)
  })

  /** Taken once more, a widget still gives back the places of those it displaced before. */
  it('dragToAfterAnEarlierStepTest', () => {
    const displaced = moveBy(start, 'a', { columns: 3, rows: 0 })
    const draft = dragTo(displaced, 'a', 'move', { x: 900, y: 0 }, METRICS, LIMITS)

    expect(drawn(displaced.placements)).toContain('b 3/2 3x2')
    expect(drawn(draft.placements)).toEqual(['b 3/0 3x2', 'a 9/0 3x2', 'c 0/2 3x2'])
  })

  it('dragToWithoutTheWidgetTest', () => {
    expect(dragTo(start, 'gone', 'move', { x: 300, y: 0 }, METRICS, LIMITS)).toBe(start)
  })
})

describe('dragTo resizing', () => {
  const start = startDraft([at('a', 0, 0), at('b', 3, 0), at('c', 0, 2)])

  it('dragToAtTheCornerTest', () => {
    const draft = dragTo(start, 'a', 'corner', cornerAfter(4, 3), METRICS, LIMITS)

    expect(drawn(draft.placements)).toEqual(['a 0/0 4x3', 'c 0/3 3x2', 'b 3/3 3x2'])
  })

  /** An edge changes one measure only, wherever the pointer strays to. */
  it('dragToAtAnEdgeTest', () => {
    const corner = cornerAfter(4, 3)

    expect(drawn(dragTo(start, 'a', 'right', corner, METRICS, LIMITS).placements)[0]).toBe(
      'a 0/0 4x2',
    )
    expect(drawn(dragTo(start, 'a', 'bottom', corner, METRICS, LIMITS).placements)[0]).toBe(
      'a 0/0 3x3',
    )
  })

  it('dragToAtHalfACellTest', () => {
    const edge = cornerAfter(3, 2)
    const under = { x: edge.x + 49, y: edge.y + 43 }
    const over = { x: edge.x + 50, y: edge.y + 44 }

    expect(dragTo(start, 'a', 'corner', under, METRICS, LIMITS)).toBe(start)
    expect(drawn(dragTo(start, 'a', 'corner', over, METRICS, LIMITS).placements)[0]).toBe(
      'a 0/0 4x3',
    )
  })

  it('dragToAtTheSmallestAndTheBiggestSizeTest', () => {
    const smallest = dragTo(start, 'a', 'corner', { x: -900, y: -900 }, METRICS, LIMITS)
    const biggest = dragTo(start, 'a', 'corner', { x: 1100, y: 1100 }, METRICS, LIMITS)

    expect(drawn(smallest.placements)[0]).toBe('a 0/0 2x1')
    expect(drawn(biggest.placements)[0]).toBe('a 0/0 6x4')
  })

  it('dragToAtTheRightEdgeOfTheGridTest', () => {
    const atTheEdge = startDraft([at('a', 8, 0)])
    const draft = dragTo(atTheEdge, 'a', 'right', cornerAfter(20, 2), METRICS, LIMITS)

    expect(drawn(draft.placements)).toEqual(['a 8/0 4x2'])
  })
})

describe('edgeScroll', () => {
  it('edgeScrollTest', () => {
    expect(edgeScroll(780, 800, 80)).toBe(0.75)
    expect(edgeScroll(20, 800, 80)).toBe(-0.75)
  })

  it('edgeScrollAwayFromTheEdgesTest', () => {
    expect(edgeScroll(400, 800, 80)).toBe(0)
    expect(edgeScroll(80, 800, 80)).toBe(0)
    expect(edgeScroll(720, 800, 80)).toBe(0)
  })

  it('edgeScrollBeyondTheWindowTest', () => {
    expect(edgeScroll(-300, 800, 80)).toBe(-1)
    expect(edgeScroll(1200, 800, 80)).toBe(1)
  })
})
