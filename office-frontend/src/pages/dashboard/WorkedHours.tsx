import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { BarChart } from '../../components/BarChart'
import type { Size } from '../../dashboard/grid'
import { statisticForm } from '../../dashboard/statistics'
import { formatDurationShort } from '../../lib/duration'
import { toIsoDate } from '../../lib/format'
import { evaluationPath } from '../../lib/timeEvaluation'
import { hoursPerWeekQuery } from './queries'
import { StatisticCard } from './StatisticCard'
import { ChartBox, FigureWithChart, MainFigure } from './StatisticLayout'
import {
  hoursText,
  weekPeriods,
  weekToDateText,
  workedWeeks,
  workedWeeksFilter,
  type WorkedWeek,
} from './workedWeeks'

const EXPLANATION =
  'Alle erfassten Zeiten im Mandanten zusammen, nach dem Tag der Arbeit. Als verrechenbar zählt ' +
  'auch, was schon verrechnet ist. Eine laufende Stoppuhr zählt, sobald sie angehalten ist.'

/** The scale keeps to quarters of an hour. */
const QUARTER_HOUR = 0.25

/**
 * The hours worked in the running week, and with enough room the last twelve weeks.
 *
 * <p>Always of everybody together, never per person, and without a target: this is what was done
 * for customers and not who was at work (backend ADR-0159, ADR-0171). A week with little time is
 * therefore not marked as a bad one.
 */
export function WorkedHours({ tenantId, size }: { tenantId: number; size: Size }) {
  const [today] = useState(() => toIsoDate())
  const filter = workedWeeksFilter(today)
  const hours = useQuery(hoursPerWeekQuery(tenantId, filter))
  return (
    <StatisticCard
      title="Geleistete Stunden"
      explanation={EXPLANATION}
      href={evaluationPath(filter, 'week')}
      state={hours}
      data={hours.data}
    >
      {(groups) => {
        const weeks = workedWeeks(groups, today)
        const { billableMinutes, notBillableMinutes } = weeks[weeks.length - 1]
        return (
          <FigureWithChart
            form={statisticForm(size)}
            figure={
              <>
                <MainFigure>{formatDurationShort(billableMinutes + notBillableMinutes)}</MainFigure>
                <p>{weekToDateText(today)}</p>
              </>
            }
            more={
              <>
                <p>{formatDurationShort(billableMinutes)} verrechenbar</p>
                <p>{formatDurationShort(notBillableMinutes)} nicht verrechenbar</p>
              </>
            }
            chartTitle="Letzte zwölf Kalenderwochen"
            chart={<Weeks weeks={weeks} />}
          />
        )
      }}
    </StatisticCard>
  )
}

/** The twelve weeks, the time that is not billable on the billable. */
function Weeks({ weeks }: { weeks: readonly WorkedWeek[] }) {
  return (
    <ChartBox>
      <BarChart
        label="Geleistete Stunden je Woche, letzte zwölf Wochen"
        periodLabel="Woche"
        series={['Verrechenbar', 'Nicht verrechenbar']}
        incomplete="Laufende Woche"
        periods={weekPeriods(weeks)}
        format={hoursText}
        formatTick={hoursText}
        unit={QUARTER_HOUR}
        empty="In diesen zwölf Wochen wurde keine Zeit erfasst."
      />
    </ChartBox>
  )
}
