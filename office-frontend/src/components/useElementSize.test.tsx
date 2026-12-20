// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useElementSize } from './useElementSize'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
/** What the browser would say about the element. */
let box: { width: number; height: number }
let observers: { notify: () => void; disconnected: boolean }[]

function Probe() {
  const [ref, size] = useElementSize()
  return <div ref={ref}>{size === undefined ? 'kein Platz' : `${size.width} × ${size.height}`}</div>
}

beforeEach(() => {
  box = { width: 300, height: 120 }
  observers = []
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => box.width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => box.height)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly entry: (typeof observers)[number]
      constructor(notify: () => void) {
        this.entry = { notify, disconnected: false }
        observers.push(this.entry)
      }
      observe() {}
      disconnect() {
        this.entry.disconnected = true
      }
    },
  )
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useElementSize', () => {
  it('useElementSizeFollowsTheElementTest', () => {
    act(() => root.render(<Probe />))
    expect(container.textContent).toBe('300 × 120')

    box = { width: 200, height: 120 }
    act(() => observers[0].notify())
    expect(container.textContent).toBe('200 × 120')
  })

  it('useElementSizeWithoutRoomTest', () => {
    box = { width: 300, height: 0 }
    act(() => root.render(<Probe />))

    expect(container.textContent).toBe('kein Platz')
  })

  it('useElementSizeStopsWithTheElementTest', () => {
    act(() => root.render(<Probe />))
    act(() => root.render(null))

    expect(observers.map(({ disconnected }) => disconnected)).toEqual([true])
  })

  it('useElementSizeWithoutAnObserverTest', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    act(() => root.render(<Probe />))

    expect(container.textContent).toBe('300 × 120')
  })
})
