import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { besidePlacement, type Box } from '../lib/besidePlacement'
import {
  barChartLayout,
  barPath,
  chartBounds,
  namedPeriods,
  periodAfterKey,
  periodAt,
  type BarChartLayout,
  type BarValues,
} from '../lib/chart'
import { remInPixels } from '../lib/dropdownPlacement'
import { useElementSize } from './useElementSize'

/** One period of a bar chart, with everything that is said about it. */
export type ChartPeriod = BarValues & {
  /** Tells it apart from the others; never shown. */
  key: string
  /** Its full name, for the box with the figures and for the table. */
  name: string
  /** Its name under the axis, as short as it can be. */
  short: string
  /** What else there is to say about it, for example how many records are behind it. */
  note?: string
  /** It is not over yet. Its bar is hatched, so nobody takes it for a fall. */
  incomplete?: boolean
}

/** The colour of each series, by its place. A third one is a question for the form of the chart. */
const TONES = [
  { fill: 'fill-chart-1', swatch: 'bg-chart-1' },
  { fill: 'fill-chart-2', swatch: 'bg-chart-2' },
] as const

/** The sizes of the chart, in rem, so it grows with the type around it. */
const REM = {
  maxBar: 1.5,
  overhang: 0.1875,
  gap: 0.125,
  minBar: 0.125,
  tickDistance: 2,
  radius: 0.25,
  /** Above the plot, so the highest line and its label are not cut off. */
  top: 0.5,
  /** Under the plot, for the names of the periods. */
  bottom: 1.375,
  /** A digit of an axis label, with a little to spare. */
  character: 0.4375,
  /** Between the labels of the scale and the plot. */
  axisGap: 0.5,
  /** Narrower than this, the labels of the scale would take the room of the bars. */
  axisFrom: 16,
  comparison: 0.125,
  /** The edge around the comparison, which keeps it apart from a bar it crosses. */
  edge: 0.0625,
  hatch: 0.375,
  tooltipGap: 0.5,
} as const

/**
 * One bar per period, with what it is measured against as a line across it.
 *
 * <p>Knows nothing of what it shows: the caller hands in the values, their names and how a number
 * is written. Several series stand on one another, values below zero hang under the zero line.
 *
 * <p>The exact figures can be had in three ways: the pointer anywhere over a period, the arrow keys
 * once the chart has the focus, and a table for the screen reader, which also stands there while
 * the chart has no room to be drawn. It fills the box around it and measures itself (frontend
 * ADR-0115).
 */
