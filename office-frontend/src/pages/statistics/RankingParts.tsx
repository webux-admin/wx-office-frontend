import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Tooltip } from '../../components/Tooltip'
import { fieldErrorsOf, isToldByFields } from '../../lib/fieldErrors'
import { formatAmount } from '../../lib/format'
import {
  STATISTICS_FIELDS,
  isAskable,
  rankingTotalOf,
  shareBarWidth,
  shareText,
  signedAmount,
  type RankingAnswer,
  type StatisticsChoice,
} from '../../lib/statistics'
import type { ComparedFigure } from '../../lib/types'
import { NOTHING_INVOICED } from '../dashboard/InvoicedRevenue'
import { ChangeMark } from './ComparedTile'
import { PeriodChooser } from './PeriodChooser'

/**
 * What every ranking of the statistics stands in: the period chooser, the states in which there
 * is nothing to rank, and the switch between bookkeeping currencies (frontend ADR-0123).
 *
 * <p>Two currencies are never ranked together. The server lists one — the chosen one, else the
 * first of its totals — and says which; the switch only names another.
 *
 * @param choice the period and its comparison
 * @param onChoice replaces them
 * @param answer the request of the ranking
 * @param loadingLabel what is said while the first answer is on its way
 * @param onCurrency chooses the currency of the rows
 * @param children the ranking itself, drawn once there is an answer with a currency
 */
export function RankingFrame<Answer extends RankingAnswer>({
  choice,
  onChoice,
  answer,
  loadingLabel,
  onCurrency,
  children,
}: {
  choice: StatisticsChoice
  onChoice: (next: StatisticsChoice) => void
  answer: UseQueryResult<Answer>
  loadingLabel: string
  onCurrency: (currency: string) => void
  children: (data: Answer & { currencyCode: string }) => ReactNode
}) {
  const askable = isAskable(choice)
  const data = askable ? answer.data : undefined
  const currencyCode = data?.currencyCode

  return (
    <>
      <PeriodChooser
        choice={choice}
        onChange={onChoice}
        errors={answer.isError ? fieldErrorsOf(answer.error) : {}}
        range={data?.range}
      />

      {!askable ? (
        <Panel>
          <EmptyState
            title="Zeitraum unvollständig"
            description="Sobald jeder Tag gewählt ist, zeigt die Statistik die Rangliste dazu."
          />
        </Panel>
      ) : answer.isError ? (
        isToldByFields(answer.error, STATISTICS_FIELDS) ? (
          <Panel>
            <EmptyState
              title="Eingabe prüfen"
              description="Am markierten Feld steht, was der Server so nicht annimmt."
            />
          </Panel>
        ) : (
          <ErrorNotice error={answer.error} />
        )
      ) : data === undefined ? (
        <Panel>
          <LoadingBlock label={loadingLabel} />
        </Panel>
      ) : currencyCode === undefined || data.currencies.length === 0 ? (
        <Panel>
          <EmptyState
            title={NOTHING_INVOICED.replace(/\.$/, '')}
            description="Die Statistik zählt ausgestellte Rechnungen und Gutschriften. Entwürfe zählen nicht."
          />
        </Panel>
      ) : (
        <div
          aria-busy={answer.isPlaceholderData || undefined}
          className={`grid grid-cols-1 gap-4 transition-opacity ${answer.isPlaceholderData ? 'opacity-60' : ''}`}
        >
          {(data.currencies.length > 1 || rankingTotalOf(data) === undefined) && (
            <SegmentedControl
              label="Buchführungswährung"
              options={data.currencies.map((total) => ({
                value: total.currencyCode,
                label: total.currencyCode,
              }))}
              value={currencyCode}
              onChange={onCurrency}
            />
          )}
          {children({ ...data, currencyCode })}
        </div>
      )}
    </>
  )
}

