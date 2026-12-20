// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { OpenItemAging, OpenItemBucket, OpenItemsInCurrency } from '../../lib/types'
import { OpenItems } from './OpenItems'
import { widgetStage } from './widgetTesting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = widgetStage()

const BUCKETS: OpenItemBucket[] = [
  { bucket: 'NOT_DUE', amount: 48250.4, count: 3 },
  { bucket: 'DAYS_1_TO_30', amount: 24125.2, count: 4 },
  { bucket: 'DAYS_31_TO_60', amount: 7420.55, count: 5 },
  { bucket: 'DAYS_61_TO_90', amount: 0, count: 0 },
  { bucket: 'OVER_90_DAYS', amount: 3980.1, count: 1 },
]

/** In one currency, with two overpaid invoices that the total is less for. */
const inCurrency = (
  currencyCode: string,
  more: Partial<OpenItemsInCurrency> = {},
): OpenItemsInCurrency => ({
  currencyCode,
  openTotal: 83656.25,
  count: 15,
  overdueTotal: 35525.85,
  overdueCount: 10,
  buckets: BUCKETS,
  overpaidTotal: -120,
  overpaidCount: 2,
  ...more,
})

function answer(...currencies: OpenItemsInCurrency[]) {
  stage.answerWith({ asOf: '2026-12-20', currencies } satisfies OpenItemAging)
}

const widget = (width = 6, height = 4) => <OpenItems tenantId={1} size={{ width, height }} />

const amount = (text: string) => Number(text.replaceAll("'", ''))

