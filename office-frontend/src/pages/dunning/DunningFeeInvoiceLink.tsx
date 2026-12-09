import { Link } from 'react-router-dom'
import { feeInvoicePathOf } from '../../lib/dunning'
import { formatAmount } from '../../lib/format'
import type { DunningNotice } from '../../lib/types'

/**
 * The fee invoice a reminder charged, with its amount and a link to its mask — or a dash where
 * the reminder charged none.
 *
 * <p>The fee stands in the accounting currency, whatever the currency of the chased invoice,
 * so the currency comes from the fee invoice and not from the reminder (backend ADR-0183).
 */
export function DunningFeeInvoiceLink({ notice }: { notice: DunningNotice }) {
  const path = feeInvoicePathOf(notice)
  if (path === null) return <span className="text-text-tertiary">–</span>
  return (
    <span className="whitespace-nowrap">
      <span className="tabular-nums">{formatAmount(notice.feeAmount)}</span>{' '}
      <span className="text-text-tertiary">{notice.feeCurrency}</span>
      <span className="block text-small">
        <Link className="font-mono hover:underline" to={path}>
          {notice.feeInvoiceNumber ?? `Beleg ${notice.feeInvoiceDocumentId}`}
        </Link>
      </span>
    </span>
  )
}
