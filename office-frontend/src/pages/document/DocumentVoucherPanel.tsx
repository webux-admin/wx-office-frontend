import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '../../components/Button'
import { ErrorNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { TextField } from '../../components/TextField'
import { api } from '../../lib/api'
import { formatAmount } from '../../lib/format'
import type { SalesDocument } from '../../lib/types'
import {
  EMPTY_VOUCHER_ROW,
  MAX_VOUCHER_NUMBER_LENGTH,
  toVoucherRows,
  toVouchersPayload,
  voucherComplaint,
  type VoucherRow,
} from './voucherForm'

const TITLE = 'Gutscheine'

/** The three kinds of Gutschein go three ways, and only the first of them comes here. */
const DESCRIPTION =
  'Wertgutschein: hier einlösen. Leistungsgutschein: als negative Position zum Satz der Leistung. Rabattgutschein: als Rabatt.'

/**
 * The Wertgutscheine that pay an invoice.
 *
 * <p>A voucher pays, it does not reduce: the positions and the total stay as they are, with
 * their VAT, and what is left to pay stands underneath — as the server worked it out, never
 * added up here. When the invoice is issued each voucher becomes a settlement line «Gutschein»
 * in the payments, and the paper prints «Bezahlt mit Gutschein Nr. …» and «Zu zahlen» (backend
 * ADR-0190).
 *
 * @param base the invoice, for example `/api/tenants/1/invoices/42`
 * @param document the invoice as the API returned it
 * @param editable whether the vouchers may be changed, which needs a draft and the right
 * @param readOnlyNote why they may not be changed, when the reason is the missing right
 * @param onChanged called once the backend has taken them
 */
export function DocumentVoucherPanel({
  base,
  document,
  editable,
  readOnlyNote,
  onChanged,
}: {
  base: string
  document: SalesDocument
  editable: boolean
  readOnlyNote?: string
  onChanged: () => void
}) {
  const [rows, setRows] = useState<VoucherRow[]>(() => toVoucherRows(document))
  const [complaint, setComplaint] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: () => api.put<SalesDocument>(`${base}/vouchers`, toVouchersPayload(rows)),
    onSuccess: onChanged,
  })

  const edit = (next: VoucherRow[]) => {
    setRows(next)
    setComplaint(null)
    save.reset()
  }

  const change = (index: number, patch: Partial<VoucherRow>) =>
    edit(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)))

  const submit = () => {
    const problem = voucherComplaint(rows)
    setComplaint(problem)
    if (problem === null) save.mutate()
  }

  const stored = document.vouchers ?? []
  const due = document.amountDue ?? document.totalGross
  const failure = complaint === null ? save.error : new Error(complaint)

  return (
    <Panel
      title={TITLE}
      description={readOnlyNote ?? DESCRIPTION}
      action={
        editable ? (
          <Button variant="secondary" onClick={submit} busy={save.isPending}>
            Übernehmen
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-4">
        {editable ? (
          <div className="grid gap-3">
            {rows.map((row, index) => (
              <div key={index} className="grid items-end gap-3 sm:grid-cols-[3fr_2fr_auto]">
                <TextField
                  label={`Gutschein-Nr. ${index + 1}`}
                  value={row.voucherNumber}
                  onChange={(event) => change(index, { voucherNumber: event.target.value })}
                  maxLength={MAX_VOUCHER_NUMBER_LENGTH}
                />
                <TextField
                  label={`Betrag ${index + 1}`}
                  value={row.amount}
                  onChange={(event) => change(index, { amount: event.target.value })}
                  inputMode="decimal"
                  numeric
                  tooltip={`In ${document.currency}, mit MwSt.`}
                />
                <Button
                  variant="ghost"
                  onClick={() => edit(rows.filter((_, at) => at !== index))}
                >
                  Entfernen
                </Button>
              </div>
            ))}
            <span>
              <Button variant="secondary" onClick={() => edit([...rows, EMPTY_VOUCHER_ROW])}>
                Gutschein hinzufügen
              </Button>
            </span>
          </div>
        ) : (
          stored.length === 0 && (
            <p className="text-body text-text-secondary">
              Diese Rechnung bezahlt kein Gutschein.
            </p>
          )
        )}

        {/* What is stored, as the paper prints it: the rows above are what is being typed. */}
        {stored.length > 0 && (
          <dl className="grid gap-1 text-body">
            {stored.map((voucher, index) => (
              <div key={index} className="flex justify-between gap-4">
                <dt>Bezahlt mit Gutschein Nr. {voucher.voucherNumber}</dt>
                <dd className="tabular-nums">
                  -{formatAmount(voucher.amount)} {document.currency}
                </dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 font-medium">
              <dt>Zu zahlen</dt>
              <dd className="tabular-nums">
                {formatAmount(due)} {document.currency}
              </dd>
            </div>
          </dl>
        )}

        {failure !== null && failure !== undefined && <ErrorNotice error={failure} />}
      </div>
    </Panel>
  )
}
