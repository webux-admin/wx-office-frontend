import { describe, expect, it } from 'vitest'
import {
  CONTACT_HITS_SIZE,
  contactHitName,
  contactHitPath,
  contactHitReach,
  contactHitsQuery,
  contactIdOf,
} from './partnerContacts'
import type { ContactHit } from './types'

/** Anna Keller of the accounting at a printer, the person one remembers instead of the firm. */
const ANNA: ContactHit = {
  contactId: 41,
  firstName: 'Anna',
  lastName: 'Keller',
  jobTitle: 'Leiterin Buchhaltung',
  email: 'anna.keller@meier.ch',
  phone: '+41 44 123 45 67',
  mobile: null,
  isPrimary: true,
  partnerId: 7,
  partnerNumber: 'K-00007',
  partnerName: 'Druckerei Meier AG',
  isCustomer: true,
  isSupplier: false,
  partnerActive: true,
}

describe('contactHitsQuery', () => {
  it('contactHitsQueryTest', () => {
    expect(contactHitsQuery('customer', 'keller', true, 1)).toBe(
      `role=customer&search=keller&activeOnly=true&page=1&size=${CONTACT_HITS_SIZE}`,
    )
  })

  it('contactHitsQueryForSuppliersWithDeactivatedTest', () => {
    expect(contactHitsQuery('supplier', 'keller', false, 0)).toBe(
      `role=supplier&search=keller&activeOnly=false&page=0&size=${CONTACT_HITS_SIZE}`,
    )
  })

  /** A blank term must not become `search=`, which would read as "match the empty text". */
  it('contactHitsQueryWithABlankTermTest', () => {
    expect(contactHitsQuery('customer', '  ', true, 0)).not.toContain('search=')
  })

  it('contactHitsQueryEscapesTheTermTest', () => {
    expect(contactHitsQuery('customer', '+41 44', true, 0)).toContain('search=%2B41+44')
  })
})

describe('contactHitPath', () => {
  it('contactHitPathTest', () => {
    expect(contactHitPath('/kunden', ANNA)).toBe('/kunden/7?register=kontakte&kontakt=41')
  })

  it('contactHitPathForASupplierTest', () => {
    expect(contactHitPath('/lieferanten', { ...ANNA, partnerId: 12, contactId: 3 })).toBe(
      '/lieferanten/12?register=kontakte&kontakt=3',
    )
  })

  /** Only ids travel in the address: the name that was searched for stays out of it. */
  it('contactHitPathCarriesNoNameTest', () => {
    expect(contactHitPath('/kunden', ANNA)).not.toMatch(/Keller|Anna|meier/i)
  })
})

describe('contactHitName', () => {
  it('contactHitNameTest', () => {
    expect(contactHitName(ANNA)).toBe('Anna Keller')
  })

  it('contactHitNameWithoutAGivenNameTest', () => {
    expect(contactHitName({ ...ANNA, firstName: null })).toBe('Keller')
    expect(contactHitName({ ...ANNA, firstName: '  ' })).toBe('Keller')
  })
})

describe('contactHitReach', () => {
  it('contactHitReachTest', () => {
    expect(contactHitReach(ANNA)).toBe('anna.keller@meier.ch')
  })

  it('contactHitReachWithoutMailTest', () => {
    expect(contactHitReach({ ...ANNA, email: null })).toBe('+41 44 123 45 67')
    expect(contactHitReach({ ...ANNA, email: '', phone: null, mobile: '079 555 12 34' })).toBe(
      '079 555 12 34',
    )
  })

  it('contactHitReachWithNothingTest', () => {
    expect(contactHitReach({ ...ANNA, email: null, phone: undefined, mobile: ' ' })).toBe('-')
  })
})

describe('contactIdOf', () => {
  it('contactIdOfTest', () => {
    expect(contactIdOf('41')).toBe(41)
  })

  it('contactIdOfAtTheEdgesTest', () => {
    expect(contactIdOf('1')).toBe(1)
    expect(contactIdOf(' 41 ')).toBe(41)
    expect(contactIdOf(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('contactIdOfWithoutAValidIdTest', () => {
    expect(contactIdOf(null)).toBeUndefined()
    expect(contactIdOf('')).toBeUndefined()
    expect(contactIdOf('0')).toBeUndefined()
    expect(contactIdOf('-3')).toBeUndefined()
    expect(contactIdOf('4.5')).toBeUndefined()
    expect(contactIdOf('keller')).toBeUndefined()
    expect(contactIdOf('99999999999999999999')).toBeUndefined()
  })
})
