// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chooseOption } from '../components/choiceTesting'
import type { SelectableEntry } from '../lib/masterData'
import { CodeChoiceField } from './CodeChoiceField'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const COUNTRIES: SelectableEntry[] = [
  { code: 'CH', name: 'Schweiz', active: true, isDefault: true },
  { code: 'DE', name: 'Deutschland', active: true },
  { code: 'AT', name: 'Österreich', active: true },
  { code: 'LI', name: 'Liechtenstein', active: false },
]

let container: HTMLDivElement
let root: Root
let chosen: string[]

beforeEach(() => {
  chosen = []
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(props: Partial<Parameters<typeof CodeChoiceField>[0]> = {}) {
  act(() =>
    root.render(
      <CodeChoiceField
        label="Land"
        entries={COUNTRIES}
        value=""
        onChange={(code) => chosen.push(code)}
        {...props}
      />,
    ),
  )
}

const input = () => container.querySelector('input') as HTMLInputElement

describe('CodeChoiceField', () => {
  /** The value is searched and handed over as its code. */
  it('codeChoiceFieldTest', async () => {
    render({ value: 'CH' })
    expect(input().value).toBe('Schweiz')

    await chooseOption(input(), 'Österreich', 'öst')

    expect(chosen).toEqual(['AT'])
  })

  /** A field that must carry a value starts on the tenant's default. */
  it('codeChoiceFieldFillsTheDefaultTest', () => {
    render()

    expect(chosen).toEqual(['CH'])
  })

  /** Where the field may stay empty, or is only read, nothing is filled in. */
  it('codeChoiceFieldFillsNothingTest', () => {
    render({ emptyLabel: 'Kein Land' })
    render({ disabled: true })

    expect(chosen).toEqual([])
    expect(input().placeholder).toBe('Bitte wählen')
  })

  /** Required and without a default to fill in: the empty label stands in the field, not in the list. */
  it('codeChoiceFieldRequiredWithoutDefaultTest', async () => {
    render({ emptyLabel: 'Bitte wählen', required: true })

    await chooseOption(input(), 'Deutschland', 'deu')

    expect(input().placeholder).toBe('Bitte wählen')
    expect(chosen).toEqual(['DE'])
    act(() => input().focus())
    expect([...document.querySelectorAll('[role="option"]')].map((option) => option.textContent)).not.toContain(
      'Bitte wählen',
    )
  })

  /** The empty choice reads as what it means and is chosen like any other. */
  it('codeChoiceFieldChoosesNoneTest', async () => {
    render({ value: 'DE', emptyLabel: 'Kein Land' })

    await chooseOption(input(), 'Kein Land')

    expect(chosen).toEqual([''])
  })
})
