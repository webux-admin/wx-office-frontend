import type { ReactNode } from 'react'
import type { StatisticForm } from '../../dashboard/statistics'

/**
 * Lays out the figure of a statistic and its chart in the form its size allows.
 *
 * <p>Beside the figure the chart needs a certain width. Six columns have it on a wide screen and
 * not on a narrow one; there the figure stands alone rather than next to a chart nobody can read.
 * Below 1024 px a widget has the whole width and its own height, so the chart stands under the
 * figure.
 */
export function FigureWithChart({
  form,
  figure,
  more,
  chartTitle,
  chart,
}: {
  form: StatisticForm
  /** The one number, and what it is. */
  figure: ReactNode
  /** What belongs to it: opposite it where the chart stands below and there is room. */
  more?: ReactNode
  /** What the chart shows; left out of sight where it stands beside the figure. */
  chartTitle: string
  /** The chart, not drawn where there is only room for the figure. */
  chart: ReactNode
}) {
  const beside = form === 'beside'
  return (
    <div
      className={`mt-1 flex min-h-0 flex-1 flex-col gap-3 ${beside ? 'lg:flex-row lg:gap-5' : ''}`}
    >
      <div
        className={`shrink-0 text-small text-text-secondary ${
          beside
            ? 'lg:@[31rem]:w-56'
            : form === 'below'
              ? '@lg:flex @lg:items-end @lg:justify-between @lg:gap-6'
              : ''
        }`}
      >
        <div>{figure}</div>
        <div className={`mt-0.5 ${form === 'below' ? '@lg:mt-0 @lg:text-right' : ''}`}>{more}</div>
      </div>
      {form !== 'figure' && (
        <div
          className={`flex min-h-0 flex-col lg:min-w-0 lg:flex-1 ${
            beside ? 'lg:hidden lg:@[31rem]:flex' : ''
          }`}
        >
          <h3 className={`mb-1 shrink-0 text-small font-medium ${beside ? 'lg:hidden' : ''}`}>
            {chartTitle}
          </h3>
          {chart}
        </div>
      )}
    </div>
  )
}

/** The box a chart fills: what is left of the widget, and a height of its own below 1024 px. */
export function ChartBox({ children }: { children: ReactNode }) {
  return <div className="min-h-0 max-lg:h-50 lg:flex-1">{children}</div>
}

/** The number a statistic is about, as large as the widget has room for, behind its unit. */
export function MainFigure({ unit, children }: { unit?: string; children: ReactNode }) {
  return (
    <p className="flex min-h-5.5 flex-wrap items-baseline gap-x-1.5 text-text-primary">
      {unit !== undefined && <span className="text-small text-text-secondary">{unit}</span>}
      <span className="text-heading font-semibold tracking-tight proportional-nums @[11rem]:text-title @[15rem]:text-display">
        {children}
      </span>
    </p>
  )
}
