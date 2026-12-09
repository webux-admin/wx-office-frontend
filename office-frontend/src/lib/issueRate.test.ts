import { describe, expect, it } from 'vitest'
import {
  asksForRate,
  draftRateText,
  formatRate,
  groupCountText,
  issueRateBodyOf,
  issueRateUrl,
  mergeRateGroups,
  rateError,
  rateKeyOf,
  rateKindText,
  ratesOf,
} from './issueRate'
import type { InvoiceFinaliseRateGroup, IssueRateChoice, IssueRateOutlook } from './types'

const DAILY: IssueRateChoice = {
  exchangeRateKind: 'DAILY_RATE',
  rateDate: '2026-11-30',
  suggestedRate: 0.9387,
  suggestionOrigin: 'wie RE-2026-0412',
}

/** The daily rate of the ESTV of 30.11.2026, without its currency. */
const NOVEMBER_30 = { exchangeRateKind: 'DAILY_RATE', rateDate: '2026-11-30' } as const

/** An invoice of 30.11.2026 in EUR whose draft carries the rate of the Lieferschein. */
function outlook(overrides: Partial<IssueRateOutlook> = {}): IssueRateOutlook {
  return {
    required: true,
    fits: false,
    currency: 'EUR',
    method: 'DAILY_RATE',
    draftRate: 0.9412,
    draftRateDate: '2026-11-07',
    choices: [DAILY],
    ...overrides,
  }
}

/** Three euro drafts of 30.11.2026, two of them with a rate of another day. */
function group(overrides: Partial<InvoiceFinaliseRateGroup> = {}): InvoiceFinaliseRateGroup {
  return {
    currency: 'EUR',
    exchangeRateKind: 'DAILY_RATE',
    rateDate: '2026-11-30',
    count: 3,
    needingRate: 2,
    draftRate: 0.9412,
    exchangeRate: null,
    suggestedRate: 0.9387,
    suggestionOrigin: 'wie RE-2026-0412',
    ...overrides,
  }
}

