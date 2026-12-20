// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FieldErrors } from '../../lib/fieldErrors'
import { DEFAULT_CHOICE, PERIOD_OPTIONS, type StatisticsChoice } from '../../lib/statistics'
import type { StatisticsGrouping, StatisticsRange } from '../../lib/types'
import { PeriodChooser } from './PeriodChooser'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** What the server named for the default choice on 20 December 2026. */
const RANGE: StatisticsRange = {
  period: 'THIS_FISCAL_YEAR',
  from: '2026-01-01',
  to: '2026-12-20',
  compare: 'PREVIOUS_YEAR',
  compareFrom: '2025-01-01',
  compareTo: '2025-12-20',
  today: '2026-12-20',
}

let container: HTMLDivElement
let root: Root
let onChange: ReturnType<typeof vi.fn<(next: StatisticsChoice) => void>>
let onGrouping: ReturnType<typeof vi.fn<(next: StatisticsGrouping | undefined) => void>>

beforeEach(() => {
  onChange = vi.fn()
  onGrouping = vi.fn()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(
  choice: StatisticsChoice = DEFAULT_CHOICE,
  more: {
    errors?: FieldErrors
    range?: StatisticsRange | null
    grouping?: StatisticsGrouping
    answered?: StatisticsGrouping
    withoutGrouping?: boolean
  } = {},
) {
  act(() =>
    root.render(
      <PeriodChooser
        choice={choice}
        onChange={onChange}
        errors={more.errors ?? {}}
        range={more.range === null ? undefined : (more.range ?? RANGE)}
        grouping={
          more.withoutGrouping === true
            ? undefined
            : { value: more.grouping, answered: more.answered, onChange: onGrouping }
        }
      />,
    ),
  )
}

function fieldOf(label: string): HTMLInputElement | HTMLSelectElement {
  const caption = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent?.trim() === label,
  )
  const field = document.getElementById(caption?.htmlFor ?? '')
  if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLSelectElement)) {
    throw new Error(`no field ${label}`)
  }
  return field
}

const hasField = (label: string) =>
  [...container.querySelectorAll('label')].some((entry) => entry.textContent?.trim() === label)

function errorAt(label: string): string | undefined {
  return document.getElementById(`${fieldOf(label).id}-hint`)?.textContent ?? undefined
}

function set(label: string, value: string) {
  act(() => {
    const field = fieldOf(label)
    const select = field instanceof HTMLSelectElement
    const prototype = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }))
  })
}

const optionsOf = (label: string) =>
  [...fieldOf(label).querySelectorAll('option')].map((option) => option.textContent)

const text = () => container.textContent ?? ''

