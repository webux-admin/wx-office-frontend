import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { BarChart } from '../../components/BarChart'
import type { Size } from '../../dashboard/grid'
import { statisticForm } from '../../dashboard/statistics'
import { formatAmount, formatCount, formatPercent } from '../../lib/format'
import { OFFER_KIND } from '../../lib/salesDocument'
import type { OfferOutcomes } from '../../lib/types'
import { CurrencyStatisticCard } from './CurrencyStatisticCard'
import { expiredText, openOffersText, outcomePeriods } from './offerOutcomes'
import { offerStatisticsQuery } from './queries'
import { monthSpanText } from './revenue'
import { ChartBox, FigureWithChart, MainFigure } from './StatisticLayout'

const EXPLANATION =
  'Offen ist eine ausgestellte Offerte, zu der weder «Angenommen» noch «Abgelehnt» erfasst ist; ' +
  'abgelaufen ist sie ab dem Tag nach ihrer Gültigkeit. Beträge ohne MWST. Die Erfolgsquote zählt ' +
  'Offerten und keine Beträge: die angenommenen von allen, die in den letzten zwölf Monaten ' +
  'entschieden wurden. Stornierte Offerten zählen nicht.'

/**
 * The open offers, and with enough room how the others of the last twelve months turned out.
 *
 * <p>The rate is worked out by the server and never stands alone: how many decisions are behind it
 * stands beside it, so that one out of two is not read like ninety out of a hundred. Without a
 * decision there is none (backend ADR-0203).
 */
export function Offers({ tenantId, size }: { tenantId: number; size: Size }) {
  const offers = useQuery(offerStatisticsQuery(tenantId))
  const [chosen, setChosen] = useState<string>()
  const { data } = offers
  const form = statisticForm(size)

  return (
    <CurrencyStatisticCard
      title="Offene Offerten"
      explanation={EXPLANATION}
      href={OFFER_KIND.path}
      state={offers}
      blocks={data?.open}
      empty="Noch keine Offerte ausgestellt."
      chosen={chosen}
      onChoose={setChosen}
    >
      {({ currencyCode, net, count, expiredNet, expiredCount }) =>
        data !== undefined && (
          <FigureWithChart
            form={form}
            figure={
              <>
                <MainFigure unit={currencyCode}>{formatAmount(net)}</MainFigure>
                <p>{openOffersText(count)}</p>
                {count > 0 && <p>{expiredText({ expiredNet, expiredCount })}</p>}
              </>
            }
            more={form !== 'figure' && <SuccessRate outcomes={data.outcomes} />}
            chartTitle="Letzte zwölf Monate"
            chart={<Outcomes outcomes={data.outcomes} />}
          />
        )
      }
    </CurrencyStatisticCard>
  )
}

/** The rate and the decisions behind it; without one it says so instead of showing 0 %. */
function SuccessRate({
  outcomes: { accepted, decided, successRatePercent },
}: {
  outcomes: OfferOutcomes
}) {
  if (successRatePercent === undefined) {
    return <p>Keine Erfolgsquote: noch nichts entschieden</p>
  }
  return (
    <>
      <p className="font-medium text-text-primary">
        Erfolgsquote {formatPercent(successRatePercent)}
      </p>
      <p>
        {formatCount(accepted)} von {formatCount(decided)} entschiedenen
      </p>
    </>
  )
}

/** The decisions of each month, the declined on the accepted. */
function Outcomes({ outcomes: { months } }: { outcomes: OfferOutcomes }) {
  const span =
    months.length === 0 ? '' : monthSpanText(months[0].month, months[months.length - 1].month)
  return (
    <ChartBox>
      <BarChart
        label={`Entschiedene Offerten je Monat, ${span}`}
        periodLabel="Monat"
        series={['Angenommen', 'Abgelehnt']}
        incomplete="Laufender Monat"
        periods={outcomePeriods(months)}
        format={formatCount}
        formatTick={formatCount}
        unit={1}
        empty="In den letzten zwölf Monaten wurde keine Offerte entschieden."
      />
    </ChartBox>
  )
}
