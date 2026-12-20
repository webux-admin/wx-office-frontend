import {
  GRID_COLUMNS,
  LAST_ROW,
  MAX_WIDGETS,
  givingWay,
  readingOrder,
  rowCount,
  type Placement,
  type Size,
} from './grid'

/**
 * What lies on an overview: the standard, worked out of the widgets a user may see, and a stored
 * arrangement, split into what can be drawn and what cannot.
 */

/** A widget as the standard lays it out: tiles first, each list on the rows after them. */
export type StandardWidget = { key: string; kind: 'tile' | 'list'; size: Size }

/**
 * The standard arrangement: all tiles in one block, the lists below them.
 *
 * <p>Worked out of the widgets that are really there, so a missing right leaves no gap. Widgets
 * follow one another from left to right, and what does not fit any more begins a new row. The
 * lists begin a row of their own, as they always have.
 *
 * @param widgets the widgets to show, in their order
 * @returns their places, in reading order
 */
export function standardArrangement(widgets: readonly StandardWidget[]): Placement[] {
  const tiles = flow(
    widgets.filter((widget) => widget.kind === 'tile'),
    0,
  )
  const lists = flow(
    widgets.filter((widget) => widget.kind === 'list'),
    rowCount(tiles),
  )
  return [...tiles, ...lists]
}

/** Lays widgets out from left to right, row under row, from a row downwards. */
function flow(widgets: readonly StandardWidget[], firstRow: number): Placement[] {
  const placed: Placement[] = []
  let row = firstRow
  let column = 0
  for (const { key, size } of widgets) {
    if (column + size.width > GRID_COLUMNS) {
      row = rowCount(placed)
      column = 0
    }
    placed.push({ key, column, row, ...size })
    column += size.width
  }
  return placed
}

/**
 * Splits a stored arrangement into what this user can see and the rest.
 *
 * <p>The rest — a widget whose right or module is gone, or one this version does not know — is
 * not drawn and asks the server nothing. It is kept all the same: the right may come back, and
 * then the widget lies where the user had put it.
 *
 * @param stored the stored widgets
 * @param visible the keys that can be drawn
 * @returns both parts, each in reading order
 */
export function splitByVisibility(
  stored: readonly Placement[],
  visible: ReadonlySet<string>,
): { shown: Placement[]; hidden: Placement[] } {
  const ordered = readingOrder(stored)
  return {
    shown: ordered.filter((widget) => visible.has(widget.key)),
    hidden: ordered.filter((widget) => !visible.has(widget.key)),
  }
}

/**
 * Puts the widgets nobody sees back into an arrangement before it is stored.
 *
 * <p>The user arranged without them, so it is they who give way: one that finds its place taken
 * goes down. What is on screen never moves. One for which no row is left is dropped, and so is
 * one above the most an overview holds.
 *
 * @param arranged what the user sees
 * @param hidden the widgets kept aside
 * @returns all of them, without an overlap, in reading order
 */
export function withHidden(
  arranged: readonly Placement[],
  hidden: readonly Placement[],
): Placement[] {
  const all = [...arranged]
  for (const widget of hidden) {
    if (all.length >= MAX_WIDGETS) break
    const moved = givingWay(all, widget)
    if (moved.row <= LAST_ROW) all.push(moved)
  }
  return readingOrder(all)
}
