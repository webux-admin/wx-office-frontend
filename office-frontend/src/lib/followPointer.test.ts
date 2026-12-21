// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { edgeScroll, followPointer, type Point } from './followPointer'

/** One finger, pen or mouse. */
const POINTER = 7

let surface: HTMLElement
let onDrag: Mock<(by: Point) => void>
let onEnd: Mock<(dropped: boolean) => void>
/** The frames the browser owes, drawn by `drawFrames`. */
let frames: FrameRequestCallback[]
let now: number

function pointer(type: string, x: number, y: number, rest: PointerEventInit = {}): PointerEvent {
  return new PointerEvent(type, {
    pointerId: POINTER,
    clientX: x,
    clientY: y,
    buttons: 1,
    bubbles: true,
    ...rest,
  })
}

/** Presses the pointer at a spot and begins to follow it. */
function press(x = 100, y = 400): () => void {
  return followPointer(surface, pointer('pointerdown', x, y), { onDrag, onEnd })
}

function move(x: number, y: number, rest?: PointerEventInit): void {
  surface.dispatchEvent(pointer('pointermove', x, y, rest))
}

function key(name: string, ctrlKey = false): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: name,
    ctrlKey,
    bubbles: true,
    cancelable: true,
  })
  document.body.dispatchEvent(event)
  return event
}

/** Lets the browser draw some frames, 10 milliseconds apart. */
function drawFrames(count: number): void {
  for (let index = 0; index < count; index += 1) {
    now += 10
    const due = frames
    frames = []
    due.forEach((frame) => frame(now))
  }
}

beforeEach(() => {
  surface = document.createElement('div')
  document.body.appendChild(surface)
  // jsdom knows the mouse as the only active pointer and refuses to capture any other.
  vi.spyOn(surface, 'setPointerCapture').mockReturnValue()
  onDrag = vi.fn()
  onEnd = vi.fn()
  frames = []
  now = 1000
  vi.stubGlobal('innerHeight', 800)
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
})

