import { useSearchParams } from 'react-router'
import {
  invoiceListChoiceOf,
  invoiceSearchOf,
  statisticsChoiceOf,
  statisticsGroupingOf,
  statisticsSearchOf,
  type InvoiceListChoice,
  type StatisticsChoice,
} from '../../lib/statistics'
import type { InvoiceStateChoice, StatisticsGrouping } from '../../lib/types'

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

/**
 * The question of the register «Rechnungen», held in the address like the period: the state, the
 * page, the order, the currency and the customer the list is narrowed to (frontend ADR-0122).
 *
 * <p><b>Every change but a turned page goes back to the first page.</b> Page three of the open
 * invoices is not page three of the overdue ones, and a list that kept the number would open on
 * rows nobody asked for — or past its end.
 *
 * @returns the period, what the list is narrowed to, and the ways to change them
 */
export function useInvoiceStatisticsAddress() {
  const [params, setParams] = useSearchParams()
  const choice = statisticsChoiceOf(params)
  const list = invoiceListChoiceOf(params)

  const write = (nextChoice: StatisticsChoice, nextList: InvoiceListChoice) =>
    setParams(invoiceSearchOf(nextChoice, nextList), { replace: true })
  const narrow = (change: Partial<InvoiceListChoice>) => write(choice, { ...list, ...change, page: 0 })

  return {
    choice,
    list,
    /** Replaces the period and its comparison. */
    setChoice: (next: StatisticsChoice) => write(next, { ...list, page: 0 }),
    /** Narrows the list to a state. */
    setState: (state: InvoiceStateChoice) => narrow({ state }),
    /** Turns to a page, counted from 0. */
    setPage: (page: number) => write(choice, { ...list, page }),
    /** Orders the list, as `field,direction`. */
    setSort: (sort: string) => narrow({ sort }),
    /** Chooses the currency of the figures and the list. */
    setCurrency: (currency: string) => narrow({ currency }),
    /** Takes the customer out of the question. */
    clearPartner: () => narrow({ partnerId: undefined }),
  }
}
