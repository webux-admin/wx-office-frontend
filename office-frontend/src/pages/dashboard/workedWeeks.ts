import type { ChartPeriod } from '../../components/BarChart'
import { formatDurationShort } from '../../lib/duration'
import { formatDate } from '../../lib/format'
import type { TimeEvaluationFilter } from '../../lib/timeEvaluation'
import type { TimeGroup } from '../../lib/types'
import { addDays, isoWeek, mondayOf, weekLabel } from '../../lib/week'

/** How the widget of the hours asks for its weeks and arranges the answer. */

/** How many weeks it shows, the running one among them. */
const WEEKS = 12

/** One week by ISO 8601, with the time of everybody together. */
export type WorkedWeek = {
  monday: string
  billableMinutes: number
  notBillableMinutes: number
}

/**
 * The times the widget asks for: twelve whole weeks up to today, of everybody, whatever became of
 * them.
 *
 * @param today the day it is, `yyyy-MM-dd`
 * @returns the filter, which the evaluation understands as well
 */
export function workedWeeksFilter(today: string): TimeEvaluationFilter {
  return {
    from: addDays(mondayOf(today), -7 * (WEEKS - 1)),
    to: today,
    userIds: [],
    project: null,
    customer: null,
    service: null,
    ticket: null,
    states: [],
    search: '',
  }
}

/**
 * The twelve weeks, those without time among them: the server only answers with weeks that have
 * some.
 *
 * @param groups the answer, one row per week
 * @param today the day it is, `yyyy-MM-dd`
 * @returns twelve weeks, oldest first, the running one last
 */
export function workedWeeks(groups: readonly TimeGroup[], today: string): WorkedWeek[] {
  const first = workedWeeksFilter(today).from
  return Array.from({ length: WEEKS }, (_, index) => {
    const monday = addDays(first, 7 * index)
    const totals = groups.find(({ period }) => period === periodOf(monday))?.totals
    return {
      monday,
      billableMinutes: totals?.billableMinutes ?? 0,
      notBillableMinutes: totals?.notBillableMinutes ?? 0,
    }
  })
}

/** A week as the server names it: `2026-W53`, by the year the week counts in. */
function periodOf(monday: string): string {
  const { year, week } = isoWeek(monday)
  return `${year}-W${String(week).padStart(2, '0')}`
}

/**
 * The weeks as the chart draws them, in hours: billable, and the other time on top.
 *
 * @param weeks the weeks, oldest first
 * @returns one period per week; the last one is not over yet
 */
export function weekPeriods(weeks: readonly WorkedWeek[]): ChartPeriod[] {
  return weeks.map(({ monday, billableMinutes, notBillableMinutes }, index) => {
    const minutes = billableMinutes + notBillableMinutes
    return {
      key: monday,
      name: weekLabel(monday),
      short: String(isoWeek(monday).week),
      values: [billableMinutes / 60, notBillableMinutes / 60],
      note: minutes === 0 ? 'Keine Zeit erfasst' : `Zusammen ${formatDurationShort(minutes)}`,
      incomplete: index === weeks.length - 1,
    }
  })
}

/**
 * Writes a value of the chart the way hours stand everywhere else.
 *
 * @param hours hours with a fraction
 * @returns «42:30»
 */
export function hoursText(hours: number): string {
  return formatDurationShort(Math.round(hours * 60))
}

/**
 * @param today the day it is, `yyyy-MM-dd`
 * @returns «KW 53, 28.12.2026 bis 02.01.2027», on a Monday the day alone
 */
export function weekToDateText(today: string): string {
  const monday = mondayOf(today)
  const days = monday === today ? formatDate(today) : `${formatDate(monday)} bis ${formatDate(today)}`
  return `KW ${isoWeek(today).week}, ${days}`
}
