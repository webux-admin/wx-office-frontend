import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { ErrorNotice } from '../../components/Notice'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import { fieldErrorsOf, isToldByFields } from '../../lib/fieldErrors'
import { formatAmount, formatDate, toIsoDate } from '../../lib/format'
import {
  CREDIT_USE_REASONS,
  CREDIT_USE_REASON_HINTS,
  REFUND_REASON_ORDER,
  RELEASE_REASON_ORDER,
  refundCredit,
  releaseCredit,
} from '../../lib/customerCredit'
import type { CreditUseReason, CustomerCredit } from '../../lib/types'
import { MoneyAccountField } from './MoneyAccountField'
import { refundAccountRequired } from './moneyAccount'
import { useAdvancesAssigned, useBooksKept } from './useBooksKept'
import {
  MAX_IBAN_LENGTH,
  MAX_NOTE_LENGTH,
  creditUseComplaint,
  proposedUse,
  releaseNoteReason,
  releaseTaxSentence,
  toCreditUsePayload,
  type CreditUseForm,
} from './creditForm'

/**
 * Pays a customer credit back, or releases it to income.
 *
 * <p><b>One dialog, two operations, and the reason decides which.</b> Both dispose of somebody
 * else's money without a service in return, both need a reason from a closed catalogue and a
 * booking date — only the refund names an account it went to (backend ADR-0104).
 *
 * <p>The IBAN field disappears on a release: it pays nothing out, and an account would be a
 * receipt for a payment that never happened. The database refuses it too.
 *
 * <p><b>The money account goes with the IBAN and is not the same fact.</b> The IBAN says where
 * the money went, the account says out of which of the tenant's own accounts it left. From the
 * changeover day on, in the currency of the books, the refund books and needs its account — a
 * refund without one would leave 2030 holding money that is gone (backend ADR-0194). A release
 * needs neither: it books the advances against income all by itself (backend ADR-0128).
 *
 * <p><b>A release up to and including «Verjährt frühestens am» needs a note</b>, for both
 * reasons: on the last day of the period the customer can still claim the money. It books on
 * its own account, `GUTHABEN_AUFLOESUNG`, with the tax of where the money came from — none on a
 * prepayment, the rates of the invoices on the rest of a receipt that settled them, and none on
 * a receipt that settled nothing, which the dialog names as an open question under MWSTG
 * Art. 69 (backend ADR-0198).
 *
 * @param credit  the credit being used up, for the ceiling and the pre-fill
 * @param mode    whether this pays out or releases
 * @param onSaved called after something was stored, so the caller can refresh its lists
 */
