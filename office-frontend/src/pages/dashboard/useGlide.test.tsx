// @vitest-environment jsdom
import { act, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { useGlide } from './useGlide'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const lessMotion = vi.hoisted(() => ({ asked: false }))
vi.mock('motion/react', () => ({ useReducedMotion: () => lessMotion.asked }))

let container: HTMLDivElement
let root: Root
/** Every glide that was started: which widget, and its frames. */
let glides: { widget: string | undefined; frames: unknown }[]
let cancel: Mock
/** Puts the two widgets somewhere else, with the places remembered before or not. */
let moveTo: (places: [number, number], how?: { remember: boolean; held?: string }) => void

function Board() {
  const board = useRef<HTMLDivElement>(null)
  const [places, setPlaces] = useState<[number, number]>([0, 100])
  const remember = useGlide(board)

  useEffect(() => {
    moveTo = (next, how = { remember: true }) =>
      act(() => {
        if (how.remember) {
          remember(board.current?.querySelector<HTMLElement>(`[data-widget="${how.held}"]`))
        }
        setPlaces(next)
      })
  })

  return (
    <div ref={board}>
      {['a', 'b'].map((key, index) => (
        <div key={key} data-widget={key} style={{ top: places[index] }} />
      ))}
    </div>
  )
}

beforeEach(() => {
  glides = []
  cancel = vi.fn()
  lessMotion.asked = false
  HTMLElement.prototype.animate = function (this: HTMLElement, frames) {
    glides.push({ widget: this.dataset.widget, frames })
    // All the hook ever does with a glide is to cancel it.
    return { cancel } as unknown as Animation
  }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, Number.parseFloat(this.style.top), 50, 50)
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Board />))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  vi.restoreAllMocks()
})

describe('useGlide', () => {
  it('useGlideTest', () => {
    moveTo([0, 276])

    expect(glides).toEqual([
      {
        widget: 'b',
        frames: [{ transform: 'translate(0px, -176px)' }, { transform: 'none' }],
      },
    ])
  })

  it('useGlideWithoutAChangeOfPlaceTest', () => {
    moveTo([0.2, 100])

    expect(glides).toEqual([])
  })

  /** A step of the keyboard is there at once, or the page would scroll to where it was. */
  it('useGlideWithoutARememberedPlaceTest', () => {
    moveTo([0, 276], { remember: false })

    expect(glides).toEqual([])
  })

  it('useGlideCountsOnlyTheNextChangeTest', () => {
    moveTo([0, 276])
    moveTo([0, 100], { remember: false })

    expect(glides).toHaveLength(1)
  })

  it('useGlideBeginsAnewWhereAnEarlierOneIsTest', () => {
    moveTo([0, 276])
    moveTo([0, 100])

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(glides.at(-1)?.frames).toEqual([
      { transform: 'translate(0px, 176px)' },
      { transform: 'none' },
    ])
  })

  it('useGlideKeepsTheHeldWidgetOnTopTest', () => {
    moveTo([100, 276], { remember: true, held: 'a' })

    expect(glides.map(({ frames }) => JSON.stringify(frames).includes('zIndex'))).toEqual([
      true,
      false,
    ])
  })

  it('useGlideWithLessMotionTest', () => {
    lessMotion.asked = true
    act(() => root.render(<Board key="again" />))

    moveTo([0, 276])

    expect(glides).toEqual([])
  })
})
