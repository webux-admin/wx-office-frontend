import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice } from '../../components/Notice'
import { fieldErrorsOf, isToldByFields } from '../../lib/fieldErrors'
import { formatAmount } from '../../lib/format'
import { creditSurplus } from '../../lib/receivable'
import { MoneyAccountField } from '../payment/MoneyAccountField'
import { useBooksKept } from '../payment/useBooksKept'

/** The one field of this dialog, as the backend names it. */
const ACCOUNT_FIELD = 'ledgerAccount'

/**
 * «Als Guthaben führen»: what was paid too much on a Rechnung becomes a customer credit.
 *
 * <p>A credit is the rest of a payment receipt, and a payment recorded on the Rechnung has none.
 * The server takes the payment back, records it as a receipt of the same day and assigns what
 * the Rechnung is owed — in one step (backend ADR-0206). The dialog says so, because three lines
 * appear in the list below where one stood.
 *
 * <p><b>The money account is asked for only when the server asks.</b> A booked payment carries
 * its account in its booking, and the mask cannot see whether one exists. So nobody is asked in
 * the everyday case, and where the account is missing the answer names the field.
 *
 * <p>Mounted for as long as it is open, so each opening starts without the last answer.
 *
 * @param amount   what was paid too much, the whole of it
 * @param onMoved  called once the surplus is a credit
 */
export function SurplusCreditDialog({
  tenantId,
  documentId,
  amount,
  currency,
  onClose,
  onMoved,
}: {
  tenantId: number
  documentId: number
  amount: number
  currency: string
  onClose: () => void
  onMoved: () => void
}) {
  const [account, setAccount] = useState('')
  const kept = useBooksKept(tenantId)

  const move = useMutation({
    mutationFn: () =>
      creditSurplus(tenantId, documentId, {
        amount,
        ledgerAccount: account.trim() === '' ? undefined : account.trim(),
      }),
    onSuccess: onMoved,
  })

  const accountError = fieldErrorsOf(move.error)[ACCOUNT_FIELD]
  // Once asked, the field stays: it must not vanish while the second attempt runs.
  const [asked, setAsked] = useState(false)
  if (accountError !== undefined && !asked) setAsked(true)

  const blocked = asked && account.trim() === ''
  const submit = () => {
    if (!blocked && !move.isPending) move.mutate()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Als Guthaben führen"
      description={`${formatAmount(amount)} ${currency} werden zum Guthaben des Kunden.`}
      onSubmit={submit}
      footer={
        <>
          <DialogCancelButton />
          <Button onClick={submit} busy={move.isPending} disabled={blocked}>
            Als Guthaben führen
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {move.error !== null && !isToldByFields(move.error, [ACCOUNT_FIELD]) && (
          <ErrorNotice error={move.error} />
        )}
        <p className="text-body">
          Es steht danach unter «Zahlungen», «Guthaben». Von dort wird es zurückbezahlt oder auf
          eine andere Rechnung angerechnet.
        </p>
        <p className="text-small text-text-secondary">
          Die Zahlung wird dafür storniert. Als Zahlungseingang mit derselben Valuta wird sie
          dieser Rechnung wieder zugewiesen, so weit sie offen ist; der Rest ist das Guthaben.
        </p>
        {asked && (
          <MoneyAccountField
            tenantId={tenantId}
            picks={kept.picks}
            value={account}
            onChange={setAccount}
            required
            error={accountError}
            tooltip="Das Konto, auf dem das Geld eingegangen ist. Die Zahlung war nicht gebucht, darum ist es nicht bekannt."
          />
        )}
      </div>
    </Dialog>
  )
}