afterEach(() => {
  surface.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('followPointer', () => {
  it('followPointerTest', () => {
    press()

    move(130, 420)
    move(90, 380)
    surface.dispatchEvent(pointer('pointerup', 90, 380, { buttons: 0 }))

    expect(onDrag.mock.calls).toEqual([[{ x: 30, y: 20 }], [{ x: -10, y: -20 }]])
    expect(onEnd.mock.calls).toEqual([[true]])
  })

  it('followPointerWithoutAMovementDropsNothingTest', () => {
    press()

    move(102, 402)
    surface.dispatchEvent(pointer('pointerup', 102, 402, { buttons: 0 }))

    expect(onDrag).not.toHaveBeenCalled()
    expect(onEnd.mock.calls).toEqual([[false]])
  })

  it('followPointerIsOverAfterTheReleaseTest', () => {
    press()
    move(130, 420)
    surface.dispatchEvent(pointer('pointerup', 130, 420, { buttons: 0 }))
    onDrag.mockClear()

    move(200, 500)
    window.dispatchEvent(new Event('scroll'))

    expect(onDrag).not.toHaveBeenCalled()
    expect(key('a').defaultPrevented).toBe(false)
  })

  it('followPointerPassesOverAnotherFingerTest', () => {
    press()
    move(130, 420)

    move(500, 500, { pointerId: 8 })
    surface.dispatchEvent(pointer('pointerup', 500, 500, { pointerId: 8, buttons: 0 }))

    expect(onDrag).toHaveBeenCalledTimes(1)
    expect(onEnd).not.toHaveBeenCalled()
  })

  /** With the right button still down, the browser sends no release of the left one. */
  it('followPointerWithASecondButtonDownTest', () => {
    press()
    move(130, 420, { buttons: 3 })

    move(130, 420, { buttons: 2 })

    expect(onEnd.mock.calls).toEqual([[true]])
  })

  it('followPointerThatIsTakenAwayTest', () => {
    for (const type of ['pointercancel', 'lostpointercapture']) {
      onEnd.mockClear()
      press()
      move(130, 420)

      surface.dispatchEvent(pointer(type, 130, 420))

      expect(onEnd.mock.calls).toEqual([[false]])
    }
  })

  /** A finger belongs to what it touched first, until the surface takes it over. */
  it('followPointerTakenOverFromTheTouchedElementTest', () => {
    const touched = surface.appendChild(document.createElement('span'))
    press()

    touched.dispatchEvent(pointer('lostpointercapture', 100, 400))

    expect(onEnd).not.toHaveBeenCalled()
  })

  it('followPointerEndsWithEscapeAndNobodyElseHearsItTest', () => {
    const heard = vi.fn()
    document.addEventListener('keydown', heard)
    press()
    move(130, 420)

    const save = key('s', true)
    expect(onEnd).not.toHaveBeenCalled()
    const escape = key('Escape')

    expect(onEnd.mock.calls).toEqual([[false]])
    expect([save.defaultPrevented, escape.defaultPrevented]).toEqual([true, true])
    expect(heard).not.toHaveBeenCalled()
    document.removeEventListener('keydown', heard)
  })

  it('followPointerGivenUpFromOutsideTest', () => {
    const giveUp = press()
    move(130, 420)

    giveUp()
    giveUp()

    expect(onEnd.mock.calls).toEqual([[false]])
  })

  it('followPointerTellsWhenThePageScrollsTest', () => {
    press()
    window.dispatchEvent(new Event('scroll'))
    expect(onDrag).not.toHaveBeenCalled()
    move(130, 420)

    window.dispatchEvent(new Event('scroll'))

    expect(onDrag.mock.calls).toEqual([[{ x: 30, y: 20 }], [{ x: 30, y: 20 }]])
  })
})

describe('followPointer at the edge of the window', () => {
  it('followPointerScrollsThePageAlongTest', () => {
    press()
    move(100, 500)
    drawFrames(2)
    expect(window.scrollBy).not.toHaveBeenCalled()

    move(100, 760)
    drawFrames(1)
    // Half way into the zone of 80 pixels: half of 960 pixels a second, for 10 milliseconds.
    expect(window.scrollBy).toHaveBeenLastCalledWith(0, 4.8)

    move(100, -50)
    drawFrames(1)
    expect(window.scrollBy).toHaveBeenLastCalledWith(0, -9.6)
  })

  it('followPointerStopsScrollingTest', () => {
    const ways = {
      away: () => move(100, 400),
      release: () => surface.dispatchEvent(pointer('pointerup', 100, 790, { buttons: 0 })),
      escape: () => key('Escape'),
    }
    for (const stop of [...Object.values(ways), undefined]) {
      const giveUp = press()
      move(100, 790)
      drawFrames(3)
      expect(window.scrollBy).toHaveBeenCalled()

      if (stop === undefined) giveUp()
      else stop()
      vi.mocked(window.scrollBy).mockClear()
      drawFrames(3)

      expect(window.scrollBy).not.toHaveBeenCalled()
      giveUp()
    }
  })

  /** Whoever takes a widget at the lower edge to carry it up does not want the page to go down. */
  it('followPointerTakenAtTheEdgeTest', () => {
    press(100, 770)
    move(100, 760)
    drawFrames(2)
    move(140, 770)
    drawFrames(2)
    expect(window.scrollBy).not.toHaveBeenCalled()

    move(100, 780)
    drawFrames(1)

    expect(window.scrollBy).toHaveBeenCalledTimes(1)
  })

  /** A browser that was busy for a second must not leap a whole page. */
  it('followPointerAfterALongFrameTest', () => {
    press()
    move(100, 800)
    now += 1000

    drawFrames(1)

    expect(window.scrollBy).toHaveBeenLastCalledWith(0, 48)
  })
})

describe('followPointer beside a row that scrolls to the side', () => {
  let row: HTMLElement
  let scrolled: Mock<(x: number, y: number) => void>

  /** Presses in the middle of a row that is 1000 pixels wide and reaches past the window. */
  function pressOnTheRow(x = 500): void {
    followPointer(surface, pointer('pointerdown', x, 400), { onDrag, onEnd, sideways: row })
  }

  beforeEach(() => {
    vi.stubGlobal('innerWidth', 900)
    row = document.createElement('div')
    scrolled = vi.fn()
    row.scrollBy = scrolled as unknown as typeof row.scrollBy
    row.getBoundingClientRect = () => new DOMRect(200, 100, 1000, 600)
  })

  it('followPointerScrollsTheRowAlongTest', () => {
    pressOnTheRow()
    move(600, 400)
    drawFrames(2)
    expect(scrolled).not.toHaveBeenCalled()

    // 40 pixels from where the window cuts the row off, half way into the zone of 80.
    move(860, 400)
    drawFrames(1)
    expect(scrolled).toHaveBeenLastCalledWith(4.8, 0)

    move(100, 400)
    drawFrames(1)
    expect(scrolled).toHaveBeenLastCalledWith(-9.6, 0)
    expect(window.scrollBy).not.toHaveBeenCalled()
  })

  /** Whoever takes something at the left side to carry it right does not want to go left. */
  it('followPointerTakenAtTheSideTest', () => {
    pressOnTheRow(230)
    move(240, 400)
    drawFrames(2)
    expect(scrolled).not.toHaveBeenCalled()

    move(210, 400)
    drawFrames(1)

    expect(scrolled).toHaveBeenCalledTimes(1)
  })

  it('followPointerTellsWhenTheRowScrollsTest', () => {
    pressOnTheRow()
    move(600, 400)

    row.dispatchEvent(new Event('scroll'))

    expect(onDrag).toHaveBeenCalledTimes(2)
    surface.dispatchEvent(pointer('pointerup', 600, 400, { buttons: 0 }))
    row.dispatchEvent(new Event('scroll'))
    expect(onDrag).toHaveBeenCalledTimes(2)
  })
})

describe('followPointer on something a click opens', () => {
  let opened: Mock<() => void>

  function pressOnTheLink(): void {
    followPointer(surface, pointer('pointerdown', 100, 400), { onDrag, onEnd, clickable: true })
  }

  function click(detail: number): void {
    surface.dispatchEvent(new MouseEvent('click', { detail, bubbles: true, cancelable: true }))
  }

  beforeEach(() => {
    opened = vi.fn()
    surface.addEventListener('click', opened)
  })

  afterEach(() => {
    // Whatever still waits for a click is over with the next press.
    document.body.dispatchEvent(pointer('pointerdown', 0, 0))
  })

  it('followPointerLeavesAPlainClickAloneTest', () => {
    pressOnTheLink()

    surface.dispatchEvent(pointer('pointerup', 101, 400, { buttons: 0 }))
    click(1)

    expect(surface.setPointerCapture).not.toHaveBeenCalled()
    expect(opened).toHaveBeenCalledTimes(1)
  })

  it('followPointerSwallowsTheClickAfterADragTest', () => {
    pressOnTheLink()
    move(130, 420)
    expect(surface.setPointerCapture).toHaveBeenCalledTimes(1)

    surface.dispatchEvent(pointer('pointerup', 130, 420, { buttons: 0 }))
    click(1)
    expect(opened).not.toHaveBeenCalled()

    click(1)
    expect(opened).toHaveBeenCalledTimes(1)
  })

  /** Given up with Escape, the button is still down; its release must not open anything either. */
  it('followPointerSwallowsTheClickAfterEscapeTest', () => {
    pressOnTheLink()
    move(130, 420)
    key('Escape')

    click(1)

    expect(opened).not.toHaveBeenCalled()
  })

  /** Enter on a link arrives as a click too, and it belongs to nobody's drag. */
  it('followPointerLetsTheKeyboardThroughTest', () => {
    pressOnTheLink()
    move(130, 420)
    surface.dispatchEvent(pointer('pointerup', 130, 420, { buttons: 0 }))

    click(0)

    expect(opened).toHaveBeenCalledTimes(1)
  })

  /** A quick pointer has left the surface before its first movement arrives. */
  it('followPointerThatLeftTheSurfaceAtOnceTest', () => {
    pressOnTheLink()

    document.body.dispatchEvent(pointer('pointermove', 400, 700))

    expect(onDrag.mock.calls).toEqual([[{ x: 300, y: 300 }]])
  })
})

describe('edgeScroll', () => {
  it('edgeScrollTest', () => {
    expect(edgeScroll(780, 800, 80)).toBe(0.75)
    expect(edgeScroll(20, 800, 80)).toBe(-0.75)
  })

  it('edgeScrollAwayFromTheEdgesTest', () => {
    expect(edgeScroll(400, 800, 80)).toBe(0)
    expect(edgeScroll(80, 800, 80)).toBe(0)
    expect(edgeScroll(720, 800, 80)).toBe(0)
  })

  it('edgeScrollBeyondTheWindowTest', () => {
    expect(edgeScroll(-300, 800, 80)).toBe(-1)
    expect(edgeScroll(1200, 800, 80)).toBe(1)
  })
})
