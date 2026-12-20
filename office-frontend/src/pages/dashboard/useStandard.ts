import { useQueries } from '@tanstack/react-query'
import { standardArrangement } from '../../dashboard/arrangement'
import type { Placement } from '../../dashboard/grid'
import { heightForListRows } from '../../dashboard/listRows'
import type { Widget } from './catalogue'
import { rowsOf } from './queries'

/** The standard, as it is shown and as adjusting begins from it. */
export type Standard = {
  /** What a user without an arrangement of their own sees. */
  view: Placement[]
  /**
   * The same with the lists that have nothing to show, after the others.
   *
   * <p>Adjusting begins here. Left out, an empty list would be missing from the stored
   * arrangement for good, and the reminders that fall due next week would never show up.
   */
  complete: Placement[]
}

/**
 * The standard arrangement of the widgets a user may see.
 *
 * <p>A list without a row is left out, as the overview has always done; one that could not be
 * read stays and says so. The reminders show every one that is due, so their list grows with
 * them. A statistic or a shortcut is never part of it.
 *
 * @param tenantId the active tenant
 * @param widgets the widgets this user may see
 * @param enabled false while the user has an arrangement of their own: then the lists are not
 *   asked for here, or one the user removed would still send its request
 * @returns the standard, shown and complete
 */
export function useStandard(
  tenantId: number,
  widgets: readonly Widget[],
  enabled: boolean,
): Standard {
  const lists = widgets.flatMap((widget) =>
    widget.records === undefined ? [] : [{ key: widget.key, query: widget.records(tenantId) }],
  )
  const answers = useQueries({
    queries: lists.map(({ query }) => ({ ...query, enabled, select: rowsOf })),
  })
  const rows = new Map(lists.map(({ key }, index) => [key, answers[index].data]))
  const failed = new Set(lists.filter((_, index) => answers[index].isError).map(({ key }) => key))

  const sized = widgets.flatMap(({ key, kind, size }) =>
    kind === 'tile' || kind === 'list'
      ? [{ key, kind, size: { ...size, height: heightForListRows(rows.get(key) ?? 0, size.height) } }]
      : [],
  )
  const hasSomething = (key: string) =>
    !rows.has(key) || failed.has(key) || (rows.get(key) ?? 0) > 0
  const shown = sized.filter((widget) => hasSomething(widget.key))
  const empty = sized.filter((widget) => !hasSomething(widget.key))

  return {
    view: standardArrangement(shown),
    complete: standardArrangement([...shown, ...empty]),
  }
}
