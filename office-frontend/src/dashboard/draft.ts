import {
  GRID_COLUMNS,
  LAST_ROW,
  MAX_WIDGETS,
  freeSpot,
  place,
  readingOrder,
  sameArrangement,
  type Placement,
  type Size,
  type SizeLimits,
} from './grid'

/**
 * An overview while it is being adjusted. Every change gives a new draft; nothing is stored
 * before the user is done.
 */
export type Draft = {
  /** What lay there when the adjusting began. */
  initial: readonly Placement[]
  /** What lies there now, in reading order. */
  placements: readonly Placement[]
  /**
   * The widget being worked on, and the arrangement before it was touched.
   *
   * <p>Each step of a widget is worked out from that arrangement and not from the last step. So
   * a widget that had to give way goes back to its place once the moving one has passed, instead
   * of being pushed further with every step (ADR-0113).
   */
  held: { key: string; from: readonly Placement[] } | null
  /** Whether the standard was brought back and nothing was changed since. */
  reset: boolean
}

/**
 * Begins to adjust an overview.
 *
 * @param placements what lies on it
 * @returns the draft, without a change
 */
export function startDraft(placements: readonly Placement[]): Draft {
  return { initial: placements, placements: readingOrder(placements), held: null, reset: false }
}

/**
 * Puts a widget at another place. At an edge of the grid it stops.
 *
 * @param draft the draft
 * @param key the widget
 * @param to the cell its upper left corner goes to
 * @returns the changed draft, or the same one where the widget cannot go there
 */
export function moveTo(draft: Draft, key: string, to: { column: number; row: number }): Draft {
  return change(draft, key, (widget) => ({
    ...widget,
    column: clamp(to.column, 0, GRID_COLUMNS - widget.width),
    row: clamp(to.row, 0, LAST_ROW),
  }))
}

/**
 * Moves a widget by some cells.
 *
 * @param draft the draft
 * @param key the widget
 * @param by columns to the right and rows down; negative for left and up
 * @returns the changed draft, or the same one at an edge of the grid
 */
export function moveBy(draft: Draft, key: string, by: { columns: number; rows: number }): Draft {
  const widget = widgetOf(draft, key)
  if (widget === undefined) return draft
  return moveTo(draft, key, { column: widget.column + by.columns, row: widget.row + by.rows })
}

/**
 * Makes a widget bigger or smaller by some cells. Its upper left corner stays.
 *
 * @param draft the draft
 * @param key the widget
 * @param by columns and rows to add; negative to make it smaller
 * @param limits the sizes the widget can be drawn in
 * @returns the changed draft, or the same one at a limit or at the right edge of the grid
 */
export function resizeBy(draft: Draft, key: string, by: Size, limits: SizeLimits): Draft {
  return change(draft, key, (widget) => ({
    ...widget,
    width: Math.min(
      stepped(widget.width, by.width, limits.min.width, limits.max.width),
      GRID_COLUMNS - widget.column,
    ),
    height: stepped(widget.height, by.height, limits.min.height, limits.max.height),
  }))
}

/** One step of a widget, as a key press or an entry of its menu asks for it. */
export type Step = { move: { columns: number; rows: number } } | { grow: Size }

/**
 * Takes one step with a widget.
 *
 * @param draft the draft
 * @param key the widget
 * @param step where to, or how much bigger
 * @param limits the sizes the widget can be drawn in
 * @returns the changed draft, or the same one where the step leads nowhere
 */
export function takeStep(draft: Draft, key: string, step: Step, limits: SizeLimits): Draft {
  return 'move' in step
    ? moveBy(draft, key, step.move)
    : resizeBy(draft, key, step.grow, limits)
}

/**
 * Takes a widget off the overview. The others stay where they are.
 *
 * @param draft the draft
 * @param key the widget
 * @returns the changed draft
 */
export function removeWidget(draft: Draft, key: string): Draft {
  if (widgetOf(draft, key) === undefined) return draft
  return {
    ...draft,
    placements: draft.placements.filter((widget) => widget.key !== key),
    held: null,
    reset: false,
  }
}

/**
 * Puts a widget at the first free place.
 *
 * @param draft the draft
 * @param key the widget, not on the overview yet
 * @param size the size it starts in
 * @returns the changed draft, or the same one where it is there already or no place is left
 */
export function addWidget(draft: Draft, key: string, size: Size): Draft {
  if (widgetOf(draft, key) !== undefined || draft.placements.length >= MAX_WIDGETS) return draft
  const spot = freeSpot(draft.placements, size)
  if (spot === null) return draft
  return {
    ...draft,
    placements: readingOrder([...draft.placements, { key, ...spot, ...size }]),
    held: null,
    reset: false,
  }
}

/**
 * Brings the standard back, as part of the draft: it is stored like every other change, when the
 * user is done.
 *
 * @param draft the draft
 * @param standard the standard arrangement
 * @returns the draft showing the standard
 */
export function resetDraft(draft: Draft, standard: readonly Placement[]): Draft {
  return { ...draft, placements: readingOrder(standard), held: null, reset: true }
}

/**
 * Whether something would be lost by throwing the draft away.
 *
 * @param draft the draft
 * @param stored whether the user has an arrangement of their own; without one there is nothing a
 *   reset could take away
 * @returns true if the draft changes anything
 */
export function isChanged(draft: Draft, stored: boolean): boolean {
  return (draft.reset && stored) || !sameArrangement(draft.placements, draft.initial)
}

/**
 * The widget with a key.
 *
 * @param draft the draft
 * @param key the widget
 * @returns its place and size, undefined where it is not on the overview
 */
export function widgetOf(draft: Draft, key: string): Placement | undefined {
  return draft.placements.find((widget) => widget.key === key)
}

/** Works out one step of a widget from the arrangement before it was touched. */
function change(draft: Draft, key: string, step: (widget: Placement) => Placement): Draft {
  const widget = widgetOf(draft, key)
  if (widget === undefined) return draft
  const target = step(widget)
  if (sameArrangement([widget], [target])) return draft
  const held = draft.held?.key === key ? draft.held : { key, from: draft.placements }
  const placements = place(held.from, target)
  return placements === null ? draft : { ...draft, placements, held, reset: false }
}

/**
 * One size after a step, kept within its limits.
 *
 * <p>A stored size outside of the limits — they may have changed since — is left alone until the
 * step leads back towards them: making a widget narrower must not make it wider.
 */
function stepped(size: number, by: number, min: number, max: number): number {
  if (by > 0) return Math.max(size, Math.min(size + by, max))
  if (by < 0) return Math.min(size, Math.max(size + by, min))
  return size
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
