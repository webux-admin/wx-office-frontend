/**
 * The ticket module: its name and its rights.
 *
 * <p>Its own building block, like `project.ts`: the menu entry, the screens and the widget read
 * the same codes, and a right spelled out twice is a right that drifts in one of them. The path
 * and the rules of a ticket come with the first screen; what stands is the switch and the two
 * rights (backend ADR-0213).
 */

/** Name of the backend `LicensedModule` value. */
export const TICKET_MODULE = 'TICKET'

/**
 * The two rights of the module.
 *
 * <p>`read` opens every ticket of the tenant, with the number and the name of its project and
 * without `PROJECT_READ`. Handing a ticket to somebody comes with `write`: in a small team
 * everybody passes work on and takes some, so no third right separates it.
 */
export const TICKET_RIGHTS = {
  read: 'TICKET_READ',
  write: 'TICKET_WRITE',
} as const
