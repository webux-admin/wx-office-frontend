import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { directionOf } from '../../lib/statistics'
import type { ComparedFigure } from '../../lib/types'
import { changeText } from '../dashboard/revenue'

const ARROWS = { up: ArrowUpRight, down: ArrowDownRight, level: ArrowRight } as const

/** The direction in a word, for whoever does not see the arrow. */
const DIRECTION_WORDS = {
  up: 'Mehr als im Vergleich',
  down: 'Weniger als im Vergleich',
  level: 'Gleich viel wie im Vergleich',
} as const

/**
 * One figure of a statistic beside the one it is compared with, and by how much it differs.
 *
 * <p>Every number comes from the server, the deviation included: the tile only writes it. The
 * direction is an arrow, a sign and a word for the screen reader — <b>never a colour alone</b>,
 * and no colour for good or bad at all: more Gutschriften are not better, and a period that
 * starts low because the invoices go out later is no failure.
 *
 * <p>Without a comparison the figure stands alone. Where the comparison is not above 0.00 the
 * server sends no percentage, and the tile shows the amount of the change without one.
 *
 * @param title what the figure is
 * @param figure the figure, its comparison and the deviation
 * @param compared whether the statistic was asked with a comparison at all
 * @param format writes a value
 * @param formatChange writes the deviation, with its sign
 * @param unit stands small before the value, for example the currency
 * @param missing what stands in place of a value the server did not send
 * @param children a line below, for what else belongs to the figure
 */
export function ComparedTile({
  title,
  figure,
  compared,
  format,
  formatChange,
  unit,
  missing = 'Keine Angabe',
  children,
}: {
  title: string
  figure: ComparedFigure
  compared: boolean
  format: (value: number) => string
  formatChange: (change: number) => string
  unit?: string
  missing?: string
  children?: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-5">
      <h3 className="text-small font-medium text-text-secondary">{title}</h3>
      {figure.value === undefined ? (
        <p className="text-control text-text-secondary">{missing}</p>
      ) : (
        <p className="flex flex-wrap items-baseline gap-x-1.5 text-text-primary">
          {unit !== undefined && <span className="text-small text-text-secondary">{unit}</span>}
          <span className="text-title font-semibold tracking-tight tabular-nums">
            {format(figure.value)}
          </span>
        </p>
      )}
      {compared && (
        <div className="text-small text-text-secondary">
          <ChangeMark figure={figure} formatChange={formatChange} />
          <p>
            Vergleich:{' '}
            <span className="whitespace-nowrap tabular-nums">
              {figure.comparison === undefined
                ? missing
                : `${unit === undefined ? '' : `${unit} `}${format(figure.comparison)}`}
            </span>
          </p>
        </div>
      )}
      {children !== undefined && <div className="text-small text-text-secondary">{children}</div>}
    </section>
  )
}

/**
 * By how much a figure differs from its comparison: an arrow, the direction in a word for the
 * screen reader, the amount with its sign and, where the server sent one, the percentage.
 *
 * <p>Shared by the tiles and the rows of a ranking, so the deviation reads the same everywhere —
 * <b>never a colour alone</b>.
 *
 * @param figure the figure with its deviation
 * @param formatChange writes the deviation, with its sign
 * @param className how the line is aligned where it stands, for example at the end of a cell
 * @returns nothing where there is no deviation to show
 */
export function ChangeMark({
  figure,
  formatChange,
  className = '',
}: {
  figure: ComparedFigure
  formatChange: (change: number) => string
  className?: string
}) {
  const direction = directionOf(figure)
  if (direction === undefined || figure.change === undefined) return null
  const Arrow = ARROWS[direction]
  return (
    <p
      className={`relative inline-flex flex-wrap items-center gap-x-1 font-medium text-text-primary ${className}`.trim()}
    >
      <Arrow size={14} aria-hidden />
      <span className="sr-only">{DIRECTION_WORDS[direction]}: </span>
      <span className="tabular-nums">{formatChange(figure.change)}</span>
      {figure.changePercent !== undefined && (
        <span className="tabular-nums">({changeText(figure.changePercent)})</span>
      )}
    </p>
  )
}
