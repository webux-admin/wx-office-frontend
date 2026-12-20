import type { Draft } from './draft'
import type { Placement } from './grid'

/**
 * What is said about a widget while the overview is adjusted, for whoever does not see the grid.
 * Columns and rows are counted from 1, as people count.
 */

/**
 * Where a widget lies and how big it is.
 *
 * @param widget the widget
 * @returns for example «Spalte 4, Zeile 1, 3 breit, 2 hoch»
 */
export function placeText(widget: Placement): string {
  return `Spalte ${widget.column + 1}, Zeile ${widget.row + 1}, ${widget.width} breit, ${widget.height} hoch`
}

/**
 * What a step of a widget did, to be announced.
 *
 * @param name what the widget is called on screen
 * @param before the draft before the step
 * @param after the draft after it; the same one where the widget could go no further
 * @param key the widget that was moved or resized
 * @returns one or two sentences
 */
export function changeText(name: string, before: Draft, after: Draft, key: string): string {
  const widget = after.placements.find((entry) => entry.key === key)
  if (widget === undefined) return `${name} entfernt.`
  if (before === after) return `${name} bleibt: weiter geht es nicht.`
  const moved = movedOthers(before.placements, after.placements, key)
  const others =
    moved === 0
      ? ''
      : moved === 1
        ? ' Ein anderes Widget ist verschoben.'
        : ` ${moved} andere Widgets sind verschoben.`
  return `${name}: ${placeText(widget)}.${others}`
}

/** How many of the other widgets lie elsewhere than before. */
function movedOthers(
  before: readonly Placement[],
  after: readonly Placement[],
  key: string,
): number {
  return after.filter((widget) => {
    if (widget.key === key) return false
    const earlier = before.find((other) => other.key === widget.key)
    return earlier !== undefined && earlier.row !== widget.row
  }).length
}
