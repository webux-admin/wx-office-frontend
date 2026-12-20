// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BarChart, type ChartPeriod } from './BarChart'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WIDTH = 480
const HEIGHT = 200

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, WIDTH, HEIGHT),
  )
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

const period = (name: string, values: number[], more: Partial<ChartPeriod> = {}): ChartPeriod => ({
  key: name,
  name,
  short: name.slice(0, 3),
  values,
  ...more,
})

const MONTHS = [
  period('Oktober', [1200], { comparison: 1000, note: '3 Rechnungen' }),
  period('November', [-300], { comparison: 800 }),
  period('Dezember', [400], { comparison: 900, incomplete: true }),
]

function render(periods: ChartPeriod[], series = ['Fakturiert'], unit?: number) {
  act(() =>
    root.render(
      <BarChart
        label="Umsatz je Monat"
        periodLabel="Monat"
        series={series}
        comparison="Vorjahr"
        incomplete="Laufender Monat"
        periods={periods}
        format={(value) => `CHF ${value}`}
        formatTick={(value) => `${value}`}
        unit={unit}
        empty="Nichts fakturiert."
      />,
    ),
  )
}

function plot(): HTMLElement {
  const found = container.querySelector<HTMLElement>('[role="group"]')
  if (found === null) throw new Error('Das Diagramm ist nicht gezeichnet')
  return found
}

/** The box with the figures, which lies outside of the chart. */
function figures(): string | undefined {
  return document.querySelector('body > .fixed')?.textContent ?? undefined
}

function spoken(): string {
  return container.querySelector('[aria-live]')?.textContent ?? ''
}

function bars(): SVGPathElement[] {
  return [...container.querySelectorAll<SVGPathElement>('svg path')]
}

function rows(): string[][] {
  return [...container.querySelectorAll('table tr')].map((row) =>
    [...row.children].map((cell) => cell.textContent ?? ''),
  )
}

function pointer(type: string, clientX: number, pointerType = 'mouse') {
  act(() => {
    const event = new MouseEvent(type, { clientX, bubbles: true })
    Object.defineProperty(event, 'pointerType', { value: pointerType })
    plot().dispatchEvent(event)
  })
}

function press(key: string): boolean {
  let notCancelled = true
  act(() => {
    notCancelled = plot().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  })
  return !notCancelled
}

