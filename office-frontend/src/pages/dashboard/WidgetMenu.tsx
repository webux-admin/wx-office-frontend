import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ellipsis,
  FoldHorizontal,
  FoldVertical,
  Trash2,
  UnfoldHorizontal,
  UnfoldVertical,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Step } from '../../dashboard/draft'
import { menuPlacement } from '../../dashboard/menuPlacement'
import { remInPixels } from '../../lib/dropdownPlacement'
import { nextIndex } from '../../lib/keyboardList'

/** The space between a widget and its menu, in rem. */
const MENU_GAP_REM = 0.75

type Entry = { label: string; icon: LucideIcon; step: Step; separatorBefore?: boolean }

const ENTRIES: readonly Entry[] = [
  { label: 'Nach links', icon: ArrowLeft, step: { move: { columns: -1, rows: 0 } } },
  { label: 'Nach rechts', icon: ArrowRight, step: { move: { columns: 1, rows: 0 } } },
  { label: 'Nach oben', icon: ArrowUp, step: { move: { columns: 0, rows: -1 } } },
  { label: 'Nach unten', icon: ArrowDown, step: { move: { columns: 0, rows: 1 } } },
  {
    label: 'Breiter',
    icon: UnfoldHorizontal,
    step: { grow: { width: 1, height: 0 } },
    separatorBefore: true,
  },
  { label: 'Schmaler', icon: FoldHorizontal, step: { grow: { width: -1, height: 0 } } },
  { label: 'Höher', icon: UnfoldVertical, step: { grow: { width: 0, height: 1 } } },
  { label: 'Niedriger', icon: FoldVertical, step: { grow: { width: 0, height: -1 } } },
]

/** The last entry of the menu, after all the steps. */
const REMOVE = ENTRIES.length

/**
 * The menu of a widget while the overview is adjusted: every way to move it, to make it bigger or
 * smaller, and to take it off.
 *
 * <p>It stays open after a step and stays where it is, so five rows down are five clicks on the
 * same spot. It opens beside the widget, which keeps the widget in sight. A step that leads
 * nowhere is greyed out but keeps the focus, or the keyboard would lose its place at every edge.
 * The pointer takes an entry only when it moves: one that merely rests where the menu opens would
 * otherwise take it from the keyboard.
 */
export function WidgetMenu({
  name,
  canStep,
  onStep,
  onRemove,
}: {
  /** What the widget is called. */
  name: string
  /** Whether a step leads anywhere from where the widget is now. */
  canStep: (step: Step) => boolean
  onStep: (step: Step) => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement | null>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  // Written once when the menu opens and not again: it must not follow the widget it moves.
  const placeMenu = useCallback((element: HTMLDivElement | null) => {
    menu.current = element
    const widget = button.current?.closest('[data-widget]')
    if (element === null || !widget) return
    const { left, top } = menuPlacement(
      widget.getBoundingClientRect(),
      element.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight },
      MENU_GAP_REM * remInPixels(),
    )
    element.style.left = `${left}px`
    element.style.top = `${top}px`
  }, [])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (menu.current?.contains(target) || button.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  useEffect(() => {
    if (open) items.current[active]?.focus()
  }, [open, active])

  const close = () => {
    setOpen(false)
    button.current?.focus()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const target = {
      ArrowDown: nextIndex(active, 1, REMOVE + 1),
      ArrowUp: nextIndex(active, -1, REMOVE + 1),
      Home: 0,
      End: REMOVE,
    }[event.key]
    if (target !== undefined) {
      event.preventDefault()
      setActive(target)
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      // Taken here, so Escape closes the menu and does not ask about leaving as well.
      event.preventDefault()
      close()
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`${name} anordnen`}
        title={`${name} anordnen`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setActive(0)
          setOpen(!open)
        }}
        className="absolute -right-2 -top-2 z-10 grid size-icon-button place-items-center rounded-[var(--radius-full)] border border-line bg-surface text-text-secondary shadow-card transition-colors hover:bg-sunken hover:text-text-primary max-lg:hidden"
      >
        <Ellipsis size={15} aria-hidden />
      </button>

      {open &&
        createPortal(
          <div
            ref={placeMenu}
            role="menu"
            aria-label={`${name} anordnen`}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="fixed z-30 w-48 rounded-[var(--radius-md)] border border-line bg-surface py-1 shadow-card"
          >
            {ENTRIES.map(({ label, icon: Icon, step, separatorBefore }, index) => {
              const possible = canStep(step)
              return (
                <button
                  key={label}
                  ref={(element) => {
                    items.current[index] = element
                  }}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-disabled={!possible}
                  onClick={() => {
                    setActive(index)
                    if (possible) onStep(step)
                  }}
                  onMouseMove={() => setActive(index)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-body transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-40 ${
                    separatorBefore ? 'mt-1 border-t border-line-subtle' : ''
                  } ${index === active ? 'bg-sunken' : ''}`}
                >
                  <Icon size={15} className="shrink-0 text-text-tertiary" aria-hidden />
                  {label}
                </button>
              )
            })}
            <button
              ref={(element) => {
                items.current[REMOVE] = element
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setOpen(false)
                onRemove()
              }}
              onMouseMove={() => setActive(REMOVE)}
              className={`mt-1 flex w-full items-center gap-2.5 border-t border-line-subtle px-3 py-2 text-left text-body text-danger transition-colors ${
                active === REMOVE ? 'bg-sunken' : ''
              }`}
            >
              <Trash2 size={15} className="shrink-0" aria-hidden />
              Entfernen
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}
