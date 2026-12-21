/**
 * Finding a card on the board in the page. A card that changes its column is a new element, so
 * whoever wants to go on with it looks it up by its ticket.
 */

/**
 * @param surface the box the columns lie in
 * @param ticketId the ticket
 * @returns its card, or null where the board does not show it
 */
export function cardOf(surface: HTMLElement | null, ticketId: number): HTMLElement | null {
  return surface?.querySelector<HTMLElement>(`[data-ticket="${ticketId}"]`) ?? null
}

/**
 * Puts the focus on a card, without scrolling to it.
 *
 * @param surface the box the columns lie in
 * @param ticketId the ticket
 * @returns whether the card has the focus now; not while its column is out of sight
 */
export function focusCard(surface: HTMLElement | null, ticketId: number): boolean {
  const link = cardOf(surface, ticketId)?.querySelector('a') ?? null
  link?.focus({ preventScroll: true })
  return link !== null && document.activeElement === link
}

/**
 * @param target what an event happened on
 * @returns the ticket of the card around it, or null outside of a card
 */
export function ticketIdAt(target: EventTarget): number | null {
  if (!(target instanceof Element)) return null
  const card = target.closest<HTMLElement>('[data-ticket]')
  return card === null ? null : Number(card.dataset.ticket)
}
