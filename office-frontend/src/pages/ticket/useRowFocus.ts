import { useLayoutEffect, useRef, type FocusEvent } from 'react'

/** The rows of a table that hold a record; the rule above a block is a row as well. */
function recordRows(list: HTMLElement | null): Element[] {
  return [...(list?.querySelectorAll('tbody tr') ?? [])].filter(
    (row) => row.querySelector('td') !== null,
  )
}

/**
 * Keeps the focus in a list when the row that has it goes away, such as a ticket that is done.
 *
 * <p>The browser would drop it to the top of the page, and the keyboard would start all over. It
 * goes to the row that moved up instead, on the same control as before; after the last row to the
 * one above, and once the list is empty to the first link that stands in its place.
 *
 * @returns what the box around the table needs
 */
export function useRowFocus() {
  const list = useRef<HTMLDivElement>(null)
  /** The row that has the focus, counted from the top, and what in it. */
  const held = useRef<{ row: number; control: string } | null>(null)

  // React reports no blur for an element it takes away itself, so `held` still says where it was.
  useLayoutEffect(() => {
    if (held.current === null || document.activeElement !== document.body) return
    const { row, control } = held.current
    const rows = recordRows(list.current)
    const place = rows[Math.min(row, rows.length - 1)] ?? list.current
    const target = place?.querySelector<HTMLElement>(control) ?? place?.querySelector('a')
    target?.focus({ preventScroll: true })
  })

  return {
    ref: list,
    onFocus: ({ target }: FocusEvent<HTMLElement>) => {
      const row = recordRows(list.current).findIndex((candidate) => candidate.contains(target))
      held.current = row === -1 ? null : { row, control: target.tagName.toLowerCase() }
    },
    onBlur: () => {
      held.current = null
    },
  }
}
