import type { ListKey } from '../../lib/listLayout'

/**
 * Wording of the two masks that show the same records.
 *
 * <p>The backend knows one kind of record, the partner, carrying two flags. On screen that
 * word never appears: somebody is a customer or a supplier, and which one is decided by the
 * mask you opened. A record with both flags is in both lists and is called by the name of the
 * list it was reached through.
 *
 * <p>Every sentence is written out rather than assembled from the noun. German inflection is
 * not concatenation: "den Kunden" is not "den Kunde", and a template that glues an ending on
 * produces exactly that kind of mistake.
 */
export type PartnerRole = 'customer' | 'supplier'

export type RoleWording = {
  role: PartnerRole
  /** The other role, offered on the mask as an additional one. */
  other: PartnerRole
  /** Route this mask lives under, without a trailing slash. */
  path: string
  /** Value of the `role` parameter that makes the list endpoint answer with this role. */
  listQuery: string
  /** The list as the server names it for its stored choice of columns (backend ADR-0185). */
  layoutList: ListKey
  /** Heading of the list. */
  listTitle: string
  /** Counted noun under the heading, as in "8 Kunden". */
  countedNoun: string
  /** One record of this list, as the heading of a column naming it: "Kunde". */
  noun: string
  /** Label of the number field, which the backend hands out when it is left empty. */
  numberLabel: string
  /** Label of the way back from the mask to the list. */
  backLabel: string
  newTitle: string
  newSubtitle: string
  createAction: string
  firstAction: string
  loadingLabel: string
  searchPlaceholder: string
  emptyTitle: string
  emptyBody: string
  deactivateTitle: string
  deactivateBody: string
  reactivateTitle: string
  reactivateBody: string
  /** Complaint when the name of a company is missing. */
  nameMissing: string
  /** Complaint when the family name of a private person is missing. */
  lastNameMissing: string
  /** Label of the checkbox for this role. */
  ownRoleLabel: string
  /** Label of the checkbox for the other role. */
  otherRoleLabel: string
  /** Badge shown in the list when the record also holds the other role. */
  alsoBadge: string
  /** Explains, behind the tooltip of the first address, why it is worth filling in. */
  addressTooltip: string
}

const CUSTOMER: RoleWording = {
  role: 'customer',
  other: 'supplier',
  path: '/kunden',
  listQuery: 'role=customer',
  layoutList: 'partner-customers',
  listTitle: 'Kunden',
  countedNoun: 'Kunden',
  noun: 'Kunde',
  numberLabel: 'Kundennummer',
  backLabel: 'Kunden',
  newTitle: 'Neuer Kunde',
  newSubtitle: 'Die Kundennummer wird beim Speichern vergeben.',
  createAction: 'Kunde erfassen',
  firstAction: 'Ersten Kunden erfassen',
  loadingLabel: 'Kunde wird geladen',
  searchPlaceholder: 'Sichtbare Spalten und Kontaktpersonen',
  emptyTitle: 'Noch keine Kunden',
  emptyBody: 'Ohne Kunden gibt es niemanden, an den ein Auftrag gehen könnte.',
  deactivateTitle: 'Kunde deaktivieren',
  deactivateBody:
    'Nichts wird gelöscht. Der Kunde steht danach nicht mehr zur Auswahl, bestehende Belege bleiben unverändert. Reaktivieren geht jederzeit.',
  reactivateTitle: 'Kunde reaktivieren',
  reactivateBody: 'Der Kunde steht danach wieder für neue Belege zur Auswahl.',
  nameMissing: 'Ohne Namen lässt sich der Kunde nicht speichern.',
  lastNameMissing: 'Ohne Nachnamen lässt sich der Kunde nicht speichern.',
  ownRoleLabel: 'Kunde',
  otherRoleLabel: 'Auch Lieferant',
  alsoBadge: 'Auch Lieferant',
  addressTooltip: 'Wird die Standardadresse, an sie gehen Offerten und Rechnungen.',
}

const SUPPLIER: RoleWording = {
  role: 'supplier',
  other: 'customer',
  path: '/lieferanten',
  listQuery: 'role=supplier',
  layoutList: 'partner-suppliers',
  listTitle: 'Lieferanten',
  countedNoun: 'Lieferanten',
  noun: 'Lieferant',
  numberLabel: 'Lieferantennummer',
  backLabel: 'Lieferanten',
  newTitle: 'Neuer Lieferant',
  newSubtitle: 'Die Lieferantennummer wird beim Speichern vergeben.',
  createAction: 'Lieferant erfassen',
  firstAction: 'Ersten Lieferanten erfassen',
  loadingLabel: 'Lieferant wird geladen',
  searchPlaceholder: 'Sichtbare Spalten und Kontaktpersonen',
  emptyTitle: 'Noch keine Lieferanten',
  emptyBody: 'Hier stehen die Firmen, bei denen eingekauft wird.',
  deactivateTitle: 'Lieferant deaktivieren',
  deactivateBody:
    'Nichts wird gelöscht. Der Lieferant steht danach nicht mehr zur Auswahl, bestehende Belege bleiben unverändert. Reaktivieren geht jederzeit.',
  reactivateTitle: 'Lieferant reaktivieren',
  reactivateBody: 'Der Lieferant steht danach wieder für neue Belege zur Auswahl.',
  nameMissing: 'Ohne Namen lässt sich der Lieferant nicht speichern.',
  lastNameMissing: 'Ohne Nachnamen lässt sich der Lieferant nicht speichern.',
  ownRoleLabel: 'Lieferant',
  otherRoleLabel: 'Auch Kunde',
  alsoBadge: 'Auch Kunde',
  addressTooltip: 'Wird die Standardadresse, an sie gehen die Bestellungen.',
}

/**
 * The wording of one mask.
 *
 * @param role which of the two masks is open
 * @returns every text that mask needs
 */
export function wordingFor(role: PartnerRole): RoleWording {
  return role === 'supplier' ? SUPPLIER : CUSTOMER
}

/**
 * Whether a record holds one of the two roles.
 *
 * <p>Used for the badge that marks a customer who is also a supplier. Filtering the list is
 * the server's job: `role` combines with `search` and `activeOnly` there.
 *
 * @param partner the record, as far as its two flags are known
 * @param role the role to ask about
 * @returns true when the record holds it
 */
export function holdsRole(
  partner: { isCustomer?: boolean; isSupplier?: boolean },
  role: PartnerRole,
): boolean {
  return role === 'supplier' ? partner.isSupplier === true : partner.isCustomer === true
}
