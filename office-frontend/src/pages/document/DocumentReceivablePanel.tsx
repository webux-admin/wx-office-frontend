import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { ErrorNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import { useAuth } from '../../auth/useAuth'
import { ACCOUNTING_MODULE, ACCOUNTING_RIGHTS } from '../../lib/accounting'
import { useRunsModule } from '../../lib/modules'
import { AccountField } from '../accounting/AccountField'
import { formatAmount, formatDate, formatDateTime, toIsoDate } from '../../lib/format'
import {
  PAYMENT_KINDS,
  REDUCES_CONSIDERATION,
  creditedAfterTheMoney,
  fetchOpenItem,
  fetchOverpaymentAdvice,
  type OverpaymentAdvice,
  fetchPayments,
  surplusParts,
  isReversibleOnItsOwn,
  offeredPaymentKinds,
  openState,
  paymentLabel,
  recordPayment,
  reversePayment,
} from '../../lib/receivable'
import { CUSTOMER_CREDIT_PATH, customerCreditsKey } from '../../lib/customerCredit'
import { openItemsKey } from '../../lib/openItem'
import { paymentReceiptsKey } from '../../lib/paymentReceipt'
import { useDebouncedValue } from '../../components/useDebouncedValue'
import {
  CREDIT_NOTE_KIND,
  receivableKey,
  salesDocumentListKey,
} from '../../lib/salesDocument'
import { WriteOffDialog } from '../openitem/WriteOffDialog'
import { latestPaymentValueDate } from '../openitem/writeOffForm'
import { SurplusCreditDialog } from './SurplusCreditDialog'
import type { SalesDocumentKind } from '../../lib/salesDocument'
import type { Payment, PaymentKind } from '../../lib/types'

/** What the record dialog edits. */
/**
 * What the dialog edits.
 *
 * <p>`currency` is the currency of what <b>arrived</b>, not of the invoice. Where the two
 * differ, the three rate fields turn one into the other — and the server works out what the
 * invoice settles (backend ADR-0106).
 */
type PaymentForm = {
  kind: PaymentKind
  amount: string
  currency: string
  valueDate: string
  exchangeRate: string
  exchangeRateUnit: string
  exchangeRateDate: string
  note: string
  /** The account of the chart the money landed on; empty means nothing is booked. */
  ledgerAccount: string
  /** The number of the Wertgutschein; only read with the kind `VOUCHER`. */
  voucherNumber: string
}

/**
 * What a new settlement starts as: a payment, valued today, for whatever is still open.
 *
 * <p>The amount is pre-filled with the open amount because that is what arrives in almost
 * every case, and a wrong pre-fill is corrected in one keystroke while an empty field is
 * typed out every time. Pre-filled only when something is actually open — never with a
 * negative amount from an overpayment.
 */
function proposedForm(open: number | undefined, currency = 'CHF'): PaymentForm {
  return {
    kind: 'PAYMENT',
    amount: open !== undefined && open > 0 ? open.toFixed(2) : '',
    // Pre-filled with the currency of the invoice: paying in another one is the exception,
    // and the three rate fields stay out of sight until somebody chooses it.
    currency,
    valueDate: toIsoDate(),
    exchangeRate: '',
    exchangeRateUnit: '1',
    exchangeRateDate: '',
    note: '',
    ledgerAccount: '',
    voucherNumber: '',
  }
}

/**
 * What was paid on one Rechnung, and what is left.
 *
 * <p>Nothing here is stored as a number: the open amount is the total minus every line below
 * it, worked out by the backend on each request (backend ADR-0091).
 *
 * <p>There is no edit and no delete, on purpose. A wrong line is taken back with a counter
 * booking that leaves both readable — the database refuses the other way round anyway, so an
 * edit button would only produce an error one layer down.
 *
 * <p><b>Recording a payment and giving the rest up are two buttons, not two kinds in one
 * picker.</b> A payment carries a value date and may exceed what is open; a write-off carries
 * a booking date that decides the period of the tax correction and never exceeds the
 * remainder. Two operations, two rights, two dialogs (backend ADR-0101).
 *
 * <p><b>A Wertgutschein is recorded here too</b>, as the kind «Gutschein»: its number takes the
 * place of the money account, it stays in the currency of the invoice, and it pays no more than
 * is open — what is left stays on the voucher (backend ADR-0190).
 *
 * @param takesVouchers whether a Wertgutschein may pay this invoice: one in the bookkeeping
 *                      currency
 * @param mayRecord  whether the user holds `INVOICE_PAYMENT_RECORD`
 * @param mayWriteOff whether the user holds `INVOICE_WRITE_OFF`
 */
export function DocumentReceivablePanel({
  tenantId,
  kind,
  documentId,
  currency,
  takesVouchers,
  mayRecord,
  mayWriteOff,
}: {
  tenantId: number
  kind: SalesDocumentKind
  documentId: number
  /** Currency of the Rechnung; a settlement has to be in it. */
  currency: string
  takesVouchers: boolean
  mayRecord: boolean
  mayWriteOff: boolean
}) {
  const queryClient = useQueryClient()
  const [recording, setRecording] = useState(false)
  const [keepingSurplus, setKeepingSurplus] = useState(false)
  const [writingOff, setWritingOff] = useState(false)
  /** What the dialog «Als Guthaben führen» was opened for, null while it is closed. */
  const [creditingSurplus, setCreditingSurplus] = useState<number | null>(null)
  /** What was carried on as a credit, until the next change; shows the way there. */
  const [credited, setCredited] = useState<number | null>(null)
  const creditLink = useRef<HTMLAnchorElement>(null)
  const [reversing, setReversing] = useState<Payment | null>(null)
  const [form, setForm] = useState<PaymentForm>(() => proposedForm(undefined, currency))
  const [reason, setReason] = useState('')
  const paysWithVoucher = form.kind === 'VOUCHER'

  const key = receivableKey(kind, tenantId, documentId)

  const openItem = useQuery({
    queryKey: [...key, 'open-item'],
    queryFn: () => fetchOpenItem(tenantId, documentId),
  })

  const payments = useQuery({
    queryKey: [...key, 'payments'],
    queryFn: () => fetchPayments(tenantId, documentId),
  })

  // The button that opened the dialog goes with the surplus, and the focus would go with it.
  useEffect(() => {
    if (credited !== null) creditLink.current?.focus()
  }, [credited])

  // The list shows «Offen» in a column of its own, so it is stale the moment a line lands.
  const refresh = () => {
    setCredited(null)
    void queryClient.invalidateQueries({ queryKey: key })
    void queryClient.invalidateQueries({ queryKey: salesDocumentListKey(kind, tenantId) })
    void queryClient.invalidateQueries({ queryKey: openItemsKey(tenantId) })
  }

  const { can } = useAuth()
  const runs = useRunsModule()
  // Both, not just the right: without the module there is no chart to pick from.
  const booksHere = runs(ACCOUNTING_MODULE) && can(ACCOUNTING_RIGHTS.read)

  const record = useMutation({
    mutationFn: () =>
      recordPayment(tenantId, documentId, {
        kind: form.kind,
        amount: Number(form.amount.replace(',', '.')),
        // A voucher is in the currency of the invoice, whatever the field said before the kind
        // was switched.
        currency: paysWithVoucher ? currency : form.currency,
        valueDate: form.valueDate,
        // Only where something is actually converted: a rate on a payment in the currency
        // of the invoice is a claim about a conversion that did not happen, and the server
        // refuses it.
        exchangeRate: converts ? Number(form.exchangeRate.replace(',', '.')) : undefined,
        exchangeRateUnit: converts ? Number(form.exchangeRateUnit) : undefined,
        exchangeRateDate: converts ? form.exchangeRateDate : undefined,
        note: form.note.trim() === '' ? undefined : form.note.trim(),
        // Left out rather than sent empty: «no account» has to mean the booking is skipped,
        // and an empty string would be an account number no chart of accounts knows.
        // A voucher books on the account of the vouchers issued, never on one named here.
        ledgerAccount:
          paysWithVoucher || form.ledgerAccount === '' ? undefined : form.ledgerAccount,
        voucherNumber: paysWithVoucher ? form.voucherNumber.trim() : undefined,
      }),
    onSuccess: () => {
      refresh()
      setRecording(false)
    },
  })

  const reverse = useMutation({
    mutationFn: (payment: Payment) =>
      reversePayment(tenantId, documentId, payment.id,
        reason.trim() === '' ? undefined : reason.trim()),
    onSuccess: () => {
      refresh()
      setReversing(null)
    },
  })

  // Debounced, so a typed amount does not send one request per digit. The answer is the
  // server's: the same rule has to hold when a statement import asks it, and two
  // implementations of one limit drift apart (backend ADR-0105).
  const typedAmount = useDebouncedValue(form.amount)
  const typed = Number(typedAmount.replace(',', '.'))
  const advice = useQuery({
    queryKey: [...key, 'overpayment-advice', typed],
    queryFn: () => fetchOverpaymentAdvice(tenantId, documentId, typed),
    // Not for a voucher: it can never pay too much, the server refuses more than is open.
    enabled: recording && !paysWithVoucher && Number.isFinite(typed) && typed > 0,
  })

  const item = openItem.data
  const rows = payments.data ?? []
  const state = openState(item?.open)
  const surplus = item === undefined || item.open >= 0 ? 0 : -item.open

  // A surplus out of a Gutschrift is the customer's money without any money having arrived:
  // it is not kept and not moved to the customer credit, it is paid back. What arrived beyond
  // that is an ordinary overpayment and keeps its three ways (backend ADR-0157).
  const { fromCreditNotes: surplusFromCreditNote, overpaid } = surplusParts(surplus, rows)
  // The server moves no payment before the Gutschrift is paid back (backend ADR-0206).
  const refundFirst = surplusFromCreditNote > 0 && creditedAfterTheMoney(rows)

  const openCreate = () => {
    record.reset()
    setForm(proposedForm(item?.open, currency))
    setRecording(true)
  }

  // The refund of a Gutschrift: a negative payment over the surplus, the way a returned direct
  // debit goes back today (backend ADR-0155).
  const openRefund = () => {
    record.reset()
    setForm({ ...proposedForm(undefined, currency),
      amount: (-surplusFromCreditNote).toFixed(2) })
    setRecording(true)
  }

  const amountValue = Number(form.amount.replace(',', '.'))
  const amountInvalid =
    form.amount.trim() === '' || Number.isNaN(amountValue) || amountValue === 0

  // A voucher needs its number and pays something; the server refuses a negative one, and a
  // voucher is never paid back with a minus.
  const voucherInvalid =
    paysWithVoucher && (form.voucherNumber.trim() === '' || !(amountValue > 0))

  // The three rate fields appear only when they are needed, so the everyday dialog stays
  // exactly as it was. A voucher never converts.
  const converts = !paysWithVoucher && form.currency !== currency
  const rateValue = Number(form.exchangeRate.replace(',', '.'))
  const rateInvalid = converts
    && (form.exchangeRate.trim() === '' || !(rateValue > 0)
      || form.exchangeRateDate === '')
  // Shown, not sent: the server works the settled amount out itself.
  const settled = converts && !rateInvalid && !amountInvalid
    ? (amountValue * rateValue) / Number(form.exchangeRateUnit)
    : undefined

  return (
    <Panel
      title="Zahlungen"
      description="Was auf diese Rechnung eingegangen ist. Der offene Betrag wird gerechnet, nicht gespeichert."
      action={
        mayRecord || mayWriteOff ? (
          <span className="flex items-center gap-2">
            {mayRecord && (
              <Button variant="secondary" onClick={openCreate}>
                Zahlung erfassen
              </Button>
            )}
            {mayWriteOff && (
              <Button
                variant="secondary"
                onClick={() => setWritingOff(true)}
                disabled={state !== 'open'}
                title={state === 'open' ? undefined : 'Es ist nichts mehr offen.'}
              >
                Ausbuchen
              </Button>
            )}
          </span>
        ) : undefined
      }
    >
      <div className="grid gap-5">
        {openItem.error !== null && <ErrorNotice error={openItem.error} />}
        {payments.error !== null && <ErrorNotice error={payments.error} />}

        {item !== undefined && (
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            <Figure label="Rechnungsbetrag" value={`${formatAmount(item.totalGross)} ${item.currency}`} />
            <Figure label="Ausgeglichen" value={`${formatAmount(item.settled)} ${item.currency}`} />
            <Figure
              label={state === 'credit' ? 'Guthaben des Kunden' : 'Offen'}
              value={`${formatAmount(Math.abs(item.open))} ${item.currency}`}
              tone={state === 'open' ? 'strong' : undefined}
            />
            <div className="grid gap-1">
              <p className="text-small text-text-tertiary">Fällig</p>
              <div className="flex items-center gap-2">
                <p className="text-body">{formatDate(item.dueDate)}</p>
                {item.overdue && (
                  <Badge tone="danger">{item.daysOverdue} Tage überfällig</Badge>
                )}
                {state === 'settled' && <Badge tone="success">ausgeglichen</Badge>}
                {state === 'credit' && (
                  <Badge tone="accent">
                    {overpaid > 0 ? 'überzahlt' : 'Guthaben aus Gutschrift'}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Three ways out, and «stehen lassen» is the one that needs no click: until
            somebody keeps it the surplus belongs to the customer (OR Art. 62). Nothing here
            books by itself (backend ADR-0105). Paying it back goes over the customer credit,
            and a surplus on a Rechnung is none until it is carried on as one (backend
            ADR-0206). */}
        {surplusFromCreditNote > 0 && (
          <div className="grid gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-sunken px-4 py-3">
            <p className="text-body">
              <span className="font-medium">
                {formatAmount(surplusFromCreditNote)} {currency} Guthaben aus Gutschrift.
              </span>{' '}
              Die Rechnung war bezahlt, als die Gutschrift sie gemindert hat; der Betrag gehört
              dem Kunden.
            </p>
            {mayRecord && (
              <span className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={openRefund}>
                  Zahlung erfassen
                </Button>
              </span>
            )}
            <p className="text-small text-text-secondary">
              Zurückgezahlt wird mit einer negativen Zahlung auf diese Rechnung. Einbehalten lässt
              sich eine Gutschrift nicht — wer sie nicht will, storniert sie.
            </p>
          </div>
        )}

        {overpaid > 0 && (
          <div className="grid gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-sunken px-4 py-3">
            <p className="text-body">
              <span className="font-medium">
                {formatAmount(overpaid)} {currency} zu viel bezahlt.
              </span>{' '}
              Der Betrag gehört dem Kunden und bleibt auf der Rechnung stehen, solange niemand
              etwas anderes entscheidet.
            </p>
            <span className="flex flex-wrap items-center gap-2">
              {mayWriteOff && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setKeepingSurplus(true)
                    setWritingOff(true)
                  }}
                >
                  Einbehalten
                </Button>
              )}
              {mayRecord && (
                <Button
                  variant="secondary"
                  onClick={() => setCreditingSurplus(overpaid)}
                  disabled={refundFirst}
                >
                  Als Guthaben führen
                </Button>
              )}
            </span>
            <p className="text-small text-text-secondary">
              {refundFirst && mayRecord
                ? 'Als Guthaben führen lässt sich der Betrag, sobald das Guthaben aus der Gutschrift zurückbezahlt ist. '
                : 'Zurückbezahlt oder auf eine andere Rechnung angerechnet wird der Betrag als Guthaben. '}
              Ein einbehaltener Überschuss ist zusätzliches Entgelt (MWSTG Art. 24 Abs. 1) —
              kein steuerfreies Trinkgeld.
            </p>
          </div>
        )}

        {/* Always there: a region that appears together with its text is often not read out. */}
        <p role="status" className={credited === null ? 'sr-only' : 'text-body'}>
          {credited !== null && (
            <>
              {formatAmount(credited)} {currency} stehen jetzt als Guthaben des Kunden.{' '}
              <Link className="underline" to={CUSTOMER_CREDIT_PATH} ref={creditLink}>
                Zum Guthaben
              </Link>
            </>
          )}
        </p>

        {payments.isSuccess && rows.length === 0 && (
          <p className="text-body text-text-secondary">
            Noch keine Zahlung erfasst.
          </p>
        )}

        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-body">
              <thead>
                <tr className="text-left text-small text-text-tertiary">
                  <th className="py-1 pr-4 font-medium">Valuta</th>
                  <th className="py-1 pr-4 font-medium">Art</th>
                  <th className="py-1 pr-4 text-right font-medium">Betrag</th>
                  <th className="py-1 pr-4 font-medium">Notiz</th>
                  <th className="py-1 pr-4 font-medium">Erfasst</th>
                  <th className="py-1" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {rows.map((payment) => (
                  <PaymentRow
                    key={payment.id}
                    payment={payment}
                    mayRecord={mayRecord}
                    onReverse={() => {
                      reverse.reset()
                      setReason('')
                      setReversing(payment)
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!mayRecord && (
          <p className="text-body text-text-secondary">
            Zum Erfassen fehlt das Recht «Zahlung erfassen».
          </p>
        )}

        {!mayWriteOff && (
          <p className="text-body text-text-secondary">
            Zum Ausbuchen fehlt das Recht «Forderung ausbuchen».
          </p>
        )}

        {reverse.error !== null && <ErrorNotice error={reverse.error} />}
      </div>

      <Dialog
        open={recording}
        onClose={() => setRecording(false)}
        title="Zahlung erfassen"
        description={`Die Rechnung lautet auf ${currency}. Eine Zahlung in einer anderen Währung braucht Kurs und Kursdatum. Das Valutadatum ist der Tag der Wertstellung, nicht der Tag der Erfassung.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRecording(false)}>
              Abbrechen
            </Button>
            <Button
              onClick={() => record.mutate()}
              busy={record.isPending}
              disabled={amountInvalid || rateInvalid || voucherInvalid || form.valueDate === ''}
            >
              Erfassen
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Art"
              value={form.kind}
              onChange={(event) =>
                setForm({ ...form, kind: event.target.value as PaymentKind })
              }
            >
              {offeredPaymentKinds(takesVouchers).map((code) => (
                <option key={code} value={code}>
                  {PAYMENT_KINDS[code]}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Valutadatum"
              type="date"
              value={form.valueDate}
              onChange={(event) => setForm({ ...form, valueDate: event.target.value })}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <TextField
              label="Betrag"
              value={form.amount}
              onChange={(event) => setForm({ ...form, amount: event.target.value })}
              inputMode="decimal"
              numeric
              hint={
                paysWithVoucher
                  ? voucherHint(item?.open, currency)
                  : converts ? undefined : overpaymentHint(advice.data, currency)
              }
            />
            {paysWithVoucher ? (
              <TextField
                label="Gutschein-Nr."
                value={form.voucherNumber}
                onChange={(event) => setForm({ ...form, voucherNumber: event.target.value })}
                maxLength={40}
                tooltip="Die Nummer auf dem Gutschein. Gebucht wird gegen das Gutscheinkonto der Buchhaltung, ohne MWST."
              />
            ) : (
              <TextField
                label="Währung"
                value={form.currency}
                onChange={(event) =>
                  setForm({ ...form, currency: event.target.value.toUpperCase() })}
                maxLength={3}
                hint={`Rechnung: ${currency}`}
              />
            )}
          </div>

          {/* Only where something is actually converted. In the everyday case the dialog
              stays exactly as it was — the rate comes from the payment itself, from the bank
              advice or the statement, never from the invoice (backend ADR-0106). */}
          {converts && (
            <div className="grid gap-4 rounded-[var(--radius-lg)] border border-line-subtle p-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <TextField
                  label="Kurs"
                  value={form.exchangeRate}
                  onChange={(event) =>
                    setForm({ ...form, exchangeRate: event.target.value })}
                  inputMode="decimal"
                  numeric
                  hint={`${form.currency} → ${currency}`}
                />
                <SelectField
                  label="Kurs je"
                  value={form.exchangeRateUnit}
                  onChange={(event) =>
                    setForm({ ...form, exchangeRateUnit: event.target.value })}
                  tooltip="Manche Währungen werden je 100 notiert."
                >
                  <option value="1">1 Einheit</option>
                  <option value="100">100 Einheiten</option>
                </SelectField>
                <TextField
                  label="Kursdatum"
                  type="date"
                  value={form.exchangeRateDate}
                  onChange={(event) =>
                    setForm({ ...form, exchangeRateDate: event.target.value })}
                />
              </div>

              {settled !== undefined && (
                <p className="text-body" aria-live="polite">
                  {formatAmount(amountValue)} {form.currency} × {form.exchangeRate}
                  {form.exchangeRateUnit === '100' ? ' ÷ 100' : ''} ={' '}
                  <span className="font-medium">
                    {formatAmount(settled)} {currency}
                  </span>
                </p>
              )}
              <p className="text-small text-text-secondary">
                Ausgeglichen wird in {currency}; gerechnet wird auf dem Server. Was übrig
                bleibt, ist die Kursdifferenz und wird als eigene Zeile geschlossen — sie
                mindert das Entgelt nicht (MWSTV Art. 45).
              </p>
            </div>
          )}

          {REDUCES_CONSIDERATION.includes(form.kind) && (
            <p className="text-small text-text-secondary">
              {PAYMENT_KINDS[form.kind]} mindert das Entgelt und hat eine MWST-Folge nach
              MWSTG Art. 41. Erfassen Sie das über «Ausbuchen»: dort steht der Grund, und dort
              wird die Steuerkorrektur festgehalten.
            </p>
          )}

          {/* Only where this tenant keeps books here and the session may read the chart. The
              field decides whether the settlement is booked at all: left empty nothing is
              booked, and nothing is guessed from the IBAN printed on the invoice either
              (backend ADR-0128). */}
          {booksHere && !paysWithVoucher && (
            <AccountField
              label="Geldkonto"
              tenantId={tenantId}
              accountType="ASSET"
              value={form.ledgerAccount}
              onChange={(number) => setForm({ ...form, ledgerAccount: number })}
              emptyLabel="– nicht buchen –"
              tooltip="Auf welches Konto das Geld gelangt ist. Leer heisst: die Zahlung wird erfasst und nicht gebucht."
            />
          )}

          <TextField
            label="Notiz"
            value={form.note}
            onChange={(event) => setForm({ ...form, note: event.target.value })}
          />

          {record.error !== null && <ErrorNotice error={record.error} />}
        </div>
      </Dialog>

      <WriteOffDialog
        open={writingOff}
        tenantId={tenantId}
        documentId={documentId}
        documentNumber={undefined}
        currency={currency}
        // Keeping is offered for what was paid too much, never for what a Gutschrift gave back.
        openAmount={keepingSurplus ? -overpaid : item?.open}
        keepLimit={advice.data?.keepLimit}
        keepMaximum={advice.data?.keepMaximum}
        initialReason={keepingSurplus ? 'UEBERZAHLUNG' : undefined}
        paidOn={latestPaymentValueDate(payments.data ?? [])}
        onClose={() => {
          setWritingOff(false)
          setKeepingSurplus(false)
        }}
        onWritten={refresh}
      />

      {creditingSurplus !== null && (
        <SurplusCreditDialog
          tenantId={tenantId}
          documentId={documentId}
          amount={creditingSurplus}
          currency={currency}
          onClose={() => setCreditingSurplus(null)}
          onMoved={() => {
            refresh()
            void queryClient.invalidateQueries({ queryKey: customerCreditsKey(tenantId) })
            void queryClient.invalidateQueries({ queryKey: paymentReceiptsKey(tenantId) })
            setCredited(creditingSurplus)
            setCreditingSurplus(null)
          }}
        />
      )}

      <Dialog
        open={reversing !== null}
        onClose={() => setReversing(null)}
        title="Zahlung stornieren"
        description="Die Zahlung wird nicht gelöscht: es entsteht eine Gegenbuchung mit umgekehrtem Betrag. Beide Zeilen bleiben stehen."
        footer={
          <>
            <Button variant="secondary" onClick={() => setReversing(null)}>
              Abbrechen
            </Button>
            <Button
              onClick={() => reversing !== null && reverse.mutate(reversing)}
              busy={reverse.isPending}
            >
              Stornieren
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <TextField
            label="Grund"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            tooltip="Optional. Steht als Notiz auf der Gegenbuchung."
          />
          {reverse.error !== null && <ErrorNotice error={reverse.error} />}
        </div>
      </Dialog>
    </Panel>
  )
}

/**
 * What the amount field says while a voucher is being recorded.
 *
 * <p>A Wertgutschein pays no more than is open: the server refuses the rest, which stays on the
 * voucher for the next purchase (backend ADR-0190).
 *
 * @param open     what the invoice has open, absent while it is loading
 * @param currency the currency of the Rechnung
 */
function voucherHint(open: number | undefined, currency: string): string {
  const limit = open === undefined || open <= 0
    ? 'Höchstens der offene Betrag.'
    : `Höchstens der offene Betrag, ${formatAmount(open)} ${currency}.`
  return `${limit} Was übrig bleibt, bleibt auf dem Gutschein.`
}

/** One figure of the summary line. */
/**
 * What the amount field says while somebody types.
 *
 * <p><b>It warns and never blocks.</b> A customer who transfers twenty rappen too much must
 * not become an error dialog — that is ADR-0091 and it stays. What changed is that the
 * sentence now names a figure and says what will happen (backend ADR-0105).
 *
 * @param advice   what the server worked out, absent while nothing was typed
 * @param currency the currency of the Rechnung
 */
function overpaymentHint(advice: OverpaymentAdvice | undefined, currency: string): string {
  if (advice === undefined || advice.difference <= 0) {
    return 'Mehr als offen ist erlaubt: die Überzahlung wird als Guthaben ausgewiesen.'
  }
  const tooMuch = `${formatAmount(advice.difference)} ${currency} zu viel.`
  if (advice.zone === 'ROUNDING') {
    return `${tooMuch} Das ist eine Rundung.`
  }
  if (advice.zone === 'KEEP_PROPOSED') {
    return `${tooMuch} Vorschlag: einbehalten — das ist zusätzliches Entgelt.`
  }
  return advice.keepAllowed
    ? `${tooMuch} Der Betrag bleibt ein Guthaben des Kunden; einbehalten geht nur mit Bemerkung.`
    : `${tooMuch} Über ${formatAmount(advice.keepMaximum)} ${currency} lässt sich nichts einbehalten — der Betrag bleibt ein Guthaben des Kunden.`
}

function Figure({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'strong'
}) {
  return (
    <div className="grid gap-1">
      <p className="text-small text-text-tertiary">{label}</p>
      <p className={tone === 'strong' ? 'text-body font-medium' : 'text-body'}>{value}</p>
    </div>
  )
}

/**
 * One settlement line.
 *
 * <p>A line that was taken back and the counter line that did it are both struck through: the
 * history stays complete, and what still counts stays readable at a glance.
 */
function PaymentRow({
  payment,
  mayRecord,
  onReverse,
}: {
  payment: Payment
  mayRecord: boolean
  onReverse: () => void
}) {
  const settled = payment.reversedByPaymentId !== undefined
  const isCounter = payment.reversesPaymentId !== undefined
  const struck = settled || isCounter

  return (
    <tr className={struck ? 'text-text-tertiary line-through' : undefined}>
      <td className="py-1.5 pr-4">{formatDate(payment.valueDate)}</td>
      <td className="py-1.5 pr-4">
        <span className="no-underline">
          {paymentLabel(payment)}
          {isCounter && ' (Storno)'}
        </span>
        {/*
          Where the line came from, so the two views do not look as if they contradicted each
          other: this register and the screen «Zahlungen» call the same endpoints, and a line
          out of a bank credit is spread there, not entered here (backend ADR-0103).
        */}
        {payment.receiptId !== undefined && (
          <span className="ml-2 no-underline">
            <Badge tone="muted">aus Zahlungseingang</Badge>
          </span>
        )}
        {/* A line a Gutschrift wrote leads to it: that is where it is taken back, with the
            Storno of the Gutschrift (backend ADR-0155). */}
        {payment.creditNoteId !== undefined && (
          <Link
            to={`${CREDIT_NOTE_KIND.path}/${payment.creditNoteId}`}
            className="ml-2 text-small text-accent-text underline-offset-2 hover:underline"
          >
            Gutschrift öffnen
          </Link>
        )}
      </td>
      <td className="py-1.5 pr-4 text-right tabular-nums">
        <span className="grid">
          <span>
            {formatAmount(payment.amount)} {payment.currency}
          </span>
          {/* What arrived, where it differs from what the invoice settles: the evidence
              beside the figure (backend ADR-0106). */}
          {payment.originalCurrency !== payment.currency && (
            <span className="text-small text-text-tertiary no-underline">
              {formatAmount(payment.originalAmount)} {payment.originalCurrency}
              {' '}× {payment.exchangeRate}
              {payment.exchangeRateUnit === 100 ? ' ÷ 100' : ''}
            </span>
          )}
        </span>
      </td>
      <td className="py-1.5 pr-4">{payment.note ?? ''}</td>
      <td className="py-1.5 pr-4">
        {formatDateTime(payment.recordedAt)} · {payment.recordedBy}
      </td>
      <td className="py-1.5 text-right">
        {mayRecord && isReversibleOnItsOwn(payment) && (
          <Button variant="ghost" onClick={onReverse}>
            Stornieren
          </Button>
        )}
      </td>
    </tr>
  )
}
