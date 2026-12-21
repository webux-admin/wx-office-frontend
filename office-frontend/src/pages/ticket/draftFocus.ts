import { useEffect, useRef, type RefObject } from 'react'

/** What a text is typed into. */
const TEXT = '[contenteditable="true"], input:not([type="checkbox"])'

/**
 * Puts the focus into the first text field of an element, behind what stands in it.
 *
 * @param within the element, `null` where it is not on screen
 */
export function focusText(within: Element | null): void {
  const field = within?.querySelector<HTMLElement>(TEXT)
  if (field == null) return
  field.focus()
  if (field instanceof HTMLInputElement) {
    field.setSelectionRange(field.value.length, field.value.length)
    return
  }
  const selection = field.ownerDocument.getSelection()
  selection?.selectAllChildren(field)
  selection?.collapseToEnd()
}

/** Puts the focus into the first field that holds something typed and not saved. */
export function focusDraft(): void {
  focusText(document.querySelector('[data-draft]'))
}

/**
 * Keeps the focus where the work is when a line turns into a field and back: into the field when
 * it opens, back to the menu that opened it when it closes.
 *
 * @param line the element that holds both
 * @param editing whether the field is open
 */
export function useEditingFocus(line: RefObject<HTMLElement | null>, editing: boolean): void {
  const before = useRef(false)
  useEffect(() => {
    if (editing === before.current) return
    before.current = editing
    if (editing) focusText(line.current)
    else line.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus()
  }, [line, editing])
}
