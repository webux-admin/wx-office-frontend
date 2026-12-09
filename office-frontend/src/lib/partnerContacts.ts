import { listQuery } from './paging'
import type { ContactHit } from './types'

/**
 * Rows of contact persons the partner list shows under the partners it found.
 *
 * <p>Fewer than a list page: the persons are the second answer to the search, and the
 * partners above them stay in sight.
 */
export const CONTACT_HITS_SIZE = 10

/** Parameter of the partner mask that names the register to open on arrival. */
export const PARTNER_REGISTER_PARAM = 'register'

/** The register of the partner mask that holds the contact persons. */
export const CONTACTS_REGISTER = 'kontakte'

/** Parameter of the partner mask that names the contact person to point at. */
export const PARTNER_CONTACT_PARAM = 'kontakt'

/**
 * The query string of the search across the contact persons of all partners.
 *
 * <p>Narrowed like the partner list it stands under: the role of the list and «Nur aktive»,
 * so a person at a supplier never turns up among the customers.
 *
 * @param role       `customer` or `supplier`, the list the search was typed into
 * @param term       what was typed; blank leaves the parameter out
 * @param activeOnly whether persons at deactivated partners stay out
 * @param page       zero based page
 * @returns the query string without a leading `?`
 */
export function contactHitsQuery(
  role: 'customer' | 'supplier',
  term: string,
  activeOnly: boolean,
  page: number,
): string {
  return listQuery({ role, search: term, activeOnly, page, size: CONTACT_HITS_SIZE })
}

/**
 * Where a hit leads: the partner, opened on its contact persons with this one marked.
 *
 * <p>Only ids travel in the address, never the name that was searched for (CLAUDE.md
 * Abschnitt 5).
 *
 * @param listPath the route of the list the search ran in, `/kunden` or `/lieferanten`
 * @param hit      the contact person found
 * @returns the path of the partner mask
 */
export function contactHitPath(listPath: string, hit: ContactHit): string {
  const params = new URLSearchParams({
    [PARTNER_REGISTER_PARAM]: CONTACTS_REGISTER,
    [PARTNER_CONTACT_PARAM]: String(hit.contactId),
  })
  return `${listPath}/${hit.partnerId}?${params.toString()}`
}

/**
 * The name of a hit as it is read: given name, then family name.
 *
 * @param hit the contact person found
 * @returns the name, the family name alone where no given name was entered
 */
export function contactHitName(hit: ContactHit): string {
  return [hit.firstName, hit.lastName]
    .map((part) => part?.trim())
    .filter((part) => part)
    .join(' ')
}

/**
 * How the person is reached, the way the list of contacts shows it: mail, else phone, else
 * mobile.
 *
 * @param hit the contact person found
 * @returns the first of the three that is filled in, `-` where none is
 */
export function contactHitReach(hit: ContactHit): string {
  return [hit.email, hit.phone, hit.mobile].find((value) => value?.trim()) ?? '-'
}

/**
 * The contact person an address points at, read from {@link PARTNER_CONTACT_PARAM}.
 *
 * @param value the parameter as it stands, `null` where it is missing
 * @returns the id, `undefined` where the parameter is missing or is no positive whole number
 */
export function contactIdOf(value: string | null): number | undefined {
  if (value === null || !/^[1-9][0-9]*$/.test(value.trim())) return undefined
  const id = Number(value.trim())
  return Number.isSafeInteger(id) ? id : undefined
}
