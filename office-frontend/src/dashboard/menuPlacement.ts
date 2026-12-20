/** A box on screen, in viewport pixels. */
export type Box = { left: number; top: number; width: number; height: number }

/**
 * Where the menu of a widget opens: beside the widget, so the widget stays visible while it
 * moves. To the right where there is room, else to the left, and over the widget only where
 * neither side has any. It never reaches beyond the edge of the screen.
 *
 * @param widget the widget the menu belongs to
 * @param menu the size of the menu
 * @param viewport the size of the screen
 * @param gap the space between widget and menu, and between menu and the edge of the screen
 * @returns the upper left corner of the menu
 */
export function menuPlacement(
  widget: Box,
  menu: { width: number; height: number },
  viewport: { width: number; height: number },
  gap: number,
): { left: number; top: number } {
  const right = widget.left + widget.width + gap
  const left = widget.left - gap - menu.width
  const lastLeft = Math.max(gap, viewport.width - gap - menu.width)
  const lastTop = Math.max(gap, viewport.height - gap - menu.height)
  return {
    left: right <= lastLeft ? right : left >= gap ? left : lastLeft,
    top: Math.min(Math.max(gap, widget.top), lastTop),
  }
}
