import { describe, expect, it } from 'vitest'
import { at, drawn } from './fixtures'
import {
  LAST_ROW,
  freeSpot,
  givingWay,
  overlaps,
  place,
  readingOrder,
  rowCount,
  sameArrangement,
} from './grid'

describe('overlaps', () => {
  it('overlapsTest', () => {
    expect(overlaps(at('a', 0, 0), at('b', 2, 1))).toBe(true)
    expect(overlaps(at('b', 2, 1), at('a', 0, 0))).toBe(true)
  })

  it('overlapsWithTouchingWidgetsTest', () => {
    expect(overlaps(at('a', 3, 2), at('right', 6, 2))).toBe(false)
    expect(overlaps(at('a', 3, 2), at('below', 3, 4))).toBe(false)
    expect(overlaps(at('a', 3, 2), at('corner', 6, 4))).toBe(false)
  })

  it('overlapsWithAWidgetInsideAnotherTest', () => {
    expect(overlaps(at('big', 0, 0, 12, 12), at('small', 11, 11, 1, 1))).toBe(true)
  })
})

describe('readingOrder', () => {
  it('readingOrderTest', () => {
    const ordered = readingOrder([at('c', 0, 2), at('b', 6, 0), at('a', 0, 0)])

    expect(ordered.map((widget) => widget.key)).toEqual(['a', 'b', 'c'])
  })

  it('readingOrderLeavesTheInputAloneTest', () => {
    const given = [at('b', 6, 0), at('a', 0, 0)]

    readingOrder(given)

    expect(given.map((widget) => widget.key)).toEqual(['b', 'a'])
  })
})

describe('rowCount', () => {
  it('rowCountTest', () => {
    expect(rowCount([at('a', 0, 0), at('b', 3, 1, 3, 5), at('c', 6, 3)])).toBe(6)
  })

  it('rowCountWithoutWidgetsTest', () => {
    expect(rowCount([])).toBe(0)
  })
})

describe('place', () => {
  it('placePushesDownWhatIsInTheWayTest', () => {
    const after = place([at('a', 0, 0), at('b', 3, 0)], at('b', 0, 0))

    expect(drawn(after)).toEqual(['b 0/0 3x2', 'a 0/2 3x2'])
  })

  it('placeTakesTheNextOneAlongTest', () => {
    const after = place([at('a', 0, 0), at('b', 0, 2), at('c', 0, 4)], at('new', 0, 0, 3, 1))

    expect(drawn(after)).toEqual(['new 0/0 3x1', 'a 0/1 3x2', 'b 0/3 3x2', 'c 0/5 3x2'])
  })

  /** A gap below takes the push up: nobody moves further than it has to. */
  it('placePushesOnlyAsFarAsNeededTest', () => {
    const after = place([at('a', 0, 0), at('b', 0, 6)], at('new', 0, 0))

    expect(drawn(after)).toEqual(['new 0/0 3x2', 'a 0/2 3x2', 'b 0/6 3x2'])
  })

  it('placeKeepsTheGapItLeavesTest', () => {
    const after = place([at('a', 0, 0), at('b', 3, 0), at('c', 0, 2)], at('a', 9, 4))

    expect(drawn(after)).toEqual(['b 3/0 3x2', 'c 0/2 3x2', 'a 9/4 3x2'])
  })

  it('placeLeavesNeighboursAloneTest', () => {
    const after = place([at('a', 0, 0), at('b', 6, 0)], at('new', 3, 0))

    expect(drawn(after)).toEqual(['a 0/0 3x2', 'new 3/0 3x2', 'b 6/0 3x2'])
  })

  it('placeIntoAnEmptyGridTest', () => {
    expect(drawn(place([], at('a', 9, 0)))).toEqual(['a 9/0 3x2'])
  })

  it('placeWhereSomebodyWouldFallOutOfTheGridTest', () => {
    const before = [at('a', 0, LAST_ROW)]

    expect(place(before, at('new', 0, LAST_ROW))).toBeNull()
    expect(drawn(place(before, at('new', 3, LAST_ROW)))).toHaveLength(2)
  })
})

describe('givingWay', () => {
  it('givingWayTest', () => {
    const settled = [at('a', 0, 0), at('b', 0, 2, 12, 1)]

    expect(givingWay(settled, at('c', 1, 1)).row).toBe(3)
  })

  it('givingWayWithoutAnybodyInTheWayTest', () => {
    const widget = at('c', 3, 1)

    expect(givingWay([at('a', 0, 0)], widget)).toBe(widget)
  })
})

describe('freeSpot', () => {
  it('freeSpotFillsTheFirstGapTest', () => {
    const placements = [at('a', 0, 0), at('c', 6, 0), at('d', 9, 0)]

    expect(freeSpot(placements, { width: 3, height: 2 })).toEqual({ column: 3, row: 0 })
  })

  it('freeSpotBelowEverythingWhereNoGapFitsTest', () => {
    const placements = [at('a', 0, 0), at('c', 6, 0, 6, 2)]

    expect(freeSpot(placements, { width: 6, height: 4 })).toEqual({ column: 0, row: 2 })
  })

  it('freeSpotOnAnEmptyGridTest', () => {
    expect(freeSpot([], { width: 12, height: 12 })).toEqual({ column: 0, row: 0 })
  })

  it('freeSpotOnAFullGridTest', () => {
    const columns = [at('a', 0, LAST_ROW, 12, 2)]
    const rows = Array.from({ length: LAST_ROW }, (_, row) => at(`r${row}`, 0, row, 12, 1))

    expect(freeSpot([...rows, ...columns], { width: 1, height: 1 })).toBeNull()
  })
})

describe('sameArrangement', () => {
  it('sameArrangementInAnotherOrderTest', () => {
    expect(
      sameArrangement([at('a', 0, 0), at('b', 3, 0)], [at('b', 3, 0), at('a', 0, 0)]),
    ).toBe(true)
  })

  it('sameArrangementWithAnotherPlaceSizeOrWidgetTest', () => {
    const before = [at('a', 0, 0)]

    expect(sameArrangement(before, [at('a', 1, 0)])).toBe(false)
    expect(sameArrangement(before, [at('a', 0, 0, 4)])).toBe(false)
    expect(sameArrangement(before, [at('b', 0, 0)])).toBe(false)
    expect(sameArrangement(before, [])).toBe(false)
  })

  it('sameArrangementWithoutWidgetsTest', () => {
    expect(sameArrangement([], [])).toBe(true)
  })
})
