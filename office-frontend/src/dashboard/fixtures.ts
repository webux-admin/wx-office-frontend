import type { Placement } from './grid'

/**
 * A placed widget for a test, written the way it is read: where, then how big.
 *
 * @param key the widget
 * @param column the column of its left edge, from 0
 * @param row the row of its upper edge, from 0
 * @param width how many columns it covers
 * @param height how many rows it covers
 * @returns the placed widget
 */
export function at(
  key: string,
  column: number,
  row: number,
  width = 3,
  height = 2,
): Placement {
  return { key, column, row, width, height }
}

/**
 * An arrangement in one line per widget, so a failed expectation shows where each one lies.
 *
 * @param placements the widgets
 * @returns for example `['a 0/0 3x2']`
 */
export function drawn(placements: readonly Placement[] | null): string[] {
  return (placements ?? []).map(
    ({ key, column, row, width, height }) => `${key} ${column}/${row} ${width}x${height}`,
  )
}
