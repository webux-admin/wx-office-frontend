import { useReducedMotion } from 'motion/react'
import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'

/** How long a widget takes to its new place, in milliseconds. */
const GLIDE_DURATION = 220

/** The curve of everything that moves here, `--ease-out-expo` of the stylesheet. */
const GLIDE_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)'

/** Above every other widget, where it was while it was held. */
const ON_TOP = 20

/** Where the widgets were on screen, and the one that comes from the hand of the user. */
type Remembered = { boxes: Map<HTMLElement, DOMRect>; held: HTMLElement | null }

/**
 * Lets the widgets glide to their new places instead of jumping there.
 *
 * <p>The browser cannot move a grid item from one cell to another by itself. So the places are
 * measured before the change and after it, and each widget that lies elsewhere starts from where
 * it was seen last, also in the middle of an earlier glide. Nothing moves for whoever asks for
 * less motion.
 *
 * <p>Not done with Motion: it would measure every change of the overview, the steps of the
 * keyboard too, and those scroll a widget into view at the place where it is already.
 *
 * @param board the grid the widgets lie in
 * @returns to be called right before a change, with the widget the user lets go of, if any;
 *   a change without it is simply there
 */
export function useGlide(
  board: RefObject<HTMLElement | null>,
): (held?: HTMLElement | null) => void {
  const still = useReducedMotion()
  const remembered = useRef<Remembered | null>(null)
  const gliding = useRef(new WeakMap<HTMLElement, Animation>())

  useLayoutEffect(() => {
    const before = remembered.current
    remembered.current = null
    if (before === null) return
    for (const [widget, from] of before.boxes) {
      // A widget on its way to a place that did not change is left alone.
      if (!liesElsewhere(from, widget.getBoundingClientRect())) continue
      gliding.current.get(widget)?.cancel()
      const to = widget.getBoundingClientRect()
      const start = `translate(${from.left - to.left}px, ${from.top - to.top}px)`
      const layer = widget === before.held ? { zIndex: ON_TOP } : {}
      const glide = widget.animate?.(
        [
          { transform: start, ...layer },
          { transform: 'none', ...layer },
        ],
        { duration: GLIDE_DURATION, easing: GLIDE_EASING },
      )
      if (glide !== undefined) gliding.current.set(widget, glide)
    }
  })

  return useCallback(
    (held = null) => {
      if (still === true || board.current === null) return
      const widgets = board.current.querySelectorAll<HTMLElement>('[data-widget]')
      remembered.current = {
        boxes: new Map([...widgets].map((widget) => [widget, widget.getBoundingClientRect()])),
        held,
      }
    },
    [board, still],
  )
}

/** Whether two boxes begin at another spot. Less than half a pixel is rounding. */
function liesElsewhere(one: DOMRect, other: DOMRect): boolean {
  return Math.abs(one.left - other.left) >= 0.5 || Math.abs(one.top - other.top) >= 0.5
}
