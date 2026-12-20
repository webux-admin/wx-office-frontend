import type { CSSProperties, KeyboardEvent } from 'react'
import type { Step } from '../../dashboard/draft'
import { placeText } from '../../dashboard/describe'
import {
  GRID_COLUMNS,
  GRID_GAP_REM,
  ROW_HEIGHT_REM,
  rowCount,
  type Placement,
} from '../../dashboard/grid'
import type { Widget } from './catalogue'
import { WidgetMenu } from './WidgetMenu'

/** Styles that hand custom properties to the stylesheet, which `CSSProperties` does not know. */
type StyleWithVariables = CSSProperties & Record<`--${string}`, string>

/** What the grid needs to let its widgets be moved. */
export type Adjusting = {
  /** The id of the sentence that explains the keys. */
  helpId: string
  canStep: (key: string, step: Step) => boolean
  onStep: (key: string, step: Step) => void
  onRemove: (key: string) => void
}

/** Free rows under the last widget while adjusting, so there is always somewhere to go. */
const SPARE_ROWS = 2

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
 * reading order, tiles two abreast and lists over the full width: twelve columns on a telephone
 * would be twelve slivers. Both come from one tree and the stylesheet, so nothing is drawn twice
 * and no window width has to be watched.
 *
 * <p>The widgets stand in the tree in reading order too, which is the order Tab goes through.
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
  const spareRow: StyleWithVariables = {
    '--widget-rows': `${rowCount(placements) + 1} / span ${SPARE_ROWS}`,
  }

  return (
    <div
      style={GRID_STYLE}
      className="relative grid grid-cols-2 gap-(--dashboard-gap) lg:auto-rows-(--dashboard-row) lg:grid-cols-12"
    >
      {adjusting !== undefined && (
        <>
          <Cells />
          <div aria-hidden style={spareRow} className="hidden lg:row-(--widget-rows) lg:block" />
        </>
      )}
      {placements.map((placement, index) => {
        const widget = widgets.get(placement.key)
        return widget === undefined ? null : (
          <WidgetFrame
            key={placement.key}
            tenantId={tenantId}
            widget={widget}
            placement={placement}
            enterIndex={entering && widget.kind === 'tile' ? index : undefined}
            adjusting={adjusting}
          />
        )
      })}
    </div>
  )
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

/**
 * One widget in its place. While the overview is adjusted it is a thing to be moved: its links are
 * mute, the arrow keys move it and its menu offers the same.
 */
function WidgetFrame({
  tenantId,
  widget,
  placement,
  enterIndex,
  adjusting,
}: {
  tenantId: number
  widget: Widget
  placement: Placement
  /** When it comes in, counted from 0. Left out, it is simply there. */
  enterIndex?: number
  adjusting?: Adjusting
}) {
  const { key, column, row, width, height } = placement
  const style: StyleWithVariables = {
    '--widget-columns': `${column + 1} / span ${width}`,
    '--widget-rows': `${row + 1} / span ${height}`,
    ...(enterIndex === undefined ? {} : { '--widget-index': `${enterIndex}` }),
  }
  const className = `${enterIndex === undefined ? '' : 'dashboard-enter'} relative min-w-0 rounded-[var(--radius-lg)] lg:col-(--widget-columns) lg:row-(--widget-rows) ${
    widget.kind === 'list' ? `max-lg:col-span-2 ${listInset(placement, adjusting !== undefined)}` : ''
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

  return (
    <div
      data-widget={key}
      style={style}
      tabIndex={0}
      role="group"
      aria-label={`${widget.name}, ${placeText(placement)}`}
      aria-describedby={adjusting.helpId}
      onKeyDown={onKeyDown}
      className={`${className} group/widget scroll-my-6 cursor-default bg-canvas outline-offset-4`}
    >
      {content}
      <span
        aria-hidden
        className="pointer-events-none absolute -inset-1 rounded-[var(--radius-lg)] border border-dashed border-text-tertiary/60 group-focus-visible/widget:border-transparent"
      />
      <WidgetMenu
        name={widget.name}
        canStep={(step) => adjusting.canStep(key, step)}
        onStep={(step) => adjusting.onStep(key, step)}
        onRemove={() => adjusting.onRemove(key)}
      />
    </div>
  )
}
