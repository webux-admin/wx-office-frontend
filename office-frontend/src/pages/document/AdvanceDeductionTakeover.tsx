import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ReceiptText } from 'lucide-react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice } from '../../components/Notice'
import { api } from '../../lib/api'
import {
  advanceCandidatesKey,
  advanceCandidatesUrl,
  advanceDeductionsUrl,
  candidateTitle,
  deductionSummary,
  shareText,
  takenOffIds,
} from '../../lib/advanceDeduction'
import { formatAmount } from '../../lib/format'
import type { AdvanceDeductionCandidate, SalesDocument } from '../../lib/types'

/** What the dialog says before anything is chosen: the rule, in two sentences. */
const DESCRIPTION =
  'Die Akontorechnung kommt ohne MWST von der Schlussrechnung ab, je Steuersatz als eigene Position zum Satz der Akontorechnung; die MWST steht nur auf dem Rest (MWSTG Art. 27 Abs. 2). Ihre Zahlung bleibt auf der Akontorechnung.'

/**
 * «Akontorechnung verrechnen» on an invoice draft: the final invoice takes an advance invoice
 * off, net and rate by rate (backend ADR-0196, frontend ADR-0107).
 *
 * <p>Drawn only while the backend names an advance invoice to take off: issued, not reversed,
 * of the same customer and currency, and taken off nowhere else. The caller shows it on a draft
 * that can be changed and on no other document. What comes off is the backend's figure, after
 * Gutschriften and write-offs; nothing is added up here.
 *
 * @param base the invoice draft, for example `/api/tenants/1/invoices/42`
 * @param document the draft as the API returned it
 * @param onTaken called after the positions were written, so the draft is read anew
 */
export function AdvanceDeductionTakeover({
  tenantId,
  base,
  document,
  onTaken,
}: {
  tenantId: number
  base: string
  document: SalesDocument
  onTaken: () => void
}) {
  const [open, setOpen] = useState(false)

  // Keyed by what the draft takes off already: a deduction removed puts its advance back on the
  // list, and one written takes it away, without a second way to say so.
  const candidates = useQuery({
    queryKey: [...advanceCandidatesKey(tenantId, document.id), takenOffIds(document.lines)],
    queryFn: () => api.get<AdvanceDeductionCandidate[]>(advanceCandidatesUrl(base)),
  })
  const offered = Array.isArray(candidates.data) ? candidates.data : []

  if (offered.length === 0) return null
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ReceiptText size={15} aria-hidden />
        Akontorechnung verrechnen
      </Button>
      {open && (
        <AdvanceDeductionDialog
          base={base}
          candidates={offered}
          onClose={() => setOpen(false)}
          onTaken={() => {
            setOpen(false)
            onTaken()
          }}
        />
      )}
    </>
  )
}

/**
 * The choice of one advance invoice, with what it would take off per rate.
 *
 * <p>Mounted afresh on every opening, so a choice abandoned last time is not still ticked.
 */
function AdvanceDeductionDialog({
  base,
  candidates,
  onClose,
  onTaken,
}: {
  base: string
  candidates: AdvanceDeductionCandidate[]
  onClose: () => void
  onTaken: () => void
}) {
  const [chosen, setChosen] = useState<number | null>(
    candidates.length === 1 ? candidates[0].invoiceId : null,
  )

  const take = useMutation({
    mutationFn: (advanceInvoiceId: number) =>
      api.post<SalesDocument>(advanceDeductionsUrl(base), { advanceInvoiceId }),
    onSuccess: onTaken,
  })

  const submit = () => {
    if (chosen !== null && !take.isPending) take.mutate(chosen)
  }

  return (
    <Dialog
      open
      onClose={onClose}
      wide
      title="Akontorechnung verrechnen"
      description={DESCRIPTION}
      onSubmit={chosen === null ? undefined : submit}
      footer={
        <>
          <DialogCancelButton />
          <Button onClick={submit} busy={take.isPending} disabled={chosen === null}>
            Verrechnen
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-body font-medium text-text-primary">Akontorechnung</legend>
          {candidates.map((candidate) => (
            <label key={candidate.invoiceId} className="flex cursor-pointer items-start gap-3">
              <input
                type="radio"
                name="advance-invoice"
                className="mt-1"
                checked={chosen === candidate.invoiceId}
                onChange={() => {
                  setChosen(candidate.invoiceId)
                  take.reset()
                }}
              />
              <span className="grid gap-0.5">
                <span className="text-body text-text-primary">
                  {candidateTitle(candidate)}
                  <span className="ml-2 tabular-nums text-text-tertiary">
                    {formatAmount(candidate.totalGross)} {candidate.currency}
                  </span>
                </span>
                {candidate.shares.map((share) => (
                  <span
                    key={`${share.vatCategory}-${share.vatRate}`}
                    className="text-small text-text-secondary"
                  >
                    {shareText(share, candidate.currency)}
                  </span>
                ))}
                <span className="text-small text-text-secondary">
                  {deductionSummary(candidate)}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        {take.error !== null && <ErrorNotice error={take.error} />}
      </div>
    </Dialog>
  )
}
