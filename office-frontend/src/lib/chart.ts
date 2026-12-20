/**
 * Where the parts of a bar chart lie.
 *
 * <p>Pure arithmetic in the pixels of the plot, without React and without knowing what the bars
 * stand for, so every shape — an empty year, a month below zero, one month that dwarfs the rest —
 * can be tested without a browser. `BarChart` draws what comes out (frontend ADR-0115).
 */

/** What one period of the chart holds. */
export type BarValues = {
  /** One value per series; they stand on one another, those below zero hang under the line. */
  values: readonly number[]
  /** What the period is measured against. */
  comparison?: number
}

/** A box in the plot, in pixels from its upper left corner. */
export type ChartBox = { x: number; y: number; width: number; height: number }

/** One piece of a bar. */
export type BarSegment = ChartBox & {
  /** Which series it belongs to. */
  series: number
  /** The end that is rounded: the one away from the zero line, on the outermost piece only. */
  round: 'top' | 'bottom' | undefined
}

/** One period as it is drawn. */
export type BarColumn = {
  /** The whole width of the period, which is also what the pointer hits. */
  band: { x: number; width: number }
  segments: BarSegment[]
  /** The line of what it is measured against; undefined without one and for a plain zero. */
  comparison: { x: number; y: number; width: number } | undefined
}

/** Everything a bar chart draws. */
export type BarChartLayout = {
  /** The round values a line goes through, zero among them, in ascending order. */
  ticks: { value: number; y: number }[]
  /** The height of the zero line, which every bar starts from. */
  zero: number
  columns: BarColumn[]
}

/** The sizes a chart is drawn with, in pixels. */
export type ChartMeasures = {
  /** The thickest a bar gets, however wide the chart is. */
  maxBar: number
  /** How far the line of the comparison reaches out on both sides of its bar. */
  overhang: number
  /** The space between two pieces of one bar, and between two lines of the comparison. */
  gap: number
  /** The least height of a value that is not zero, so a small one is not taken for none. */
  minBar: number
  /** The least distance between two lines of the scale. */
  tickDistance: number
}

/** The share of its period a bar takes, the rest is the space to the next one. */
const BAR_SHARE = 0.62

/** The steps a scale may take, times a power of ten. */
const STEPS = [1, 2, 2.5, 5, 10]

/** Even a flat chart has a line beside the zero, or its bars would have no size at all. */
const FEWEST_STEPS = 2

/** More lines than this are a pattern and not a scale. */
const MOST_STEPS = 8

/**
 * The round values between two bounds that lines are drawn through.
 *
 * @param lowest the lower bound, at most zero
 * @param highest the upper bound, at least zero
 * @param most how many steps fit between them at most
 * @param unit what the values cannot be split below: 1 for a count, so that no line stands at half
 *   an offer. Left out, they can be split at will
 * @returns the values within the bounds, zero among them, in ascending order
 */
export function roundTicks(lowest: number, highest: number, most: number, unit = 0): number[] {
  const span = highest - lowest
  if (span <= 0) return [0]
  const rough = Math.max(unit, span / Math.max(1, most))
  const power = 10 ** Math.floor(Math.log10(rough))
  const step =
    power *
    (STEPS.find((factor) => factor * power >= rough && isMultiple(factor * power, unit)) ?? 10)
  const first = Math.ceil(lowest / step)
  const last = Math.floor(highest / step)
  // Counted in whole steps: adding up 0.1 a few times does not give a round value any more.
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step)
}

/** Whether a step is made of whole units. Both may be fractions, so a little is let go. */
function isMultiple(step: number, unit: number): boolean {
  if (unit === 0) return true
  const units = step / unit
  return Math.abs(units - Math.round(units)) < 1e-9
}

/**
 * The bounds of everything a chart shows, zero included: a bar that does not start at zero
 * compares nothing.
 *
 * @param periods the periods
 * @returns the lowest and the highest end of a bar or of a comparison
 */
export function chartBounds(periods: readonly BarValues[]): { lowest: number; highest: number } {
  let lowest = 0
  let highest = 0
  for (const { values, comparison = 0 } of periods) {
    const above = values.reduce((sum, value) => sum + Math.max(0, value), 0)
    const below = values.reduce((sum, value) => sum + Math.min(0, value), 0)
    lowest = Math.min(lowest, below, comparison)
    highest = Math.max(highest, above, comparison)
  }
  return { lowest, highest }
}

/**
 * Lays out a bar chart.
 *
 * <p>The scale ends at the highest and the lowest value and not at the next round one: the room of
 * a widget is small, and the lines only help to read it.
 *
 * @param periods the periods, in the order they are drawn
 * @param size the size of the plot, in pixels
 * @param measures the sizes of its parts, in pixels
 * @param unit what the values cannot be split below, see {@link roundTicks}
 * @returns where everything lies
 */
