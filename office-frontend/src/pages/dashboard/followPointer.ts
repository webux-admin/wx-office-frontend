import { edgeScroll, type Point } from '../../dashboard/dragging'
import { remInPixels } from '../../lib/dropdownPlacement'

/** How far the pointer has to travel before a press becomes a drag, in CSS pixels. */
const DRAG_THRESHOLD = 4

/** How near to the upper or lower edge of the window the page begins to scroll, in rem. */
const EDGE_REM = 5

/** How fast it scrolls on the edge itself, in rem per second. */
const FULL_SPEED_REM = 60

/** The longest pause between two frames that counts, in milliseconds: a hitch is no leap. */
const LONGEST_FRAME = 50

/** What is told about a drag. */
type DragListener = {
  /**
   * The pointer moved, or the page scrolled under it.
   *
   * @param by how far the pointer is from the press, in pixels of the window
   */
  onDrag: (by: Point) => void
  /**
   * The press is over. Called once, however it ended.
   *
   * @param dropped true where the dragged thing was let go; false after Escape, where the browser
   *   took the pointer away, and where the pointer never moved
   */
  onEnd: (dropped: boolean) => void
}

/**
 * Follows one pointer from its press to its release.
 *
 * <p>The surface captures the pointer, not the thing that is dragged: an element that changes its
 * place in the tree along the way would lose it. Until the release the keyboard belongs to the
 * drag as well. Escape gives it up and nothing else, and no other key changes or stores what is
 * being dragged.
 *
 * <p>Near the upper and lower edge of the window the page scrolls along. Taking something that
 * lies there already does not ask for that: it begins once the pointer goes towards the edge or
 * has been away from it.
 *
 * @param surface the element the pointer belongs to during the drag
 * @param press the event of the press
 * @param listener what to do on the way
 * @returns ends the drag without dropping anything
 */
export function followPointer(
  surface: HTMLElement,
  press: PointerEvent,
  { onDrag, onEnd }: DragListener,
): () => void {
  const { pointerId } = press
  const start: Point = { x: press.clientX, y: press.clientY }
  const listening = new AbortController()
  const { signal } = listening
  let pointer = start
  let dragging = false
  let beenAwayFromEdge = false
  let frame = 0
  let drawnAt = 0

  const end = (dropped: boolean) => {
    if (signal.aborted) return
    listening.abort()
    cancelAnimationFrame(frame)
    if (surface.hasPointerCapture?.(pointerId)) surface.releasePointerCapture(pointerId)
    onEnd(dropped && dragging)
  }

  const tell = () => onDrag({ x: pointer.x - start.x, y: pointer.y - start.y })

  const scrollAtTheEdge = (now: number) => {
    const elapsed = Math.min(now - drawnAt, LONGEST_FRAME)
    drawnAt = now
    const share = edgeScroll(pointer.y, window.innerHeight, EDGE_REM * remInPixels())
    if (share === 0) beenAwayFromEdge = true
    else if (beenAwayFromEdge || Math.sign(share) === Math.sign(pointer.y - start.y)) {
      window.scrollBy(0, (share * FULL_SPEED_REM * remInPixels() * elapsed) / 1000)
    }
    frame = requestAnimationFrame(scrollAtTheEdge)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return
    // While a second button is down, the release of the first one arrives as a movement.
    if ((event.buttons & 1) === 0) return end(true)
    pointer = { x: event.clientX, y: event.clientY }
    if (!dragging) {
      if (Math.hypot(pointer.x - start.x, pointer.y - start.y) < DRAG_THRESHOLD) return
      dragging = true
      drawnAt = performance.now()
      frame = requestAnimationFrame(scrollAtTheEdge)
    }
    tell()
  }

  const onPointerGone = (event: PointerEvent) => {
    // A finger is captured by what it touches first, and losing that one bubbles up to here.
    if (event.type === 'lostpointercapture' && event.target !== surface) return
    if (event.pointerId === pointerId) end(event.type === 'pointerup')
  }

  const onKeyDown = (event: KeyboardEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') end(false)
  }

  surface.setPointerCapture?.(pointerId)
  surface.addEventListener('pointermove', onPointerMove, { signal })
  surface.addEventListener('pointerup', onPointerGone, { signal })
  surface.addEventListener('pointercancel', onPointerGone, { signal })
  surface.addEventListener('lostpointercapture', onPointerGone, { signal })
  document.addEventListener('keydown', onKeyDown, { capture: true, signal })
  // A long press of a finger and the right button open a menu, which would take the pointer away.
  document.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
  window.addEventListener('scroll', () => dragging && tell(), { signal })

  return () => end(false)
}
