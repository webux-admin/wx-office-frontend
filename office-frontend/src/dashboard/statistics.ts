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

/** How high a widget of so many rows is, in rem. */
function heightOf(rows: number): number {
  return rows * ROW_HEIGHT_REM + (rows - 1) * GRID_GAP_REM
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
  const room = heightOf(height) - RANKING_HEAD_REM - RANKING_FOOT_REM
  return Math.min(MAX_RANKED, Math.max(1, Math.floor(room / RANKING_ROW_REM)))
}

/**
 * The measures of the open items in several currencies, in rem. Whoever changes their look changes
 * them here as well.
 */

/** The frame, the heading and the space under it. */
const AGING_HEAD_REM = 3.625

/** One currency with its five bars and the line of the overpaid. */
const AGING_BARS_REM = 8.375

/** What it takes more in a narrow widget: figures on two lines, and each bar under its line. */
const AGING_NARROW_REM = 3.625

/** One currency as its figures alone, on two lines. */
const AGING_LINE_REM = 2.375

/** The line that names the currencies there is no room for. */
const AGING_NOTE_REM = 1.125

/** Between two currencies. */
const AGING_GAP_REM = 0.5

/** How many currencies are drawn with their bars, how many as figures alone, and how many not. */
export type CurrenciesThatFit = { bars: number; lines: number; left: number }

/**
 * How several currencies share a widget: they stand one under the other, as many as possible with
 * their bars, the others as figures. What is left over is named, never left out in silence.
 *
 * <p>A low widget rather shows all of them as figures than one with its bars and the others not at
 * all; from four rows on there are always bars.
 *
 * @param size the size of the widget, in cells
 * @param currencies how many there are
 * @returns how they are drawn, in their order; at least one is always drawn
 */
export function currenciesThatFit(size: Size, currencies: number): CurrenciesThatFit {
  const room = heightOf(size.height) - AGING_HEAD_REM + AGING_GAP_REM
  const barsHeight =
    AGING_BARS_REM + (size.width < BESIDE_FROM ? AGING_NARROW_REM : 0) + AGING_GAP_REM
  const lineHeight = AGING_LINE_REM + AGING_GAP_REM

  for (let bars = currencies; bars > 0; bars -= 1) {
    if (bars * barsHeight + (currencies - bars) * lineHeight <= room) {
      return { bars, lines: currencies - bars, left: 0 }
    }
  }
  const bars = statisticForm(size) === 'below' ? Math.min(1, currencies) : 0
  const rest = currencies - bars
  const restRoom = room - bars * barsHeight
  if (rest * lineHeight <= restRoom) return { bars, lines: rest, left: 0 }
  const lines = Math.max(
    1 - bars,
    Math.floor((restRoom - AGING_NOTE_REM - AGING_GAP_REM) / lineHeight),
  )
  return { bars, lines, left: rest - lines }
}
