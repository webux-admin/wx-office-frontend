import { useQuery } from '@tanstack/react-query'
import {
  chosenColumns,
  fetchListLayouts,
  listLayoutsKey,
  type LayoutSource,
  type ListKey,
} from '../lib/listLayout'
import type { ListLayouts } from '../lib/types'
import type { Column } from './DataTable'

/** The columns of a list once its stored choice is read, and what a change of them needs. */
export type ListLayoutState<T> = {
  tenantId: number
  list: ListKey
  /** Every column the list offers, in the order the screen defines them. */
  offered: Column<T>[]
  /** The keys on screen, in their order: what the list asks the server with. */
  keys: string[]
  /** The columns on screen, in their order: what the table draws. */
  columns: Column<T>[]
  /** The key of the column that names the row; it cannot be hidden. */
  fixed: string
  /** Where {@link ListLayoutState.keys} come from. */
  source: LayoutSource
  /** What the server holds; a change is saved on its state. */
  stored: ListLayouts | undefined
  /**
   * False while the stored choice is on its way.
   *
   * <p>The list waits for it rather than asking once with its default columns and once more
   * with the chosen ones. A choice that cannot be read counts as none: the list then shows its
   * default rather than nothing.
   */
  ready: boolean
}

/**
 * Which columns a list shows, for the user signed in (backend ADR-0185).
 *
 * <p>Held by the screen and not by the table: the screen asks the server with the visible keys
 * — the quick search runs through exactly those — before the table draws a single row.
 *
 * @param tenantId the active tenant
 * @param list     the list, as the server names it
 * @param offered  every column the screen can draw
 * @param defaults the keys shown where nobody chose, in their order
 * @param fixed    the key of the column that names the row
 * @returns the columns to draw and the keys to ask with, together with the stored state
 */
export function useListLayout<T>(
  tenantId: number,
  list: ListKey,
  offered: Column<T>[],
  defaults: readonly string[],
  fixed: string,
): ListLayoutState<T> {
  const layouts = useQuery({
    queryKey: listLayoutsKey(tenantId, list),
    queryFn: () => fetchListLayouts(tenantId, list),
  })
  const { keys, source } = chosenColumns(
    layouts.data,
    offered.map((column) => column.key),
    defaults,
    fixed,
  )
  const columns = keys.flatMap((key) => offered.filter((column) => column.key === key))
  return {
    tenantId,
    list,
    offered,
    keys,
    columns,
    fixed,
    source,
    stored: layouts.data,
    ready: !layouts.isPending,
  }
}
