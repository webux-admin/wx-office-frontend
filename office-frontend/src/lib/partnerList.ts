import type { Partner, PartnerAddress } from './types'

/**
 * The columns the partner list shows where nobody chose: the columns it always had.
 *
 * <p>Keys of the server's catalogue (backend ADR-0185), so the same word picks the column on
 * screen and the column the search runs through.
 */
export const PARTNER_LIST_DEFAULT_COLUMNS = [
  'partnerNumber',
  'name',
  'type',
  'place',
  'contact',
  'state',
]

/** The column that names the record and opens it; it cannot be hidden. */
export const PARTNER_LIST_FIXED_COLUMN = 'name'

/**
 * The address whose place the partner list shows: the default address, else the one entered
 * first.
 *
 * <p>The rule the server searches the place by (backend ADR-0185), so a term that finds a
 * partner by its town finds the town that is on screen. «Entered first» is the lowest id.
 *
 * @param partner the partner as the list delivers it, with its addresses
 * @returns the address, `undefined` for a partner without one
 */
export function placeAddressOf(partner: Partner): PartnerAddress | undefined {
  const addresses = partner.addresses ?? []
  const defaults = addresses.filter((address) => address.useAsDefault)
  return firstEntered(defaults.length > 0 ? defaults : addresses)
}

/** The address with the lowest id; one not saved yet comes last. */
function firstEntered(addresses: PartnerAddress[]): PartnerAddress | undefined {
  return addresses.reduce<PartnerAddress | undefined>(
    (first, address) =>
      first === undefined || (address.id ?? Infinity) < (first.id ?? Infinity) ? address : first,
    undefined,
  )
}

/**
 * The place of a partner as the list shows it: postal code and town.
 *
 * @param partner the partner as the list delivers it, with its addresses
 * @returns «8001 Zürich», a hyphen for a partner without an address
 */
export function partnerPlace(partner: Partner): string {
  const address = placeAddressOf(partner)
  return address ? `${address.postalCode} ${address.town}` : '-'
}
