import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DataTable, type Column } from '../components/DataTable'
import { EmptyState, ErrorNotice, WarningNotice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { Panel } from '../components/Panel'
import { TextField } from '../components/TextField'
import { useAuth } from '../auth/useAuth'
import { NoTenantNotice } from '../layout/RequireTenant'
import { useTenantId } from '../layout/useTenantId'
import { UnauthorizedError } from '../lib/api'
import { formatDate, isCompleteIsoDate } from '../lib/format'
import { useRunsModule } from '../lib/modules'
import {
  MONTHLY_INVOICES_ORIGIN,
  MONTHLY_INVOICE_PARTS,
  MONTHLY_INVOICE_PART_LABELS,
  availableParts,
  contractCountText,
  customerNotices,
  customerTotals,
  customersOfRequest,
  defaultHead,
  deliveryNoteAmounts,
  deliveryNoteCountText,
  deliveryNoteOutcomes,
  deliveryNotesTaken,
  existingDraftIds,
  fetchDeliveryNotePart,
  fetchSubscriptionPart,
  fetchTimePart,
  headForMonth,
  includedText,
  isBillable,
  mergePreviews,
  monthlyInvoicesKey,
  monthlyRunRequests,
  olderDeliveryNotesText,
  partMissingReason,
  requestsFor,
  runDeliveryNotePart,
  runSubscriptionPart,
  runTimePart,
  subscriptionAmounts,
  subscriptionContractsBilled,
  subscriptionOutcomes,
  timeAmounts,
  timeHoursText,
  timeLinesBilled,
  timeMinutes,
  timeOutcomes,
  wholePartFailed,
  withPartOutcome,
  type MonthlyCustomer,
  type MonthlyInvoiceHead,
  type MonthlyInvoicePart,
  type MonthlyRunOutcome,
  type MonthlyRunRequests,
  type PartOutcomes,
} from '../lib/monthlyInvoices'
import { INVOICE_KIND, salesDocumentListKey } from '../lib/salesDocument'
import {
  isCompleteMonth,
  monthLabel,
  subscriptionMissingMonthsKey,
  subscriptionPreviewKey,
  totalsText,
} from '../lib/subscription'
import { invoicePathOf, timeBillingKey } from '../lib/timeBilling'
import { timeEntriesKey } from '../lib/timetracking'
import { CustomerDetails } from './monthlyInvoices/CustomerDetails'
import { RunOutcome } from './monthlyInvoices/RunOutcome'

/**
 * «Monatsrechnungen»: the month of every customer in one preview, and one run that fills a
 * collecting draft per customer and currency (#151, frontend ADR-0098).
 *
 * <p>The three previews — subscription, Lieferscheine, time — are the backend's and stay three;
 * the screen puts them side by side per customer. The run calls the three parts one after the
 * other for the customers ticked, each in the transactions of its own run, and sorts what came
 * back into three lists per customer. A part the session may not run, or whose module is off, is
 * missing, and a sentence says why. Nothing is issued: that stays an act on the draft.
 */
export function MonthlyInvoicesPage() {
  const tenantId = useTenantId()
  const { can } = useAuth()
  const runs = useRunsModule()
  if (tenantId === null) return <NoTenantNotice />
  const parts = availableParts(can, runs)
  const missing = MONTHLY_INVOICE_PARTS.map((part) => partMissingReason(part, can, runs)).filter(
    (reason): reason is string => reason !== null,
  )
  if (parts.length === 0) return <NoPartNotice reasons={missing} />
  return <MonthlyInvoices tenantId={tenantId} parts={parts} missing={missing} />
}

/** Shown instead of the screen when no part is left to this session. */
function NoPartNotice({ reasons }: { reasons: string[] }) {
  return (
    <div className="px-6 py-16 text-center">
      <h2 className="text-control font-semibold">Keine Monatsrechnungen</h2>
      <ul className="mx-auto mt-2 grid max-w-[52ch] gap-1 text-body text-text-secondary">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  )
}

function MonthlyInvoices({
  tenantId,
  parts,
  missing,
}: {
  tenantId: number
  parts: MonthlyInvoicePart[]
  missing: string[]
}) {
  const queryClient = useQueryClient()
  const [head, setHead] = useState<MonthlyInvoiceHead>(() => defaultHead())
  const [deselected, setDeselected] = useState<ReadonlySet<number>>(new Set())
  const [deselectedNotes, setDeselectedNotes] = useState<ReadonlySet<number>>(new Set())
  const [expanded, setExpanded] = useState<Set<string | number>>(() => new Set())
  const [confirming, setConfirming] = useState(false)
  const [runningPart, setRunningPart] = useState<MonthlyInvoicePart | null>(null)
  const [outcome, setOutcome] = useState<MonthlyRunOutcome | null>(null)
  // What the last run sent and the rows it was about: «erneut abrechnen» narrows them to one
  // customer, and the rows name the customers of the answers while the preview reads anew.
  const [lastRun, setLastRun] = useState<{
    requests: MonthlyRunRequests
    customers: MonthlyCustomer[]
  } | null>(null)

  const monthComplete = isCompleteMonth(head.month)
  const untilComplete = isCompleteIsoDate(head.until)
  const fromValid = head.from === '' || isCompleteIsoDate(head.from)
  const invoiceDateComplete = isCompleteIsoDate(head.invoiceDate)
  const has = (part: MonthlyInvoicePart) => parts.includes(part)

  const subscription = useQuery({
    queryKey: [...monthlyInvoicesKey(tenantId), 'subscription', head.month],
    queryFn: () => fetchSubscriptionPart(tenantId, head.month),
    enabled: has('SUBSCRIPTION') && monthComplete,
  })
  const deliveryNotes = useQuery({
    queryKey: [...monthlyInvoicesKey(tenantId), 'delivery-notes', head.month, head.until, head.from],
    queryFn: () => fetchDeliveryNotePart(tenantId, head),
    enabled: has('DELIVERY_NOTES') && monthComplete && untilComplete && fromValid,
  })
  const times = useQuery({
    queryKey: [...monthlyInvoicesKey(tenantId), 'times', head.month, head.until],
    queryFn: () => fetchTimePart(tenantId, head),
    enabled: has('TIMES') && monthComplete && untilComplete,
  })
  const queries = [
    { part: 'SUBSCRIPTION' as const, query: subscription },
    { part: 'DELIVERY_NOTES' as const, query: deliveryNotes },
    { part: 'TIMES' as const, query: times },
  ].filter(({ part }) => has(part))
  const loading = queries.some(({ query }) => query.isPending && query.fetchStatus !== 'idle')
  const fetching = queries.some(({ query }) => query.isFetching)
  const askable = monthComplete && untilComplete && fromValid

  const customers = mergePreviews({
    subscription: subscription.data,
    deliveryNotes: deliveryNotes.data,
    times: times.data,
  })
  const billable = customers.filter((customer) => isBillable(customer, deselectedNotes))
  const ticked = new Set(
    billable.map((customer) => customer.partnerId).filter((id) => !deselected.has(id)),
  )
  const requests = monthlyRunRequests(head, customers, ticked, deselectedNotes, parts)
  const runnable = Object.keys(requests).length > 0

  const changeHead = (next: MonthlyInvoiceHead) => {
    setHead(next)
    setExpanded(new Set())
  }

  /**
   * Runs the parts of the requests one after the other, the subscription first. A part whose
   * request fails as a whole fails for every customer it named; the parts after it run all the
   * same, so the customer keeps what they wrote (#147).
   */
  const runParts = async (
    toRun: MonthlyRunRequests,
    about: MonthlyCustomer[],
    start: MonthlyRunOutcome,
  ): Promise<MonthlyRunOutcome> => {
    let done = start
    for (const part of MONTHLY_INVOICE_PARTS) {
      const request = toRun[part]
      if (request === undefined) continue
      setRunningPart(part)
      try {
        done = withPartOutcome(done, part, await runPart(part, toRun, about))
      } catch (error) {
        if (error instanceof UnauthorizedError) throw error
        const message = error instanceof Error ? error.message : 'Der Teil ist fehlgeschlagen.'
        done = withPartOutcome(done, part, wholePartFailed(customersOfRequest(request), about, message))
      }
    }
    return done
  }

  const runPart = async (
    part: MonthlyInvoicePart,
    toRun: MonthlyRunRequests,
    about: MonthlyCustomer[],
  ): Promise<PartOutcomes> => {
    if (part === 'SUBSCRIPTION' && toRun.SUBSCRIPTION !== undefined) {
      return subscriptionOutcomes(await runSubscriptionPart(tenantId, toRun.SUBSCRIPTION), about)
    }
    if (part === 'DELIVERY_NOTES' && toRun.DELIVERY_NOTES !== undefined) {
      return deliveryNoteOutcomes(
        await runDeliveryNotePart(tenantId, toRun.DELIVERY_NOTES, about),
        about,
      )
    }
    if (part === 'TIMES' && toRun.TIMES !== undefined) {
      return timeOutcomes(await runTimePart(tenantId, toRun.TIMES), about)
    }
    return new Map()
  }

  const afterRun = (done: MonthlyRunOutcome) => {
    setOutcome(done)
    setRunningPart(null)
    setConfirming(false)
    setDeselected(new Set())
    setDeselectedNotes(new Set())
    void queryClient.invalidateQueries({ queryKey: monthlyInvoicesKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: subscriptionPreviewKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: subscriptionMissingMonthsKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: timeBillingKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: timeEntriesKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: salesDocumentListKey(INVOICE_KIND, tenantId) })
  }

  const run = useMutation({
    mutationFn: () => runParts(requests, customers, new Map()),
    onMutate: () => setLastRun({ requests, customers }),
    onSuccess: afterRun,
    onError: () => setRunningPart(null),
  })

  const retry = useMutation({
    mutationFn: ({ partnerId, part }: { partnerId: number; part: MonthlyInvoicePart }) => {
      if (lastRun === null || outcome === null) return Promise.resolve(outcome ?? new Map())
      const narrowed = requestsFor(lastRun.requests, partnerId, lastRun.customers)
      const only: MonthlyRunRequests = {}
      if (part === 'SUBSCRIPTION') only.SUBSCRIPTION = narrowed.SUBSCRIPTION
      if (part === 'DELIVERY_NOTES') only.DELIVERY_NOTES = narrowed.DELIVERY_NOTES
      if (part === 'TIMES') only.TIMES = narrowed.TIMES
      return runParts(only, lastRun.customers, outcome)
    },
    onSuccess: afterRun,
    onError: () => setRunningPart(null),
  })

  const columns: Column<MonthlyCustomer>[] = [
    {
      key: 'customer',
      header: 'Kunde',
      render: (customer) => <CustomerCell customer={customer} />,
    },
    ...(has('SUBSCRIPTION')
      ? [
          {
            key: 'subscription',
            header: 'Abo',
            align: 'right',
            hideBelow: 'sm',
            render: (customer: MonthlyCustomer) => {
              const contracts = subscriptionContractsBilled(customer).length
              return contracts === 0 ? (
                <span className="text-text-tertiary">–</span>
              ) : (
                <FigureCell
                  head={contractCountText(contracts)}
                  amount={totalsText(subscriptionAmounts(customer))}
                />
              )
            },
          } satisfies Column<MonthlyCustomer>,
        ]
      : []),
    ...(has('DELIVERY_NOTES')
      ? [
          {
            key: 'delivery-notes',
            header: 'Lieferscheine',
            align: 'right',
            hideBelow: 'sm',
            render: (customer: MonthlyCustomer) => {
              const notes = deliveryNotesTaken(customer, deselectedNotes).length
              return notes === 0 ? (
                <span className="text-text-tertiary">–</span>
              ) : (
                <FigureCell
                  head={deliveryNoteCountText(notes)}
                  amount={totalsText(deliveryNoteAmounts(customer, deselectedNotes))}
                />
              )
            },
          } satisfies Column<MonthlyCustomer>,
        ]
      : []),
    ...(has('TIMES')
      ? [
          {
            key: 'times',
            header: 'Zeiten',
            align: 'right',
            hideBelow: 'sm',
            render: (customer: MonthlyCustomer) => {
              if (timeLinesBilled(customer).length === 0) {
                return <span className="text-text-tertiary">–</span>
              }
              const minutes = timeMinutes(customer)
              return (
                <FigureCell
                  head={timeHoursText(minutes.billed, minutes.included)}
                  amount={totalsText(timeAmounts(customer))}
                  note={includedText(minutes.included)}
                />
              )
            },
          } satisfies Column<MonthlyCustomer>,
        ]
      : []),
    {
      key: 'total',
      header: 'Summe',
      align: 'right',
      render: (customer) => {
        const totals = customerTotals(customer, deselectedNotes)
        if (totals.length === 0) return <span className="text-text-tertiary">–</span>
        return (
          <span className="grid justify-items-end">
            {totals.map((total) => (
              <span key={total.currency} className="font-mono font-medium tabular-nums">
                {totalsText([total])}
              </span>
            ))}
          </span>
        )
      },
    },
    {
      key: 'notices',
      header: 'Hinweise',
      hideBelow: 'sm',
      render: (customer) => <NoticesCell notices={customerNotices(customer, deselectedNotes)} />,
    },
  ]

  return (
    <>
      <PageHeader
        title="Monatsrechnungen"
        subtitle="Je Kunde ein Sammelentwurf mit Abo, Lieferscheinen und Zeiten des Monats. Nichts wird ausgestellt."
      >
        <Button
          onClick={() => {
            run.reset()
            setConfirming(true)
          }}
          disabled={!askable || !invoiceDateComplete || !runnable || fetching || run.isPending}
        >
          {ticked.size === 0 ? 'Entwürfe schreiben' : `Entwürfe schreiben (${ticked.size})`}
        </Button>
      </PageHeader>

      <div className="grid gap-4 px-8 pb-12">
        {run.error !== null && !confirming && <ErrorNotice error={run.error} />}
        {retry.error !== null && <ErrorNotice error={retry.error} />}

        {outcome !== null && (
          <RunOutcome
            outcome={outcome}
            month={head.month}
            retrying={retry.isPending ? retry.variables : null}
            onRetry={(partnerId, part) => retry.mutate({ partnerId, part })}
          />
        )}

        <Panel title="Monat und Daten">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              label="Abrechnungsmonat"
              type="month"
              value={head.month}
              onChange={(event) => changeHead(headForMonth(event.target.value, head.invoiceDate))}
              error={monthComplete ? undefined : 'Einen Monat wählen.'}
              tooltip="Das Abo verrechnet jede Periode, die in diesem Monat beginnt. Der Sammelentwurf heisst nach ihm."
            />
            <TextField
              label="Stichtag"
              type="date"
              value={head.until}
              onChange={(event) => changeHead({ ...head, until: event.target.value })}
              error={untilComplete ? undefined : 'Einen Tag wählen.'}
              tooltip="Lieferscheine und Zeiten bis und mit diesem Tag. Was danach kommt, geht in den nächsten Monat."
            />
            <TextField
              label="Rechnungsdatum"
              type="date"
              value={head.invoiceDate}
              onChange={(event) => setHead({ ...head, invoiceDate: event.target.value })}
              error={invoiceDateComplete ? undefined : 'Einen Tag wählen.'}
              tooltip="Das Datum eines neuen Sammelentwurfs. Ein Sammelentwurf, der schon da ist, behält sein Datum."
            />
            {has('DELIVERY_NOTES') && (
              <TextField
                label="Lieferscheine ab"
                type="date"
                value={head.from}
                onChange={(event) => changeHead({ ...head, from: event.target.value })}
                error={fromValid ? undefined : 'Einen ganzen Tag wählen oder leeren.'}
                tooltip="Ältere Lieferscheine sieht die Vorschau nicht an, sie nennt nur ihre Zahl. Leer heisst: alle."
              />
            )}
          </div>
        </Panel>

        {missing.length > 0 && (
          <ul className="grid gap-1 text-body text-text-secondary" aria-label="Fehlende Teile">
            {missing.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}

        {queries
          .filter(({ query }) => query.error !== null)
          .map(({ part, query }) => (
            <ErrorNotice key={part} error={query.error}>
              {MONTHLY_INVOICE_PART_LABELS[part]}: Die Vorschau fehlt, dieser Teil läuft nicht mit.
            </ErrorNotice>
          ))}

        {deliveryNotes.data !== undefined && deliveryNotes.data.olderCount > 0 && head.from !== '' && (
          <WarningNotice>{olderDeliveryNotesText(deliveryNotes.data.olderCount, head.from)}</WarningNotice>
        )}

        <Panel
          padded={false}
          title={`Vorschau ${monthLabel(head.month)}`}
          description="Abo wie vereinbart, Lieferscheine und Zeiten ohne MWST. Die Summe mit MWST steht im Entwurf."
          action={
            billable.length > 0 ? (
              <span className="flex gap-2">
                <Button variant="secondary" onClick={() => setDeselected(new Set())}>
                  Alle
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setDeselected(new Set(billable.map((customer) => customer.partnerId)))}
                >
                  Keine
                </Button>
              </span>
            ) : undefined
          }
        >
          <DataTable
            columns={columns}
            rows={askable ? customers : []}
            keyOf={(customer) => customer.partnerId}
            loading={loading}
            selected={ticked}
            onSelectedChange={(next) =>
              setDeselected(
                new Set(
                  billable.map((customer) => customer.partnerId).filter((id) => !next.has(id)),
                ),
              )
            }
            selectableRow={(customer) => isBillable(customer, deselectedNotes)}
            selectionLabel={(customer) => `${customer.customerName} abrechnen`}
            expanded={expanded}
            onExpandedChange={setExpanded}
            renderExpanded={(customer) => (
              <CustomerDetails
                customer={customer}
                deselectedNotes={deselectedNotes}
                onNoteToggle={(deliveryNoteId, taken) => {
                  const next = new Set(deselectedNotes)
                  if (taken) next.delete(deliveryNoteId)
                  else next.add(deliveryNoteId)
                  setDeselectedNotes(next)
                }}
                notices={customerNotices(customer, deselectedNotes)}
              />
            )}
            empty={
              <EmptyState
                title="Nichts abzurechnen"
                description={
                  askable
                    ? `Für ${monthLabel(head.month)} ist bis ${formatDate(head.until)} nichts offen.`
                    : 'Monat und Stichtag wählen.'
                }
              />
            }
          />
        </Panel>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Entwürfe schreiben"
        confirmLabel="Entwürfe schreiben"
        onConfirm={() => run.mutate()}
        onCancel={() => setConfirming(false)}
        busy={run.isPending}
        error={run.error}
      >
        <p>
          <strong className="text-text-primary">
            {ticked.size === 1 ? '1 Kunde' : `${ticked.size} Kunden`}
          </strong>{' '}
          für {monthLabel(head.month)}, Rechnungsdatum {formatDate(head.invoiceDate)}.
        </p>
        <p className="mt-2 text-small text-text-tertiary">
          Zuerst {partOrderText(parts)}; je Kunde und Währung ein Sammelentwurf. Jeder Teil rechnet
          beim Start neu, und nichts wird ausgestellt.
        </p>
        {run.isPending && runningPart !== null && (
          <p className="mt-2 text-small text-text-secondary" aria-live="polite">
            {MONTHLY_INVOICE_PART_LABELS[runningPart]} läuft …
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}

/** «das Abo, dann die Lieferscheine, dann die Zeiten», for the parts on the screen. */
function partOrderText(parts: readonly MonthlyInvoicePart[]): string {
  const words: Record<MonthlyInvoicePart, string> = {
    SUBSCRIPTION: 'das Abo',
    DELIVERY_NOTES: 'die Lieferscheine',
    TIMES: 'die Zeiten',
  }
  return parts.map((part) => words[part]).join(', dann ')
}

/** The customer, and the collecting drafts of the month that are there already. */
function CustomerCell({ customer }: { customer: MonthlyCustomer }) {
  const drafts = existingDraftIds(customer)
  return (
    <span className="grid">
      <span className="font-medium">{customer.customerName}</span>
      {drafts.map((documentId) => (
        <Link
          key={documentId}
          to={invoicePathOf(documentId)}
          state={MONTHLY_INVOICES_ORIGIN}
          className="text-small text-accent-text hover:underline"
        >
          Sammelentwurf öffnen
        </Link>
      ))}
    </span>
  )
}

/** A count or hours over an amount, right aligned. */
function FigureCell({ head, amount, note }: { head: string; amount: string; note?: string | null }) {
  return (
    <span className="grid justify-items-end">
      <span className="tabular-nums">{head}</span>
      <span className="font-mono text-small tabular-nums text-text-secondary">{amount}</span>
      {note != null && <span className="text-small text-text-tertiary">{note}</span>}
    </span>
  )
}

/** The first two notices; the others stand under the opened row. */
function NoticesCell({ notices }: { notices: string[] }) {
  if (notices.length === 0) return <span className="text-text-tertiary">–</span>
  const shown = notices.slice(0, 2)
  return (
    <ul className="grid gap-0.5 text-small text-text-secondary">
      {shown.map((notice) => (
        <li key={notice}>{notice}</li>
      ))}
      {notices.length > shown.length && (
        <li className="text-text-tertiary">
          {notices.length - shown.length === 1
            ? '1 weiterer Hinweis'
            : `${notices.length - shown.length} weitere Hinweise`}
        </li>
      )}
    </ul>
  )
}
