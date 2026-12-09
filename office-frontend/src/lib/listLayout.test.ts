// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import {
  choiceOrder,
  chosenColumns,
  fetchListLayouts,
  listLayoutsKey,
  listLayoutsUrl,
  moveKey,
  resetOwnListLayout,
  sameColumns,
  saveDefaultListLayout,
  saveOwnListLayout,
  shownKeys,
} from './listLayout'

/** The columns of the customer list, as the page offers them. */
const OFFERED = ['partnerNumber', 'name', 'type', 'place', 'contact', 'email', 'phone', 'state']
const DEFAULTS = ['partnerNumber', 'name', 'type', 'place', 'contact', 'state']

/** Every request the code under test sent, with its method and body. */
let sent: { url: string; method: string; body: unknown }[]

function answer(status: number, body?: unknown) {
  sent = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    sent.push({
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    })
    return Promise.resolve(
      body === undefined
        ? new Response(null, { status })
        : new Response(JSON.stringify(body), {
            status,
            headers: { 'Content-Type': 'application/json' },
          }),
    )
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('listLayoutsUrl', () => {
  it('listLayoutsUrlTest', () => {
    expect(listLayoutsUrl(7, 'partner-customers')).toBe(
      '/api/tenants/7/list-layouts/partner-customers',
    )
  })

  it('listLayoutsUrlOfTheProductsTest', () => {
    expect(listLayoutsUrl(7, 'products')).toBe('/api/tenants/7/list-layouts/products')
  })

  /** The one list whose name holds a hyphen of its own, spelt as the server's `ListKey`. */
  it('listLayoutsUrlOfTheDeliveryNotesTest', () => {
    expect(listLayoutsUrl(7, 'delivery-notes')).toBe(
      '/api/tenants/7/list-layouts/delivery-notes',
    )
  })
})

describe('listLayoutsKey', () => {
  /** One entry per tenant and list: the suppliers keep a choice of their own. */
  it('listLayoutsKeyTest', () => {
    expect(listLayoutsKey(7, 'partner-suppliers')).toEqual([
      'list-layouts',
      7,
      'partner-suppliers',
    ])
    expect(listLayoutsKey(7, 'partner-customers')).not.toEqual(
      listLayoutsKey(7, 'partner-suppliers'),
    )
  })
})

describe('fetchListLayouts', () => {
  it('fetchListLayoutsTest', async () => {
    answer(200, { own: { columns: ['name', 'place'], lockVersion: 2 } })

    const layouts = await fetchListLayouts(7, 'partner-customers')

    expect(sent).toEqual([
      { url: '/api/tenants/7/list-layouts/partner-customers', method: 'GET', body: undefined },
    ])
    expect(layouts.own?.columns).toEqual(['name', 'place'])
    expect(layouts.tenantDefault).toBeUndefined()
  })
})

describe('saveOwnListLayout', () => {
  it('saveOwnListLayoutTest', async () => {
    answer(200, { columns: ['name', 'place', 'email'], lockVersion: 3 })

    const stored = await saveOwnListLayout(7, 'partner-customers', ['name', 'place', 'email'], 2)

    expect(sent).toEqual([
      {
        url: '/api/tenants/7/list-layouts/partner-customers/mine',
        method: 'PUT',
        body: { columns: ['name', 'place', 'email'], lockVersion: 2 },
      },
    ])
    expect(stored.lockVersion).toBe(3)
  })

  /** The first choice of a user has no state yet; the field stays out of the body. */
  it('saveOwnListLayoutWithoutStateTest', async () => {
    answer(200, { columns: ['name'], lockVersion: 0 })

    await saveOwnListLayout(7, 'partner-customers', ['name'])

    expect(sent[0].body).toEqual({ columns: ['name'] })
  })

  /** Changed in another window meanwhile: the server's sentence reaches the dialog. */
  it('saveOwnListLayoutWithConflictTest', async () => {
    answer(409, { detail: 'Ihre Spaltenwahl wurde inzwischen geändert.' })

    const saving = saveOwnListLayout(7, 'partner-customers', ['name'], 1)

    await expect(saving).rejects.toBeInstanceOf(ApiError)
    await expect(saving).rejects.toMatchObject({ status: 409 })
  })
})

describe('resetOwnListLayout', () => {
  it('resetOwnListLayoutTest', async () => {
    answer(204)

    await resetOwnListLayout(7, 'partner-suppliers')

    expect(sent).toEqual([
      {
        url: '/api/tenants/7/list-layouts/partner-suppliers/mine',
        method: 'DELETE',
        body: undefined,
      },
    ])
  })
})

describe('saveDefaultListLayout', () => {
  it('saveDefaultListLayoutTest', async () => {
    answer(200, { columns: ['partnerNumber', 'name', 'place'], lockVersion: 0 })

    await saveDefaultListLayout(7, 'partner-customers', ['partnerNumber', 'name', 'place'])

    expect(sent).toEqual([
      {
        url: '/api/tenants/7/list-layouts/partner-customers/default',
        method: 'PUT',
        body: { columns: ['partnerNumber', 'name', 'place'] },
      },
    ])
  })

  it('saveDefaultListLayoutWithoutRightTest', async () => {
    answer(403, { detail: 'Zugriff verweigert' })

    await expect(saveDefaultListLayout(7, 'partner-customers', ['name'], 4)).rejects.toMatchObject(
      { status: 403 },
    )
  })
})

describe('chosenColumns', () => {
  /** The user's own choice wins over the default of the tenant. */
  it('chosenColumnsTest', () => {
    const chosen = chosenColumns(
      {
        own: { columns: ['name', 'place', 'email'], lockVersion: 0 },
        tenantDefault: { columns: ['partnerNumber', 'name'], lockVersion: 0 },
      },
      OFFERED,
      DEFAULTS,
      'name',
    )

    expect(chosen).toEqual({ keys: ['name', 'place', 'email'], source: 'own' })
  })

  it('chosenColumnsWithTenantDefaultTest', () => {
    const chosen = chosenColumns(
      { tenantDefault: { columns: ['partnerNumber', 'name', 'phone'], lockVersion: 1 } },
      OFFERED,
      DEFAULTS,
      'name',
    )

    expect(chosen).toEqual({ keys: ['partnerNumber', 'name', 'phone'], source: 'tenant' })
  })

  /** Nothing stored, or the answer not there yet: the list's own default. */
  it('chosenColumnsWithoutAnythingStoredTest', () => {
    expect(chosenColumns({}, OFFERED, DEFAULTS, 'name')).toEqual({
      keys: DEFAULTS,
      source: 'list',
    })
    expect(chosenColumns(undefined, OFFERED, DEFAULTS, 'name').source).toBe('list')
  })

  /** A key the list no longer offers is passed over, and so is a second one. */
  it('chosenColumnsPassesUnknownKeysOverTest', () => {
    const chosen = chosenColumns(
      { own: { columns: ['name', 'revenue', 'place', 'name'], lockVersion: 0 } },
      OFFERED,
      DEFAULTS,
      'name',
    )

    expect(chosen.keys).toEqual(['name', 'place'])
  })

  /** A choice that keeps nothing counts as none; the next one decides. */
  it('chosenColumnsWithOnlyUnknownKeysTest', () => {
    const chosen = chosenColumns(
      {
        own: { columns: ['revenue'], lockVersion: 0 },
        tenantDefault: { columns: ['name', 'uid'], lockVersion: 0 },
      },
      [...OFFERED, 'uid'],
      DEFAULTS,
      'name',
    )

    expect(chosen).toEqual({ keys: ['name', 'uid'], source: 'tenant' })
  })

  /** The column that opens the row is never hidden, whatever was stored. */
  it('chosenColumnsAddsTheFixedColumnTest', () => {
    const chosen = chosenColumns(
      { own: { columns: ['place', 'email'], lockVersion: 0 } },
      OFFERED,
      DEFAULTS,
      'name',
    )

    expect(chosen.keys).toEqual(['name', 'place', 'email'])
  })

  it('chosenColumnsWithOnlyTheFixedColumnTest', () => {
    const chosen = chosenColumns(
      { own: { columns: ['name'], lockVersion: 0 } },
      OFFERED,
      DEFAULTS,
      'name',
    )

    expect(chosen).toEqual({ keys: ['name'], source: 'own' })
  })

  it('chosenColumnsWithoutDefaultsTest', () => {
    expect(chosenColumns(undefined, OFFERED, [], 'name')).toEqual({
      keys: ['name'],
      source: 'list',
    })
  })

  /** An answer of another shape counts as nothing stored rather than taking the list down. */
  it('chosenColumnsWithBrokenAnswerTest', () => {
    const broken = { own: { columns: 'name,place', lockVersion: 0 } } as unknown as Parameters<
      typeof chosenColumns
    >[0]

    expect(chosenColumns(broken, OFFERED, DEFAULTS, 'name').source).toBe('list')
  })
})

describe('choiceOrder', () => {
  it('choiceOrderTest', () => {
    expect(choiceOrder(['name', 'place', 'partnerNumber'], OFFERED)).toEqual([
      'name',
      'place',
      'partnerNumber',
      'type',
      'contact',
      'email',
      'phone',
      'state',
    ])
  })

  it('choiceOrderWithEverythingVisibleTest', () => {
    const everything = [...OFFERED].reverse()

    expect(choiceOrder(everything, OFFERED)).toEqual(everything)
  })

  it('choiceOrderWithUnknownVisibleKeyTest', () => {
    expect(choiceOrder(['revenue', 'name'], ['name', 'place'])).toEqual(['name', 'place'])
  })
})

describe('moveKey', () => {
  it('moveKeyTest', () => {
    expect(moveKey(['partnerNumber', 'name', 'place'], 'name', 1)).toEqual([
      'partnerNumber',
      'place',
      'name',
    ])
  })

  it('moveKeyUpTest', () => {
    expect(moveKey(['partnerNumber', 'name', 'place'], 'place', -1)).toEqual([
      'partnerNumber',
      'place',
      'name',
    ])
  })

  /** At either end the key stays where it is. */
  it('moveKeyAtTheEndTest', () => {
    expect(moveKey(['partnerNumber', 'name'], 'partnerNumber', -1)).toEqual([
      'partnerNumber',
      'name',
    ])
    expect(moveKey(['partnerNumber', 'name'], 'name', 1)).toEqual(['partnerNumber', 'name'])
  })

  it('moveKeyWithUnknownKeyTest', () => {
    expect(moveKey(['name'], 'place', 1)).toEqual(['name'])
  })
})

describe('shownKeys', () => {
  it('shownKeysTest', () => {
    expect(shownKeys(['place', 'name', 'type', 'email'], new Set(['email', 'name', 'place'])))
      .toEqual(['place', 'name', 'email'])
  })

  it('shownKeysWithNothingTickedTest', () => {
    expect(shownKeys(['place', 'name'], new Set())).toEqual([])
  })
})

describe('sameColumns', () => {
  it('sameColumnsTest', () => {
    expect(sameColumns(['name', 'place'], ['name', 'place'])).toBe(true)
    expect(sameColumns([], [])).toBe(true)
  })

  /** The order is part of the choice. */
  it('sameColumnsInAnotherOrderTest', () => {
    expect(sameColumns(['name', 'place'], ['place', 'name'])).toBe(false)
  })

  it('sameColumnsWithAnotherLengthTest', () => {
    expect(sameColumns(['name'], ['name', 'place'])).toBe(false)
  })
})
