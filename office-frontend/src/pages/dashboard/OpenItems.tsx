import { useQuery } from '@tanstack/react-query'
import type { Size } from '../../dashboard/grid'
import { currenciesThatFit, statisticForm } from '../../dashboard/statistics'
import { formatAmount, formatCount } from '../../lib/format'
import { OPEN_ITEM_PATH } from '../../lib/openItem'
import type { OpenItemsInCurrency } from '../../lib/types'
import { ageBars, openInvoicesText, overdueAmountText, overdueText } from './openItemAging'
import { openItemAgingQuery } from './queries'
import { NothingToCount, StatisticCard } from './StatisticCard'
import { FigureWithChart, MainFigure } from './StatisticLayout'

const EXPLANATION =
  'Offene Beträge ausgestellter Rechnungen inklusive MWST, in der Währung der Rechnung. ' +
  'Überfällig ist eine Rechnung ab dem Tag nach ihrer Fälligkeit; ohne Fälligkeit zählt sie als ' +
  'nicht fällig. Zu viel Bezahltes steht in keinem Balken und ist im Total abgezogen.'

/**
 * What customers owe, what of it is overdue, and with enough room how long it has been.
 *
 * <p>Several currencies stand one under the other and are never added. Every figure comes from the
 * server, whose buckets make exactly the total of the list behind (backend ADR-0203).
 */
export function OpenItems({ tenantId, size }: { tenantId: number; size: Size }) {
  const aging = useQuery(openItemAgingQuery(tenantId))
  return (
    <StatisticCard
      title="Offene Posten"
      explanation={EXPLANATION}
      href={OPEN_ITEM_PATH}
      state={aging}
      data={aging.data?.currencies}
    >
      {(currencies) =>
        currencies.length === 0 ? (
          <NothingToCount>Keine Rechnung ist offen.</NothingToCount>
        ) : currencies.length === 1 ? (
          <OneCurrency currency={currencies[0]} size={size} />
        ) : (
          <SeveralCurrencies currencies={currencies} size={size} />
        )
      }
    </StatisticCard>
  )
}

/** From this many rows on, the bars are drawn thicker. */
const THICK_FROM = 5

/** The usual case: one figure in large, and its bars. */
function OneCurrency({ currency, size }: { currency: OpenItemsInCurrency; size: Size }) {
  const form = statisticForm(size)
  const { currencyCode, openTotal, count, overpaidTotal, overpaidCount } = currency
  return (
    <FigureWithChart
      form={form}
      figure={
        <>
          <MainFigure unit={currencyCode}>{formatAmount(openTotal)}</MainFigure>
          <p>{openInvoicesText(count)}</p>
        </>
      }
      more={
        <>
          <p className="font-medium text-text-primary">{overdueText(currency)}</p>
          {/* Under the bars it stands in their row. */}
          {form !== 'below' && overpaidCount > 0 && (
            <p>
              {formatCount(overpaidCount)} überzahlt: {formatAmount(overpaidTotal)}
            </p>
          )}
        </>
      }
      chartTitle="Nach Fälligkeit"
      chart={
        <AgeBars
          currency={currency}
          withOverpaid={form === 'below'}
          withCounts={form === 'below'}
          thick={size.height >= THICK_FROM}
        />
      }
    />
  )
}

/** As many currencies as fit, the first ones with their bars. */
function SeveralCurrencies({
  currencies,
  size,
}: {
  currencies: readonly OpenItemsInCurrency[]
  size: Size
}) {
  const { bars, lines, left } = currenciesThatFit(size, currencies.length)
  const notShown = currencies.slice(currencies.length - left)
  return (
    <>
      <ul className={`mt-1 flex min-h-0 flex-col gap-2 ${bars > 0 ? 'flex-1' : ''}`}>
        {currencies.slice(0, bars + lines).map((currency, index) => (
          <li
            key={currency.currencyCode}
            className={index < bars ? 'flex max-h-62 min-h-0 flex-auto flex-col' : undefined}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-small text-text-secondary">
              <p className="text-text-primary">
                <span className="text-small text-text-secondary">{currency.currencyCode}</span>{' '}
                <span className="text-heading leading-5 font-semibold">
                  {formatAmount(currency.openTotal)}
                </span>
              </p>
              <p>{overdueAmountText(currency)}</p>
            </div>
            {index < bars && (
              <div className="mt-1 flex min-h-0 flex-1 flex-col">
                <AgeBars currency={currency} withOverpaid />
              </div>
            )}
          </li>
        ))}
      </ul>
      {left > 0 && (
        <p className="mt-2 truncate text-small text-text-secondary">
          Weitere: {notShown.map(({ currencyCode }) => currencyCode).join(', ')}
        </p>
      )}
    </>
  )
}