/**
 * The share of a row as a bar and as a number.
 *
 * <p>The bar is decoration for the eye and hidden from a screen reader; the percentage beside it
 * is what is read. A share of nothing draws no bar, one below zero none either — its number
 * carries the minus —, and one of a hundred or more fills the track.
 *
 * @param share the share of the total in per cent; `undefined` where the total has none to give
 */
export function ShareCell({ share }: { share: number | undefined }) {
  const width = shareBarWidth(share)
  return (
    <span className="flex items-center justify-end gap-2">
      <span
        aria-hidden
        data-share-track
        className="hidden h-1.5 w-16 shrink-0 overflow-hidden rounded-[var(--radius-xs)] bg-sunken sm:block lg:w-24"
      >
        {width > 0 && (
          <span
            data-share-bar
            style={{ width: `${width}%` }}
            className="block h-full min-w-0.5 bg-chart-1"
          />
        )}
      </span>
      <span className="w-[4.5rem] shrink-0 text-right tabular-nums">{shareText(share)}</span>
    </span>
  )
}

/**
 * The deviation of a row from its comparison, at the end of its cell.
 *
 * @param figure the revenue of the row
 */
export function ChangeCell({ figure }: { figure: ComparedFigure }) {
  if (figure.change === undefined) return <span className="text-text-tertiary">-</span>
  return <ChangeMark figure={figure} formatChange={signedAmount} className="justify-end" />
}

/** One closing row of a ranking: a part of the revenue that is no row of the list, or the total. */
export type SummaryRow = {
  key: string
  label: string
  /** What the row holds, behind a small icon beside its name. */
  hint?: string
  revenue: ComparedFigure
  share?: number
  /** The total: set apart by a rule and by its weight. */
  total?: boolean
}

/**
 * What closes a ranking under its list: the parts of the revenue that are no row of it, and the
 * total — the figure of the sales overview.
 *
 * <p>A table of its own and not the foot of the list, because the list may be empty — a search
 * without a hit, or a tenant who sells no product at all — while these rows still stand. None of
 * them leads anywhere: there is no record behind «Belegrabatt und Rundung».
 *
 * @param caption what the table is, for a screen reader
 * @param currencyCode the currency of the amounts
 * @param compared whether the ranking was asked with a comparison
 * @param rows the rows, the total last
 */
export function RankingSummary({
  caption,
  currencyCode,
  compared,
  rows,
}: {
  caption: string
  currencyCode: string
  compared: boolean
  rows: SummaryRow[]
}) {
  const head = 'text-overline px-5 py-2.5 font-medium text-text-tertiary'
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-body">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line-subtle">
            <th scope="col" className={`${head} text-left`}>
              Bezeichnung
            </th>
            <th scope="col" className={`${head} text-right`}>
              Umsatz {currencyCode}
            </th>
            <th scope="col" className={`${head} text-right`}>
              Anteil
            </th>
            {compared && (
              <>
                <th scope="col" className={`${head} hidden text-right sm:table-cell`}>
                  Vergleich {currencyCode}
                </th>
                <th scope="col" className={`${head} text-right`}>
                  Abweichung
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-subtle">
          {rows.map((row) => (
            <tr
              key={row.key}
              data-summary-row={row.key}
              className={row.total ? 'border-t border-line font-semibold' : ''}
            >
              <th
                scope="row"
                className={`px-5 py-2.5 text-left ${row.total ? 'font-semibold' : 'font-normal'}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {row.label}
                  {row.hint !== undefined && (
                    <Tooltip text={row.hint} label={`Was «${row.label}» enthält`} />
                  )}
                </span>
              </th>
              <td className="px-5 py-2.5 text-right font-mono tabular-nums">
                {formatAmount(row.revenue.value)}
              </td>
              <td className="px-5 py-2.5 text-right font-mono">
                {row.total ? null : <ShareCell share={row.share} />}
              </td>
              {compared && (
                <>
                  <td className="hidden px-5 py-2.5 text-right font-mono tabular-nums sm:table-cell">
                    {formatAmount(row.revenue.comparison)}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono">
                    <ChangeCell figure={row.revenue} />
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
