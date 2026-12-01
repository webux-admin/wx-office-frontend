import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { Button } from '../../components/Button'
import { Panel } from '../../components/Panel'
import {
  MONTHLY_INVOICES_ORIGIN,
  MONTHLY_INVOICE_PARTS,
  MONTHLY_INVOICE_PART_LABELS,
  draftsOf,
  failedHintText,
  failedParts,
  outcomeLists,
  outcomeText,
  retryLabel,
  type CustomerOutcome,
  type MonthlyInvoicePart,
  type MonthlyRunOutcome,
} from '../../lib/monthlyInvoices'
import { monthLabel } from '../../lib/subscription'
import { invoicePathOf } from '../../lib/timeBilling'

/**
 * What the run did, per customer and with all three parts together, in three lists: the
 * customers with a draft written, the customers only skipped, and the customers a part failed
 * for — with the sentence of the backend, what is in the draft already, and a button that runs
 * only the part that failed (#151, frontend ADR-0098).
 *
 * <p>No amount: what a run answers about a draft is a running total, gross from the subscription
 * and the Lieferscheine but net from the time. The draft says what it holds.
 *
 * @param outcome what the run did, per customer
 * @param month the billing month, for the title
 * @param retrying the customer and part being run again, while that runs
 * @param onRetry runs one part again for one customer
 */
export function RunOutcome({
  outcome,
  month,
  retrying,
  onRetry,
}: {
  outcome: MonthlyRunOutcome
  month: string
  retrying: { partnerId: number; part: MonthlyInvoicePart } | null
  onRetry: (partnerId: number, part: MonthlyInvoicePart) => void
}) {
  const lists = outcomeLists(outcome)
  return (
    <Panel title={`Ergebnis ${monthLabel(month)}`}>
      <div className="grid gap-4" aria-live="polite">
        <p className="flex items-center gap-2 text-body">
          <Check size={15} className="text-accent-text" aria-hidden />
          {outcomeText(lists)}
        </p>

        <OutcomeSection title="Entwürfe geschrieben" count={lists.written.length}>
          {lists.written.map((customer) => (
            <CustomerRow key={customerKey(customer)} customer={customer} />
          ))}
        </OutcomeSection>

        <OutcomeSection title="Übersprungen" count={lists.skipped.length}>
          {lists.skipped.map((customer) => (
            <CustomerRow key={customerKey(customer)} customer={customer} />
          ))}
        </OutcomeSection>

        <OutcomeSection title="Fehlgeschlagen" count={lists.failed.length}>
          {lists.failed.map((customer) => (
            <CustomerRow key={customerKey(customer)} customer={customer}>
              <p className="text-small text-text-secondary">{failedHintText(customer)}</p>
              {customer.partnerId !== null && (
                <span className="flex flex-wrap gap-2">
                  {failedParts(customer).map((part) => (
                    <Button
                      key={part}
                      variant="secondary"
                      busy={retrying?.partnerId === customer.partnerId && retrying.part === part}
                      disabled={retrying !== null}
                      onClick={() => onRetry(customer.partnerId ?? 0, part)}
                    >
                      {retryLabel(part)}
                      <span className="sr-only"> für {customer.customerName}</span>
                    </Button>
                  ))}
                </span>
              )}
            </CustomerRow>
          ))}
        </OutcomeSection>
      </div>
    </Panel>
  )
}

function customerKey(customer: CustomerOutcome): string {
  return customer.partnerId === null ? `name:${customer.customerName}` : `id:${customer.partnerId}`
}

/** One customer of a list: his drafts, then per part what was written, left alone or broke. */
function CustomerRow({ customer, children }: { customer: CustomerOutcome; children?: ReactNode }) {
  const drafts = draftsOf(customer)
  return (
    <li className="grid gap-1 border-b border-line-subtle pb-3 last:border-b-0 last:pb-0">
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-medium">{customer.customerName}</span>
        {drafts.map((draft) => (
          <Link
            key={draft.documentId}
            to={invoicePathOf(draft.documentId)}
            state={MONTHLY_INVOICES_ORIGIN}
            className="text-small text-accent-text hover:underline"
          >
            {draft.newDraft ? 'Neuer Entwurf' : 'Entwurf'} {draft.currency} öffnen
          </Link>
        ))}
      </span>
      <ul className="grid gap-0.5 text-small text-text-secondary">
        {MONTHLY_INVOICE_PARTS.map((part) => {
          const done = customer.parts[part]
          if (done === undefined) return null
          return (
            <Fragment key={part}>
              {done.written.length > 0 && (
                <li>
                  {MONTHLY_INVOICE_PART_LABELS[part]}: {done.written.join(', ')}
                </li>
              )}
              {done.skipped.map((message, index) => (
                <li key={`skipped-${index}`}>
                  {MONTHLY_INVOICE_PART_LABELS[part]} übersprungen: {message}
                </li>
              ))}
              {done.failed.map((message, index) => (
                <li key={`failed-${index}`} className="text-danger">
                  {MONTHLY_INVOICE_PART_LABELS[part]} fehlgeschlagen: {message}
                </li>
              ))}
            </Fragment>
          )
        })}
      </ul>
      {children}
    </li>
  )
}

/** One of the lists; an empty list shows nothing at all. */
function OutcomeSection({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: ReactNode
}) {
  if (count === 0) return null
  return (
    <section className="grid gap-2">
      <h3 className="text-control font-semibold">
        {title} <span className="tabular-nums text-text-tertiary">{count}</span>
      </h3>
      <ul className="grid gap-3">{children}</ul>
    </section>
  )
}
