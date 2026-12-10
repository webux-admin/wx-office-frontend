import { useMutation } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { ErrorNotice } from '../../components/Notice'
import { assignWithCharges, chargesSettlementLabel } from '../../lib/clearing'
import type { AssignedPayment, WorklistRow } from '../../lib/types'
import { ChargeProofLine } from './MatchReason'

/**
 * Settles a movement with the bank charges the statement proves: the payment and a write-off
 * «Bankspesen» on the invoice the cascade found, in one step.
 *
 * <p><b>Only shown with proof.</b> The fees of the banks in the payment chain are an expense,
 * not a reduction of the consideration; «Spesen» a customer took off on his own are an
 * underpayment and stay owed. The amount alone does not tell the two apart, so the server sends
 * `chargeProof` only where `Chrgs` or `InstdAmt` on the camt statement explain the rest to the
 * rappen — and the basket offers nothing else (backend ADR-0199, ADR-0110).
 *
 * <p>Renders nothing for a row without proof or without a proposed invoice; whether the user may
 * use it at all decides the page (`offersChargesSettlement`).
 */
export function ChargesSettlement({
  tenantId,
  row,
  onSettled,
}: {
  tenantId: number
  row: WorklistRow
  /** Called with the two lines written: the payment, then the charges. */
  onSettled: (written: AssignedPayment[]) => void
}) {
  const settle = useMutation({
    mutationFn: (documentId: number) => assignWithCharges(tenantId, row.id, documentId),
    onSuccess: onSettled,
  })

  const proof = row.chargeProof
  const documentId = row.bestDocumentId
  if (proof === undefined || documentId === undefined) return null

  return (
    <div
      className="mt-4 grid gap-2 rounded-[var(--radius-md)] bg-sunken p-3"
      data-testid="charges-settlement"
    >
      <ChargeProofLine proof={proof} currencyCode={row.currencyCode} />
      <p className="text-small text-text-tertiary">
        Mit den Spesen ist {row.bestDocumentNumber ?? `Beleg ${documentId}`} auf den Rappen
        ausgeglichen. Gebucht werden die Zahlung und eine Ausbuchung «Bankspesen» — beide oder
        keine.
      </p>
      <span>
        <Button
          variant="secondary"
          onClick={() => settle.mutate(documentId)}
          busy={settle.isPending}
        >
          {chargesSettlementLabel(proof, row.currencyCode)}
        </Button>
      </span>
      {settle.error !== null && <ErrorNotice error={settle.error} />}
    </div>
  )
}
