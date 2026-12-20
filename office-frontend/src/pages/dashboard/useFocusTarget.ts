import { useEffect, type RefObject } from 'react'

/** Where the keyboard goes on after a change: a button of the page head, or a widget. */
export type FocusTarget = { on: 'adjust' } | { on: 'add' } | { on: 'widget'; key: string }

/**
 * Gives the focus to what comes next after a change of the overview. Without this it would fall
 * back to the top of the page whenever the thing it stood on is gone — the menu of a removed
 * widget, the button «Anpassen» itself.
 *
 * @param target what comes next; a new object moves the focus again, also to the same place
 * @param stepped the widget that just took a step, which is kept on screen. A dragged one is not:
 *   it lies where the user sees it, and the page must not move under the pointer
 * @param places where those things are on the page
 */
export function useFocusTarget(
  target: FocusTarget | null,
  stepped: { key: string } | null,
  places: {
    board: RefObject<HTMLElement | null>
    adjustButton: RefObject<HTMLElement | null>
    addButton: RefObject<HTMLElement | null>
  },
): void {
  const { board, adjustButton, addButton } = places

  useEffect(() => {
    if (target === null) return
    if (target.on === 'adjust') adjustButton.current?.focus()
    else if (target.on === 'add') addButton.current?.focus()
    else frameOf(board.current, target.key)?.focus()
  }, [target, board, adjustButton, addButton])

  useEffect(() => {
    if (stepped === null) return
    frameOf(board.current, stepped.key)?.scrollIntoView?.({ block: 'nearest' })
  }, [stepped, board])
}

/** The frame of a widget on the page. */
function frameOf(board: HTMLElement | null, key: string): HTMLElement | null {
  return board?.querySelector<HTMLElement>(`[data-widget="${key}"]`) ?? null
}
