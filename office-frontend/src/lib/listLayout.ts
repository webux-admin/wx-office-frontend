import { api } from './api'
import type { ListLayout, ListLayouts } from './types'

/**
 * The lists whose columns can be chosen, as the server names them in the path.
 *
 * <p>A closed set on both sides (backend ADR-0185): a list takes part by getting a name here
 * and in the server's `ListKey`, and every other table stays as it is.
 */
export type ListKey =
  | 'partner-customers'
  | 'partner-suppliers'
  | 'products'
  | 'offers'
  | 'orders'
  | 'delivery-notes'
  | 'invoices'

/** Where the columns on screen come from. */
export type LayoutSource = 'own' | 'tenant' | 'list'

/** The right that sets the columns for everybody without a choice of their own. */
export const LIST_LAYOUT_DEFAULT_RIGHT = 'LIST_LAYOUT_DEFAULT_WRITE'

/**
 * The address of the stored choices of a list.
 *
 * @param tenantId the active tenant
 * @param list     the list
 * @returns the path, without a query string
 */
export function listLayoutsUrl(tenantId: number, list: ListKey): string {
  return `/api/tenants/${tenantId}/list-layouts/${list}`
}

/**
 * The cache key of the stored choices of a list.
 *
 * @param tenantId the active tenant
 * @param list     the list
 * @returns the key under which the choices are kept
 */
export function listLayoutsKey(tenantId: number, list: ListKey) {
  return ['list-layouts', tenantId, list] as const
}

/**
 * Reads the user's own choice and the default of the tenant.
 *
 * @param tenantId the active tenant
 * @param list     the list
 * @returns both, each missing where nothing is stored
 */
export function fetchListLayouts(tenantId: number, list: ListKey): Promise<ListLayouts> {
  return api.get<ListLayouts>(listLayoutsUrl(tenantId, list))
}

/**
 * Stores the user's own choice, on the state it was read in.
 *
 * @param tenantId    the active tenant
 * @param list        the list
 * @param columns     the visible keys, in their order
 * @param lockVersion the state of the stored choice; left out where there is none yet
 * @returns the stored choice; rejected with 409 where it changed in the meantime
 */
export function saveOwnListLayout(
  tenantId: number,
  list: ListKey,
  columns: readonly string[],
  lockVersion?: number,
): Promise<ListLayout> {
  return api.put<ListLayout>(`${listLayoutsUrl(tenantId, list)}/mine`, {
    columns,
    lockVersion,
  })
}

/**
 * Removes the user's own choice, so the default shows again.
 *
 * @param tenantId the active tenant
 * @param list     the list
 */
export function resetOwnListLayout(tenantId: number, list: ListKey): Promise<void> {
  return api.delete<void>(`${listLayoutsUrl(tenantId, list)}/mine`)
}

/**
 * Stores the default of the tenant, on the state it was read in. Needs
 * {@link LIST_LAYOUT_DEFAULT_RIGHT}.
 *
 * @param tenantId    the active tenant
 * @param list        the list
 * @param columns     the visible keys, in their order
 * @param lockVersion the state of the stored default; left out where there is none yet
 * @returns the stored default; rejected with 403 without the right and with 409 where it
 *   changed in the meantime
 */
export function saveDefaultListLayout(
  tenantId: number,
  list: ListKey,
  columns: readonly string[],
  lockVersion?: number,
): Promise<ListLayout> {
  return api.put<ListLayout>(`${listLayoutsUrl(tenantId, list)}/default`, {
    columns,
    lockVersion,
  })
}

/**
 * The columns a list shows: the user's own choice, else the default of the tenant, else the
 * list's own default.
 *
 * <p>A stored key the list does not offer any more is passed over, and so is a second one. A
 * choice that keeps nothing after that counts as none, and the next one decides. The fixed
 * column — the one that names the row and opens it — is always in, at the front where a
 * stored choice left it out.
 *
 * @param layouts  what the server holds, `undefined` while it is not read
 * @param offered  every key the list offers
 * @param defaults the list's own default, in its order
 * @param fixed    the key that is never hidden
 * @returns the keys to show in their order, and where they come from
 */
export function chosenColumns(
  layouts: ListLayouts | undefined,
  offered: readonly string[],
  defaults: readonly string[],
  fixed: string,
): { keys: string[]; source: LayoutSource } {
  const candidates: [LayoutSource, unknown][] = [
    ['own', layouts?.own?.columns],
    ['tenant', layouts?.tenantDefault?.columns],
    ['list', defaults],
  ]
  for (const [source, columns] of candidates) {
    const keys = knownKeys(columns, offered)
    if (keys.length > 0) return { keys: keys.includes(fixed) ? keys : [fixed, ...keys], source }
  }
  return { keys: [fixed], source: 'list' }
}

/** The keys of a stored choice the list still offers, each once, in their stored order. */
function knownKeys(columns: unknown, offered: readonly string[]): string[] {
  if (!Array.isArray(columns)) return []
  const keys: string[] = []
  for (const key of columns) {
    if (typeof key === 'string' && offered.includes(key) && !keys.includes(key)) keys.push(key)
  }
  return keys
}

/**
 * The order of the rows in the column chooser: the visible keys in their order, then the
 * hidden ones in the order the list offers them.
 *
 * @param visible the keys on screen
 * @param offered every key the list offers
 * @returns every offered key once
 */
export function choiceOrder(visible: readonly string[], offered: readonly string[]): string[] {
  const shown = visible.filter((key) => offered.includes(key))
  return [...new Set([...shown, ...offered])]
}

/**
 * Moves a key one place up or down.
 *
 * @param order  the keys in their order
 * @param key    the key to move
 * @param offset `-1` up, `1` down
 * @returns the new order; the same where the key is unknown or already at that end
 */
export function moveKey(order: readonly string[], key: string, offset: -1 | 1): string[] {
  const from = order.indexOf(key)
  const to = from + offset
  if (from < 0 || to < 0 || to >= order.length) return [...order]
  const next = [...order]
  next[from] = order[to]
  next[to] = key
  return next
}

/**
 * The keys to store: the ticked ones, in the order of the chooser.
 *
 * @param order the keys in their order
 * @param shown the keys that are ticked
 * @returns the ticked keys in that order
 */
export function shownKeys(order: readonly string[], shown: ReadonlySet<string>): string[] {
  return order.filter((key) => shown.has(key))
}

/**
 * Whether two choices show the same columns in the same order.
 *
 * @param one   the first choice
 * @param other the second choice
 * @returns true where both hold the same keys in the same order
 */
export function sameColumns(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((key, index) => other[index] === key)
}