describe('PeriodChooser', () => {
  it('periodChooserTest', () => {
    render()

    expect(fieldOf('Zeitraum').value).toBe('THIS_FISCAL_YEAR')
    expect(fieldOf('Vergleichen mit').value).toBe('PREVIOUS_YEAR')
    expect(optionsOf('Zeitraum')).toEqual([
      'Dieser Monat',
      'Letzter Monat',
      'Dieses Quartal',
      'Letztes Quartal',
      'Dieses Geschäftsjahr',
      'Letztes Geschäftsjahr',
      'Letzte 12 Monate',
      'Frei',
    ])
    expect(optionsOf('Vergleichen mit')).toEqual(['Kein Vergleich', 'Vorperiode', 'Vorjahr', 'Frei'])
    expect(hasField('Von')).toBe(false)
    expect(hasField('Vergleich von')).toBe(false)
  })

  /** Both periods stand below the fields, with the days the server named — not days worked out here. */
  it('periodChooserWritesBothPeriodsOutTest', () => {
    render()
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Gezählt wird 01.01.2026 – 20.12.2026, verglichen mit 01.01.2025 – 20.12.2025',
    )

    render(
      { ...DEFAULT_CHOICE, compare: 'NONE' },
      { range: { ...RANGE, compare: 'NONE', compareFrom: undefined, compareTo: undefined } },
    )
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Gezählt wird 01.01.2026 – 20.12.2026',
    )
  })

  /** Before the first answer there are no days to name, and the chooser makes none up. */
  it('periodChooserWithoutAnAnswerTest', () => {
    render(DEFAULT_CHOICE, { range: null })

    expect(text()).toContain('Der Zeitraum steht hier, sobald die Zahlen da sind.')
    expect(text()).not.toContain('2026')
  })

  /** Every preset is one choice of the selection and goes out as it is, without a day. */
  it('periodChooserChoosesEveryPresetTest', () => {
    render({ ...DEFAULT_CHOICE, period: 'CUSTOM', from: '2026-03-10', to: '2026-03-24' })

    for (const { value } of PERIOD_OPTIONS.filter((option) => option.value !== 'CUSTOM')) {
      set('Zeitraum', value)
      expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_CHOICE, period: value })
    }
    expect(onChange).toHaveBeenCalledTimes(7)
  })

  /** «Frei» starts from the days on screen, so one field is changed and not two. */
  it('periodChooserOpensFreeWithTheDaysOnScreenTest', () => {
    render()

    set('Zeitraum', 'CUSTOM')

    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_CHOICE,
      period: 'CUSTOM',
      from: '2026-01-01',
      to: '2026-12-20',
    })
  })

  it('periodChooserWithNamedDaysTest', () => {
    const named: StatisticsChoice = {
      ...DEFAULT_CHOICE,
      period: 'CUSTOM',
      from: '2026-03-10',
      to: '2026-03-24',
    }
    render(named)

    expect(fieldOf('Von').value).toBe('2026-03-10')
    expect(fieldOf('Bis').value).toBe('2026-03-24')
    expect((fieldOf('Von') as HTMLInputElement).type).toBe('date')

    set('Bis', '2026-03-31')
    expect(onChange).toHaveBeenLastCalledWith({ ...named, to: '2026-03-31' })
    set('Von', '2026-03-01')
    expect(onChange).toHaveBeenLastCalledWith({ ...named, from: '2026-03-01' })
  })

  /** A day that is missing is said at its field; nothing is asked meanwhile. */
  it('periodChooserWithAMissingDayTest', () => {
    render({ ...DEFAULT_CHOICE, period: 'CUSTOM', from: '', to: '2026-03-24' }, { range: null })

    expect(errorAt('Von')).toBe('Einen Tag wählen.')
    expect(errorAt('Bis')).toBeUndefined()
  })

  it('periodChooserChoosesEveryComparisonTest', () => {
    render()

    set('Vergleichen mit', 'NONE')
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_CHOICE, compare: 'NONE' })
    set('Vergleichen mit', 'PREVIOUS_PERIOD')
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_CHOICE, compare: 'PREVIOUS_PERIOD' })
    set('Vergleichen mit', 'CUSTOM')
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_CHOICE,
      compare: 'CUSTOM',
      compareFrom: '2025-01-01',
      compareTo: '2025-12-20',
    })
  })

  /** A named comparison needs its first day; the last one may stay empty, and the field says what then. */
  it('periodChooserWithANamedComparisonTest', () => {
    const named: StatisticsChoice = {
      ...DEFAULT_CHOICE,
      compare: 'CUSTOM',
      compareFrom: '2025-03-10',
      compareTo: '',
    }
    render(named)

    expect(fieldOf('Vergleich von').value).toBe('2025-03-10')
    expect(errorAt('Vergleich bis')).toBe('Leer: so lang wie der Zeitraum.')
    set('Vergleich bis', '2025-03-24')
    expect(onChange).toHaveBeenLastCalledWith({ ...named, compareTo: '2025-03-24' })

    render({ ...named, compareFrom: '' })
    expect(errorAt('Vergleich von')).toBe('Einen Tag wählen.')
  })

  /** What the backend refuses stands at the field of its parameter, in its words. */
  it('periodChooserShowsRefusalsAtTheirFieldsTest', () => {
    render(
      {
        period: 'CUSTOM',
        from: '2026-03-10',
        to: '2026-03-09',
        compare: 'CUSTOM',
        compareFrom: '2025-03-10',
        compareTo: '2025-03-09',
      },
      {
        range: null,
        errors: {
          to: 'Bis liegt vor Von.',
          compareTo: 'Bis liegt vor Von.',
          groupBy: 'Das sind mehr als 120 Abschnitte.',
        },
      },
    )

    expect(errorAt('Bis')).toBe('Bis liegt vor Von.')
    expect(errorAt('Vergleich bis')).toBe('Bis liegt vor Von.')
    expect(errorAt('Einteilung des Verlaufs')).toBe('Das sind mehr als 120 Abschnitte.')
    expect(errorAt('Von')).toBeUndefined()
  })

  /** The size of a section: the automatic choice says what the server made of it. */
  it('periodChooserChoosesTheGroupingTest', () => {
    render(DEFAULT_CHOICE, { answered: 'MONTH' })

    expect(fieldOf('Einteilung des Verlaufs').value).toBe('')
    expect(optionsOf('Einteilung des Verlaufs')).toEqual([
      'Automatisch (Monat)',
      'Tag',
      'Woche',
      'Monat',
      'Quartal',
      'Jahr',
    ])

    set('Einteilung des Verlaufs', 'QUARTER')
    expect(onGrouping).toHaveBeenLastCalledWith('QUARTER')

    render(DEFAULT_CHOICE, { grouping: 'QUARTER', answered: 'QUARTER' })
    expect(fieldOf('Einteilung des Verlaufs').value).toBe('QUARTER')
    expect(optionsOf('Einteilung des Verlaufs')[0]).toBe('Automatisch')
    set('Einteilung des Verlaufs', '')
    expect(onGrouping).toHaveBeenLastCalledWith(undefined)
  })

  /** A statistic without a trend puts the chooser up without that field. */
  it('periodChooserWithoutAGroupingTest', () => {
    render(DEFAULT_CHOICE, { withoutGrouping: true })

    expect(hasField('Einteilung des Verlaufs')).toBe(false)
    expect(hasField('Zeitraum')).toBe(true)
  })
})
