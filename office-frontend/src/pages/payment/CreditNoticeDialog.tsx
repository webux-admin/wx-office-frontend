import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { ErrorNotice } from '../../components/Notice'
import { TextAreaField } from '../../components/TextAreaField'
import { TextField } from '../../components/TextField'
import { fieldErrorsOf, isToldByFields } from '../../lib/fieldErrors'
import { formatAmount, formatDate, toIsoDate } from '../../lib/format'
import {
  CREDIT_NOTICE_KINDS,
  customerCreditsKey,
  fetchCreditNotices,
  recordCreditNotice,
} from '../../lib/customerCredit'
import type { CreditNoticeKind, CustomerCredit } from '../../lib/types'
import {
  MAX_EVIDENCE_LENGTH,
  creditNoticeComplaint,
  emptyNotice,
  toCreditNoticePayload,
  type CreditNoticeForm,
} from './creditForm'

/**
 * Records when the customer was told about a credit, or when a prepayment fell due.
 *
 * <p><b>One dialog, two facts, and both only ever added.</b> A wrong entry is corrected by a
 * newer one, never changed: the day decides when a claim becomes time-barred, and a day that
 * moves without a trace would be no proof of anything. Both need evidence for the same reason
 * (backend ADR-0198).
 *
 * <p>The notice starts the three years of an overpayment (OR Art. 67 Abs. 1); on a prepayment
 * it is an acknowledgement and starts its ten years again (OR Art. 135 Ziff. 1, Art. 137 Abs. 1).
 * The due date starts the ten years of a prepayment (OR Art. 127, Art. 130 Abs. 1) and is
 * offered only there.
 *
 * <p>What was recorded before is listed under the form, so nobody records the same letter twice.
 *
 * @param credit  the credit the notice is about
 * @param kind    a notice to the customer, or the due date of a prepayment
 * @param onSaved called after the notice was stored, so the caller can refresh its lists
 */
export function CreditNoticeDialog({
  open,
  tenantId,
  credit,
  kind,
  onClose,
  onSaved,
}: {
  open: boolean
  tenantId: number
  credit: CustomerCredit
  kind: CreditNoticeKind
  onClose: () => void
  onSaved: () => void
}) {
  const today = toIsoDate()
  const [form, setForm] = useState<CreditNoticeForm>(() => emptyNotice(kind, today))

  // Adjusted while rendering rather than in an effect: what the dialog shows follows the credit
  // and the kind it was opened on, and that is decided outside.
  const opened = open ? `${kind}:${credit.receiptId}` : null
  const [shown, setShown] = useState<string | null>(opened)
  if (opened !== shown) {
    setShown(opened)
    if (opened !== null) setForm(emptyNotice(kind, today))
  }

  const notices = useQuery({
    queryKey: [...customerCreditsKey(tenantId), 'notices', credit.receiptId],
    queryFn: () => fetchCreditNotices(tenantId, credit.receiptId),
    enabled: open,
  })

  const save = useMutation({
    mutationFn: () =>
      recordCreditNotice(tenantId, credit.receiptId, toCreditNoticePayload(form)),
    onSuccess: () => {
      onSaved()
      onClose()
    },
  })

  const isNotice = kind === 'NOTICE'
  const complaint = creditNoticeComplaint(form, credit.valueDate, today)
  const errors = fieldErrorsOf(save.error)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isNotice ? 'Mitteilung erfassen' : 'Fälligkeit nennen'}
      description={`${credit.payerName ?? 'Dieser Kunde'} — noch offen ${formatAmount(credit.remaining)} ${credit.currency}, eingegangen am ${formatDate(credit.valueDate)}.`}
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
            Speichern
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <TextField
          label={isNotice ? 'Informiert am' : 'Fällig am'}
          type="date"
          min={credit.valueDate}
          max={isNotice ? today : undefined}
          value={form.effectiveOn}
          onChange={(event) => setForm({ ...form, effectiveOn: event.target.value })}
          error={errors.effectiveOn}
          tooltip={
            isNotice
              ? 'Der Tag, an dem der Kunde von seinem Guthaben erfuhr — das Datum des Briefs oder der Mail. Nie in der Zukunft.'
              : 'Der Tag, an dem der Kunde das Geld zurückfordern konnte — etwa sein Rückforderungsschreiben oder das Ende des Auftrags.'
          }
        />

        <TextAreaField
          label="Nachweis"
          required
          rows={3}
          value={form.evidence}
          onChange={(event) => setForm({ ...form, evidence: event.target.value })}
          maxLength={MAX_EVIDENCE_LENGTH}
          error={errors.evidence}
          tooltip="Womit es sich belegen lässt, zum Beispiel «Brief vom 01.06.2026, Kopie im Dossier»."
        />

        <p className="text-small text-text-secondary">
          {isNotice
            ? credit.kind === 'ADVANCE'
              ? 'Eine Mitteilung anerkennt die Schuld: liegt sie nach der Fälligkeit, beginnen die zehn Jahre neu (OR Art. 135 Ziff. 1, Art. 137 Abs. 1). Es zählt der späteste Tag.'
              : 'Ab dem Tag, an dem der Kunde von seinem Guthaben weiss, laufen drei Jahre, spätestens aber zehn Jahre ab dem Eingang (OR Art. 67 Abs. 1). Es zählt der späteste Tag.'
            : 'Ab der Fälligkeit der Rückzahlung laufen zehn Jahre (OR Art. 127, Art. 130 Abs. 1). Ein falscher Tag wird durch einen neuen Eintrag ersetzt; es zählt der jüngste.'}{' '}
          Erfasst wird nur, was geschehen ist — aufgelöst wird nie von selbst (OR Art. 142).
        </p>

        {notices.data !== undefined && notices.data.length > 0 && (
          <div className="grid gap-1">
            <p className="text-small font-medium text-text-secondary">Bisher erfasst</p>
            <ul className="grid gap-1 text-small">
              {notices.data.map((notice) => (
                <li key={notice.id} className="text-text-secondary">
                  <span className="tabular-nums">{formatDate(notice.effectiveOn)}</span>{' '}
                  {CREDIT_NOTICE_KINDS[notice.kind]} — {notice.evidence}
                </li>
              ))}
            </ul>
          </div>
        )}

        {complaint !== null && (
          <p className="text-small text-text-secondary" aria-live="polite">
            {complaint}
          </p>
        )}
        {save.error !== null && !isToldByFields(save.error, ['effectiveOn', 'evidence']) && (
          <ErrorNotice error={save.error} />
        )}
      </div>
    </Dialog>
  )
}
