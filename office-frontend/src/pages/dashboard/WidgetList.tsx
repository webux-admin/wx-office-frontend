import type { ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { Button } from '../../components/Button'
import { Spinner } from '../../components/Spinner'

/** What a list is up to: still asking, failed, or here with its rows. */
export type ListState = { isPending: boolean; isError: boolean; refetch: () => unknown }

/**
 * A list on the overview: a heading on a rule and one line per record.
 *
 * <p>It keeps its place whatever it has to say, because the user put it there: while it loads,
 * when there is nothing and when the server did not answer. How many rows fit into its height
 * says `listRowsThatFit`, which counts with the measures used here.
 */
export function WidgetList({
  title,
  to,
  note,
  state,
  empty,
  children,
}: {
  title: string
  /** The screen that shows all of them, where there is one; the heading leads there. */
  to?: string
  /** Beside the heading, for a list that has more to show than fits. */
  note?: string
  state: ListState
  /** What stands there instead of the rows when there are none. */
  empty: string
  /** The rows, as {@link WidgetRow}; an empty list shows `empty`. */
  children: ReactNode[]
}) {
  return (
    <section aria-busy={state.isPending} className="@container h-full pt-4">
      <div className="flex items-baseline justify-between gap-3 border-t border-line-subtle pt-6">
        <h2 className="truncate text-overline text-text-tertiary">
          {to === undefined ? (
            title
          ) : (
            <Link to={to} className="transition-colors hover:text-accent-text">
              {title}
              <ChevronRight size={11} aria-hidden className="ml-0.5 inline-block align-[-0.0625rem]" />
            </Link>
          )}
        </h2>
        {note !== undefined && (
          <span className="shrink-0 text-caption leading-3.5 text-text-tertiary">{note}</span>
        )}
      </div>
      {state.isPending ? (
        <p className="mt-3 py-2.5 text-text-tertiary">
          <Spinner size={14} label={`${title} wird geladen`} />
        </p>
      ) : state.isError && children.length === 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="alert" className="text-body text-danger">
            Die Liste liess sich nicht laden.
          </p>
          <Button variant="ghost" onClick={() => void state.refetch()}>
            Erneut versuchen
          </Button>
        </div>
      ) : children.length === 0 ? (
        <p className="mt-3 py-2.5 text-body text-text-tertiary">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line-subtle">{children}</ul>
      )}
    </section>
  )
}

/** One line of a {@link WidgetList}: the whole line leads to its record. */
export function WidgetRow({
  to,
  state,
  children,
}: {
  to: string
  state: LinkProps['state']
  children: ReactNode
}) {
  return (
    <li>
      <Link
        to={to}
        state={state}
        className="flex items-center gap-4 py-2.5 transition-colors hover:text-accent-text"
      >
        {children}
      </Link>
    </li>
  )
}
