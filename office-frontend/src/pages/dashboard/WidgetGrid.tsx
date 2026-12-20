import { useRef, type CSSProperties, type KeyboardEvent } from 'react'
import { SPARE_ROWS, type Grip } from '../../dashboard/dragging'
import { widgetOf, type Draft, type Step } from '../../dashboard/draft'
import { placeText } from '../../dashboard/describe'
import {
  GRID_COLUMNS,
  GRID_GAP_REM,
  ROW_HEIGHT_REM,
  rowCount,
  type Placement,
} from '../../dashboard/grid'
import type { Box } from '../../lib/besidePlacement'
import type { Widget } from './catalogue'
import { ResizeGrips } from './ResizeGrips'
import { useWidgetDrag } from './useWidgetDrag'
import { WidgetMenu } from './WidgetMenu'

/** Styles that hand custom properties to the stylesheet, which `CSSProperties` does not know. */
type StyleWithVariables = CSSProperties & Record<`--${string}`, string>

/** What the grid needs to let its widgets be moved. */
export type Adjusting = {
  /** The id of the sentence that explains how to move a widget. */
  helpId: string
  /** The arrangement being worked on. */
  draft: Draft
  /** Whether it is being stored, when nothing can be dragged any more. */
  saving: boolean
  canStep: (key: string, step: Step) => boolean
  onStep: (key: string, step: Step) => void
  onRemove: (key: string) => void
  /** A widget was let go at another place or in another size; the draft has that in it. */
  onDrop: (key: string, changed: Draft) => void
}

/** What the pointer looks like while it holds a widget. */
const CURSOR_OF: Record<Grip, string> = {
  move: 'cursor-grabbing',
  right: 'cursor-ew-resize',
  bottom: 'cursor-ns-resize',
  corner: 'cursor-nwse-resize',
}

/** The arrow keys, as steps of one cell: alone they move, with Shift they change the size. */
const ARROWS: Partial<Record<string, { columns: number; rows: number }>> = {
  ArrowLeft: { columns: -1, rows: 0 },
  ArrowRight: { columns: 1, rows: 0 },
  ArrowUp: { columns: 0, rows: -1 },
  ArrowDown: { columns: 0, rows: 1 },
}

const GRID_STYLE: StyleWithVariables = {
  '--dashboard-row': `${ROW_HEIGHT_REM}rem`,
  '--dashboard-gap': `${GRID_GAP_REM}rem`,
}

/**
 * The widgets on their grid.
 *
 * <p>From 1024 px on every widget lies in its cells. Below, the same widgets follow one another in
 * reading order, tiles two abreast and everything else over the full width: twelve columns on a
 * telephone would be twelve slivers. Both come from one tree and the stylesheet, so nothing is
 * drawn twice and no window width has to be watched.
 *
 * <p>The widgets stand in the tree in reading order too, which is the order Tab goes through.
 * During a drag they keep the order from before it: the new one counts once the widget is let go.
 */
