import { describe, expect, it } from 'vitest'
import { BADGE_ROW_REM, heightForListRows, listRowsThatFit } from './listRows'

describe('listRowsThatFit', () => {
  /** The standard height shows the six rows the overview has always shown. */
  it('listRowsThatFitInTheStandardHeightTest', () => {
    expect(listRowsThatFit(4)).toBe(6)
  })

  it('listRowsThatFitAtTheEdgesTest', () => {
    expect(listRowsThatFit(1)).toBe(1)
    expect(listRowsThatFit(2)).toBe(2)
    expect(listRowsThatFit(12)).toBe(24)
  })

  /** Rows with a badge are higher: six fill the standard height to the pixel, and no more fit. */
  it('listRowsThatFitWithHigherRowsTest', () => {
    expect(listRowsThatFit(4, BADGE_ROW_REM)).toBe(6)
    expect(listRowsThatFit(5, BADGE_ROW_REM)).toBe(7)
    expect(listRowsThatFit(12, BADGE_ROW_REM)).toBe(21)
  })
})

describe('heightForListRows', () => {
  it('heightForListRowsTest', () => {
    const height = heightForListRows(10, 4)

    expect(listRowsThatFit(height)).toBeGreaterThanOrEqual(10)
    expect(listRowsThatFit(height - 1)).toBeLessThan(10)
  })

  it('heightForListRowsNeverUndercutsTheStandardTest', () => {
    expect(heightForListRows(0, 4)).toBe(4)
    expect(heightForListRows(6, 4)).toBe(4)
    expect(heightForListRows(7, 4)).toBe(5)
  })

  it('heightForListRowsStopsAtTheHighestWidgetTest', () => {
    expect(heightForListRows(500, 4)).toBe(12)
  })
})
