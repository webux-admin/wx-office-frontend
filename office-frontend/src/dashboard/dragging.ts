import { moveTo, resizeBy, widgetOf, type Draft } from './draft'
import { GRID_COLUMNS, rowCount, type SizeLimits } from './grid'

/**
 * Dragging a widget, in numbers: from pixels to cells, and from the cells to the arrangement that
 * is there when the widget is let go.
 *
 * <p>What the pointer does is worked out from the draft at the press and never from the last
 * movement, so a drag there and back leaves everything as it was (ADR-0114).
 */

/** A spot or a distance, in pixels. */
export type Point = { x: number; y: number }

/** What a widget is taken by: itself, to move it, or one of its grips, to change its size. */
export type Grip = 'move' | 'corner' | 'right' | 'bottom'

/** The grips at the edge of a widget. */
export const RESIZE_GRIPS = ['right', 'bottom', 'corner'] as const satisfies readonly Grip[]

/** One cell as the browser laid it out, and the space to the next one, in pixels. */
export type GridMetrics = { columnWidth: number; rowHeight: number; gap: number }

/** Free rows under the last widget while adjusting, so there is always somewhere to go. */
export const SPARE_ROWS = 2

/**
 * Reads the size of the cells off the grid on screen. Window width, sidebar, zoom and the font
 * size of the browser all change it, so it is measured and never assumed.
 *
 * @param style the computed style of the grid
 * @returns the size of a cell, or null where the widgets do not lie in cells: in a window too
 *   narrow for the grid
 */
export function gridMetrics(
  style: Pick<CSSStyleDeclaration, 'gridTemplateColumns' | 'gridAutoRows' | 'columnGap'>,
): GridMetrics | null {
  const columns = style.gridTemplateColumns.split(' ')
  const columnWidth = Number.parseFloat(columns[0] ?? '')
  const rowHeight = Number.parseFloat(style.gridAutoRows)
  const gap = Number.parseFloat(style.columnGap)
  const usable =
    columns.length === GRID_COLUMNS && columnWidth > 0 && rowHeight > 0 && Number.isFinite(gap)
  return usable ? { columnWidth, rowHeight, gap } : null
}

/**
 * The cell a spot snaps to: the one whose upper left corner is nearest. From half a cell on it is
 * the next one.
 *
 * @param spot the spot, from the upper left corner of the grid
 * @param metrics the size of the cells
 * @returns the column and the row, beyond the grid where the spot is
 */
export function nearestCell(
  spot: Point,
  { columnWidth, rowHeight, gap }: GridMetrics,
): { column: number; row: number } {
  return {
    column: Math.round(spot.x / (columnWidth + gap)),
    row: Math.round(spot.y / (rowHeight + gap)),
  }
}

/**
 * What would lie on the overview if a dragged widget were let go now.
 *
 * <p>Moved, it goes no lower than the free rows that were there at the press. Without that end a
 * widget held at the lower edge of the window would scroll on forever, leaving a hole behind it.
 *
 * @param before the draft when the widget was taken
 * @param key the widget
 * @param grip what it was taken by
 * @param corner where the dragged corner is, from the upper left corner of the grid: the upper
 *   left one of a widget that is moved, the lower right one of a widget whose size changes
 * @param metrics the size of the cells
 * @param limits the sizes the widget can be drawn in
 * @returns the changed draft, or `before` itself where nothing would change
 */
export function dragTo(
  before: Draft,
  key: string,
  grip: Grip,
  corner: Point,
  metrics: GridMetrics,
  limits: SizeLimits,
): Draft {
  const widget = widgetOf(before, key)
  if (widget === undefined) return before
  if (grip === 'move') {
    const { column, row } = nearestCell(corner, metrics)
    const lowest = rowCount(before.placements) + SPARE_ROWS - 1
    return moveTo(before, key, { column, row: Math.min(row, lowest) })
  }
  // The cell after the widget begins one gap behind its edge.
  const { column, row } = nearestCell(
    { x: corner.x + metrics.gap, y: corner.y + metrics.gap },
    metrics,
  )
  const by = {
    width: grip === 'bottom' ? 0 : column - widget.column - widget.width,
    height: grip === 'right' ? 0 : row - widget.row - widget.height,
  }
  return resizeBy(before, key, by, limits)
}

/**
 * How fast the page scrolls while something is held near the upper or lower edge of the window:
 * faster the nearer, and at full speed on the edge and beyond it.
 *
 * @param y the pointer, from the top of the window
 * @param height the height of the window
 * @param zone how near to an edge the scrolling begins
 * @returns the share of the full speed, from -1 for up to 1 for down, 0 away from both edges
 */
export function edgeScroll(y: number, height: number, zone: number): number {
  if (y < zone) return -Math.min(1, (zone - y) / zone)
  if (y > height - zone) return Math.min(1, (y - height + zone) / zone)
  return 0
}
