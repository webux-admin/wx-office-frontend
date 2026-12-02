import { useAuth } from '../../auth/useAuth'
import { maySendMany } from '../../lib/invoiceRun'
import { useRunsModule } from '../../lib/modules'
import type { OriginState } from '../../lib/origin'
import type { InvoiceFinaliseResult, InvoiceMailResult } from '../../lib/types'
import { FinaliseRunDialog } from './FinaliseRunDialog'
import { MailRunDialog } from './MailRunDialog'

/** What is being done with which invoices, in the order their numbers follow. */
export type InvoiceRunStep = { kind: 'issue' | 'send'; documentIds: number[] }

/**
 * The two boxes over a selection of invoices — issue, then send what was issued — for the two
 * screens that offer them: the list of invoices and the monthly invoices (frontend ADR-0099).
 *
 * <p>The way from the one to the other is here, so both screens offer it alike: only where the
 * session may send and the tenant runs the outbox.
 *
 * @param step what is open; `null` for nothing
 * @param onStep opens another step, or closes with `null`
 * @param origin where an invoice opened from here leads back to
 * @param onIssued told the result once a run has issued
 * @param onSent told the result once a run has sent
 */
export function InvoiceRunDialogs({
  tenantId,
  step,
  onStep,
  origin,
  onIssued,
  onSent,
}: {
  tenantId: number
  step: InvoiceRunStep | null
  onStep: (step: InvoiceRunStep | null) => void
  origin: OriginState
  onIssued?: (result: InvoiceFinaliseResult) => void
  onSent?: (result: InvoiceMailResult) => void
}) {
  const { can } = useAuth()
  const runs = useRunsModule()
  if (step === null) return null
  if (step.kind === 'send') {
    return (
      <MailRunDialog
        tenantId={tenantId}
        documentIds={step.documentIds}
        origin={origin}
        onClose={() => onStep(null)}
        onSent={onSent}
      />
    )
  }
  return (
    <FinaliseRunDialog
      tenantId={tenantId}
      documentIds={step.documentIds}
      origin={origin}
      onClose={() => onStep(null)}
      onIssued={onIssued}
      onSend={
        maySendMany(can, runs)
          ? (documentIds) => onStep({ kind: 'send', documentIds })
          : undefined
      }
    />
  )
}
