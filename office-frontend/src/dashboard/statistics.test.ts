import { describe, expect, it } from 'vitest'
import { MAX_RANKED, rankedCustomersThatFit, statisticForm } from './statistics'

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