export function CreditUseDialog({
  open,
  tenantId,
  credit,
  mode,
  onClose,
  onSaved,
}: {
  open: boolean
  tenantId: number
  credit: CustomerCredit
  mode: 'refund' | 'release'
  onClose: () => void
  onSaved: () => void
}) {
  const today = toIsoDate()
  const reasons = mode === 'refund' ? REFUND_REASON_ORDER : RELEASE_REASON_ORDER
  const [form, setForm] = useState<CreditUseForm>(
    () => proposedUse(reasons[0]!, credit.remaining, today),
  )

  // Adjusted while rendering rather than in an effect: what the dialog shows follows the
  // credit it was opened on, and that is decided outside.
  const opened = open ? `${mode}:${credit.receiptId}:${credit.remaining}` : null
  const [shown, setShown] = useState<string | null>(opened)
  if (opened !== shown) {
    setShown(opened)
    if (opened !== null) setForm(proposedUse(reasons[0]!, credit.remaining, today))
  }

  const save = useMutation({
    mutationFn: () => {
      const body = toCreditUsePayload(form)
      return mode === 'refund'
        ? refundCredit(tenantId, credit.receiptId, body)
        : releaseCredit(tenantId, credit.receiptId, body)
    },
    onSuccess: () => {
      onSaved()
      onClose()
    },
  })

  const isRefund = mode === 'refund'
  const kept = useBooksKept(tenantId)
  const advancesAssigned = useAdvancesAssigned(tenantId, isRefund && kept.picks)
  const accountRequired =
    isRefund &&
    refundAccountRequired(form.bookingDate, credit.currency, kept.books, advancesAssigned)
  const noteReason = isRefund
    ? null
    : releaseNoteReason(credit.earliestLimitationDate, form.bookingDate)
  const complaint = creditUseComplaint(form, credit.remaining, today, accountRequired, noteReason)
  // Shown fields that carry their own message: the money account on a refund that books, the
  // note on a release refused before its day of limitation.
  const fieldsShown = isRefund && kept.shown ? ['ledgerAccount', 'note'] : ['note']

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isRefund ? 'Guthaben zurückzahlen' : 'Guthaben auflösen'}
      description={`${credit.payerName ?? 'Dieser Kunde'} — noch offen ${formatAmount(credit.remaining)} ${credit.currency}. Das Buchungsdatum ist getrennt vom Valutadatum des Geldes.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            onClick={() => save.mutate()}
            busy={save.isPending}
            disabled={complaint !== null}
          >
            {isRefund ? 'Zurückzahlen' : 'Auflösen'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <SelectField
          label="Grund"
          value={form.reason}
          onChange={(event) =>
            setForm({ ...form, reason: event.target.value as CreditUseReason })
          }
          hint={CREDIT_USE_REASON_HINTS[form.reason]}
        >
          {reasons.map((code) => (
            <option key={code} value={code}>
              {CREDIT_USE_REASONS[code]}
            </option>
          ))}
        </SelectField>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={`Betrag in ${credit.currency}`}
            value={form.amount}
            onChange={(event) => setForm({ ...form, amount: event.target.value })}
            inputMode="decimal"
            numeric
          />
          <TextField
            label="Buchungsdatum"
            type="date"
            max={today}
            value={form.bookingDate}
            onChange={(event) => setForm({ ...form, bookingDate: event.target.value })}
            tooltip="Wann darüber verfügt wurde. Nie in der Zukunft."
          />
        </div>

        {isRefund && (
          <TextField
            label="IBAN"
            value={form.refundIban}
            onChange={(event) => setForm({ ...form, refundIban: event.target.value })}
            maxLength={MAX_IBAN_LENGTH}
            tooltip="Wohin das Geld ging. Freiwillig, aber der beste Nachweis."
          />
        )}

        {/* Only on a refund, and only where this tenant keeps books here. A release moves
            nothing in a bank — it books 2030 against income by itself — so there is no money
            account to name. The IBAN above is a different fact: it says where the money went,
            this says out of which of the tenant's own accounts (backend ADR-0194). */}
        {isRefund && kept.shown && (
          <MoneyAccountField
            tenantId={tenantId}
            picks={kept.picks}
            value={form.ledgerAccount}
            onChange={(number) => setForm({ ...form, ledgerAccount: number })}
            required={accountRequired}
            error={fieldErrorsOf(save.error).ledgerAccount}
            tooltip="Von welchem Konto das Geld abging. Die Gegenseite ist 2030 «Erhaltene Anzahlungen». Ab dem Stichtag wird die Rückzahlung gebucht und braucht ihr Geldkonto."
          />
        )}

        <TextField
          label="Bemerkung"
          value={form.note}
          onChange={(event) => setForm({ ...form, note: event.target.value })}
          maxLength={MAX_NOTE_LENGTH}
          required={noteReason !== null}
          error={fieldErrorsOf(save.error).note}
          tooltip={
            noteReason !== null
              ? 'Pflicht bis und mit dem Tag, an dem das Guthaben frühestens verjährt: warum der Kunde das Geld nicht mehr fordern kann. Steht neben dem Grund, nie statt seiner.'
              : 'Steht neben dem Grund, nie statt seiner.'
          }
        />

        {!isRefund && (
          <p className="text-small text-text-secondary">
            Eine Auflösung ist eine Entscheidung des Mandanten, keine der Software: die
            Verjährung ist eine Einrede, die ein Richter nicht von Amtes wegen berücksichtigt
            (OR Art. 142).{' '}
            {credit.earliestLimitationDate !== undefined &&
              `Verjährt frühestens am ${formatDate(credit.earliestLimitationDate)}. `}
            Gebucht wird 2030 gegen das Konto der Auflösung, ein Ertragskonto der Klasse 8, etwa
            8510 «Periodenfremder Ertrag».{' '}
            {releaseTaxSentence(credit)}
          </p>
        )}

        {complaint !== null && (
          <p className="text-small text-text-secondary" aria-live="polite">
            {complaint}
          </p>
        )}
        {save.error !== null && !isToldByFields(save.error, fieldsShown) && (
          <ErrorNotice error={save.error} />
        )}
      </div>
    </Dialog>
  )
}