describe('issueRate', () => {
  it('issueRateUrlTest', () => {
    expect(issueRateUrl('/api/tenants/1/invoices/42')).toBe('/api/tenants/1/invoices/42/issue-rate')
  })

  it('rateKindTextTest', () => {
    expect(rateKindText('DAILY_RATE', '2026-11-30')).toBe(
      'Tageskurs der ESTV (Devisen Verkauf) vom 30.11.2026',
    )
  })

  /** The monthly average is named by its month, not by its first day. */
  it('rateKindTextForTheMonthlyAverageTest', () => {
    expect(rateKindText('MONTHLY_AVERAGE', '2026-11-01')).toBe(
      'Monatsmittelkurs der ESTV für November 2026',
    )
    expect(rateKindText('MONTHLY_AVERAGE', '2027-01-01')).toBe(
      'Monatsmittelkurs der ESTV für Januar 2027',
    )
  })

  it('formatRateTest', () => {
    expect(formatRate(0.9387)).toBe('0.9387')
    expect(formatRate(0.94)).toBe('0.94')
  })

  /** Six decimals and no more, no binary noise, no thousands mark, and a dash for none. */
  it('formatRateEdgeCasesTest', () => {
    expect(formatRate(0.1 + 0.2)).toBe('0.3')
    expect(formatRate(0.000001)).toBe('0.000001')
    expect(formatRate(1234.5)).toBe('1234.5')
    expect(formatRate(null)).toBe('–')
    expect(formatRate(undefined)).toBe('–')
    expect(formatRate(Number.NaN)).toBe('–')
  })

  it('rateErrorTest', () => {
    expect(rateError('0.9387')).toBeNull()
    expect(rateError('0,9387')).toBeNull()
  })

  /** Trailing zeros are no decimals: 0.938700 has four, 0.1234567 has seven. */
  it('rateErrorEdgeCasesTest', () => {
    expect(rateError(' 0.938700 ')).toBeNull()
    expect(rateError('0.123456')).toBeNull()
    expect(rateError('1')).toBeNull()
    expect(rateError('0.1234567')).toBe('Ein Kurs hat höchstens sechs Nachkommastellen.')
    expect(rateError('0.12345670')).toBe('Ein Kurs hat höchstens sechs Nachkommastellen.')
  })

  it('rateErrorWithoutAValidRateTest', () => {
    expect(rateError('')).toBe('Der Kurs fehlt.')
    expect(rateError('   ')).toBe('Der Kurs fehlt.')
    expect(rateError('Kurs')).toBe('Der Kurs ist keine Zahl.')
    expect(rateError('0')).toBe('Der Kurs muss grösser als null sein.')
    expect(rateError('-0.94')).toBe('Der Kurs muss grösser als null sein.')
  })

  it('issueRateBodyOfTest', () => {
    expect(issueRateBodyOf(DAILY, 0.9387)).toEqual({
      exchangeRate: 0.9387,
      exchangeRateKind: 'DAILY_RATE',
      rateDate: '2026-11-30',
    })
  })

  /** The day travels with the rate even where nothing was suggested for it. */
  it('issueRateBodyOfWithoutSuggestionTest', () => {
    const monthly: IssueRateChoice = { exchangeRateKind: 'MONTHLY_AVERAGE', rateDate: '2026-12-01' }

    expect(issueRateBodyOf(monthly, 0.95)).toEqual({
      exchangeRate: 0.95,
      exchangeRateKind: 'MONTHLY_AVERAGE',
      rateDate: '2026-12-01',
    })
  })

  it('draftRateTextTest', () => {
    expect(draftRateText(outlook())).toBe('Im Entwurf steht 0.9412 vom 07.11.2026.')
  })

  it('draftRateTextWithoutRateDateTest', () => {
    expect(draftRateText(outlook({ draftRateDate: null }))).toBe(
      'Im Entwurf steht 0.9412 ohne Kursdatum.',
    )
  })

  it('asksForRateTest', () => {
    expect(asksForRate(outlook())).toBe(true)
  })

  /** A fitting rate, an invoice that needs none and nothing to choose from ask nothing. */
  it('asksForRateWithNothingToAskTest', () => {
    expect(asksForRate(outlook({ fits: true }))).toBe(false)
    expect(asksForRate(outlook({ required: false, fits: true, choices: [] }))).toBe(false)
    expect(asksForRate(outlook({ choices: [] }))).toBe(false)
  })

  it('rateKeyOfTest', () => {
    expect(rateKeyOf(group())).toBe('EUR|DAILY_RATE|2026-11-30')
    expect(rateKeyOf(group({ exchangeRateKind: 'MONTHLY_AVERAGE', rateDate: '2026-11-01' }))).toBe(
      'EUR|MONTHLY_AVERAGE|2026-11-01',
    )
  })

  it('ratesOfTest', () => {
    const euros = { ...NOVEMBER_30, currency: 'EUR' } as const
    const dollars = { ...NOVEMBER_30, currency: 'USD' } as const

    expect(ratesOf([{ ...euros, input: '0,9387' }, { ...dollars, input: '0.8812' }])).toEqual([
      { ...euros, exchangeRate: 0.9387 },
      { ...dollars, exchangeRate: 0.8812 },
    ])
  })

  /** An empty field and a wrong one give no rate: the drafts that need it stay out. */
  it('ratesOfWithoutValidRatesTest', () => {
    const euros = { ...NOVEMBER_30, currency: 'EUR' } as const

    expect(ratesOf([])).toEqual([])
    expect(ratesOf([{ ...euros, input: '' }])).toEqual([])
    expect(ratesOf([{ ...euros, input: '0' }])).toEqual([])
    expect(ratesOf([{ ...euros, input: '0.1234567' }])).toEqual([])
  })

  /** Two portions of the same group add up their drafts and keep the rate they share. */
  it('mergeRateGroupsTest', () => {
    const merged = mergeRateGroups([
      group({ count: 2, needingRate: 1 }),
      group({ currency: 'USD', draftRate: 0.8812, suggestedRate: 0.8812 }),
      group({ count: 1, needingRate: 1, exchangeRate: 0.9387 }),
    ])

    expect(merged).toEqual([
      group({ count: 3, needingRate: 2, exchangeRate: 0.9387 }),
      group({ currency: 'USD', draftRate: 0.8812, suggestedRate: 0.8812 }),
    ])
  })

  it('mergeRateGroupsWithoutGroupsTest', () => {
    expect(mergeRateGroups([])).toEqual([])
    expect(mergeRateGroups([group()])).toEqual([group()])
  })

  /**
   * Without an issued invoice of that day, the backend suggests the first fitting draft: where the
   * first portion holds only drafts of another day, the suggestion of a later one wins.
   */
  it('mergeRateGroupsTakesTheSuggestionOfTheFirstFittingDraftTest', () => {
    const merged = mergeRateGroups([
      group({
        count: 2,
        needingRate: 2,
        suggestedRate: 0.9412,
        suggestionOrigin: 'aus dem Entwurf, vom 07.11.2026',
      }),
      group({
        count: 1,
        needingRate: 0,
        suggestedRate: 0.9387,
        suggestionOrigin: 'aus dem Entwurf, vom 30.11.2026',
      }),
      group({
        count: 1,
        needingRate: 0,
        suggestedRate: 0.9399,
        suggestionOrigin: 'aus dem Entwurf, vom 30.11.2026',
      }),
    ])

    expect(merged).toHaveLength(1)
    expect(merged[0].suggestedRate).toBe(0.9387)
    expect(merged[0].suggestionOrigin).toBe('aus dem Entwurf, vom 30.11.2026')
  })

  /** A rate the drafts share is gone where a portion carries another one, or none. */
  it('mergeRateGroupsWithDifferentDraftRatesTest', () => {
    expect(mergeRateGroups([group(), group({ draftRate: 0.9399 })])[0].draftRate).toBeNull()
    expect(mergeRateGroups([group(), group({ draftRate: null })])[0].draftRate).toBeNull()
    expect(mergeRateGroups([group({ draftRate: null }), group()])[0].draftRate).toBeNull()
  })

  it('groupCountTextTest', () => {
    expect(groupCountText(group())).toBe('3 Entwürfe, 2 mit einem Kurs eines anderen Tages')
  })

  it('groupCountTextEdgeCasesTest', () => {
    expect(groupCountText({ count: 1, needingRate: 0 })).toBe('1 Entwurf')
    expect(groupCountText({ count: 1, needingRate: 1 })).toBe(
      '1 Entwurf, 1 mit einem Kurs eines anderen Tages',
    )
    expect(groupCountText({ count: 4, needingRate: 0 })).toBe('4 Entwürfe')
  })
})
