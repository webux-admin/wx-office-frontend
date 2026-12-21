import { remInPixels } from './dropdownPlacement'

/** A spot or a distance, in pixels. */
export type Point = { x: number; y: number }

/** How far the pointer has to travel before a press becomes a drag, in CSS pixels. */
const DRAG_THRESHOLD = 4

/** How near to an edge the scrolling begins, in rem. */
const EDGE_REM = 5

/** How fast it scrolls on the edge itself, in rem per second. */
const FULL_SPEED_REM = 60

/** The longest pause between two frames that counts, in milliseconds: a hitch is no leap. */
const LONGEST_FRAME = 50

/** What is told about a drag, and what the dragged thing asks of it. */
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
  /**
   * What lies wider than the window and scrolls to the left and right by itself, such as a row of
   * columns. Near its two sides it scrolls along; without it only the page does, up and down.
   */
  sideways?: HTMLElement | null
  /**
   * True for something a click opens as well. The pointer is then captured once the drag begins
   * and not at the press: a captured pointer hands its click to the surface, and a link on it
   * would lead nowhere. The click after a drag opens nothing.
   */
  clickable?: boolean
}

/**
 * Follows one pointer from its press to its release.
 *
 * <p>The surface captures the pointer, not the thing that is dragged: an element that changes its
 * place in the tree along the way would lose it. Until the release the keyboard belongs to the
 * drag as well. Escape gives it up and nothing else, and no other key changes or stores what is
 * being dragged.
 *
 * <p>Near the upper and lower edge of the window the page scrolls along, and near its sides what
 * `sideways` names. Taking something that lies there already does not ask for that: it begins once
 * the pointer goes towards the edge or has been away from it.
 *
 * @param surface the element the pointer belongs to during the drag
 * @param press the event of the press
 * @param listener what to do on the way
 * @returns ends the drag without dropping anything
 */
export function followPointer(
  surface: HTMLElement,
  press: PointerEvent,
  { onDrag, onEnd, sideways = null, clickable = false }: DragListener,
): () => void {
  const { pointerId } = press
  const start: Point = { x: press.clientX, y: press.clientY }
  const listening = new AbortController()
  const { signal } = listening
  let pointer = start
  let dragging = false
  const awayFromEdge = { x: false, y: false }
  let frame = 0
  let drawnAt = 0

  const end = (dropped: boolean) => {
    if (signal.aborted) return
    listening.abort()
    cancelAnimationFrame(frame)
    if (surface.hasPointerCapture?.(pointerId)) surface.releasePointerCapture(pointerId)
    if (clickable && dragging) swallowTheClick()
    onEnd(dropped && dragging)
  }

  const tell = () => onDrag({ x: pointer.x - start.x, y: pointer.y - start.y })

  /** How far to scroll along one axis for this frame, in pixels. */
  const pull = (axis: keyof Point, share: number, elapsed: number) => {
    if (share === 0) awayFromEdge[axis] = true
    else if (awayFromEdge[axis] || Math.sign(share) === Math.sign(pointer[axis] - start[axis])) {
      return (share * FULL_SPEED_REM * remInPixels() * elapsed) / 1000
    }
    return 0
  }

  const scrollAtTheEdge = (now: number) => {
    const elapsed = Math.min(now - drawnAt, LONGEST_FRAME)
    drawnAt = now
    const zone = EDGE_REM * remInPixels()
    const down = pull('y', edgeScroll(pointer.y, window.innerHeight, zone), elapsed)
    if (down !== 0) window.scrollBy(0, down)
    if (sideways !== null) {
      const { left, right } = visibleSides(sideways)
      const across = pull('x', edgeScroll(pointer.x - left, right - left, zone), elapsed)
      if (across !== 0) sideways.scrollBy(across, 0)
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
      if (clickable) surface.setPointerCapture?.(pointerId)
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

  if (!clickable) surface.setPointerCapture?.(pointerId)
  // Until the pointer is captured, a quick one is off the surface before it has moved far enough.
  const heard = clickable ? document.documentElement : surface
  heard.addEventListener('pointermove', onPointerMove, { signal })
  heard.addEventListener('pointerup', onPointerGone, { signal })
  heard.addEventListener('pointercancel', onPointerGone, { signal })
  heard.addEventListener('lostpointercapture', onPointerGone, { signal })
  document.addEventListener('keydown', onKeyDown, { capture: true, signal })
  // A long press of a finger and the right button open a menu, which would take the pointer away.
  document.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
  window.addEventListener('scroll', () => dragging && tell(), { signal })
  sideways?.addEventListener('scroll', () => dragging && tell(), { signal })

  return () => end(false)
}

/** The two sides of an element as far as the window shows them, in pixels of the window. */
function visibleSides(element: HTMLElement): { left: number; right: number } {
  const { left, right } = element.getBoundingClientRect()
  return { left: Math.max(0, left), right: Math.min(window.innerWidth, right) }
}

/**
 * Keeps the click away that the browser sends after the release. One from the keyboard is let
 * through: not every browser sends the other one, and this would wait for the next Enter.
 */
function swallowTheClick(): void {
  const waiting = new AbortController()
  const { signal } = waiting
  const onClick = (event: MouseEvent) => {
    if (event.detail === 0) return
    event.preventDefault()
    event.stopPropagation()
    waiting.abort()
  }
  window.addEventListener('click', onClick, { capture: true, signal })
  window.addEventListener('pointerdown', () => waiting.abort(), { capture: true, signal })
}

/**
 * How fast something scrolls while a thing is held near one of its two edges: faster the nearer,
 * and at full speed on the edge and beyond it.
 *
 * @param at the pointer, from the first edge: the upper or the left one
 * @param length from one edge to the other
 * @param zone how near to an edge the scrolling begins
 * @returns the share of the full speed, from -1 towards the first edge to 1 towards the other, 0
 *   away from both
 */
export function edgeScroll(at: number, length: number, zone: number): number {
  if (at < zone) return -Math.min(1, (zone - at) / zone)
  if (at > length - zone) return Math.min(1, (at - length + zone) / zone)
  return 0
}