export function BarChart({
  label,
  periodLabel,
  series,
  comparison,
  incomplete,
  periods,
  format,
  formatTick,
  unit,
  empty,
}: {
  /** What the chart shows, read out as its name. */
  label: string
  /** What one bar stands for, for example «Monat». */
  periodLabel: string
  /** The name of each series, at most two. */
  series: readonly string[]
  /** What the line across a bar is, for example «Vorjahr». Left out, there is none. */
  comparison?: string
  /** What a hatched bar is, for example «Laufender Monat». */
  incomplete?: string
  periods: readonly ChartPeriod[]
  /** Writes a value out in full, with its unit. */
  format: (value: number) => string
  /** Writes a round value beside its line, as short as it can be. */
  formatTick: (value: number) => string
  /** What a value cannot be split below, for example 1 for a count. The scale keeps to it. */
  unit?: number
  /** What stands in the chart when there is nothing but zeros. */
  empty: string
}) {
  const hatchId = useId()
  const plot = useRef<HTMLDivElement>(null)
  const [measure, size] = useElementSize()
  /** The period whose figures are open, and whether the keyboard asked for them. */
  const [shown, setShown] = useState<{ index: number; spoken: boolean }>()

  const rem = remInPixels()
  const { lowest, highest } = chartBounds(periods)
  const onlyZeros = lowest === 0 && highest === 0
  const drawn = size === undefined ? undefined : sized(periods, size, rem, formatTick, unit)
  const active = shown === undefined ? undefined : periods[shown.index]

  const hide = () => setShown(undefined)
  /** Where a period is on screen right now, in pixels of the window. */
  const boxOf = (index: number): Box | undefined => {
    const box = plot.current?.getBoundingClientRect()
    if (box === undefined) return undefined
    const width = box.width / periods.length
    return { left: box.left + index * width, top: box.top, width, height: box.height }
  }

  const isShown = shown !== undefined
  useEffect(() => {
    if (!isShown) return
    // A finger has no way to leave the chart, so a touch beside it closes the box.
    const onPointerDown = (event: Event) => {
      if (event.target instanceof Node && plot.current?.contains(event.target)) return
      setShown(undefined)
    }
    // The pointer no longer is where it was. What the keyboard opened goes along with the chart:
    // the browser scrolls by itself when the focus gets here.
    const onScroll = () => setShown((now) => (now?.spoken ? { ...now } : undefined))
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [isShown])

  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const index = periodAt(event.clientX - box.left, box.width, periods.length)
    if (index === undefined) hide()
    else if (index !== shown?.index) setShown({ index, spoken: false })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape' && shown !== undefined) {
      // Taken here, so nothing around reads the same press as «cancel».
      event.preventDefault()
      event.stopPropagation()
      hide()
      return
    }
    const next = periodAfterKey(event.key, shown?.index, periods.length)
    if (next === undefined) return
    event.preventDefault()
    setShown({ index: next, spoken: true })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FiguresTable
        {...{ label, periodLabel, series, comparison, incomplete, periods, format }}
      />
      {!onlyZeros && (
        <Legend
          {...{ series, hatchId }}
          // Only what is drawn: a comparison of zero has no line.
          comparison={periods.some((period) => period.comparison) ? comparison : undefined}
          incomplete={periods.some((period) => period.incomplete) ? incomplete : undefined}
        />
      )}
      <div ref={measure} className="relative min-h-0 flex-1">
        {size !== undefined && drawn !== undefined && (
          <>
            <svg
              aria-hidden
              width={size.width}
              height={size.height}
              // The name of the last period may reach out a little over its narrow bar.
              className="absolute inset-0 overflow-visible text-caption"
            >
              <Hatch id={hatchId} rem={rem} />
              <Plot
                {...{ periods, drawn, rem, hatchId, formatTick }}
                active={shown?.index}
              />
            </svg>
            <div
              ref={plot}
              role="group"
              tabIndex={0}
              aria-label={`${label}. Mit den Pfeiltasten von ${periodLabel} zu ${periodLabel}.`}
              onPointerMove={onPointer}
              onPointerDown={onPointer}
              onPointerLeave={(event) => {
                if (event.pointerType !== 'touch') hide()
              }}
              onFocus={() => {
                if (shown === undefined && periods.length > 0) {
                  setShown({ index: periods.length - 1, spoken: true })
                }
              }}
              onBlur={hide}
              onKeyDown={onKeyDown}
              style={{
                left: drawn.left,
                top: drawn.top,
                width: drawn.width,
                height: drawn.height,
              }}
              className="absolute rounded-[var(--radius-xs)]"
            />
            {onlyZeros && (
              <p className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-small text-text-secondary">
                {empty}
              </p>
            )}
          </>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {shown?.spoken && active !== undefined
          ? spokenFigures(active, series, comparison, incomplete, format)
          : ''}
      </p>
      {shown !== undefined && active !== undefined && (
        <Figures anchor={() => boxOf(shown.index)} gap={REM.tooltipGap * rem}>
          <p className="font-medium text-text-primary">{active.name}</p>
          <dl className="mt-1.5 grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1">
            {series.map((name, index) => (
              <Figure
                key={name}
                name={name}
                value={format(active.values[index] ?? 0)}
                mark={<span className={`size-2 rounded-[20%] ${toneOf(index).swatch}`} />}
              />
            ))}
            {comparison !== undefined && active.comparison !== undefined && (
              <Figure
                name={comparison}
                value={format(active.comparison)}
                mark={<span className="h-0.5 w-2.5 rounded-[var(--radius-full)] bg-chart-comparison" />}
              />
            )}
          </dl>
          {notesOf(active, incomplete).map((note) => (
            <p key={note} className="mt-1.5 text-caption text-text-secondary">
              {note}
            </p>
          ))}
        </Figures>
      )}
    </div>
  )
}

/** What the chart draws in its box: the plot, and the room left of it for the scale. */
type Drawn = BarChartLayout & {
  left: number
  top: number
  width: number
  height: number
  withScale: boolean
  /** One entry per period, true where its name stands under the axis. */
  named: boolean[]
}

/** Fits the chart into its box, undefined where no bar would be left to see. */
function sized(
  periods: readonly ChartPeriod[],
  size: { width: number; height: number },
  rem: number,
  formatTick: (value: number) => string,
  unit: number | undefined,
): Drawn | undefined {
  const height = size.height - (REM.top + REM.bottom) * rem
  if (height <= 0) return undefined
  const measures = {
    maxBar: REM.maxBar * rem,
    overhang: REM.overhang * rem,
    gap: REM.gap * rem,
    minBar: REM.minBar * rem,
    tickDistance: REM.tickDistance * rem,
  }
  const layoutFor = (width: number) => barChartLayout(periods, { width, height }, measures, unit)
  const withScale = size.width >= REM.axisFrom * rem
  // The width of the labels depends on the round values, and those on the height alone.
  const longest = Math.max(
    ...layoutFor(size.width).ticks.map(({ value }) => formatTick(value).length),
  )
  const left = withScale ? (longest * REM.character + REM.axisGap) * rem : 0
  const width = size.width - left
  const widestName = Math.max(0, ...periods.map(({ short }) => short.length))
  return {
    ...layoutFor(width),
    left,
    top: REM.top * rem,
    width,
    height,
    withScale,
    named: namedPeriods(
      periods.length,
      width / Math.max(1, periods.length),
      (widestName + 1) * REM.character * rem,
    ),
  }
}

/** The scale, the bars and the names under them. */
function Plot({
  periods,
  drawn,
  active,
  rem,
  hatchId,
  formatTick,
}: {
  periods: readonly ChartPeriod[]
  drawn: Drawn
  active: number | undefined
  rem: number
  hatchId: string
  formatTick: (value: number) => string
}) {
  const { left, top, width, height, ticks, zero, columns, withScale, named } = drawn
  const highlighted = active === undefined ? undefined : columns[active]
  const thickness = REM.comparison * rem
  const edge = REM.edge * rem
  return (
    <g transform={`translate(${left},${top})`}>
      {ticks.map(({ value, y }) => (
        <g key={value}>
          {value !== 0 && (
            <line
              x2={width}
              y1={y}
              y2={y}
              shapeRendering="crispEdges"
              className="stroke-line-subtle"
            />
          )}
          {withScale && (
            <text
              x={-REM.axisGap * rem}
              y={y}
              textAnchor="end"
              dominantBaseline="central"
              className="fill-text-secondary"
            >
              {formatTick(value)}
            </text>
          )}
        </g>
      ))}
      {highlighted !== undefined && (
        <rect
          x={highlighted.band.x}
          width={highlighted.band.width}
          height={height}
          rx={REM.radius * rem}
          className="fill-sunken"
        />
      )}
      {columns.map(({ segments }, index) =>
        segments.map((segment) => (
          <path
            key={`${periods[index].key}-${segment.series}`}
            d={barPath(segment, REM.radius * rem)}
            {...(periods[index].incomplete
              ? { fill: `url(#${hatchId}-${segment.series})` }
              : { className: toneOf(segment.series).fill })}
          />
        )),
      )}
      <line
        x2={width}
        y1={zero}
        y2={zero}
        shapeRendering="crispEdges"
        className="stroke-text-tertiary"
      />
      {columns.map(({ comparison }, index) =>
        comparison === undefined ? null : (
          <g key={periods[index].key}>
            {/* An edge in the colour of the card keeps the line apart from the bar it crosses. */}
            <rect
              x={comparison.x}
              y={comparison.y - thickness / 2 - edge}
              width={comparison.width}
              height={thickness + 2 * edge}
              className={index === active ? 'fill-sunken' : 'fill-surface'}
            />
            <rect
              x={comparison.x}
              y={comparison.y - thickness / 2}
              width={comparison.width}
              height={thickness}
              rx={thickness / 2}
              className="fill-chart-comparison"
            />
          </g>
        ),
      )}
      {columns.map(({ band }, index) =>
        named[index] ? (
          <text
            key={periods[index].key}
            x={band.x + band.width / 2}
            y={height + (REM.bottom - 0.5) * rem}
            textAnchor="middle"
            className={index === active ? 'fill-text-primary' : 'fill-text-secondary'}
          >
            {periods[index].short}
          </text>
        ) : null,
      )}
    </g>
  )
}

/** The hatching of a period that is not over, one for each series. */
function Hatch({ id, rem }: { id: string; rem: number }) {
  const distance = REM.hatch * rem
  return (
    <defs>
      {TONES.map(({ fill }, index) => (
        <pattern
          key={fill}
          id={`${id}-${index}`}
          patternUnits="userSpaceOnUse"
          width={distance}
          height={distance}
          patternTransform="rotate(45)"
        >
          <rect width={distance} height={distance} opacity={0.2} className={fill} />
          <rect width={distance * 0.45} height={distance} className={fill} />
        </pattern>
      ))}
    </defs>
  )
}

function toneOf(series: number): (typeof TONES)[number] {
  return TONES[series % TONES.length]
}

/** What the marks stand for. A chart with one mark needs none: its title says it. */
function Legend({
  series,
  comparison,
  incomplete,
  hatchId,
}: {
  series: readonly string[]
  comparison: string | undefined
  incomplete: string | undefined
  hatchId: string
}) {
  if (series.length < 2 && comparison === undefined && incomplete === undefined) return null
  return (
    <ul
      aria-hidden
      className="flex shrink-0 flex-wrap gap-x-4 gap-y-0.5 pb-1 text-caption leading-4 text-text-secondary"
    >
      {series.map((name, index) => (
        <LegendEntry
          key={name}
          name={name}
          mark={<span className={`size-2.5 rounded-[20%] ${toneOf(index).swatch}`} />}
        />
      ))}
      {comparison !== undefined && (
        <LegendEntry
          name={comparison}
          mark={<span className="h-0.5 w-3 rounded-[var(--radius-full)] bg-chart-comparison" />}
        />
      )}
      {incomplete !== undefined && (
        <LegendEntry
          name={incomplete}
          mark={
            <svg className="size-2.5">
              <rect width="100%" height="100%" rx="20%" fill={`url(#${hatchId}-0)`} />
            </svg>
          }
        />
      )}
    </ul>
  )
}

function LegendEntry({ name, mark }: { name: string; mark: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      {mark}
      {name}
    </li>
  )
}

/** The box with the figures of one period, beside it and above everything else on the page. */
function Figures({
  anchor,
  gap,
  children,
}: {
  /** Where the period is on screen, asked each time the box is placed. */
  anchor: () => Box | undefined
  gap: number
  children: ReactNode
}) {
  // A new function with every render, so the box finds its place again each time.
  const place = (element: HTMLDivElement | null) => {
    const box = anchor()
    if (element === null || box === undefined) return
    const { left, top } = besidePlacement(
      box,
      element.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight },
      gap,
    )
    element.style.left = `${left}px`
    element.style.top = `${top}px`
  }
  return createPortal(
    <div
      ref={place}
      // The table and the live region say the same; read here it would come twice.
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-[60] max-w-tooltip rounded-[var(--radius-md)] border border-line bg-surface px-3 py-2.5 text-small text-text-secondary shadow-lifted"
    >
      {children}
    </div>,
    document.body,
  )
}

