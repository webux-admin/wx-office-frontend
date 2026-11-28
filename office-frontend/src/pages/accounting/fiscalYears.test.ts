import { describe, expect, it } from 'vitest'
import type { FiscalYear } from '../../lib/types'
import { fiscalYearChoices } from './fiscalYears'

function year(id: number, label: string): FiscalYear {
  return {
    id,
    label,
    numberYear: 2026,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    status: 'OPEN',
    deletable: false,
    editable: false,
    spansAFullCalendarYear: false,
  } as FiscalYear
}

describe('fiscalYearChoices', () => {
  /** Each year by its label, under its id, in the order given. */
  it('fiscalYearChoicesTest', () => {
    expect(fiscalYearChoices([year(7, '2026'), year(6, '2025/26'), year(5, 'Gründungsjahr')])).toEqual([
      { value: '7', label: '2026' },
      { value: '6', label: '2025/26' },
      { value: '5', label: 'Gründungsjahr' },
    ])
  })

  it('fiscalYearChoicesWithoutYearsTest', () => {
    expect(fiscalYearChoices([])).toEqual([])
  })
})
