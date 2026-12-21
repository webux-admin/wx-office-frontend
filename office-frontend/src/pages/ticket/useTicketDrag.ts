import { useReducedMotion } from 'motion/react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import type { Box } from '../../lib/besidePlacement'
import { followPointer, type Point } from '../../lib/followPointer'
import { isTicketStatus } from '../../lib/ticket'
import { columnAt, moveTicket, ticketOnBoard, type ColumnSpan } from '../../lib/ticketBoard'
import type { TicketBoard, TicketRow, TicketStatus } from '../../lib/types'
import { cardOf, focusCard } from './boardCards'

/** How long a card takes from the hand to its place, in milliseconds. */
const LANDING_DURATION = 200

/** The curve of everything that moves here, `--ease-out-expo` of the stylesheet. */
const LANDING_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)'

/** A card in the hand of the user. */
export type TicketDrag = {
  ticket: TicketRow
  /** The column under the pointer, `null` beside the board. */
  over: TicketStatus | null
  /** What the board would be if the card were let go now. */
  preview: TicketBoard
  /** Where the card was taken, in pixels of the window. It is drawn from there. */
  taken: Box
}

/**
 * Dragging a card to another column.
 *
 * <p>From the first movement on the board is held as it was at the press. An answer that arrives
 * meanwhile, from a refetch or an earlier move, waits until the card is let go; otherwise it could
 * take the card out of the hand. If somebody else was faster, the backend says so then.
 *
 * <p>With a finger or a pen a card is taken by its grip only: everywhere else they scroll the page.
 * Where the window shows one column at a time there is nowhere to drag to, and nothing is taken.
 *
 * @param surface the box the columns lie in, which scrolls sideways where they do not fit
 * @param board the board as on screen, `undefined` until it is read
 * @param movable whether a ticket may be moved
 * @param onDrop what to do with a card let go over another column
 * @returns the drag under way, the ref of the card that follows the pointer, and what to do when
 *   the pointer is pressed on the surface
 */
export function useTicketDrag(
  surface: RefObject<HTMLDivElement | null>,
  board: TicketBoard | undefined,
  movable: (ticket: TicketRow) => boolean,
  onDrop: (ticket: TicketRow, to: TicketStatus) => void,
) {
  const [drag, setDrag] = useState<TicketDrag | null>(null)
  const lifted = useRef<HTMLDivElement>(null)
  const giveUp = useRef<(() => void) | null>(null)
  /** The card that was just let go, and where. */
  const landing = useRef<{ ticketId: number; from: DOMRect } | null>(null)
  const still = useReducedMotion()

  useEffect(() => () => giveUp.current?.(), [])

  // With the render that puts the card into its column: it glides there from where it was let go,
  // and the keyboard goes on from it.
  useLayoutEffect(() => {
    const landed = landing.current
    if (drag !== null || landed === null) return
    landing.current = null
    focusCard(surface.current, landed.ticketId)
    const card = cardOf(surface.current, landed.ticketId)
    if (card === null || still === true) return
    const to = card.getBoundingClientRect()
    const by = `translate(${landed.from.left - to.left}px, ${landed.from.top - to.top}px)`
    card.animate?.([{ transform: by }, { transform: 'none' }], {
      duration: LANDING_DURATION,
      easing: LANDING_EASING,
    })
  }, [drag, still, surface])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (board === undefined || giveUp.current !== null) return
    if (event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return
    if (event.target.closest('button, input') !== null) return
    const scrolls = event.pointerType === 'touch' || event.pointerType === 'pen'
    if (scrolls && event.target.closest('[data-grip]') === null) return
    const card = event.target.closest<HTMLElement>('[data-ticket]')
    const ticket = ticketOnBoard(board, Number(card?.dataset.ticket))
    if (card === null || ticket === undefined || !movable(ticket)) return
    const columns = event.currentTarget
    if (spansOf(columns).length < 2) return

    // Caught while it still glides to its place, it is measured where it belongs.
    card.getAnimations?.().forEach((glide) => glide.finish())
    const taken = card.getBoundingClientRect()
    const pressedAt = event.clientX
    let held: TicketDrag | null = null

    const onDrag = (by: Point) => {
      const over = columnAt(pressedAt + by.x, spansOf(columns))
      if (held === null || held.over !== over) {
        const preview = over === null ? board : moveTicket(board, ticket.id, over)
        held = { ticket, over, preview, taken }
        // At once: the card has to be there to be moved.
        flushSync(() => setDrag(held))
      }
      if (lifted.current !== null) lifted.current.style.translate = `${by.x}px ${by.y}px`
    }

    const onEnd = (dropped: boolean) => {
      giveUp.current = null
      if (held === null) return
      const from = lifted.current?.getBoundingClientRect()
      if (from !== undefined) landing.current = { ticketId: ticket.id, from }
      setDrag(null)
      if (dropped && held.over !== null && held.over !== ticket.status) onDrop(ticket, held.over)
    }

    giveUp.current = followPointer(columns, event.nativeEvent, {
      onDrag,
      onEnd,
      sideways: columns,
      clickable: true,
    })
  }

  return { drag, lifted, onPointerDown }
}

/** Where the columns lie that are on screen. One the window has no room for has no width. */
function spansOf(surface: HTMLElement): ColumnSpan[] {
  const spans: ColumnSpan[] = []
  for (const column of surface.querySelectorAll<HTMLElement>('[data-column]')) {
    const status = column.dataset.column ?? ''
    const { left, right } = column.getBoundingClientRect()
    if (isTicketStatus(status) && right > left) spans.push({ status, left, right })
  }
  return spans
}
