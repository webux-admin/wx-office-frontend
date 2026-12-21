import { ticketUrl } from './ticket'
import type { ChecklistEntry, ChecklistItem } from './types'

/**
 * The checklist of a ticket: its addresses, its limits and the changes of the list (#192, backend
 * ADR-0216, frontend ADR-0128).
 *
 * <p>The list is saved as a whole. A change therefore names what it does to the list as it stands
 * when it is sent, never the whole list as somebody saw it a while ago.
 */

/** How many items the backend takes. */
export const CHECKLIST_MAX_ITEMS = 50

/** Longest text of an item. */
export const CHECKLIST_TEXT_MAX_LENGTH = 200

/** What a change does to the list: it takes the one that stands and gives the one to save. */
export type ChecklistChange = (items: readonly ChecklistEntry[]) => ChecklistEntry[]

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @returns address that saves its checklist
 */
export function checklistUrl(tenantId: number, ticketId: number): string {
  return `${ticketUrl(tenantId, ticketId)}/checklist`
}

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @param itemId an item of its checklist
 * @returns address that ticks the item, or takes the tick off
 */
export function checklistTickUrl(tenantId: number, ticketId: number, itemId: number): string {
  return `${checklistUrl(tenantId, ticketId)}/${itemId}/done`
}

/**
 * @param items the checklist as the backend sent it
 * @returns the entries that save it as it stands; the ticks are not among them
 */
export function checklistEntries(items: readonly ChecklistItem[]): ChecklistEntry[] {
  return items.map(({ id, text }) => ({ id, text }))
}

/**
 * @param text what the new item says
 * @returns the change that puts it at the end
 */
export function withItem(text: string): ChecklistChange {
  return (items) => [...items, { text: text.trim() }]
}

/**
 * @param itemId an item
 * @param text what it says from now on
 * @returns the change that renames it; it keeps its id, and with it its tick
 */
export function withItemText(itemId: number, text: string): ChecklistChange {
  return (items) =>
    items.map((item) => (item.id === itemId ? { ...item, text: text.trim() } : item))
}

/**
 * @param itemId an item
 * @returns the change that takes it out
 */
export function withoutItem(itemId: number): ChecklistChange {
  return (items) => items.filter((item) => item.id !== itemId)
}

/**
 * @param itemId an item
 * @param step `-1` for one place up, `1` for one place down
 * @returns the change that moves it; none at the end of the list, or when the item is gone
 */
export function withItemMoved(itemId: number, step: -1 | 1): ChecklistChange {
  return (items) => {
    const at = items.findIndex((item) => item.id === itemId)
    const other = items[at + step]
    if (at < 0 || other === undefined) return [...items]
    return items.map((item, index) => {
      if (index === at) return other
      return index === at + step ? items[at] : item
    })
  }
}

/**
 * How far a checklist is. Open items hold nothing up, so this says no more than the two numbers.
 *
 * @param done how many items are ticked
 * @param total how many there are
 * @returns «3 von 5 erledigt»
 */
export function checklistProgressText(done: number, total: number): string {
  return `${done} von ${total} erledigt`
}
