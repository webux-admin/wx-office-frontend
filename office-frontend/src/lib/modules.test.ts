import { describe, expect, it } from 'vitest'
import {
  MODULE_NAMES,
  MODULE_PATH,
  MODULE_RIGHTS,
  runsModule,
  tenantModulesKey,
  tenantModulesUrl,
} from './modules'
import type { TenantAccess } from './types'

/** A tenant of the session, with the modules it runs. */
function tenant(id: number, modules: string[]): TenantAccess {
  return { id, code: `T${id}`, name: `Tenant ${id}`, isDefault: false, modules }
}

describe('tenantModulesUrl', () => {
  it('tenantModulesUrlTest', () => {
    expect(tenantModulesUrl(7)).toBe('/api/tenants/7/modules')
  })
})

describe('tenantModulesKey', () => {
  it('tenantModulesKeyTest', () => {
    expect(tenantModulesKey(7)).toEqual(['tenant-modules', 7])
  })

  it('tenantModulesKeyIsPerTenantTest', () => {
    // Two tenants must not share one cache entry: switching tenant would show the modules of
    // the one left behind.
    expect(tenantModulesKey(7)).not.toEqual(tenantModulesKey(8))
  })
})

describe('MODULE_PATH', () => {
  it('modulePathTest', () => {
    expect(MODULE_PATH).toBe('/module')
    expect(MODULE_RIGHTS.read).toBe('TENANT_READ')
    expect(MODULE_RIGHTS.write).toBe('TENANT_WRITE')
  })
})

describe('MODULE_NAMES', () => {
  /**
   * The widened union itself is checked by the compiler: a module without a name here is a type
   * error in the record. What this holds is the word — «Buchhaltung» and not «Accounting».
   */
  it('moduleNamesCoverAccountingTest', () => {
    expect(MODULE_NAMES.ACCOUNTING).toBe('Buchhaltung')
  })

  it('moduleNamesCoverProjectsTest', () => {
    expect(MODULE_NAMES.PROJECT).toBe('Projekte')
  })

  it('moduleNamesCoverTicketsTest', () => {
    expect(MODULE_NAMES.TICKET).toBe('Tickets')
  })

  /** Two modules, two switches, two names: the contract is not the run (backend ADR-0136). */
  it('moduleNamesCoverContractsAndSubscriptionTest', () => {
    expect(MODULE_NAMES.CONTRACT).toBe('Verträge')
    expect(MODULE_NAMES.SUBSCRIPTION).toBe('Abo-Lauf')
  })

  /** The word of the screen, not the code: «Zeiterfassung» and not «Timetracking». */
  it('moduleNamesCoverTimeTrackingTest', () => {
    expect(MODULE_NAMES.TIMETRACKING).toBe('Zeiterfassung')
  })

  /** The word of the menu and of the switch: «Statistik», singular, as the screen is called. */
  it('moduleNamesCoverTheStatisticsTest', () => {
    expect(MODULE_NAMES.STATISTICS).toBe('Statistik')
  })
})

describe('runsModule', () => {
  it('runsModuleTest', () => {
    const tenants = [tenant(1, ['INVENTORY']), tenant(2, [])]

    expect(runsModule(tenants, 1, 'INVENTORY')).toBe(true)
    expect(runsModule(tenants, 2, 'INVENTORY')).toBe(false)
  })

  /** A superuser who has not chosen a tenant runs nothing — there is no tenant to ask. */
  it('runsModuleWithoutTenantTest', () => {
    const tenants = [tenant(1, ['INVENTORY'])]

    expect(runsModule(tenants, null, 'INVENTORY')).toBe(false)
    expect(runsModule(tenants, undefined, 'INVENTORY')).toBe(false)
  })

  it('runsModuleWithEmptyListTest', () => {
    expect(runsModule([], 1, 'INVENTORY')).toBe(false)
    expect(runsModule(undefined, 1, 'INVENTORY')).toBe(false)
  })

  it('runsModuleWithAnUnknownModuleTest', () => {
    expect(runsModule([tenant(1, ['INVENTORY'])], 1, 'PAYROLL')).toBe(false)
  })

  /** The chosen tenant is not in the list: that is no tenant to ask either. */
  it('runsModuleWithAnUnknownTenantTest', () => {
    expect(runsModule([tenant(1, ['INVENTORY'])], 9, 'INVENTORY')).toBe(false)
  })
})