describe('OpenItems', () => {
  it('openItemsSmallTest', async () => {
    answer(inCurrency('CHF'))
    await stage.render(widget(4, 2))

    expect(stage.asked()).toEqual(['/api/tenants/1/open-items/aging'])
    expect(stage.visible()).toContain("CHF83'656.25")
    expect(stage.visible()).toContain('15 offene Rechnungen')
    expect(stage.visible()).toContain("10 überfällig: 35'525.85")
    expect(stage.visible()).toContain('2 überzahlt: -120.00')
    expect(stage.find('table')).toBeNull()
  })

  it('openItemsLargeTest', async () => {
    answer(inCurrency('CHF'))
    await stage.render(widget())

    expect(stage.visible()).toContain("CHF83'656.25")
    expect(stage.rows()).toEqual([
      ['Nicht fällig', '3', "48'250.40"],
      ['1–30 Tage', '4', "24'125.20"],
      ['31–60 Tage', '5', "7'420.55"],
      ['61–90 Tage', '0', '0.00'],
      ['Über 90 Tage', '1', "3'980.10"],
    ])
    expect(stage.rows('tfoot')).toEqual([['Überzahlt', 'im Total abgezogen', '2', '-120.00']])
  })

  /** Who adds up what stands there gets the figure above it, with the overpaid and only with it. */
  it('openItemsMakeTheTotalTogetherTest', async () => {
    answer(inCurrency('CHF'))
    await stage.render(widget())

    const bars = stage.rows().reduce((sum, row) => sum + amount(row[2]), 0)
    const [[, , , overpaid]] = stage.rows('tfoot')
    expect(bars).toBeCloseTo(83776.25, 2)
    expect(bars + amount(overpaid)).toBeCloseTo(83656.25, 2)
    expect(stage.text()).toContain(
      'Zu viel Bezahltes steht in keinem Balken und ist im Total abgezogen.',
    )
  })

  it('openItemsBarsAreMeasuredAgainstTheLongestTest', async () => {
    answer(inCurrency('CHF'))
    await stage.render(widget())

    const widths = [...stage.page().querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll<HTMLElement>('[style]')].map(({ style }) =>
        Math.round(parseFloat(style.width)),
      ),
    )
    // Each stands there twice, for a wide and for a narrow widget; what is zero has none.
    expect(widths).toEqual([[100, 100], [50, 50], [15, 15], [], [8, 8]])
  })

  it('openItemsWithoutAnOverpaidInvoiceTest', async () => {
    answer(inCurrency('CHF', { openTotal: 83776.25, overpaidTotal: 0, overpaidCount: 0 }))
    await stage.render(widget())

    expect(stage.rows('tfoot')).toEqual([])
    await stage.render(widget(4, 2))
    expect(stage.visible()).not.toContain('überzahlt')
  })

  it('openItemsWithNothingOverdueTest', async () => {
    const buckets = BUCKETS.map((bucket, index) =>
      index === 0 ? bucket : { ...bucket, amount: 0, count: 0 },
    )
    answer(inCurrency('CHF', { count: 1, overdueTotal: 0, overdueCount: 0, buckets }))
    await stage.render(widget(4, 2))

    expect(stage.visible()).toContain('1 offene Rechnung')
    expect(stage.visible()).toContain('nichts überfällig')
  })

  /** One under the other, each with its own sum, and nothing that adds them up. */
  it('openItemsInTwoCurrenciesTest', async () => {
    answer(inCurrency('CHF'), inCurrency('EUR', { openTotal: 10425, overpaidCount: 0 }))
    await stage.render(widget())

    expect(stage.visible()).toContain("CHF 83'656.2535'525.85 überfällig")
    expect(stage.visible()).toContain("EUR 10'425.0035'525.85 überfällig")
    expect(stage.visible()).not.toContain("94'081.25")
    expect(stage.rows('tbody', 0)).toHaveLength(5)
    expect(stage.rows('tbody', 1)).toHaveLength(5)
    expect(stage.rows('tfoot', 1)).toEqual([])
    expect(stage.find('fieldset')).toBeNull()
  })

  it('openItemsInTwoCurrenciesSmallTest', async () => {
    answer(inCurrency('CHF'), inCurrency('EUR', { openTotal: 10425 }))
    await stage.render(widget(4, 2))

    expect(stage.visible()).toContain("CHF 83'656.25")
    expect(stage.visible()).toContain("EUR 10'425.00")
    expect(stage.find('table')).toBeNull()
  })

  it('openItemsInMoreCurrenciesThanFitTest', async () => {
    answer(...['CHF', 'EUR', 'GBP', 'USD'].map((code) => inCurrency(code)))
    await stage.render(widget(4, 2))

    expect(stage.visible()).toContain('CHF')
    expect(stage.visible()).toContain('Weitere: EUR, GBP, USD')
  })

  it('openItemsWithNothingOpenTest', async () => {
    answer()
    await stage.render(widget())

    expect(stage.visible()).toContain('Keine Rechnung ist offen.')
    expect(stage.find('table')).toBeNull()
  })

  it('openItemsLeadToTheListTest', async () => {
    answer(inCurrency('CHF'))
    await stage.render(widget())

    const link = stage.find('a')
    expect(link?.textContent).toBe('Offene Posten')
    expect(link?.getAttribute('href')).toBe('/offene-posten')
  })

  /** The rows lie above the link of the card, so they must not keep the pointer from it. */
  it('openItemsBarsLetAClickThroughTest', async () => {
    answer(inCurrency('CHF'), inCurrency('EUR'))
    await stage.render(widget())

    const tables = [...stage.page().querySelectorAll('table')]
    expect(tables).toHaveLength(2)
    for (const table of tables) {
      expect(table.closest('.pointer-events-none')).not.toBeNull()
    }
  })

  it('openItemsWhileTheyLoadTest', async () => {
    await stage.render(widget())

    expect(stage.text()).toContain('«Offene Posten» wird geladen')
    expect(stage.find('section')?.getAttribute('aria-busy')).toBe('true')
  })

  it('openItemsThatFailTest', async () => {
    stage.fail()
    await stage.render(widget())
    expect(stage.find('[role="alert"]')?.textContent).toBe('Die Zahlen liessen sich nicht laden.')

    answer(inCurrency('CHF'))
    await stage.click('Erneut versuchen')
    expect(stage.visible()).toContain("CHF83'656.25")
  })
})
