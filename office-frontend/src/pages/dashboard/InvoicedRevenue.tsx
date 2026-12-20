import { useQuery } from '@tanstack/react-query'
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { BarChart } from '../../components/BarChart'
import type { Size } from '../../dashboard/grid'
import { statisticForm } from '../../dashboard/statistics'
import { formatAmount, formatDate, formatShortAmount } from '../../lib/format'
import type { InvoicedRevenue as Answer, RevenueInCurrency } from '../../lib/types'
import { invoicedRevenueQuery } from './queries'
import { changeText, monthSpanText, revenuePeriods, yearToDateText } from './revenue'
import { StatisticCard } from './StatisticCard'

/** What both widgets of the invoiced revenue count. The name alone could be taken for the books. */
export const REVENUE_EXPLANATION =
  'Ausgestellte Rechnungen abzüglich Gutschriften, ohne MWST, nach Belegdatum. Stornierte Belege ' +
  'zählen nicht, Ausbuchungen und Skonto ändern nichts. Das ist nicht der Ertrag der ' +
  'Erfolgsrechnung.'

/**
 * The invoiced revenue: the year up to today beside the same days of the year before, and with
 * enough room the last twelve months as bars.
 *
 * <p>Every figure comes from the server, which also works out the change (backend ADR-0202).
 */
export function InvoicedRevenue({ tenantId, size }: { tenantId: number; size: Size }) {
  const revenue = useQuery(invoicedRevenueQuery(tenantId))
  const [chosen, setChosen] = useState<string>()
  const form = statisticForm(size)
  const { data } = revenue

  return (
    <StatisticCard
      title="Fakturierter Umsatz"
      explanation={REVENUE_EXPLANATION}
      state={revenue}
      blocks={data?.currencies}
      chosen={chosen}
      onChoose={setChosen}
    >
      {(block) => (
        <div
          className={`mt-1 flex min-h-0 flex-1 flex-col gap-3 ${
            form === 'beside' ? 'lg:flex-row lg:gap-5' : ''
          }`}
        >
          {data !== undefined && <YearToDate answer={data} block={block} form={form} />}
          {form !== 'figure' && <Months block={block} beside={form === 'beside'} />}
        </div>
      )}
    </StatisticCard>
  )
}

/** The year up to today, and what it is compared with, down to the day. */
function YearToDate({
  answer: { asOf, previousYearAsOf },
  block: { currencyCode, yearToDate, previousYearToDate, changePercent },
  form,
}: {
  answer: Answer
  block: RevenueInCurrency
  form: ReturnType<typeof statisticForm>
}) {
  return (
    <div
      className={`shrink-0 text-small text-text-secondary ${
        form === 'beside'
          ? 'lg:w-56'
          : form === 'below'
            ? '@lg:flex @lg:items-end @lg:justify-between @lg:gap-6'
            : ''
      }`}
    >
      <div>
        <p className="flex flex-wrap items-baseline gap-x-1.5 text-text-primary">
          <span className="text-small text-text-secondary">{currencyCode}</span>
          <span className="text-heading font-semibold tracking-tight proportional-nums @[11rem]:text-title @[15rem]:text-display">
            {formatAmount(yearToDate)}
          </span>
        </p>
        <p>{yearToDateText(asOf)}</p>
      </div>
      <div className={`mt-0.5 ${form === 'below' ? '@lg:mt-0 @lg:text-right' : ''}`}>
        {changePercent !== undefined && <Change percent={changePercent} />}
        <p>
          Vorjahr bis {formatDate(previousYearAsOf)}:{' '}
          <span className="whitespace-nowrap">{formatAmount(previousYearToDate)}</span>
        </p>
      </div>
    </div>
  )
}

/**
 * Up, down or level, as an arrow and a sign. Without a colour for good or bad: a year that starts
 * low because the invoices go out later is no failure.
 */
function Change({ percent }: { percent: number }) {
  const Arrow = percent > 0 ? ArrowUpRight : percent < 0 ? ArrowDownRight : ArrowRight
  return (
    <p className="inline-flex items-center gap-1 font-medium text-text-primary">
      <Arrow size={14} aria-hidden />
      {changeText(percent)}
      <span className="sr-only"> gegenüber dem Vorjahr</span>
    </p>
  )
}

/**
 * The last twelve months as bars, each with the line of the same month a year before.
 *
 * <p>Beside the figure the chart needs a certain width. Six columns have it on a wide screen and
 * not on a narrow one; there the figure stands alone rather than next to a chart nobody can read.
 */
function Months({
  block: { currencyCode, months },
  beside,
}: {
  block: RevenueInCurrency
  beside: boolean
}) {
  const span =
    months.length === 0 ? '' : monthSpanText(months[0].month, months[months.length - 1].month)
  return (
    <div
      className={`flex min-h-0 flex-col max-lg:h-56 lg:min-w-0 lg:flex-1 ${
        beside ? 'lg:hidden lg:@[31rem]:flex' : ''
      }`}
    >
      <h3 className={`mb-1 shrink-0 text-small font-medium ${beside ? 'lg:hidden' : ''}`}>
        Letzte zwölf Monate
      </h3>
      <div className="min-h-0 flex-1">
        <BarChart
          label={`Fakturierter Umsatz je Monat, ${span}`}
          periodLabel="Monat"
          series={['Fakturiert']}
          comparison="Vorjahr"
          incomplete="Laufender Monat"
          periods={revenuePeriods(months)}
          format={(value) => `${currencyCode} ${formatAmount(value)}`}
          formatTick={formatShortAmount}
          empty="In diesen zwölf Monaten und im Jahr davor wurde nichts fakturiert."
        />
      </div>
    </div>
  )
}
