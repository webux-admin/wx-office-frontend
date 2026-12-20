// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/api'
import { at } from './fixtures'
import {
  dashboardKey,
  dashboardUrl,
  fetchDashboard,
  resetDashboard,
  saveDashboard,
} from './storage'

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
      new Response(body === undefined ? null : JSON.stringify(body), { status }),
    )
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('dashboardUrl', () => {
  it('dashboardUrlTest', () => {
    expect(dashboardUrl(7)).toBe('/api/tenants/7/dashboard')
  })
})

describe('dashboardKey', () => {
  it('dashboardKeyKeepsTenantsApartTest', () => {
    expect(dashboardKey(1)).not.toEqual(dashboardKey(2))
  })
})

describe('fetchDashboard', () => {
  it('fetchDashboardTest', async () => {
    answer(200, { layout: { widgets: [at('offers', 0, 0)], lockVersion: 3 } })

    const { layout } = await fetchDashboard(1)

    expect(layout).toEqual({ widgets: [at('offers', 0, 0)], lockVersion: 3 })
    expect(sent).toEqual([{ url: '/api/tenants/1/dashboard', method: 'GET', body: undefined }])
  })

  it('fetchDashboardWithoutAnArrangementTest', async () => {
    answer(200, {})

    expect((await fetchDashboard(1)).layout).toBeUndefined()
  })
})

describe('saveDashboard', () => {
  it('saveDashboardTest', async () => {
    answer(200, { widgets: [], lockVersion: 4 })

    await saveDashboard(1, [at('offers', 0, 0, 6, 4)], 3)

    expect(sent[0]).toEqual({
      url: '/api/tenants/1/dashboard',
      method: 'PUT',
      body: {
        widgets: [{ key: 'offers', column: 0, row: 0, width: 6, height: 4 }],
        lockVersion: 3,
      },
    })
  })

  it('saveDashboardForTheFirstTimeTest', async () => {
    answer(200, { widgets: [], lockVersion: 0 })

    await saveDashboard(1, [])

    expect(sent[0].body).toEqual({ widgets: [] })
  })

  it('saveDashboardOnAnOldStateTest', async () => {
    answer(409, { detail: 'Ihre Übersicht wurde inzwischen geändert.' })

    const refused = await saveDashboard(1, [], 0).catch((error: unknown) => error)

    expect(refused).toBeInstanceOf(ApiError)
    expect(refused).toMatchObject({
      status: 409,
      message: 'Ihre Übersicht wurde inzwischen geändert.',
    })
  })
})

describe('resetDashboard', () => {
  it('resetDashboardTest', async () => {
    answer(204)

    await resetDashboard(1)

    expect(sent[0]).toMatchObject({ url: '/api/tenants/1/dashboard', method: 'DELETE' })
  })
})
