import { GRID_GAP_REM, ROW_HEIGHT_REM, type Size } from './grid'

/**
 * What a statistic shows in the size it has: the figure always, the chart once there is room for
 * it, and as many rows of a ranking as fit.
 */

/**
 * How a statistic with a chart is laid out: the figure alone, the chart under it, or the two side
 * by side where the widget is wide and flat.
 */
export type StatisticForm = 'figure' | 'below' | 'beside'

/** From this many columns on, figure and chart fit side by side. */
const BESIDE_FROM = 6

/** From this many rows on, a chart under the figure is high enough to be read. */
const BELOW_FROM = 4

/**
 * @param size the size of the widget, in cells
 * @returns how the statistic is laid out in it
 */
export function statisticForm({ width, height }: Size): StatisticForm {
  if (height >= BELOW_FROM) return 'below'
  return width >= BESIDE_FROM ? 'beside' : 'figure'
}

/**
 * The measures of the ranking, in rem. Whoever changes its look changes them here as well.
 */

/** The frame, the heading and the line under it. */
const RANKING_HEAD_REM = 4.0625

/** The customers left out, the total and the frame. */
const RANKING_FOOT_REM = 4.625

/** One customer: name and amount over their bar. */
const RANKING_ROW_REM = 2.25

/** The most customers the server ranks (backend ADR-0202). */
export const MAX_RANKED = 10

/**
 * @param height the height of the widget, in rows of the grid
 * @returns how many customers fit into it, at least one and at most ten
 */
export function rankedCustomersThatFit(height: number): number {
  const room =
    height * ROW_HEIGHT_REM + (height - 1) * GRID_GAP_REM - RANKING_HEAD_REM - RANKING_FOOT_REM
  return Math.min(MAX_RANKED, Math.max(1, Math.floor(room / RANKING_ROW_REM)))
}
