import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { invoiceLabel } from '../../lib/invoiceRun'
import { invoicePathOf } from '../../lib/timeBilling'

/**
 * An invoice of a run, opened in a new tab: the box over the page holds a result or a decision
 * that a link in the same tab would throw away.
 *
 * @param row the invoice
 */
export function InvoiceLink({
  row,
}: {
  row: { documentId: number; documentNumber?: string | null }
}) {
  return (
    <Link
      to={invoicePathOf(row.documentId)}
      target="_blank"
      rel="noreferrer"
      className="font-mono text-small text-accent-text hover:underline"
    >
      {invoiceLabel(row)}
      <span className="sr-only"> (öffnet in neuem Tab)</span>
    </Link>
  )
}

/**
 * One of the lists of a run over many invoices; an empty list shows nothing at all.
 *
 * @param title what the list holds
 * @param count how many, beside the title
 * @param hint one sentence about what to do with it
 */
export function RunSection({
  title,
  count,
  hint,
  children,
}: {
  title: string
  count: number
  hint?: string
  children: ReactNode
}) {
  if (count === 0) return null
  return (
    <section className="grid gap-2">
      <h3 className="text-control font-semibold">
        {title} <span className="tabular-nums text-text-tertiary">{count}</span>
      </h3>
      {hint !== undefined && <p className="text-small text-text-secondary">{hint}</p>}
      {children}
    </section>
  )
}

/**
 * The invoices a run left alone or that broke, each with a link and what to tell about it.
 *
 * @param rows the invoices
 */
export function RunLeftList({
  rows,
}: {
  rows: readonly {
    documentId: number
    documentNumber?: string | null
    recipientName?: string | null
    message?: string | null
  }[]
}) {
  return (
    <ul className="grid gap-1 text-body">
      {rows.map((row) => (
        <li key={row.documentId} className="flex flex-wrap items-baseline gap-x-2">
          <InvoiceLink row={row} />
          {row.recipientName != null && <span>{row.recipientName}</span>}
          <span className="text-small text-text-secondary">{row.message}</span>
        </li>
      ))}
    </ul>
  )
}
