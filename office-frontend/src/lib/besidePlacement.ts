/** A box on screen, in viewport pixels. */
export type Box = { left: number; top: number; width: number; height: number }

/**
 * Where something opens that belongs to a box — the menu of a widget, the figures of a bar: beside
 * it, so the box itself stays visible. To the right where there is room, else to the left, and
 * over the box only where neither side has any. It never reaches beyond the edge of the screen.
 *
 * @param anchor what it belongs to
 * @param opened the size of what opens
 * @param viewport the size of the screen
 * @param gap the space between the two, and between what opens and the edge of the screen
 * @returns the upper left corner of what opens
 */
export function besidePlacement(
  anchor: Box,
  opened: { width: number; height: number },
  viewport: { width: number; height: number },
  gap: number,
): { left: number; top: number } {
  const right = anchor.left + anchor.width + gap
  const left = anchor.left - gap - opened.width
  const lastLeft = Math.max(gap, viewport.width - gap - opened.width)
  const lastTop = Math.max(gap, viewport.height - gap - opened.height)
  return {
    left: right <= lastLeft ? right : left >= gap ? left : lastLeft,
    top: Math.min(Math.max(gap, anchor.top), lastTop),
  }
}
