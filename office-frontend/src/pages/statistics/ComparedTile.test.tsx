// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { formatAmount, formatCount } from '../../lib/format'
import { signedAmount, signedCount } from '../../lib/statistics'
import type { ComparedFigure } from '../../lib/types'
import { ComparedTile } from './ComparedTile'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(figure: ComparedFigure, compared = true, missing?: string) {
  act(() =>
    root.render(
      <ComparedTile
        title="Umsatz"
        figure={figure}
        compared={compared}
        format={formatAmount}
        formatChange={signedAmount}
        unit="CHF"
        missing={missing}
      />,
    ),
  )
}

const text = () => container.textContent ?? ''
const arrow = () => container.querySelector('svg')?.getAttribute('class') ?? ''

describe('ComparedTile', () => {
  it('comparedTileTest', () => {
    render({ value: 1250, comparison: 900, change: 350, changePercent: 38.9 })

    expect(container.querySelector('h3')?.textContent).toBe('Umsatz')
    expect(text()).toContain('CHF1’250.00')
    expect(text()).toContain('+350.00')
    expect(text()).toContain('(+38.9 %)')
    expect(text()).toContain('Vergleich: CHF 900.00')
  })

  /** The direction is an arrow, a sign and a word — none of them a colour. */
  it('comparedTileSaysTheDirectionWithoutColourTest', () => {
    render({ value: 1250, comparison: 900, change: 350, changePercent: 38.9 })
    expect(arrow()).toContain('arrow-up-right')
    expect(text()).toContain('Mehr als im Vergleich: +350.00')

    render({ value: 800, comparison: 1000, change: -200, changePercent: -20 })
    expect(arrow()).toContain('arrow-down-right')
    expect(text()).toContain('Weniger als im Vergleich: -200.00')
    expect(text()).toContain('(-20.0 %)')

    render({ value: 500, comparison: 500, change: 0, changePercent: 0 })
    expect(arrow()).toContain('arrow-right')
    expect(text()).toContain('Gleich viel wie im Vergleich: 0.00')

    expect(container.innerHTML).not.toMatch(/text-(success|danger|warning)/)
  })

  /** Against 0.00 the server sends no percentage: the amount of the change stands alone. */
  it('comparedTileWithoutAPercentageTest', () => {
    render({ value: 1250, comparison: 0, change: 1250 })

    expect(text()).toContain('+1’250.00')
    expect(text()).not.toContain('%')
    expect(text()).toContain('Vergleich: CHF 0.00')
  })

  /** «Kein Vergleich»: the figure stands alone, without an arrow and without the line below. */
  it('comparedTileWithoutAComparisonTest', () => {
    render({ value: 1250 }, false)

    expect(text()).toContain('1’250.00')
    expect(text()).not.toContain('Vergleich')
    expect(container.querySelector('svg')).toBeNull()
  })

  /** An average without an invoice has no value; the comparison may still have one. */
  it('comparedTileWithoutAValueTest', () => {
    render({ comparison: 900 }, true, 'Keine Rechnung')

    expect(text()).toContain('Keine Rechnung')
    expect(text()).toContain('Vergleich: CHF 900.00')
    expect(container.querySelector('svg')).toBeNull()

    render({ value: 450 }, true, 'Keine Rechnung')
    expect(text()).toContain('Vergleich: Keine Rechnung')
  })

  /** A count is written as a count, and its change with a sign and no decimals. */
  it('comparedTileOfACountTest', () => {
    act(() =>
      root.render(
        <ComparedTile
          title="Anzahl Rechnungen"
          figure={{ value: 3, comparison: 2, change: 1, changePercent: 50 }}
          compared
          format={formatCount}
          formatChange={signedCount}
        >
          <p>Ohne Gutschriften.</p>
        </ComparedTile>,
      ),
    )

    expect(text()).toContain('Anzahl Rechnungen3')
    expect(text()).toContain('+1')
    expect(text()).toContain('(+50.0 %)')
    expect(text()).toContain('Vergleich: 2')
    expect(text()).toContain('Ohne Gutschriften.')
  })
})