export function WidgetGrid({
  tenantId,
  placements,
  widgets,
  entering,
  adjusting,
}: {
  tenantId: number
  /** Where everything lies, in reading order. */
  placements: readonly Placement[]
  /** The widgets to draw, by their key. */
  widgets: ReadonlyMap<string, Widget>
  /** Whether the tiles come in one after the other, which they do only when the page opens. */
  entering: boolean
  /** Left out, the overview is only looked at. */
  adjusting?: Adjusting
}) {
  const board = useRef<HTMLDivElement>(null)
  const { drag: underWay, onPointerDown } = useWidgetDrag(
    board,
    adjusting === undefined || adjusting.saving ? null : adjusting.draft,
    (key) => widgets.get(key)?.limits,
    (key, changed) => adjusting?.onDrop(key, changed),
  )
  const drag = adjusting === undefined ? null : underWay
  const landing = drag?.grip === 'move' ? widgetOf(drag.preview, drag.key) : undefined
  // Every place a widget can be dropped at stays on the page, also while the lowest one is held.
  const rows = Math.max(rowCount(placements), rowCount(drag?.preview.placements ?? []))
  const spareRow: StyleWithVariables = {
    '--widget-rows': `${rows + 1} / span ${SPARE_ROWS}`,
  }

  return (
    <div
      ref={board}
      onPointerDown={onPointerDown}
      style={{ ...GRID_STYLE, minHeight: drag?.keptHeight }}
      className={`relative grid grid-cols-2 gap-(--dashboard-gap) lg:auto-rows-(--dashboard-row) lg:grid-cols-12 ${
        // A press that misses a widget by a hair must not select the text of the page instead, and
        // the browser must not scroll after a widget that gives way.
        adjusting === undefined ? '' : 'select-none [overflow-anchor:none]'
      } ${drag === null ? '' : CURSOR_OF[drag.grip]}`}
    >
      {adjusting !== undefined && (
        <>
          <Cells />
          <div aria-hidden style={spareRow} className="hidden lg:row-(--widget-rows) lg:block" />
        </>
      )}
      {landing !== undefined && <Landing placement={landing} />}
      {placements.map((placement, index) => {
        const widget = widgets.get(placement.key)
        return widget === undefined ? null : (
          <WidgetFrame
            key={placement.key}
            tenantId={tenantId}
            widget={widget}
            placement={placement}
            enterIndex={entering && isTile(widget) ? index : undefined}
            adjusting={adjusting}
            dragging={
              drag === null
                ? undefined
                : {
                    grip: drag.key === placement.key ? drag.grip : undefined,
                    taken: drag.taken,
                    placement: widgetOf(drag.preview, placement.key) ?? placement,
                  }
            }
          />
        )
      })}
    </div>
  )
}

/** Whether a widget is a square with a name, two of which stand abreast on a small screen. */
function isTile({ kind }: Widget): boolean {
  return kind === 'tile' || kind === 'shortcut'
}

/** The cells a dragged widget snaps to when it is let go. */
function Landing({ placement }: { placement: Placement }) {
  return (
    <div
      aria-hidden
      data-landing
      style={cellsOf(placement)}
      className="relative hidden lg:col-(--widget-columns) lg:row-(--widget-rows) lg:block"
    >
      <span className="dashboard-landing" />
    </div>
  )
}

/** The cells of a widget, for the stylesheet, which counts from 1. */
function cellsOf({ column, row, width, height }: Placement): StyleWithVariables {
  return {
    '--widget-columns': `${column + 1} / span ${width}`,
    '--widget-rows': `${row + 1} / span ${height}`,
  }
}

/** The empty cells behind the widgets, so it shows where one can go. */
function Cells() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 hidden grid-cols-12 gap-x-(--dashboard-gap) lg:grid"
    >
      {Array.from({ length: GRID_COLUMNS }, (_, column) => (
        <span key={column} className="dashboard-cells" />
      ))}
    </div>
  )
}

/**
 * How far the lines of a list stay off the sides of its cells.
 *
 * <p>A list has no frame of its own, so it keeps half a gap to whatever may lie beside it, and on
 * the edge of the overview it lines up with everything else. While the overview is adjusted it has
 * a frame, and keeps off both sides of that.
 */
function listInset({ column, width }: Placement, framed: boolean): string {
  if (framed) return 'px-2'
  return `${column > 0 ? 'lg:pl-2' : ''} ${column + width < GRID_COLUMNS ? 'lg:pr-2' : ''}`
}

/** What a drag under way means for one widget. */
type Dragging = {
  /** What this widget is held by, undefined for all the others. */
  grip: Grip | undefined
  /** Where the held widget was taken, in pixels of the window. */
  taken: Box
  /** Where this one lies as long as the drag stays there: giving way, or in its new size. */
  placement: Placement
}

