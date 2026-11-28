import { act } from 'react'

/** How often a test looks for the list of a search field before it gives up. */
const LOOKS = 150

/**
 * How long it waits between two looks. Counted in looks rather than read from the clock: a test
 * that fakes the date would otherwise wait for ever.
 */
const STEP_MS = 20

/**
 * For tests: types into a field the way a user does, with the `input` event React listens to.
 * Call it inside `act`.
 *
 * @param field the input of the field
 * @param text what stands in it afterwards
 */
export function typeIntoField(field: HTMLInputElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

/** The options a search field shows right now, as they read: the blanks of a row collapsed. */
export function shownOptions(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')]
}

/** What an option reads: the texts of its parts — label, detail, number, name — joined by a blank. */
export function optionText(option: Element): string {
  const parts = [...option.children]
    .map((part) => part.textContent?.trim() ?? '')
    .filter((text) => text !== '')
  return (parts.length > 0 ? parts.join(' ') : (option.textContent ?? '')).replace(/\s+/g, ' ').trim()
}

/**
 * The option a text names: the one that reads exactly so, else the only one that holds it.
 *
 * @returns the option, or `null` while none or several fit
 */
function optionNamed(text: string): HTMLElement | null {
  const options = shownOptions()
  const exact = options.find((option) => optionText(option) === text)
  if (exact) return exact
  const holding = options.filter((option) => optionText(option).includes(text))
  return holding.length === 1 ? holding[0] : null
}

/**
 * For tests: chooses in a search field — a `ChoiceField`, a `LookupField` or a field built on
 * one — the way a user does: puts the focus in, types, and clicks the option once the list shows
 * it. It waits with real timers, so a search on the server that waits for the typing to settle and
 * then for its answer is covered as well (frontend ADR-0097).
 *
 * @param field the input of the field, found by its label like any field
 * @param option what the option reads — exactly, or a part only one option holds; a row of number
 *   and name reads «3400 Dienstleistungsertrag»
 * @param term what to type; the option text by default
 * @throws Error naming the options on screen when the one asked for does not come
 */
export async function chooseOption(field: Element, option: string, term: string = option): Promise<void> {
  const input = field as HTMLInputElement
  await act(async () => {
    input.focus()
    typeIntoField(input, term)
  })
  let found = optionNamed(option)
  for (let look = 0; found === null && look < LOOKS; look += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, STEP_MS))
    })
    found = optionNamed(option)
  }
  if (found === null) {
    const shown = shownOptions().map(optionText)
    throw new Error(`No option «${option}» after typing «${term}»; shown: ${JSON.stringify(shown)}`)
  }
  const chosen = found
  await act(async () => {
    chosen.click()
  })
}