/**
 * The buckets as bars, one under the other from not due to the oldest, with their amount beside
 * them.
 *
 * <p>All in one colour: their order is the scale, and the name says which one it is. The table is
 * what is seen and what is read out, so nothing has to be opened for the exact figures. In a narrow
 * widget the column of the bars gives way, and each one stands under its line, where it has the
 * whole width.
 */
function AgeBars({
  currency: { currencyCode, buckets, overpaidTotal, overpaidCount },
  withOverpaid,
  withCounts = false,
  thick = false,
}: {
  currency: OpenItemsInCurrency
  withOverpaid: boolean
  /** Shows how many invoices are behind a bar, where the widget is wide enough. */
  withCounts?: boolean
  /** Thicker bars, for a widget with the height for them. */
  thick?: boolean
}) {
  const countHeading = withCounts ? 'sr-only @[24rem]:not-sr-only' : 'sr-only'
  return (
    // Lets the pointer through to the link of the card: the rows are positioned, so they would lie
    // above it, and a click on a bar would lead nowhere.
    <div className={`pointer-events-none min-h-0 flex-1 ${thick ? 'max-h-96' : 'max-h-52'}`}>
      <table className="h-full w-full text-small leading-4.5 @[16rem]:leading-4">
        <caption className="sr-only">Offene Posten in {currencyCode} nach Fälligkeit</caption>
        <thead className={`text-caption text-text-secondary ${countHeading}`}>
          <tr>
            <th scope="col">
              <span className="sr-only">Überfällig seit</span>
            </th>
            <td className={BAR_COLUMN} />
            <th scope="col" className="text-right font-normal">
              Rechnungen
            </th>
            <th scope="col" className="text-right font-normal">
              Betrag
            </th>
          </tr>
        </thead>
        <tbody>
          {ageBars(buckets).map(({ bucket, label, share, count, amount }) => (
            <tr key={bucket} className="relative @max-[16rem]:align-top">
              <th
                scope="row"
                className="text-left font-normal whitespace-nowrap @max-[16rem]:pb-2 @[16rem]:pr-2"
              >
                {label}
                <span aria-hidden className="absolute inset-x-0 top-4.5 @[16rem]:hidden">
                  <Bar share={share} className="h-1.5" />
                </span>
              </th>
              <td aria-hidden className={`border-l border-line ${BAR_COLUMN}`}>
                <Bar share={share} className={thick ? 'h-4' : 'h-2'} />
              </td>
              <CountCell count={count} shown={withCounts} />
              <AmountCell amount={amount} />
            </tr>
          ))}
        </tbody>
        {withOverpaid && overpaidCount > 0 && (
          <tfoot className="text-text-secondary">
            <tr className="border-t border-line-subtle">
              <th scope="row" className="text-left font-normal">
                Überzahlt
              </th>
              {/* Gives way to a long amount instead of pushing it out of the card. */}
              <td className={`max-w-0 truncate ${BAR_COLUMN}`}>
                <span className="@max-[20rem]:hidden">im Total </span>abgezogen
              </td>
              <CountCell count={overpaidCount} shown={withCounts} />
              <AmountCell amount={overpaidTotal} />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

/** The column of the bars takes what the others leave, and is gone where that is next to nothing. */
const BAR_COLUMN = 'w-full @max-[16rem]:hidden'

/** One bar, as long as its share of the longest. Never so short that it is taken for none. */
function Bar({ share, className }: { share: number; className: string }) {
  if (share <= 0) return null
  return (
    <span
      style={{ width: `${share * 100}%` }}
      className={`block min-w-0.5 rounded-r-[var(--radius-xs)] bg-chart-1 ${className}`}
    />
  )
}

/** How many invoices; always read out, seen where there is room for a heading that says so. */
function CountCell({ count, shown }: { count: number; shown: boolean }) {
  return (
    <td
      className={`text-right whitespace-nowrap text-text-secondary tabular-nums ${
        shown ? '@[24rem]:pl-3' : ''
      }`}
    >
      <span className={shown ? 'sr-only @[24rem]:not-sr-only' : 'sr-only'}>
        {formatCount(count)}
      </span>
    </td>
  )
}

/** An amount, right-aligned under the others; nothing to collect steps back. */
function AmountCell({ amount }: { amount: number }) {
  return (
    <td
      className={`pl-2 text-right font-mono whitespace-nowrap tabular-nums ${
        amount === 0 ? 'text-text-secondary' : ''
      }`}
    >
      {formatAmount(amount)}
    </td>
  )
}
