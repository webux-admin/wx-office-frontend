// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { noteInput } from './noteInput'

describe('noteInput', () => {
  /** The box sends an `input` that bubbles, so the dialog around it hears it. */
  it('noteInputTest', () => {
    const dialog = document.createElement('div')
    const box = document.createElement('div')
    dialog.append(box)
    const heard: EventTarget[] = []
    dialog.addEventListener('input', (event) => heard.push(event.target as EventTarget))

    noteInput(box)

    expect(heard).toEqual([box])
  })

  /** Without a box nothing happens. */
  it('noteInputWithoutABoxTest', () => {
    expect(() => noteInput(null)).not.toThrow()
  })
})
