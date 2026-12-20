// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { OfferOutcomes, OfferStatistics, OpenOffers } from '../../lib/types'
import { Offers } from './Offers'
import { widgetStage } from './widgetTesting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = widgetStage()

const open = (currencyCode: string, more: Partial<OpenOffers> = {}): OpenOffers => ({
  currencyCode,
  net: 84210.5,
  count: 7,
  expiredNet: 12000,
  expiredCount: 2,
  ...more,
})

/** The twelve months of a year, decided in March and in the running December. */
const OUTCOMES: OfferOutcomes = {
  from: '2026-01-01',
  accepted: 12,
  declined: 6,
  decided: 18,
  successRatePercent: 66.7,
  months: Array.from({ length: 12 }, (_, index) => ({
    month: `2026-${String(index + 1).padStart(2, '0')}`,
    accepted: index === 2 ? 9 : index === 11 ? 3 : 0,
    declined: index === 2 ? 6 : 0,
  })),
}

const UNDECIDED: OfferOutcomes = {
  ...OUTCOMES,
  accepted: 0,
  declined: 0,
  decided: 0,
  successRatePercent: undefined,
  months: OUTCOMES.months.map(({ month }) => ({ month, accepted: 0, declined: 0 })),
}

function answer(offers: OpenOffers[], outcomes = OUTCOMES) {
  stage.answerWith({ asOf: '2026-12-20', open: offers, outcomes } satisfies OfferStatistics)
}

const widget = (width = 6, height = 4) => <Offers tenantId={1} size={{ width, height }} />

describe('Offers', () => {
  it('offersSmallTest', async () => {
    answer([open('CHF')])
    await stage.render(widget(4, 2))

    expect(stage.asked()).toEqual(['/api/tenants/1/offers/statistics'])
    expect(stage.visible()).toContain("CHF84'210.50")
    expect(stage.visible()).toContain('7 offene Offerten')
    expect(stage.visible()).toContain("2 abgelaufen: 12'000.00")
    expect(stage.visible()).not.toContain('Erfolgsquote')
    expect(stage.find('table')).toBeNull()
  })

  it('offersLargeTest', async () => {
    answer([open('CHF')])
    await stage.render(widget())

    expect(stage.visible()).toContain("CHF84'210.50")
    expect(stage.visible()).toContain('Erfolgsquote 66.7 %')
    expect(stage.visible()).toContain('12 von 18 entschiedenen')
    const rows = stage.rows()
    expect(rows).toHaveLength(12)
    expect(rows[2]).toEqual(['März 2026', '9', '6', ''])
    expect(rows[6]).toEqual(['Juli 2026', '0', '0', ''])
    expect(rows[11]).toEqual(['Dezember 2026', '3', '0', 'Laufender Monat'])
  })

  /** A rate from two offers is told as one from two. */
  it('offersWithFewDecisionsTest', async () => {
    answer([open('CHF')], {
      ...OUTCOMES,
      accepted: 1,
      declined: 1,
      decided: 2,
      successRatePercent: 50,
    })
    await stage.render(widget())

    expect(stage.visible()).toContain('Erfolgsquote 50 %')
    expect(stage.visible()).toContain('1 von 2 entschiedenen')
  })

  it('offersWithOnlyDeclinedTest', async () => {
    answer([open('CHF')], { ...UNDECIDED, declined: 3, decided: 3, successRatePercent: 0 })
    await stage.render(widget())

    expect(stage.visible()).toContain('Erfolgsquote 0 %')
    expect(stage.visible()).toContain('0 von 3 entschiedenen')
  })

  /** Without a decision there is nothing to take a rate of, and 0 % would be a bad one. */
  it('offersWithoutADecisionTest', async () => {
    answer([open('CHF')], UNDECIDED)
    await stage.render(widget())

    expect(stage.visible()).toContain('Keine Erfolgsquote: noch nichts entschieden')
    expect(stage.visible()).not.toContain('%')
  })

  it('offersWithNoneOpenTest', async () => {
    answer([open('CHF', { net: 0, count: 0, expiredNet: 0, expiredCount: 0 })])
    await stage.render(widget(4, 2))

    expect(stage.visible()).toContain('CHF0.00')
    expect(stage.visible()).toContain('Keine Offerte ist offen')
    expect(stage.visible()).not.toContain('abgelaufen')
  })

  it('offersInTwoCurrenciesTest', async () => {
    answer([open('EUR', { net: 10, count: 1, expiredCount: 0 }), open('CHF', { net: 20 })])
    await stage.render(widget())
    expect(stage.visible()).toContain('EUR10.00')
    expect(stage.visible()).toContain('1 offene Offerte')
    expect(stage.visible()).toContain('keine abgelaufen')
    expect(stage.visible()).not.toContain('30.00')

    const francs = [...stage.page().querySelectorAll('label')].find(
      ({ textContent }) => textContent === 'CHF',
    )
    act(() => francs?.querySelector('input')?.click())
    expect(stage.visible()).toContain('CHF20.00')
    // The decisions are counted and not added up in money: they belong to every currency.
    expect(stage.visible()).toContain('12 von 18 entschiedenen')
  })

  it('offersBeforeTheFirstOneTest', async () => {
    answer([], UNDECIDED)
    await stage.render(widget())

    expect(stage.visible()).toContain('Noch keine Offerte ausgestellt.')
    expect(stage.find('table')).toBeNull()
  })

  it('offersLeadToTheListTest', async () => {
    answer([open('CHF')])
    await stage.render(widget())

    expect(stage.find('a')?.getAttribute('href')).toBe('/offerten')
  })

  it('offersSayWhatTheRateCountsTest', async () => {
    answer([open('CHF')])
    await stage.render(widget())

    expect(stage.text()).toContain('Die Erfolgsquote zählt Offerten und keine Beträge')
  })

  it('offersWhileTheyLoadTest', async () => {
    await stage.render(widget())

    expect(stage.text()).toContain('«Offene Offerten» wird geladen')
  })

  it('offersThatFailTest', async () => {
    stage.fail()
    await stage.render(widget())
    expect(stage.find('[role="alert"]')?.textContent).toBe('Die Zahlen liessen sich nicht laden.')

    answer([open('CHF')])
    await stage.click('Erneut versuchen')
    expect(stage.visible()).toContain("CHF84'210.50")
  })
})
