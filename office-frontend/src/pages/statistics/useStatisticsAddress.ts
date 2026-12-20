import { useSearchParams } from 'react-router'
import {
  statisticsChoiceOf,
  statisticsGroupingOf,
  statisticsSearchOf,
  type StatisticsChoice,
} from '../../lib/statistics'
import type { StatisticsGrouping } from '../../lib/types'

/**
 * The question of the statistics, held in the address so a link passes it on and a reload keeps
 * it (frontend ADR-0121).
 *
 * <p>Every change replaces the address rather than pushing one: the back button belongs to the
 * screen somebody came from, not to the period they last tried.
 *
 * <p>A new period lets the server choose the size of a section again. A size chosen for one month
 * — days — would be more sections than a trend shows once the period is a year, and the screen
 * would answer a click on «Dieses Geschäftsjahr» with a refusal.
 *
 * @returns the choice, the size of a section, and the ways to change them
 */
export function useStatisticsAddress() {
  const [params, setParams] = useSearchParams()
  const choice = statisticsChoiceOf(params)
  const groupBy = statisticsGroupingOf(params)

  const write = (next: StatisticsChoice, nextGroupBy: StatisticsGrouping | undefined) =>
    setParams(statisticsSearchOf(next, nextGroupBy), { replace: true })

  return {
    choice,
    groupBy,
    /** Replaces the period and its comparison. */
    setChoice: (next: StatisticsChoice) => write(next, samePeriod(choice, next) ? groupBy : undefined),
    /** Chooses the size of a section; `undefined` leaves it to the server. */
    setGroupBy: (next: StatisticsGrouping | undefined) => write(choice, next),
  }
}

function samePeriod(one: StatisticsChoice, other: StatisticsChoice): boolean {
  return one.period === other.period && one.from === other.from && one.to === other.to
}
