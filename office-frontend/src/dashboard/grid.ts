import type { WidgetPlacement } from '../lib/types'

/**
 * The grid of the overview: where a widget lies, how big it is, and what happens to the others
 * when one of them moves.
 *
 * <p>Pure arithmetic in cells, without React and without pixels, so every way of moving a widget
 * — the keyboard, the menu, later the pointer — ends in the same arrangement (ADR-0113). The
 * bounds are those the server checks (backend ADR-0201).
 */

/** The columns of the grid. */
export const GRID_COLUMNS = 12

/** The last row a widget may start in. */
export const LAST_ROW = 199

/** The most rows a widget may cover. */
export const MAX_HEIGHT = 12

/** The most widgets one overview holds. */
export const MAX_WIDGETS = 60

/** The height of one row, in rem. */
export const ROW_HEIGHT_REM = 4.5

/** The space between two widgets, in both directions, in rem. */
export const GRID_GAP_REM = 1

/** How many columns and rows a widget covers. */
export type Size = { width: number; height: number }

/** The smallest and the biggest size a widget can be drawn in. */
export type SizeLimits = { min: Size; max: Size }

/** One widget on the grid: which one it is, its upper left cell and its size. */
export type Placement = WidgetPlacement

/**
 * Whether two widgets share a cell. Two that only touch do not.
 *
 * @param one the one widget
 * @param other the other widget
 * @returns true if at least one cell belongs to both
 */
export function overlaps(one: Placement, other: Placement): boolean {
  return (
    one.column < other.column + other.width &&
    other.column < one.column + one.width &&
    one.row < other.row + other.height &&
    other.row < one.row + one.height
  )
}

/**
 * The widgets the way they are read: by row, then by column. This is also the order they follow
 * one another in on a small screen.
 *
 * @param placements the widgets, in any order
 * @returns the same widgets in reading order
 */
export function readingOrder(placements: readonly Placement[]): Placement[] {
  return [...placements].sort((one, other) => one.row - other.row || one.column - other.column)
}

/**
 * How many rows an arrangement covers.
 *
 * @param placements the widgets
 * @returns the number of rows down to the lower edge of the lowest widget, 0 without any
 */
export function rowCount(placements: readonly Placement[]): number {
  return Math.max(0, ...placements.map((placement) => placement.row + placement.height))
}

/**
 * Puts one widget at a place and moves out of its way what lies there.
 *
 * <p>Whatever is in the way goes down, only as far as it has to, and takes the next one along if
 * it lands on it. Nothing ever moves up or sideways, and nothing closes a gap: a gap is part of
 * the arrangement.
 *
 * @param placements the arrangement before; the widget itself may be in it or not
 * @param target the widget at its new place, inside the grid
 * @returns the arrangement after, in reading order, or null where somebody would have to go
 *   below the last row
 */
export function place(placements: readonly Placement[], target: Placement): Placement[] | null {
  const settled = [target]
  const others = readingOrder(placements.filter((other) => other.key !== target.key))
  for (const other of others) {
    const moved = givingWay(settled, other)
    if (moved.row > LAST_ROW) return null
    settled.push(moved)
  }
  return readingOrder(settled)
}

/**
 * Moves one widget down until it overlaps nobody, only as far as it has to. Where it overlaps
 * nobody already, it stays.
 *
 * @param settled the widgets that stay where they are
 * @param widget the widget that gives way
 * @returns the widget at its place, which may be below the last row
 */
export function givingWay(settled: readonly Placement[], widget: Placement): Placement {
  let moved = widget
  for (;;) {
    const current = moved
    const inTheWay = settled.filter((other) => overlaps(other, current))
    if (inTheWay.length === 0) return current
    moved = { ...current, row: rowCount(inTheWay) }
  }
}

/**
 * The first free place for a new widget, in reading order. Gaps are filled before anything is
 * added at the end, and nobody has to move.
 *
 * @param placements the arrangement
 * @param size the size of the new widget
 * @returns the upper left cell, or null where the grid is full
 */
export function freeSpot(
  placements: readonly Placement[],
  size: Size,
): { column: number; row: number } | null {
  const end = Math.min(rowCount(placements), LAST_ROW)
  for (let row = 0; row <= end; row += 1) {
    for (let column = 0; column + size.width <= GRID_COLUMNS; column += 1) {
      const spot = { key: '', column, row, ...size }
      if (!placements.some((other) => overlaps(other, spot))) return { column, row }
    }
  }
  return null
}

/**
 * Whether two arrangements are the same, whatever order their widgets stand in.
 *
 * @param one the one arrangement
 * @param other the other arrangement
 * @returns true if every widget lies at the same place in the same size
 */
export function sameArrangement(one: readonly Placement[], other: readonly Placement[]): boolean {
  if (one.length !== other.length) return false
  return one.every((widget) =>
    other.some(
      (twin) =>
        twin.key === widget.key &&
        twin.column === widget.column &&
        twin.row === widget.row &&
        twin.width === widget.width &&
        twin.height === widget.height,
    ),
  )
}
