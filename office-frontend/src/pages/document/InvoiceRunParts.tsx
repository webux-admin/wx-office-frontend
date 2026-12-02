import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { invoiceLabel } from '../../lib/invoiceRun'
import type { OriginState } from '../../lib/origin'
import { invoicePathOf } from '../../lib/timeBilling'

/**
 * One of the lists of a run over many invoices; an empty list shows nothing at all.
 *
 * @param title what the list holds
 * @param count how many, beside the title
 */
export function RunSection({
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
      {children}
    </section>
  )
}

/**
 * The invoices a run left alone or that broke, each with a link and what to tell about it.
 *
 * @param rows the invoices
 * @param origin where an invoice opened from here leads back to
 */
export function RunLeftList({
  rows,
  origin,
}: {
  rows: readonly {
    documentId: number
    documentNumber?: string | null
    recipientName?: string | null
    message?: string | null
  }[]
  origin: OriginState
}) {
  return (
    <ul className="grid gap-1 text-body">
      {rows.map((row) => (
        <li key={row.documentId} className="flex flex-wrap items-baseline gap-x-2">
          <Link
            to={invoicePathOf(row.documentId)}
            state={origin}
            className="font-mono text-small text-accent-text hover:underline"
          >
            {invoiceLabel(row)}
          </Link>
          {row.recipientName != null && <span>{row.recipientName}</span>}
          <span className="text-small text-text-secondary">{row.message}</span>
        </li>
      ))}
    </ul>
  )
}
