import { describe, expect, it } from 'vitest'
import { menuPlacement } from './menuPlacement'

const MENU = { width: 200, height: 300 }
const SCREEN = { width: 1200, height: 800 }

describe('menuPlacement', () => {
  it('menuPlacementRightOfTheWidgetTest', () => {
    const widget = { left: 300, top: 100, width: 250, height: 160 }

    expect(menuPlacement(widget, MENU, SCREEN, 8)).toEqual({ left: 558, top: 100 })
  })

  it('menuPlacementLeftOfAWidgetAtTheRightEdgeTest', () => {
    const widget = { left: 900, top: 100, width: 250, height: 160 }

    expect(menuPlacement(widget, MENU, SCREEN, 8)).toEqual({ left: 692, top: 100 })
  })

  it('menuPlacementOverAWidgetWithoutRoomBesideItTest', () => {
    const widget = { left: 20, top: 100, width: 1160, height: 300 }

    expect(menuPlacement(widget, MENU, SCREEN, 8)).toEqual({ left: 992, top: 100 })
  })

  it('menuPlacementStaysOnScreenTest', () => {
    const above = { left: 300, top: -90, width: 250, height: 160 }
    const below = { left: 300, top: 700, width: 250, height: 160 }

    expect(menuPlacement(above, MENU, SCREEN, 8).top).toBe(8)
    expect(menuPlacement(below, MENU, SCREEN, 8).top).toBe(492)
  })
})
