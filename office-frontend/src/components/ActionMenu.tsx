import { Ellipsis } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { dropdownPlacement, remInPixels } from '../lib/dropdownPlacement'
import { nextIndex } from '../lib/keyboardList'

/** The space between the button and its menu, and between the menu and the window, in rem. */
const MENU_GAP_REM = 0.25

/** One entry of an {@link ActionMenu}. */
type ActionMenuItem = { label: string; onSelect: () => void }

/** Entries that belong together, under a heading where the entries alone do not say enough. */
export type ActionMenuGroup = { heading?: string; items: readonly ActionMenuItem[] }

/**
 * The rarer ways to act on one thing in a list, behind three dots.
 *
 * <p>Operated like every menu here: the arrow keys walk it, Enter takes an entry, Escape and a
 * click elsewhere close it. The focus is back on the button before an entry does its work, so
 * whatever the entry opens can return there. The menu floats over the page, or a box that scrolls
 * would cut it off; scrolling closes it, because it would stay behind.
 *
 * @param label what the menu is about, for example «Aktionen zu T-00012»
 * @param groups the entries, in their groups
 */
export function ActionMenu({
  label,
  groups,
}: {
  label: string
  groups: readonly ActionMenuGroup[]
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement | null>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const count = groups.reduce((sum, group) => sum + group.items.length, 0)

  const placeMenu = useCallback((element: HTMLDivElement | null) => {
    menu.current = element
    if (element === null || button.current === null) return
    const from = button.current.getBoundingClientRect()
    const { width, height } = element.getBoundingClientRect()
    const gap = MENU_GAP_REM * remInPixels()
    const place = dropdownPlacement(
      { top: from.top, bottom: from.bottom, left: Math.max(gap, from.right - width), width },
      window.innerHeight,
      height,
      gap,
    )
    element.style.left = `${place.left}px`
    element.style.top = place.top === undefined ? '' : `${place.top}px`
    element.style.bottom = place.bottom === undefined ? '' : `${place.bottom}px`
    element.style.maxHeight = `${place.room}px`
  }, [])

  useEffect(() => {
    if (!open) return
    const listening = new AbortController()
    const { signal } = listening
    const onPress = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (menu.current?.contains(target) || button.current?.contains(target)) return
      setOpen(false)
    }
    const opened = button.current?.getBoundingClientRect()
    const onScroll = () => {
      // The browser tells a scroll afterwards, also one that ended just before the menu opened,
      // and one inside the menu. Only one that took the button away from its menu counts.
      const now = button.current?.getBoundingClientRect()
      if (now?.top !== opened?.top || now?.left !== opened?.left) setOpen(false)
    }
    document.addEventListener('mousedown', onPress, { signal })
    window.addEventListener('scroll', onScroll, { capture: true, signal })
    window.addEventListener('resize', () => setOpen(false), { signal })
    return () => listening.abort()
  }, [open])

  useEffect(() => {
    if (open) items.current[active]?.focus({ preventScroll: true })
  }, [open, active])

  const close = () => {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const target = {
      ArrowDown: nextIndex(active, 1, count),
      ArrowUp: nextIndex(active, -1, count),
      Home: 0,
      End: count - 1,
    }[event.key]
    if (target !== undefined) {
      event.preventDefault()
      setActive(target)
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      // Taken here, so Escape closes the menu and does not leave the mask around it as well.
      event.preventDefault()
      close()
    }
  }

  // Counted through all groups: the arrow keys do not stop at a heading.
  const firstOf = (groupIndex: number) =>
    groups.slice(0, groupIndex).reduce((sum, group) => sum + group.items.length, 0)
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setActive(0)
          setOpen(!open)
        }}
        className="grid size-icon-button place-items-center rounded-[var(--radius-sm)] text-text-tertiary transition-colors hover:bg-sunken hover:text-text-primary aria-expanded:bg-sunken aria-expanded:text-text-primary"
      >
        <Ellipsis size={15} aria-hidden />
      </button>

      {open &&
        createPortal(
          <div
            ref={placeMenu}
            role="menu"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="fixed z-30 w-56 overflow-y-auto rounded-[var(--radius-md)] border border-line bg-surface py-1 shadow-card"
          >
            {groups.map((group, groupIndex) => (
              <div
                key={group.heading ?? groupIndex}
                role="group"
                aria-labelledby={group.heading === undefined ? undefined : `${id}-${groupIndex}`}
                className={groupIndex > 0 ? 'mt-1 border-t border-line-subtle pt-1' : ''}
              >
                {group.heading !== undefined && (
                  <p id={`${id}-${groupIndex}`} className="px-3 py-1.5 text-small text-text-secondary">
                    {group.heading}
                  </p>
                )}
                {group.items.map(({ label: name, onSelect }, itemIndex) => {
                  const at = firstOf(groupIndex) + itemIndex
                  return (
                    <button
                      key={name}
                      ref={(element) => {
                        items.current[at] = element
                      }}
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      onClick={() => {
                        close()
                        onSelect()
                      }}
                      onMouseMove={() => setActive(at)}
                      className={`block w-full px-3 py-2 text-left text-body transition-colors ${
                        at === active ? 'bg-sunken' : ''
                      }`}
                    >
                      {name}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
