import { describe, expect, it } from 'vitest'
import { GRID_COLUMNS, MAX_HEIGHT, MAX_WIDGETS } from '../../dashboard/grid'
import { WIDGETS } from './catalogue'

describe('WIDGETS', () => {
  /** The server refuses any other key, and keeps these for good (backend ADR-0201). */
  it('widgetKeysAreStorableAndUniqueTest', () => {
    const keys = WIDGETS.map((widget) => widget.key)

    for (const key of keys) expect(key).toMatch(/^[A-Za-z][A-Za-z0-9]{0,39}$/)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.length).toBeLessThanOrEqual(MAX_WIDGETS)
  })

  /** Stored arrangements name these keys; a renamed widget would be gone from all of them. */
  it('widgetKeysStayTest', () => {
    expect(WIDGETS.map((widget) => widget.key)).toEqual(
      expect.arrayContaining([
        'offers',
        'orders',
        'deliveryNotes',
        'invoices',
        'customers',
        'suppliers',
        'products',
        'priceGroups',
        'inventory',
        'dueReminders',
        'recentPartners',
        'recentOrders',
        'invoicedRevenue',
        'revenueByCustomer',
      ]),
    )
  })

  /** What a tenant turns over is for whoever may read the invoices, whichever module runs. */
  it('statisticsOfTheInvoicesNeedTheirRightTest', () => {
    const statistics = WIDGETS.filter(({ kind }) => kind === 'statistic')

    expect(statistics.map(({ key }) => key)).toEqual(['invoicedRevenue', 'revenueByCustomer'])
    for (const { permission, module } of statistics) {
      expect(permission).toBe('INVOICE_READ')
      expect(module).toBeUndefined()
    }
  })

  it('widgetSizesLieWithinTheirLimitsAndTheGridTest', () => {
    for (const { size, limits } of WIDGETS) {
      for (const side of ['width', 'height'] as const) {
        expect(limits.min[side]).toBeGreaterThanOrEqual(1)
        expect(size[side]).toBeGreaterThanOrEqual(limits.min[side])
        expect(size[side]).toBeLessThanOrEqual(limits.max[side])
      }
      expect(limits.max.width).toBeLessThanOrEqual(GRID_COLUMNS)
      expect(limits.max.height).toBeLessThanOrEqual(MAX_HEIGHT)
    }
  })
})
