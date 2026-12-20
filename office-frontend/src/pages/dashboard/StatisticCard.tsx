import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/Button'
import { Spinner } from '../../components/Spinner'
import { Tooltip } from '../../components/Tooltip'
import type { ListState } from './WidgetList'

/**
 * The card of a statistic on the overview: what it shows, what exactly that means, and the figures
 * once they are here. It keeps its place whatever it has to say: while it loads, when there is
 * nothing to count and when the server did not answer.
 *
 * <p>With a place to go, the whole card leads there. Only the link in the heading is one; its area
 * is stretched under everything else, so what answers to the pointer itself — the hint, a chart —
 * lies above it.
 */
export function StatisticCard<Data>({
  title,
  explanation,
  href,
  state,
  data,
  aside,
  children,
}: {
  title: string
  /** What the figures count and what they do not. */
  explanation: string
  /** The list behind the figures; left out where there is none that shows the same. */
  href?: string
  /** Still asking, failed, or here. */
  state: ListState
  /** The answer; undefined while there is none. */
  data: Data | undefined
  /** What stands at the other end of the heading. */
  aside?: ReactNode
  /** Draws the answer. */
  children: (data: Data) => ReactNode
}) {
  return (
    <section
      aria-label={title}
      aria-busy={state.isPending}
      className={`@container relative flex h-full min-h-0 flex-col rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-4 ${
        href === undefined ? '' : 'transition-shadow hover:shadow-card'
      }`}
    >
      <div className="flex min-h-5 shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 className="text-body leading-4 font-semibold">
            {href === undefined ? (
              title
            ) : (
              <Link
                to={href}
                className="transition-colors after:absolute after:inset-0 after:rounded-[var(--radius-lg)] hover:text-accent-text"
              >
                {title}
              </Link>
            )}
          </h2>
          <span className="relative inline-grid">
            <Tooltip label={`Was «${title}» zählt`} text={explanation} />
          </span>
        </div>
        {aside}
      </div>
      {data !== undefined ? (
        children(data)
      ) : state.isPending ? (
        <p className="mt-3 text-text-tertiary">
          <Spinner size={14} label={`«${title}» wird geladen`} />
        </p>
      ) : (
        <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 self-start">
          <p role="alert" className="text-body text-danger">
            Die Zahlen liessen sich nicht laden.
          </p>
          <Button variant="ghost" onClick={() => void state.refetch()}>
            Erneut versuchen
          </Button>
        </div>
      )}
    </section>
  )
}

/** What a statistic says instead of its figures when there is nothing to count. */
export function NothingToCount({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-body text-text-secondary">{children}</p>
}
