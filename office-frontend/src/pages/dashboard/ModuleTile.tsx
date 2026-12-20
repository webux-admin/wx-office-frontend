import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Spinner } from '../../components/Spinner'
import type { Size } from '../../dashboard/grid'

/** What a tile looks like and where it leads. */
export type TileLook = {
  label: string
  /** What tells it apart on a single line, where nothing stands under the name. */
  fullName?: string
  icon: LucideIcon
  /** Background of the icon square, one of the module colours. */
  tone: string
  href: string
}

/**
 * A tile of the overview: the coloured square of a module, its name and one line under it, as a
 * link to the module.
 *
 * <p>Draws itself in the size it has. One row high it is a line — icon, name, number —, from two
 * rows on the square with the name under it, and from three rows on the same in large. Below
 * 1024 px every tile is the square in its usual size: two abreast share one height there, and a
 * line beside a large square would be lost in an empty box.
 */
export function ModuleTile({
  look,
  size,
  number,
  detail,
}: {
  look: TileLook
  size: Size
  /** What stands beside the name on a single line, left out where the tile counts nothing. */
  number?: ReactNode
  /** The line under the name, undefined while it is being read. */
  detail: string | undefined
}) {
  const compact = size.height === 1
  return (
    <Link
      to={look.href}
      aria-busy={detail === undefined}
      className="@container block h-full rounded-[var(--radius-lg)] border border-line-subtle bg-surface transition hover:-translate-y-0.5 hover:shadow-card"
    >
      {compact && (
        <div className="h-full max-lg:hidden">
          <CompactFace look={look} number={number} detail={detail} />
        </div>
      )}
      <div className={`h-full ${compact ? 'lg:hidden' : ''}`}>
        <SquareFace look={look} detail={detail ?? <Spinner size={12} />} large={size.height >= 3} />
      </div>
    </Link>
  )
}

/** The coloured square over the name, as the overview has always shown it, or that in large. */
function SquareFace({
  look,
  detail,
  large,
}: {
  look: TileLook
  detail: ReactNode
  large: boolean
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-3 py-6 text-center lg:py-0">
      <span
        className={`grid size-14 place-items-center rounded-[var(--radius-lg)] text-on-accent ${
          large ? 'lg:size-20' : ''
        } ${look.tone}`}
      >
        <look.icon className={`size-5.5 ${large ? 'lg:size-8' : ''}`} aria-hidden />
      </span>
      <h2
        className={`mt-4 max-w-full truncate text-heading font-semibold tracking-tight ${
          large ? 'lg:text-title lg:leading-7' : ''
        }`}
      >
        {look.label}
      </h2>
      <p
        className={`mt-1 max-w-full truncate text-body text-text-secondary ${
          large ? 'lg:text-heading' : ''
        }`}
      >
        {detail}
      </p>
    </div>
  )
}

/**
 * One line: icon, name and the number, where there is one. In a very narrow tile the number goes
 * under the name and the icon gives way to both.
 *
 * <p>The detail does not fit on the line; it stands in the tooltip and is read out.
 */
function CompactFace({
  look,
  number,
  detail,
}: {
  look: TileLook
  number: ReactNode
  detail: string | undefined
}) {
  return (
    <div
      title={detail === undefined ? undefined : `${look.label}: ${detail}`}
      className="flex h-full items-center gap-2.5 px-3"
    >
      <span
        className={`hidden size-8 shrink-0 place-items-center rounded-[var(--radius-md)] text-on-accent @[8rem]:grid ${look.tone}`}
      >
        <look.icon size={16} aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col @[11rem]:flex-row @[11rem]:items-baseline @[11rem]:justify-between @[11rem]:gap-2">
        <h2 className="truncate text-body font-semibold">{look.fullName ?? look.label}</h2>
        {number !== undefined && (
          <span aria-hidden={detail !== undefined} className="text-body text-text-secondary">
            {number}
          </span>
        )}
        {detail !== undefined && <span className="sr-only">{detail}</span>}
      </div>
    </div>
  )
}
