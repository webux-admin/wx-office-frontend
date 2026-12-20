import { describe, expect, it } from 'vitest'
import { besidePlacement } from './besidePlacement'

const MENU = { width: 200, height: 300 }
const SCREEN = { width: 1200, height: 800 }

describe('besidePlacement', () => {
  it('besidePlacementRightOfTheWidgetTest', () => {
    const widget = { left: 300, top: 100, width: 250, height: 160 }

    expect(besidePlacement(widget, MENU, SCREEN, 8)).toEqual({ left: 558, top: 100 })
  })

  it('besidePlacementLeftOfAWidgetAtTheRightEdgeTest', () => {
    const widget = { left: 900, top: 100, width: 250, height: 160 }

    expect(besidePlacement(widget, MENU, SCREEN, 8)).toEqual({ left: 692, top: 100 })
  })

  it('besidePlacementOverAWidgetWithoutRoomBesideItTest', () => {
    const widget = { left: 20, top: 100, width: 1160, height: 300 }

    expect(besidePlacement(widget, MENU, SCREEN, 8)).toEqual({ left: 992, top: 100 })
  })

  it('besidePlacementStaysOnScreenTest', () => {
    const above = { left: 300, top: -90, width: 250, height: 160 }
    const below = { left: 300, top: 700, width: 250, height: 160 }

    expect(besidePlacement(above, MENU, SCREEN, 8).top).toBe(8)
    expect(besidePlacement(below, MENU, SCREEN, 8).top).toBe(492)
  })
})