/**
 * One widget in its place. While the overview is adjusted it is a thing to be moved: its links are
 * mute, it can be dragged and resized, the arrow keys do the same and so does its menu.
 *
 * <p>A widget being moved leaves the grid and floats in the window, so it stays under the pointer
 * while the page scrolls and never makes the page any longer.
 */
function WidgetFrame({
  tenantId,
  widget,
  placement: settled,
  enterIndex,
  adjusting,
  dragging,
}: {
  tenantId: number
  widget: Widget
  /** Where it lies, apart from a drag under way. */
  placement: Placement
  /** When it comes in, counted from 0. Left out, it is simply there. */
  enterIndex?: number
  adjusting?: Adjusting
  /** Left out, nothing is being dragged. */
  dragging?: Dragging
}) {
  const { key } = settled
  const floating = dragging?.grip === 'move'
  const placement = dragging === undefined || floating ? settled : dragging.placement
  const { width, height } = placement
  const style: StyleWithVariables = {
    ...cellsOf(placement),
    ...(enterIndex === undefined ? {} : { '--widget-index': `${enterIndex}` }),
    ...(floating ? floatingAt(dragging.taken) : {}),
  }
  const className = `${enterIndex === undefined ? '' : 'dashboard-enter'} relative min-w-0 rounded-[var(--radius-lg)] lg:col-(--widget-columns) lg:row-(--widget-rows) ${
    isTile(widget) ? '' : 'max-lg:col-span-2'
  } ${
    widget.kind === 'list' ? listInset(placement, adjusting !== undefined) : ''
  }`
  // `inert` takes the content off the pointer, the keyboard and the screen reader at once. The
  // wrapper stands there in both states, so switching over mounts and asks nothing again.
  const content = (
    <div className="h-full" inert={adjusting !== undefined}>
      {widget.draw({ tenantId, size: { width, height } })}
    </div>
  )

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys pressed in the menu bubble up to here as well and mean something else there.
    if (adjusting === undefined || event.target !== event.currentTarget) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const step = ARROWS[event.key]
    if (step === undefined) return
    event.preventDefault()
    adjusting.onStep(
      key,
      event.shiftKey ? { grow: { width: step.columns, height: step.rows } } : { move: step },
    )
  }

  if (adjusting === undefined) {
    return (
      <div data-widget={key} style={style} className={className}>
        {content}
      </div>
    )
  }

  const resizing = dragging?.grip !== undefined && !floating
  return (
    <div
      data-widget={key}
      style={style}
      tabIndex={0}
      role="group"
      // Where it lies and not where it is being dragged: a reader would say every cell of the way.
      aria-label={`${widget.name}, ${placeText(settled)}`}
      aria-describedby={adjusting.helpId}
      onKeyDown={onKeyDown}
      className={`${className} group/widget scroll-my-6 bg-canvas outline-offset-4 lg:touch-none ${
        dragging === undefined ? 'lg:cursor-grab' : ''
      } ${floating || resizing ? 'z-20 outline-none' : ''} ${floating ? 'shadow-lifted' : ''}`}
    >
      {content}
      <span
        aria-hidden
        className={`pointer-events-none absolute rounded-[var(--radius-lg)] border ${
          floating
            ? 'inset-0 border-text-tertiary/60'
            : resizing
              ? '-inset-1 border-accent-text'
              : '-inset-1 border-dashed border-text-tertiary/60 group-focus-visible/widget:border-transparent'
        }`}
      />
      {!floating && (
        <>
          <ResizeGrips flat={height === 1} held={dragging?.grip} idle={dragging === undefined} />
          <WidgetMenu
            name={widget.name}
            canStep={(step) => adjusting.canStep(key, step)}
            onStep={(step) => adjusting.onStep(key, step)}
            onRemove={() => adjusting.onRemove(key)}
          />
        </>
      )}
    </div>
  )
}

/** Out of the grid and into the window, where the widget was taken. The pointer does the rest. */
function floatingAt({ left, top, width, height }: Box): CSSProperties {
  return { position: 'fixed', left, top, width, height }
}
