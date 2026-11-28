/**
 * Tells the dialog or mask around a search field that something was chosen in it.
 *
 * <p>A click on a hit types nothing, so no `input` event comes up from the field, and a dialog
 * that notices changes by those events would close without asking. The native select sent
 * `change` for a pick; a search field sends `input` from its box instead — from the box, not the
 * input, so React does not read it as typing (frontend ADR-0097).
 *
 * @param box the element around the field; nothing happens without one
 */
export function noteInput(box: HTMLElement | null) {
  box?.dispatchEvent(new Event('input', { bubbles: true }))
}
