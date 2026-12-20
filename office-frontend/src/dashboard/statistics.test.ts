import { describe, expect, it } from 'vitest'
import {
  MAX_RANKED,
  currenciesThatFit,
  rankedCustomersThatFit,
  statisticForm,
} from './statistics'

describe('statisticForm', () => {
  it('statisticFormTest', () => {
    expect(statisticForm({ width: 6, height: 4 })).toBe('below')
    expect(statisticForm({ width: 8, height: 3 })).toBe('beside')
    expect(statisticForm({ width: 4, height: 2 })).toBe('figure')
  })

  it('statisticFormAtItsLimitsTest', () => {
    expect(statisticForm({ width: 5, height: 3 })).toBe('figure')
    expect(statisticForm({ width: 6, height: 2 })).toBe('beside')
    expect(statisticForm({ width: 4, height: 4 })).toBe('below')
    expect(statisticForm({ width: 12, height: 8 })).toBe('below')
  })
})

describe('rankedCustomersThatFit', () => {
  it('rankedCustomersThatFitTest', () => {
    expect(rankedCustomersThatFit(4)).toBe(5)
  })

  it('rankedCustomersThatFitAtTheEdgesTest', () => {
    expect(rankedCustomersThatFit(1)).toBe(1)
    expect(rankedCustomersThatFit(3)).toBe(3)
    expect(rankedCustomersThatFit(5)).toBe(7)
    expect(rankedCustomersThatFit(6)).toBe(MAX_RANKED)
    expect(rankedCustomersThatFit(12)).toBe(MAX_RANKED)
  })
})

describe('currenciesThatFit', () => {
  /** Two currencies with their bars is what the widget starts with. */
  it('currenciesThatFitTest', () => {
    expect(currenciesThatFit({ width: 6, height: 4 }, 2)).toEqual({ bars: 2, lines: 0, left: 0 })
    expect(currenciesThatFit({ width: 6, height: 6 }, 3)).toEqual({ bars: 3, lines: 0, left: 0 })
  })

  it('currenciesThatFitAsFiguresBelowTheBarsTest', () => {
    expect(currenciesThatFit({ width: 6, height: 4 }, 3)).toEqual({ bars: 1, lines: 2, left: 0 })
    expect(currenciesThatFit({ width: 6, height: 6 }, 5)).toEqual({ bars: 2, lines: 3, left: 0 })
  })

  /** In a narrow widget the bars stand under their lines and take more height. */
  it('currenciesThatFitInANarrowWidgetTest', () => {
    expect(currenciesThatFit({ width: 4, height: 4 }, 2)).toEqual({ bars: 1, lines: 1, left: 0 })
    expect(currenciesThatFit({ width: 4, height: 4 }, 3)).toEqual({ bars: 1, lines: 1, left: 1 })
  })

  it('currenciesThatFitWithoutBarsTest', () => {
    expect(currenciesThatFit({ width: 4, height: 2 }, 2)).toEqual({ bars: 0, lines: 2, left: 0 })
    expect(currenciesThatFit({ width: 12, height: 2 }, 2)).toEqual({ bars: 0, lines: 2, left: 0 })
  })

  /** Three rows hold the bars of one beside the figures of another, and no third one. */
  it('currenciesThatFitInALowWidgetTest', () => {
    expect(currenciesThatFit({ width: 6, height: 3 }, 2)).toEqual({ bars: 1, lines: 1, left: 0 })
    expect(currenciesThatFit({ width: 12, height: 3 }, 3)).toEqual({ bars: 0, lines: 3, left: 0 })
    expect(currenciesThatFit({ width: 4, height: 3 }, 2)).toEqual({ bars: 0, lines: 2, left: 0 })
  })

  it('currenciesThatFitWithSomeLeftTest', () => {
    expect(currenciesThatFit({ width: 4, height: 2 }, 3)).toEqual({ bars: 0, lines: 1, left: 2 })
    expect(currenciesThatFit({ width: 4, height: 3 }, 5)).toEqual({ bars: 0, lines: 3, left: 2 })
    expect(currenciesThatFit({ width: 6, height: 4 }, 5)).toEqual({ bars: 1, lines: 2, left: 2 })
  })

  /** However small the widget and however many there are, none goes missing and one is drawn. */
  it('currenciesThatFitLoseNoneTest', () => {
    for (const width of [1, 4, 6, 12]) {
      for (const height of [1, 2, 3, 4, 6, 12]) {
        for (const currencies of [1, 2, 3, 7]) {
          const { bars, lines, left } = currenciesThatFit({ width, height }, currencies)
          expect(bars + lines + left).toBe(currencies)
          expect(bars + lines).toBeGreaterThanOrEqual(1)
          expect(Math.min(bars, lines, left)).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('currenciesThatFitOfNoneTest', () => {
    expect(currenciesThatFit({ width: 6, height: 4 }, 0)).toEqual({ bars: 0, lines: 0, left: 0 })
    expect(currenciesThatFit({ width: 4, height: 2 }, 0)).toEqual({ bars: 0, lines: 0, left: 0 })
  })
})
