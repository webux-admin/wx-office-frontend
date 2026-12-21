// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActionMenu } from './ActionMenu'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

const onReview = vi.fn()
const onDone = vi.fn()
const onAssign = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() =>
    root.render(
      <ActionMenu
        label="Aktionen zu T-00012"
        groups={[
          {
            heading: 'Verschieben nach',
            items: [
              { label: 'Zu prüfen', onSelect: onReview },
              { label: 'Erledigt', onSelect: onDone },
            ],
          },
          { items: [{ label: 'Zuweisen an …', onSelect: onAssign }] },
        ]}
      />,
    ),
  )
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const button = () => container.querySelector('button') as HTMLButtonElement
const menu = () => document.querySelector('[role="menu"]')
const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
const open = () => act(() => button().click())

function press(key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  act(() => void document.activeElement?.dispatchEvent(event))
  return event
}

describe('ActionMenu', () => {
  it('actionMenuTest', () => {
    expect(button().getAttribute('aria-label')).toBe('Aktionen zu T-00012')
    expect(button().getAttribute('aria-expanded')).toBe('false')
    expect(menu()).toBeNull()

    open()

    expect(button().getAttribute('aria-expanded')).toBe('true')
    expect(items().map((item) => item.textContent)).toEqual(['Zu prüfen', 'Erledigt', 'Zuweisen an …'])
    const [moving, rest] = document.querySelectorAll('[role="group"]')
    const heading = document.getElementById(moving.getAttribute('aria-labelledby') ?? '')
    expect(heading?.textContent).toBe('Verschieben nach')
    expect(rest.getAttribute('aria-labelledby')).toBeNull()
  })

  /** The focus is back before the entry works, so what it opens can return there. */
  it('actionMenuSelectTest', () => {
    let focused: Element | null = null
    onDone.mockImplementation(() => {
      focused = document.activeElement
    })
    open()

    act(() => items()[1].click())

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(focused).toBe(button())
    expect(onReview).not.toHaveBeenCalled()
    expect(menu()).toBeNull()
  })

  /** The arrow keys walk through the groups as if there were none, and around the ends. */
  it('actionMenuWithTheKeyboardTest', () => {
    open()
    expect(document.activeElement).toBe(items()[0])

    press('ArrowDown')
    press('ArrowDown')
    expect(document.activeElement).toBe(items()[2])
    press('ArrowDown')
    expect(document.activeElement).toBe(items()[0])
    press('ArrowUp')
    expect(document.activeElement).toBe(items()[2])
    press('Home')
    expect(document.activeElement).toBe(items()[0])
    press('End')
    expect(document.activeElement).toBe(items()[2])
  })

  /** Taken by the menu, so a mask around it does not hear the key as «leave». */
  it('actionMenuClosesWithEscapeAndTabTest', () => {
    for (const key of ['Escape', 'Tab']) {
      open()
      expect(press(key).defaultPrevented).toBe(true)
      expect(menu()).toBeNull()
      expect(document.activeElement).toBe(button())
    }
  })

  it('actionMenuClosesOnAPressElsewhereAndOnScrollingTest', () => {
    open()
    act(() => void menu()?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(menu()).not.toBeNull()

    act(() => void document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(menu()).toBeNull()

    open()
    // A scroll that ended before the menu opened is told late: the button is where it was.
    act(() => void window.dispatchEvent(new Event('scroll')))
    expect(menu()).not.toBeNull()
    button().getBoundingClientRect = () => new DOMRect(0, -40, 28, 28)
    act(() => void window.dispatchEvent(new Event('scroll')))
    expect(menu()).toBeNull()
  })

  /** In a list the button can show what the entries change, such as the status of a ticket. */
  it('actionMenuAroundABadgeTest', () => {
    const groups = [{ heading: 'Status ändern auf', items: [{ label: 'Erledigt', onSelect: onDone }] }]
    const onRow = vi.fn()
    act(() =>
      root.render(
        <div onClick={onRow}>
          <ActionMenu label="Status von T-00012: Offen" groups={groups}>
            <span>Offen</span>
          </ActionMenu>
        </div>,
      ),
    )
    expect(button().textContent).toBe('Offen')
    expect(button().getAttribute('aria-label')).toBe('Status von T-00012: Offen')

    open()
    onRow.mockClear()
    // For React the menu lies inside of the row; for whoever clicks in it, it does not.
    act(() => menu()?.querySelector('p')?.click())
    expect(menu()).not.toBeNull()
    act(() => items()[0].click())

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onRow).not.toHaveBeenCalled()
  })

  it('actionMenuButtonClosesItAgainTest', () => {
    open()
    open()

    expect(menu()).toBeNull()
  })
})
