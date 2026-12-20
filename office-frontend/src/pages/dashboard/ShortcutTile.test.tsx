// @vitest-environment jsdom
import { Landmark } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { ShortcutTile } from './ShortcutTile'
import { widgetStage } from './widgetTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LOOK = { label: 'Klärung', icon: Landmark, tone: 'bg-module-zahlungen', href: '/zahlungen/klaerung' }
const SQUARE = { width: 3, height: 2 }
const LINE = { width: 3, height: 1 }

describe('ShortcutTile', () => {
  const stage = widgetStage()

  /** Nothing is counted, so nothing is asked. */
  it('shortcutTileTest', async () => {
    await stage.render(<ShortcutTile look={LOOK} place="Bank" tenantId={1} size={SQUARE} />)

    expect(stage.find('a')?.getAttribute('href')).toBe('/zahlungen/klaerung')
    expect(stage.text()).toBe('KlärungBank')
    expect(stage.asked()).toEqual([])
  })

  it('shortcutTileWithACounterTest', async () => {
    stage.answerWith({ open: 29 })

    await stage.render(
      <ShortcutTile look={LOOK} place="Bank" counter="CLEARING" tenantId={1} size={SQUARE} />,
    )

    expect(stage.text()).toBe('Klärung29 offen')
  })

  it('shortcutTileWithNothingWaitingTest', async () => {
    stage.answerWith({ open: 0 })

    await stage.render(
      <ShortcutTile look={LOOK} place="Bank" counter="CLEARING" tenantId={1} size={SQUARE} />,
    )

    expect(stage.text()).toBe('KlärungBank')
  })

  /** Like the menu: a number that could not be read is left out, not reported as an error. */
  it('shortcutTileWithoutAnAnswerTest', async () => {
    stage.fail()

    await stage.render(
      <ShortcutTile look={LOOK} place="Bank" counter="CLEARING" tenantId={1} size={SQUARE} />,
    )

    expect(stage.text()).toBe('KlärungBank')
  })

  /** One row high the place stands in the tooltip; there is no number to show beside the name. */
  it('shortcutTileAsOneLineTest', async () => {
    await stage.render(<ShortcutTile look={LOOK} place="Bank" tenantId={1} size={LINE} />)

    expect(stage.find('[title="Klärung: Bank"]')?.textContent).toBe('KlärungBank')
  })

  /** Two screens of one name lie one row high beside each other: the line tells them apart. */
  it('shortcutTileAsOneLineWithAnAmbiguousNameTest', async () => {
    const look = { ...LOOK, label: 'Postausgang', fullName: 'Postausgang (Systemeinstellungen)' }

    await stage.render(<ShortcutTile look={look} place="Systemeinstellungen" tenantId={1} size={LINE} />)

    expect([...document.querySelectorAll('h2')].map(({ textContent }) => textContent)).toEqual([
      'Postausgang (Systemeinstellungen)',
      'Postausgang',
    ])
  })

  it('shortcutTileAsOneLineWithACounterTest', async () => {
    stage.answerWith({ open: 29 })

    await stage.render(
      <ShortcutTile look={LOOK} place="Bank" counter="CLEARING" tenantId={1} size={LINE} />,
    )

    expect(stage.find('[title="Klärung: 29 offen"]')?.textContent).toBe('Klärung2929 offen')
  })
})
