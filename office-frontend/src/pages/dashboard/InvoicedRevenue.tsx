import { useQuery } from '@tanstack/react-query'
import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { BarChart } from '../../components/BarChart'
import type { Size } from '../../dashboard/grid'
import { statisticForm } from '../../dashboard/statistics'
import { formatAmount, formatDate, formatShortAmount } from '../../lib/format'
import type { RevenueInCurrency } from '../../lib/types'
import { CurrencyStatisticCard } from './CurrencyStatisticCard'
import { invoicedRevenueQuery } from './queries'
import { changeText, monthSpanText, revenuePeriods, yearToDateText } from './revenue'
import { ChartBox, FigureWithChart, MainFigure } from './StatisticLayout'

/** What both widgets of the invoiced revenue count. The name alone could be taken for the books. */
export const REVENUE_EXPLANATION =
  'Ausgestellte Rechnungen abzüglich Gutschriften, ohne MWST, nach Belegdatum. Stornierte Belege ' +
  'zählen nicht, Ausbuchungen und Skonto ändern nichts. Das ist nicht der Ertrag der ' +
  'Erfolgsrechnung.'

/** What both of them say before the first invoice. */
export const NOTHING_INVOICED = 'Noch keine Rechnung ausgestellt.'

/**
 * The invoiced revenue: the year up to today beside the same days of the year before, and with
 * enough room the last twelve months as bars.
 *
 * <p>Every figure comes from the server, which also works out the change (backend ADR-0202).
 */
export function InvoicedRevenue({ tenantId, size }: { tenantId: number; size: Size }) {
  const revenue = useQuery(invoicedRevenueQuery(tenantId))
  const [chosen, setChosen] = useState<string>()
  const { data } = revenue

  return (
    <CurrencyStatisticCard
      title="Fakturierter Umsatz"
      explanation={REVENUE_EXPLANATION}
      state={revenue}
      blocks={data?.currencies}
      empty={NOTHING_INVOICED}
      chosen={chosen}
      onChoose={setChosen}
    >
      {({ currencyCode, yearToDate, previousYearToDate, changePercent, months }) =>
        data !== undefined && (
          <FigureWithChart
            form={statisticForm(size)}
            figure={
              <>
                <MainFigure unit={currencyCode}>{formatAmount(yearToDate)}</MainFigure>
                <p>{yearToDateText(data.asOf)}</p>
              </>
            }
            more={
              <>
                {changePercent !== undefined && <Change percent={changePercent} />}
                <p>
                  Vorjahr bis {formatDate(data.previousYearAsOf)}:{' '}
                  <span className="whitespace-nowrap">{formatAmount(previousYearToDate)}</span>
                </p>
              </>
            }
            chartTitle="Letzte zwölf Monate"
            chart={<Months currencyCode={currencyCode} months={months} />}
          />
        )
      }
    </CurrencyStatisticCard>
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

/** The last twelve months as bars, each with the line of the same month a year before. */
function Months({ currencyCode, months }: Pick<RevenueInCurrency, 'currencyCode' | 'months'>) {
  const span =
    months.length === 0 ? '' : monthSpanText(months[0].month, months[months.length - 1].month)
  return (
    <ChartBox>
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
    </ChartBox>
  )
}
