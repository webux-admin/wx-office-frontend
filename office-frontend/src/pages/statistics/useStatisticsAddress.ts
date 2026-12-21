import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQuickSearch } from '../../components/useQuickSearch'
import {
  invoiceListChoiceOf,
  invoiceSearchOf,
  rankingChoiceOf,
  rankingSearchOf,
  statisticsChoiceOf,
  statisticsGroupingOf,
  statisticsSearchOf,
  type InvoiceListChoice,
  type RankingChoice,
  type RankingKind,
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

/**
 * The question of a ranking — «Kunden» or «Produkte» —, held in the address like the period: the
 * term, the page, the order and the currency of the rows (frontend ADR-0123).
 *
 * <p>Every change but a turned page goes back to the first page, as in the register
 * «Rechnungen»: page three of one order is not page three of another.
 *
 * @param kind which ranking, for the sort keys its address knows
 * @returns the period, what the ranking is narrowed to, and the ways to change them
 */
export function useRankingStatisticsAddress(kind: RankingKind) {
  const [params, setParams] = useSearchParams()
  const choice = statisticsChoiceOf(params)
  const ranking = rankingChoiceOf(params, kind)

  const write = (nextChoice: StatisticsChoice, nextRanking: RankingChoice) =>
    setParams(rankingSearchOf(nextChoice, nextRanking, kind), { replace: true })
  const narrow = (change: Partial<RankingChoice>) => write(choice, { ...ranking, ...change, page: 0 })

  return {
    choice,
    ranking,
    /** Replaces the period and its comparison. */
    setChoice: (next: StatisticsChoice) => write(next, { ...ranking, page: 0 }),
    /** Narrows the rows to a term; empty for all. */
    setSearch: (search: string) => narrow({ search }),
    /** Turns to a page, counted from 0. */
    setPage: (page: number) => write(choice, { ...ranking, page }),
    /** Orders the rows, as `field,direction`. */
    setSort: (sort: string) => narrow({ sort }),
    /** Chooses the bookkeeping currency of the rows. */
    setCurrency: (currency: string) => narrow({ currency }),
  }
}

/**
 * The search field of a ranking, in step with the address.
 *
 * <p>The field leads: what is typed goes into the address once it has stood still, so a link
 * passes the search on and a reload keeps it. Where the address changes without the field — a
 * link of the register strip drops the term — the field follows, so it never shows a term the
 * rows are not narrowed by.
 *
 * @param term the term the address holds
 * @param onTerm writes a new term into the address
 * @returns the value for the field and the setter it reports a keystroke to
 */
export function useRankingSearch(term: string, onTerm: (term: string) => void) {
  const search = useQuickSearch(term)
  const [seen, setSeen] = useState(term)
  if (seen !== term) {
    setSeen(term)
    // Not what the field itself just wrote: the address was changed from outside.
    if (term !== search.term) search.setValue(term)
  }

  useEffect(() => {
    if (search.term !== term) onTerm(search.term)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a term that stood still is written; a change of the address must not write the old term back
  }, [search.term])

  return { value: search.value, setValue: search.setValue }
}
