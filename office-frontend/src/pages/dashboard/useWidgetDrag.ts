import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import {
  RESIZE_GRIPS,
  dragTo,
  gridMetrics,
  type Grip,
  type Point,
} from '../../dashboard/dragging'
import type { Draft } from '../../dashboard/draft'
import { sameArrangement, type SizeLimits } from '../../dashboard/grid'
import type { Box } from '../../dashboard/menuPlacement'
import { followPointer } from './followPointer'
import { useGlide } from './useGlide'

/** A widget in the hand of the user. */
export type WidgetDrag = {
  key: string
  grip: Grip
  /** What would lie there if it were let go now. The draft itself waits for that. */
  preview: Draft
  /**
   * How high the grid stays at least, in pixels: down to the lower edge of the window. Were it to
   * end higher, the page would jump up, put other cells under the pointer and move the widget.
   */
  keptHeight: number
  /** Where the widget was taken, in pixels of the window. A moved one is drawn from there. */
  taken: Box
}

/**
 * Dragging the widgets of the overview: moving them, and changing their size at their grips.
 *
 * <p>A drag never touches the draft. Every movement works out a preview from the draft at the
 * press, and the release hands the last one over as a single change. So there is nothing to undo:
 * after Escape the draft is still the one from before. The preview changes only from cell to cell;
 * in between the dragged widget alone follows the pointer, without a render.
 *
 * @param board the grid the widgets lie in
 * @param draft the arrangement being worked on, or null while nothing can be dragged. When it
 *   changes by any other way, a drag under way is over
 * @param limitsOf the sizes a widget can be drawn in
 * @param onDrop what to do with the changed draft when a widget is let go at another place
 * @returns the drag under way, and what to do when the pointer is pressed on the grid
 */
export function useWidgetDrag(
  board: RefObject<HTMLDivElement | null>,
  draft: Draft | null,
  limitsOf: (key: string) => SizeLimits | undefined,
  onDrop: (key: string, changed: Draft) => void,
): {
  drag: WidgetDrag | null
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
} {
  const [drag, setDrag] = useState<WidgetDrag | null>(null)
  const giveUp = useRef<(() => void) | null>(null)
  /** The widget that is off its place by as much as the pointer moved. */
  const pulled = useRef<HTMLElement | null>(null)

  // Together with the render that puts the widget back into the grid, or it would be seen at its
  // old place for a moment; and before the places are measured for the glide.
  useLayoutEffect(() => {
    if (drag !== null || pulled.current === null) return
    pulled.current.style.translate = ''
    pulled.current = null
  }, [drag])
  const remember = useGlide(board)

  const stop = useCallback(() => giveUp.current?.(), [])
  useEffect(() => stop, [draft, stop])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (draft === null || giveUp.current !== null) return
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return
    // The menu has a button of its own in the widget, and its entries are drawn elsewhere.
    if (event.target.closest('button') !== null) return
    const widget = event.target.closest<HTMLElement>('[data-widget]')
    const key = widget?.dataset.widget ?? ''
    const limits = limitsOf(key)
    if (widget === null || limits === undefined || !liesInCells(event.currentTarget)) return

    const grid = event.currentTarget
    const grip = gripOf(event.target)
    // Caught while it is still gliding, it is measured where it belongs.
    widget.getAnimations?.().forEach((glide) => glide.finish())
    const taken = widget.getBoundingClientRect()
    let held: WidgetDrag | null = null

    const onDrag = (by: Point) => {
      const metrics = gridMetrics(getComputedStyle(grid))
      if (metrics === null) return stop()
      const origin = grid.getBoundingClientRect()
      const corner = {
        x: (grip === 'move' ? taken.left : taken.right) + by.x - origin.left,
        y: (grip === 'move' ? taken.top : taken.bottom) + by.y - origin.top,
      }
      if (grip === 'move') {
        pulled.current = widget
        widget.style.translate = `${by.x}px ${by.y}px`
      }
      const preview = dragTo(draft, key, grip, corner, metrics, limits)
      if (held !== null && sameArrangement(held.preview.placements, preview.placements)) return
      // The keyboard goes on from the widget that was dragged.
      if (held === null) widget.focus({ preventScroll: true })
      const keptHeight = Math.min(origin.height, window.innerHeight - origin.top)
      held = { key, grip, preview, keptHeight, taken }
      remember()
      // At once: the others glide from where they are now, not from where they are a frame later.
      flushSync(() => setDrag(held))
    }

    const onEnd = (dropped: boolean) => {
      giveUp.current = null
      if (held === null) return
      remember(widget)
      setDrag(null)
      if (dropped && held.preview !== draft) onDrop(key, held.preview)
    }

    giveUp.current = followPointer(grid, event.nativeEvent, { onDrag, onEnd })
  }

  return { drag, onPointerDown }
}

/** Whether the widgets lie in the cells of the grid, which they do from 1024 px on. */
function liesInCells(grid: HTMLElement): boolean {
  return gridMetrics(getComputedStyle(grid)) !== null
}

/** What was pressed: one of the grips, or the widget itself. */
function gripOf(pressed: Element): Grip {
  const name = pressed.closest<HTMLElement>('[data-grip]')?.dataset.grip
  return RESIZE_GRIPS.find((grip) => grip === name) ?? 'move'
}
