import { RESIZE_GRIPS, type Grip } from '../../dashboard/dragging'

/** One of the three places a widget is resized at. */
type ResizeGrip = (typeof RESIZE_GRIPS)[number]

/**
 * Where each grip takes the pointer, with a mouse and with a finger, and what of it is seen.
 *
 * <p>A grip reaches half the gap out of its widget, up to where the menu button of the next one
 * begins, and the rest into it. The right one runs from under the menu button down to the corner,
 * the lower one from the left edge to the corner. So they never cover the button or each other.
 */
const GRIPS: Record<
  ResizeGrip,
  { area: string; finger: string; flatFinger: string; cursor: string; mark: string }
> = {
  right: {
    area: 'top-5 -right-2 bottom-4 w-6',
    finger: 'pointer-coarse:bottom-9 pointer-coarse:w-11',
    flatFinger: 'pointer-coarse:bottom-7 pointer-coarse:w-9',
    cursor: 'cursor-ew-resize',
    mark: 'top-1/2 right-0.5 h-5 w-1 -translate-y-1/2 rounded-full bg-current',
  },
  bottom: {
    area: 'right-4 -bottom-2 left-0 h-6',
    finger: 'pointer-coarse:right-9 pointer-coarse:h-11',
    flatFinger: 'pointer-coarse:right-7 pointer-coarse:h-9',
    cursor: 'cursor-ns-resize',
    mark: 'bottom-0.5 left-1/2 h-1 w-5 -translate-x-1/2 rounded-full bg-current',
  },
  corner: {
    area: '-right-2 -bottom-2 size-6',
    finger: 'pointer-coarse:size-11',
    flatFinger: 'pointer-coarse:size-9',
    cursor: 'cursor-nwse-resize',
    mark: 'dashboard-corner',
  },
}

/**
 * The grips a widget is made bigger or smaller with: at its right edge, its lower edge and the
 * corner between them. The corner is always seen; the edges show theirs under the pointer, with
 * the focus, and where there is no pointer that could hover.
 *
 * <p>Only for the pointer. The keyboard has Shift with the arrow keys and the menu, so a reader is
 * not told of three more things in every widget.
 *
 * <p>24 pixels are enough for a mouse, a finger gets 44. A widget one row high has no room for
 * that under the menu button: there a finger gets 36, and 24 of them between button and corner.
 */
export function ResizeGrips({
  flat,
  held,
  idle,
}: {
  /** Whether the widget is one row high. */
  flat: boolean
  /** What this widget is held by, undefined while it is not. */
  held: Grip | undefined
  /** Whether nothing on the overview is being dragged. */
  idle: boolean
}) {
  return RESIZE_GRIPS.map((grip) => {
    const { area, finger, flatFinger, cursor, mark } = GRIPS[grip]
    const seen =
      held === grip
        ? 'text-accent-text'
        : `text-text-tertiary ${idle ? 'group-hover/grip:text-accent-text' : ''} ${
            grip === 'corner'
              ? ''
              : `opacity-0 pointer-coarse:opacity-100 ${
                  idle
                    ? 'group-hover/widget:opacity-100 group-focus-visible/widget:opacity-100'
                    : ''
                }`
          }`
    return (
      <span
        key={grip}
        aria-hidden
        data-grip={grip}
        className={`group/grip absolute z-10 max-lg:hidden ${area} ${flat ? flatFinger : finger} ${
          idle ? cursor : ''
        }`}
      >
        <span className={`absolute transition-[color,opacity] ${mark} ${seen}`} />
      </span>
    )
  })
}
