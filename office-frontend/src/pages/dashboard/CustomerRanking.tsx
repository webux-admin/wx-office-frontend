import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { rankedCustomersThatFit } from '../../dashboard/statistics'
import { formatAmount, formatCount } from '../../lib/format'
import type { RankedCustomer } from '../../lib/types'
import { CurrencyStatisticCard } from './CurrencyStatisticCard'
import { NOTHING_INVOICED, REVENUE_EXPLANATION } from './InvoicedRevenue'
import { ORIGIN } from './origin'
import { revenueByCustomerQuery } from './queries'
import { barShare, monthSpanText } from './revenue'

/**
 * The customers with the largest invoiced revenue of the last twelve months, as many as fit, then
 * all others together and the total.
 *
 * <p>The server is asked for exactly as many as are shown, because it adds up the others: the rows
 * on screen and the line under them always make the total. A name leads to its customer for
 * whoever may read them; the amounts are there for everybody who reads the invoices.
 */
export function CustomerRanking({ tenantId, height }: { tenantId: number; height: number }) {
  const { can } = useAuth()
  const [chosen, setChosen] = useState<string>()
  const rows = rankedCustomersThatFit(height)
  const ranking = useQuery({
    ...revenueByCustomerQuery(tenantId, rows),
    // A widget that is made higher keeps its rows while the further ones arrive.
    placeholderData: keepPreviousData,
  })
  const { data } = ranking

  return (
    <CurrencyStatisticCard
      title="Umsatz nach Kunde"
      explanation={`${
        data === undefined
          ? ''
          : `Fakturierter Umsatz von ${monthSpanText(data.from.slice(0, 7), data.to.slice(0, 7))}. `
      }${REVENUE_EXPLANATION}`}
      state={ranking}
      blocks={data?.currencies}
      empty={NOTHING_INVOICED}
      chosen={chosen}
      onChoose={setChosen}
    >
      {({ currencyCode, total, customers, otherCustomers, otherNet }) => (
        <>
          <p className="mt-0.5 text-small text-text-secondary">
            Letzte zwölf Monate, in {currencyCode}
          </p>
          {customers.length === 0 ? (
            <p className="mt-3 text-body text-text-secondary">
              In diesen zwölf Monaten wurde nichts fakturiert.
            </p>
          ) : (
            <>
              <ol className="mt-2">
                {customers.slice(0, rows).map((customer) => (
                  <RankedRow
                    key={customer.partnerId}
                    customer={customer}
                    share={barShare(customer.net, customers[0].net)}
                    linked={can('PARTNER_READ')}
                  />
                ))}
              </ol>
              <dl className="mt-1 text-small">
                {/* Of an answer for another height the others are not those left out here. */}
                {otherCustomers > 0 && !ranking.isPlaceholderData && (
                  <SumRow
                    label={
                      otherCustomers === 1
                        ? '1 übriger Kunde'
                        : `${formatCount(otherCustomers)} übrige Kunden`
                    }
                    amount={otherNet}
                  />
                )}
                <SumRow label="Total" amount={total} strong />
              </dl>
            </>
          )}
        </>
      )}
    </CurrencyStatisticCard>
  )
}

/** One customer: name and amount, and under them the bar, as long as their share of the largest. */
function RankedRow({
  customer: { partnerId, name, net },
  share,
  linked,
}: {
  customer: RankedCustomer
  share: number
  linked: boolean
}) {
  const content: ReactNode = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span title={name} className="min-w-0 truncate text-body leading-4.5">
          {name}
        </span>
        <span className="shrink-0 font-mono text-small tabular-nums">{formatAmount(net)}</span>
      </span>
      <span aria-hidden className="mt-1 block h-1.5">
        {share > 0 && (
          <span
            style={{ width: `${share * 100}%` }}
            className="block h-full min-w-0.5 rounded-r-[var(--radius-xs)] bg-chart-1"
          />
        )}
      </span>
    </>
  )
  const className = 'block py-1'
  return (
    <li>
      {linked ? (
        <Link
          to={`/kunden/${partnerId}`}
          state={ORIGIN}
          className={`${className} transition-colors hover:text-accent-text`}
        >
          {content}
        </Link>
      ) : (
        <span className={className}>{content}</span>
      )}
    </li>
  )
}

/** What stands under the customers: the others together, and the total on a rule. */
function SumRow({
  label,
  amount,
  strong = false,
}: {
  label: string
  amount: number
  strong?: boolean
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 py-1 leading-4.5 ${
        strong ? 'border-t border-line-subtle font-medium' : 'text-text-secondary'
      }`}
    >
      <dt className="min-w-0 truncate">{label}</dt>
      <dd className="shrink-0 font-mono tabular-nums">{formatAmount(amount)}</dd>
    </div>
  )
}
