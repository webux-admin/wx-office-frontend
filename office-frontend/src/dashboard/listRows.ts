import { GRID_GAP_REM, MAX_HEIGHT, ROW_HEIGHT_REM } from './grid'

/**
 * How many rows of a list fit into a widget, so a list shows more the higher it is and never half
 * a row.
 *
 * <p>The measures are those of `WidgetList`, in rem: what stands above the first row — the space
 * over the rule, the rule, the heading — and one row with its divider, which the last row does
 * without. Whoever changes the look of the list changes them here as well.
 */

/** Everything above the first row of a list. */
const HEAD_REM = 4.1875

/** The line between two rows. */
const DIVIDER_REM = 0.0625

/** One row of plain text, divider included. */
const ROW_REM = 2.4375

/** One row that carries a badge, divider included. */
export const BADGE_ROW_REM = 2.8125

/**
 * @param height the height of the widget, in rows of the grid
 * @param rowRem how high one row of the list is, divider included
 * @returns how many rows of the list fit into it, at least one
 */
export function listRowsThatFit(height: number, rowRem: number = ROW_REM): number {
  const room = height * ROW_HEIGHT_REM + (height - 1) * GRID_GAP_REM - HEAD_REM
  return Math.max(1, Math.floor((room + DIVIDER_REM) / rowRem))
}

/**
 * The height a list needs to show everything it has.
 *
 * @param rows how many rows the list has
 * @param standard the height it has anyway, which is never undercut
 * @returns the height in rows of the grid, at most the highest a widget can be
 */
export function heightForListRows(rows: number, standard: number): number {
  let height = standard
  while (height < MAX_HEIGHT && listRowsThatFit(height) < rows) height += 1
  return height
}