/** One line of the box: the mark, its name and the value, right-aligned under the others. */
function Figure({ name, value, mark }: { name: string; value: string; mark: ReactNode }) {
  return (
    <>
      <span className="grid place-items-center">{mark}</span>
      <dt>{name}</dt>
      <dd className="text-right font-mono tabular-nums text-text-primary">{value}</dd>
    </>
  )
}

/** What is said under the figures of a period. */
function notesOf({ note, incomplete }: ChartPeriod, incompleteText: string | undefined): string[] {
  return [note, incomplete ? incompleteText : undefined].filter((text) => text !== undefined)
}

/** The figures of one period as a sentence, for the screen reader that follows the arrow keys. */
function spokenFigures(
  period: ChartPeriod,
  series: readonly string[],
  comparison: string | undefined,
  incomplete: string | undefined,
  format: (value: number) => string,
): string {
  return [
    period.name,
    ...series.map((name, index) => `${name} ${format(period.values[index] ?? 0)}`),
    ...(comparison === undefined || period.comparison === undefined
      ? []
      : [`${comparison} ${format(period.comparison)}`]),
    ...notesOf(period, incomplete),
  ].join(', ')
}

/** The same figures as a table, for whoever does not see the bars. */
function FiguresTable({
  label,
  periodLabel,
  series,
  comparison,
  incomplete,
  periods,
  format,
}: {
  label: string
  periodLabel: string
  series: readonly string[]
  comparison: string | undefined
  incomplete: string | undefined
  periods: readonly ChartPeriod[]
  format: (value: number) => string
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">{periodLabel}</th>
            {series.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
            {comparison !== undefined && <th scope="col">{comparison}</th>}
            <th scope="col">Bemerkung</th>
          </tr>
        </thead>
        <tbody>
          {periods.map((period) => (
            <tr key={period.key}>
              <th scope="row">{period.name}</th>
              {series.map((name, index) => (
                <td key={name}>{format(period.values[index] ?? 0)}</td>
              ))}
              {comparison !== undefined && (
                <td>{period.comparison === undefined ? '' : format(period.comparison)}</td>
              )}
              <td>{notesOf(period, incomplete).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
