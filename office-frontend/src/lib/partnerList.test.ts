import { describe, expect, it } from 'vitest'
import {
  PARTNER_LIST_DEFAULT_COLUMNS,
  PARTNER_LIST_FIXED_COLUMN,
  partnerPlace,
  placeAddressOf,
} from './partnerList'
import type { Partner, PartnerAddress } from './types'

function address(id: number | undefined, town: string, useAsDefault = false): PartnerAddress {
  return { id, name: 'Druckerei Meier AG', postalCode: '8001', town, useAsDefault }
}

function partnerWith(addresses: PartnerAddress[] | undefined): Partner {
  return { id: 7, partnerType: 'ORGANISATION', name: 'Druckerei Meier AG', addresses }
}

describe('placeAddressOf', () => {
  /** The default address wins, wherever it stands in the list. */
  it('placeAddressOfTest', () => {
    const partner = partnerWith([address(3, 'Winterthur'), address(9, 'Zürich', true)])

    expect(placeAddressOf(partner)?.town).toBe('Zürich')
  })

  /** Without a default the one entered first, as the server searches it. */
  it('placeAddressOfWithoutDefaultTest', () => {
    const partner = partnerWith([address(12, 'Bern'), address(4, 'Basel'), address(8, 'Chur')])

    expect(placeAddressOf(partner)?.town).toBe('Basel')
  })

  it('placeAddressOfWithTwoDefaultsTest', () => {
    const partner = partnerWith([address(6, 'Luzern', true), address(2, 'Zug', true)])

    expect(placeAddressOf(partner)?.town).toBe('Zug')
  })

  it('placeAddressOfWithAnAddressNotSavedTest', () => {
    const partner = partnerWith([address(undefined, 'Aarau'), address(5, 'Olten')])

    expect(placeAddressOf(partner)?.town).toBe('Olten')
  })

  it('placeAddressOfWithoutAddressTest', () => {
    expect(placeAddressOf(partnerWith([]))).toBeUndefined()
    expect(placeAddressOf(partnerWith(undefined))).toBeUndefined()
  })
})

describe('partnerPlace', () => {
  it('partnerPlaceTest', () => {
    expect(partnerPlace(partnerWith([address(1, 'Zürich', true)]))).toBe('8001 Zürich')
  })

  it('partnerPlaceWithoutAddressTest', () => {
    expect(partnerPlace(partnerWith([]))).toBe('-')
  })
})

describe('PARTNER_LIST_DEFAULT_COLUMNS', () => {
  /** Nobody who chose nothing sees a different list than before. */
  it('partnerListDefaultColumnsTest', () => {
    expect(PARTNER_LIST_DEFAULT_COLUMNS).toEqual([
      'partnerNumber',
      'name',
      'type',
      'place',
      'contact',
      'state',
    ])
    expect(PARTNER_LIST_DEFAULT_COLUMNS).toContain(PARTNER_LIST_FIXED_COLUMN)
  })
})
