import { describe, expect, it } from 'vitest'
import { flattenNav, NAV_GROUPS, visibleNavGroups } from '../../layout/navigation'
import type { LicensedModuleCode } from '../../lib/modules'
import { allowedWidgets } from './allowedWidgets'
import { WIDGETS } from './catalogue'

function keysFor(permissions: string[], modules: LicensedModuleCode[] = [], superuser = false) {
  return allowedWidgets(
    (permission) => permissions.includes(permission),
    (module) => modules.includes(module),
    superuser,
  ).map(({ key }) => key)
}

describe('allowedWidgets', () => {
  it('allowedWidgetsTest', () => {
    expect(keysFor(['INVOICE_READ'])).toEqual([
      'invoices',
      'invoicedRevenue',
      'revenueByCustomer',
      'openItems',
      'paymentReceipts',
      'customerCredits',
      'openItemList',
      'writeOffRun',
    ])
  })

  it('allowedWidgetsWithoutAnyRightTest', () => {
    expect(keysFor([])).toEqual([])
  })

  /** The right alone is not enough: the tenant must run the module too. */
  it('allowedWidgetsWithoutTheModuleTest', () => {
    expect(keysFor(['PROJECT_READ', 'INVENTORY_READ'])).toEqual([])
    expect(keysFor(['PROJECT_READ'], ['PROJECT'])).toEqual(['projects'])
  })

  /** And the module alone is not enough either. */
  it('allowedWidgetsWithoutTheRightTest', () => {
    expect(keysFor([], ['PROJECT', 'ACCOUNTING', 'DUNNING', 'BANKING'])).toEqual([])
  })

  /** What has to stay readable for ten years stays in the menu, and so it does here. */
  it('allowedWidgetsOfASwitchedOffBookkeepingTest', () => {
    expect(keysFor(['ACCOUNTING_READ'])).toEqual(['reconciliation', 'accountingArchive'])
  })

  /** The screen that decides for the whole installation hangs on no right. */
  it('allowedWidgetsOfASuperuserTest', () => {
    expect(keysFor([], [], true)).toEqual(['security'])
  })

  /** Whoever sees a screen in the menu can put it on the overview, and nobody else can. */
  it('allowedWidgetsFollowTheMenuTest', () => {
    const rights = new Set(
      NAV_GROUPS.flatMap(({ entries }) => flattenNav(entries)).flatMap(({ permission, anyOf }) => [
        ...(permission === undefined ? [] : [permission]),
        ...(anyOf ?? []).flatMap(({ permissions }) => permissions),
      ]),
    )
    for (const right of rights) {
      for (const running of [true, false]) {
        const can = (permission: string) => permission === right
        const menu = visibleNavGroups(can, () => running).flatMap(({ entries }) =>
          flattenNav(entries).map(({ href }) => href),
        )
        const tiles = allowedWidgets(can, () => running, false).flatMap(({ href }) => href ?? [])

        expect(new Set(tiles), `${right}, module ${running ? 'on' : 'off'}`).toEqual(
          new Set(menu.filter((href) => href !== '/')),
        )
      }
    }
  })

  it('allowedWidgetsOfEverythingTest', () => {
    const all = allowedWidgets(() => true, () => true, true)

    expect(all.slice(0, WIDGETS.length)).toEqual([...WIDGETS])
    expect(all.length).toBeGreaterThan(WIDGETS.length)
  })
})