export function barChartLayout(
  periods: readonly BarValues[],
  size: { width: number; height: number },
  measures: ChartMeasures,
  unit = 0,
): BarChartLayout {
  const { lowest, highest } = chartBounds(periods)
  const span = highest - lowest
  const heightOf = (value: number) => (span === 0 ? 0 : (Math.abs(value) / span) * size.height)
  const zero = span === 0 ? size.height : (highest / span) * size.height
  const yOf = (value: number, height = heightOf(value)) =>
    value < 0 ? zero + height : zero - height
  // Kept off the zero line, where it would hide both that and the small bar it is compared with.
  const yOfComparison = (value: number) =>
    yOf(value, Math.max(2 * measures.minBar, heightOf(value)))

  const bandWidth = size.width / Math.max(1, periods.length)
  const barWidth = Math.min(measures.maxBar, bandWidth * BAR_SHARE)
  const lineWidth = Math.min(bandWidth - measures.gap, barWidth + 2 * measures.overhang)
  const centred = (column: number, width: number) => (column + 0.5) * bandWidth - width / 2

  return {
    ticks: roundTicks(
      lowest,
      highest,
      Math.min(MOST_STEPS, Math.max(FEWEST_STEPS, size.height / Math.max(1, measures.tickDistance))),
      unit,
    ).map((value) => ({ value, y: yOf(value) })),
    zero,
    columns: periods.map(({ values, comparison }, column) => ({
      band: { x: column * bandWidth, width: bandWidth },
      segments: [
        ...stacked(values, 'top', zero, heightOf, measures),
        ...stacked(values, 'bottom', zero, heightOf, measures),
      ].map((segment) => ({ ...segment, x: centred(column, barWidth), width: barWidth })),
      comparison:
        comparison === undefined || comparison === 0
          ? undefined
          : { x: centred(column, lineWidth), y: yOfComparison(comparison), width: lineWidth },
    })),
  }
}

/** The pieces on one side of the zero line, from the line outwards. */
function stacked(
  values: readonly number[],
  side: 'top' | 'bottom',
  zero: number,
  heightOf: (value: number) => number,
  { gap, minBar }: ChartMeasures,
): Omit<BarSegment, 'x' | 'width'>[] {
  const pieces = values
    .map((value, series) => ({ value, series }))
    .filter(({ value }) => (side === 'top' ? value > 0 : value < 0))
  let reached = 0
  return pieces.map(({ value, series }, index) => {
    const height = Math.max(minBar, heightOf(value))
    // The space is taken off the piece itself, so the bar stays as high as its values.
    const start = reached + (index === 0 ? 0 : Math.min(gap, height - minBar))
    reached += height
    return {
      series,
      y: side === 'top' ? zero - reached : zero + start,
      height: reached - start,
      round: index === pieces.length - 1 ? side : undefined,
    }
  })
}

/**
 * The outline of a piece of a bar: square where it stands, rounded where it ends.
 *
 * @param segment the piece
 * @param radius how round the end is, in pixels; less on a bar that is too small for it
 * @returns the path, as an SVG understands it
 */
export function barPath({ x, y, width, height, round }: BarSegment, radius: number): string {
  const right = x + width
  const bottom = y + height
  const r = round === undefined ? 0 : Math.min(radius, width / 2, height)
  if (r <= 0) return `M${x},${y}H${right}V${bottom}H${x}Z`
  return round === 'top'
    ? `M${x},${bottom}V${y + r}Q${x},${y} ${x + r},${y}H${right - r}Q${right},${y} ${right},${y + r}V${bottom}Z`
    : `M${x},${y}V${bottom - r}Q${x},${bottom} ${x + r},${bottom}H${right - r}Q${right},${bottom} ${right},${bottom - r}V${y}Z`
}

/**
 * Which periods get a name under the axis, so that no two names touch. The last one always does:
 * it is the one being looked for.
 *
 * @param count how many periods there are
 * @param bandWidth the width of one period, in pixels
 * @param labelWidth the width of the widest name with the space after it, in pixels
 * @returns one entry per period, true where the name stands
 */
export function namedPeriods(count: number, bandWidth: number, labelWidth: number): boolean[] {
  const every = Math.max(1, Math.ceil(labelWidth / Math.max(1, bandWidth)))
  return Array.from({ length: count }, (_, index) => (count - 1 - index) % every === 0)
}

/**
 * Which period lies under the pointer.
 *
 * @param x the distance of the pointer from the left edge of the plot, in pixels
 * @param width the width of the plot
 * @param count how many periods there are
 * @returns its index, undefined beside the plot
 */
export function periodAt(x: number, width: number, count: number): number | undefined {
  if (width <= 0 || x < 0 || x >= width) return undefined
  return Math.floor((x / width) * count)
}

/** The keys that go from period to period. */
const STEP_OF: Partial<Record<string, (from: number, count: number) => number>> = {
  ArrowRight: (from, count) => Math.min(count - 1, from + 1),
  ArrowLeft: (from) => Math.max(0, from - 1),
  Home: () => 0,
  End: (_, count) => count - 1,
}

/**
 * Which period a key leads to.
 *
 * @param key the key, as the browser names it
 * @param from the period shown now, undefined if none is
 * @param count how many periods there are
 * @returns the next index, undefined for a key that means nothing here
 */
export function periodAfterKey(
  key: string,
  from: number | undefined,
  count: number,
): number | undefined {
  // Without one to start from, the arrows begin at the last period, the one in focus anyway.
  return STEP_OF[key]?.(from ?? count - 1, count)
}