describe('BarChart', () => {
  it('barChartTest', () => {
    render(MONTHS)

    expect(bars()).toHaveLength(3)
    expect(plot().previousElementSibling?.textContent).toMatch(/OktNovDez$/)
    expect(container.querySelector('ul')?.textContent).toBe('FakturiertVorjahrLaufender Monat')
    // The month that is not over is hatched, the others are full.
    expect(bars().map((bar) => bar.getAttribute('fill')?.startsWith('url(') ?? false)).toEqual([
      false,
      false,
      true,
    ])
  })

  /** The same figures for whoever does not see the bars, spelled out to the last digit. */
  it('barChartAsATableTest', () => {
    render(MONTHS)

    expect(container.querySelector('caption')?.textContent).toBe('Umsatz je Monat')
    expect(rows()).toEqual([
      ['Monat', 'Fakturiert', 'Vorjahr', 'Bemerkung'],
      ['Oktober', 'CHF 1200', 'CHF 1000', '3 Rechnungen'],
      ['November', 'CHF -300', 'CHF 800', ''],
      ['Dezember', 'CHF 400', 'CHF 900', 'Laufender Monat'],
    ])
  })

  it('barChartWithOnlyZerosTest', () => {
    render([period('November', [0], { comparison: 0 }), period('Dezember', [0])])

    expect(container.textContent).toContain('Nichts fakturiert.')
    expect(bars()).toEqual([])
    expect(container.querySelector('ul')).toBeNull()
    expect(rows()).toHaveLength(3)
  })

  it('barChartBelowZeroTest', () => {
    render(MONTHS)
    const [october, november] = bars().map((bar) => bar.getAttribute('d') ?? '')

    // A path starts where its bar stands: both on the zero line, one going up, one going down.
    const start = (path: string) => Number(/^M[\d.]+,([\d.]+)/.exec(path)?.[1])
    const end = (path: string) => Number(/V([\d.]+)/.exec(path)?.[1])
    expect(start(october)).toBeCloseTo(start(november))
    expect(end(october)).toBeLessThan(start(october))
    expect(end(november)).toBeGreaterThan(start(november))
  })

  it('barChartWithAHugeMonthTest', () => {
    render([period('November', [0.05]), period('Dezember', [123456789012.5])])

    expect(bars()).toHaveLength(2)
    expect(rows()[2]).toEqual(['Dezember', 'CHF 123456789012.5', '', ''])
    for (const bar of bars()) expect(bar.getAttribute('d')).not.toMatch(/NaN|Infinity/)
  })

  it('barChartWithTwoSeriesTest', () => {
    render([period('KW 50', [30, 8]), period('KW 51', [32, 0])], ['Verrechenbar', 'Übrige'])

    expect(bars()).toHaveLength(3)
    expect(container.querySelector('ul')?.textContent).toBe('VerrechenbarÜbrige')
    expect(rows()[1]).toEqual(['KW 50', 'CHF 30', 'CHF 8', '', ''])
  })

  /** A scale with half an offer on it would be read as one. */
  it('barChartOfACountTest', () => {
    const scale = () =>
      [...container.querySelectorAll('svg text')].map(({ textContent }) => textContent)

    render([period('November', [1]), period('Dezember', [0])])
    expect(scale()).toContain('0.2')
    render([period('November', [1]), period('Dezember', [0])], ['Angenommen'], 1)
    expect(scale().filter((text) => /^\d/.test(text ?? ''))).toEqual(['0', '1'])
  })

  it('barChartWithoutPeriodsTest', () => {
    render([])

    expect(container.textContent).toContain('Nichts fakturiert.')
    act(() => plot().focus())
    expect(figures()).toBeUndefined()
  })

  /** Before it is measured, and in a tab nobody looks at: no drawing, but the table. */
  it('barChartWithoutRoomTest', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0)
    render(MONTHS)

    expect(container.querySelector('[role="group"]')).toBeNull()
    expect(rows()).toHaveLength(4)
  })

  it('barChartUnderThePointerTest', () => {
    render(MONTHS)

    pointer('pointermove', 10)
    expect(figures()).toBe('OktoberFakturiertCHF 1200VorjahrCHF 10003 Rechnungen')
    pointer('pointermove', WIDTH - 10)
    expect(figures()).toBe('DezemberFakturiertCHF 400VorjahrCHF 900Laufender Monat')
    // The pointer is for the eyes: read out, every movement would talk over the last one.
    expect(spoken()).toBe('')

    act(() => void plot().dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    expect(figures()).toBeUndefined()
  })

  it('barChartWithTheKeyboardTest', () => {
    render(MONTHS)

    act(() => plot().focus())
    expect(spoken()).toBe('Dezember, Fakturiert CHF 400, Vorjahr CHF 900, Laufender Monat')
    expect(press('ArrowLeft')).toBe(true)
    expect(spoken()).toBe('November, Fakturiert CHF -300, Vorjahr CHF 800')
    expect(figures()).toContain('November')
    press('Home')
    expect(spoken()).toContain('Oktober')
    press('End')
    expect(spoken()).toContain('Dezember')
    // Anything else goes on to the page.
    expect(press('PageDown')).toBe(false)

    act(() => plot().blur())
    expect(figures()).toBeUndefined()
  })

  /** Escape closes the box and nothing around it; a second one belongs to the page. */
  it('barChartEscapeTest', () => {
    render(MONTHS)
    const reachedThePage = vi.fn()
    document.addEventListener('keydown', reachedThePage)

    act(() => plot().focus())
    press('Escape')
    expect(figures()).toBeUndefined()
    expect(reachedThePage).not.toHaveBeenCalled()
    press('Escape')
    expect(reachedThePage).toHaveBeenCalledOnce()

    document.removeEventListener('keydown', reachedThePage)
  })

  /** A finger cannot hover: what it opened stays until it touches something else. */
  it('barChartWithAFingerTest', () => {
    render(MONTHS)

    pointer('pointerdown', 10, 'touch')
    pointer('pointerout', 10, 'touch')
    expect(figures()).toContain('Oktober')

    act(() => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(figures()).toBeUndefined()
  })

  it('barChartWhileThePageScrollsTest', () => {
    render(MONTHS)

    pointer('pointermove', 10)
    act(() => void window.dispatchEvent(new Event('scroll')))
    expect(figures()).toBeUndefined()

    act(() => plot().focus())
    act(() => void window.dispatchEvent(new Event('scroll')))
    expect(figures()).toContain('Dezember')
  })
})
