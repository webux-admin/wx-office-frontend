import { useRef, useState } from 'react'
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
import { formatCount, formatDate, isCompleteIsoDate } from '../lib/format'
import { mayIssueMany, maySendMany, withHeldBack } from '../lib/invoiceRun'
import { useRunsModule } from '../lib/modules'
import {
  MONTHLY_INVOICES_ORIGIN,
  MONTHLY_INVOICE_PARTS,
  MONTHLY_INVOICE_PART_LABELS,
  availableParts,
  contractCountText,
  customerNotices,
  customerTotals,
  defaultHead,
  deliveryNoteAmounts,
  deliveryNoteCountText,
  deliveryNotesTaken,
  existingDraftIds,
  fetchDeliveryNotePart,
  fetchSubscriptionPart,
  fetchTimePart,
  headForMonth,
  heldBackText,
  includedText,
  invoiceDateWarning,
  isBillable,
  issuableDrafts,
  mergePreviews,
  missingPartWarnings,
  monthlyInvoicesKey,
  monthlyRunRequests,
  olderDeliveryNotesText,
  outcomeLists,
  outcomeText,
  partMissingReason,
  retryRequests,
  runPart,
  runningText,
  subscriptionAmounts,
  subscriptionContractsDue,
  subscriptionNeedsRate,
  timeAmounts,
  timeHoursText,
  timeLinesBilled,
  timeMinutes,
  withPartOutcome,
  type MonthlyCustomer,
  type MonthlyInvoiceHead,
  type MonthlyInvoicePart,
  type MonthlyRunOutcome,
  type MonthlyRunRequests,
} from '../lib/monthlyInvoices'
import {
  INVOICE_KIND,
  salesDocumentFor,
  salesDocumentKey,
  salesDocumentListKey,
} from '../lib/salesDocument'
import {
  isCompleteMonth,
  monthLabel,
  subscriptionMissingMonthsKey,
  subscriptionPreviewKey,
  totalsText,
} from '../lib/subscription'
import { invoicePathOf, timeBillingKey } from '../lib/timeBilling'
import { timeEntriesKey } from '../lib/timetracking'
import type { SubscriptionCurrencyTotal } from '../lib/types'
import { InvoiceRunDialogs, type InvoiceRunStep } from './document/InvoiceRunDialogs'
import { useInvoiceRunMemory } from './document/useInvoiceRunMemory'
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
 * missing, and a sentence says why. The run issues nothing; issuing what it wrote, and sending
 * what is issued, are two steps of their own after it, each with a preview (#152, ADR-0099).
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
  // Keyed: what a run wrote belongs to the tenant it ran for.
  return <MonthlyInvoices key={tenantId} tenantId={tenantId} parts={parts} missing={missing} />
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

/** What the last run sent, the rows it was about and its month: «erneut abrechnen» needs all three. */
type LastRun = {
  requests: MonthlyRunRequests
  customers: MonthlyCustomer[]
  month: string
  /** The parts that were to run and did not, because their preview was not there. */
  notRun: MonthlyInvoicePart[]
}

/** The Lieferscheine kind, whose lists and masks a run changes along with the invoices. */
const DELIVERY_NOTE_KIND = salesDocumentFor('DELIVERY_NOTE')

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
  const { can } = useAuth()
  const runs = useRunsModule()
  const [head, setHead] = useState<MonthlyInvoiceHead>(() => defaultHead())
  // The customers and Lieferscheine held back, kept for as long as the screen is open: after a
  // run they are exactly what is left, and ticking them again would bill them on the next click.
  const [deselected, setDeselected] = useState<ReadonlySet<number>>(new Set())
  const [deselectedNotes, setDeselectedNotes] = useState<ReadonlySet<number>>(new Set())
  const [expanded, setExpanded] = useState<Set<string | number>>(() => new Set())
  const [confirming, setConfirming] = useState(false)
  const [runningPart, setRunningPart] = useState<MonthlyInvoicePart | null>(null)
  const [outcome, setOutcome] = useState<MonthlyRunOutcome | null>(null)
  const [lastRun, setLastRun] = useState<LastRun | null>(null)
  // What was issued, and what of it still waits to be sent, outlives the screen: a link out of the
  // result must not lose it.
  const { memory, remember } = useInvoiceRunMemory(tenantId)
  const issued = new Map(memory.issued.map((row) => [row.documentId, row.documentNumber]))
  const [runStep, setRunStep] = useState<InvoiceRunStep | null>(null)
  const content = useRef<HTMLDivElement>(null)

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

  // A part whose preview failed — also on a refresh, while the answer from before is still in
  // the cache — is out of screen and run alike, as the notice above the table says.
  const customers = mergePreviews({
    subscription: subscription.isError ? undefined : subscription.data,
    deliveryNotes: deliveryNotes.isError ? undefined : deliveryNotes.data,
    times: times.isError ? undefined : times.data,
  })
  const billable = customers.filter((customer) => isBillable(customer, deselectedNotes))
  const ticked = new Set(
    billable.map((customer) => customer.partnerId).filter((id) => !deselected.has(id)),
  )
  const requests = monthlyRunRequests(head, customers, ticked, deselectedNotes, parts)
  const runnable = Object.keys(requests).length > 0
  const dateWarning = invoiceDateWarning(head.invoiceDate, head.month)
  const announcement = outcome === null ? '' : outcomeText(outcomeLists(outcome))

  const toIssue =
    outcome === null
      ? { documentIds: [], heldBackIds: [], heldBack: 0 }
      : issuableDrafts(outcome, new Set(issued.keys()))
  const heldBack = mayIssueMany(can) ? heldBackText(toIssue.heldBack) : null
  const sendButton = maySendMany(can, runs) && memory.unsent.length > 0 && (
    <Button
      variant="secondary"
      onClick={() => setRunStep({ kind: 'send', documentIds: memory.unsent })}
    >
      {`Versenden (${formatCount(memory.unsent.length)})`}
    </Button>
  )

  const changeHead = (next: MonthlyInvoiceHead) => {
    setHead(next)
    setExpanded(new Set())
  }

  /**
   * Runs the parts of the requests one after the other, the subscription first. A request that
   * fails fails for its own customers; the parts after it run all the same, so a customer keeps
   * what they wrote (#147).
   */
  const runParts = async (
    toRun: MonthlyRunRequests,
    about: MonthlyCustomer[],
    start: MonthlyRunOutcome,
  ): Promise<MonthlyRunOutcome> => {
    let done = start
    for (const part of MONTHLY_INVOICE_PARTS) {
      if (toRun[part] === undefined) continue
      setRunningPart(part)
      done = withPartOutcome(done, part, await runPart(tenantId, part, toRun, about))
    }
    return done
  }

  const afterRun = (done: MonthlyRunOutcome) => {
    setOutcome(done)
    const drafts = issuableDrafts(done, new Set(issued.keys()))
    remember((before) => withHeldBack(before, drafts.heldBackIds, drafts.documentIds))
    setRunningPart(null)
    setConfirming(false)
    void queryClient.invalidateQueries({ queryKey: monthlyInvoicesKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: subscriptionPreviewKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: subscriptionMissingMonthsKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: timeBillingKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: timeEntriesKey(tenantId) })
    for (const kind of [INVOICE_KIND, DELIVERY_NOTE_KIND]) {
      if (kind === undefined) continue
      void queryClient.invalidateQueries({ queryKey: salesDocumentKey(kind, tenantId) })
      void queryClient.invalidateQueries({ queryKey: salesDocumentListKey(kind, tenantId) })
    }
  }

  const run = useMutation({
    mutationFn: () => runParts(requests, customers, new Map()),
    onMutate: () => {
      setLastRun({
        requests,
        customers,
        month: head.month,
        notRun: queries.filter(({ query }) => query.isError).map(({ part }) => part),
      })
      // Held back stays held back; only what is no longer listed is forgotten.
      const listed = new Set(customers.map((customer) => customer.partnerId))
      const notes = new Set(
        customers.flatMap((customer) => (customer.deliveryNotes ?? []).map((line) => line.deliveryNoteId)),
      )
      setDeselected(new Set([...deselected].filter((id) => listed.has(id))))
      setDeselectedNotes(new Set([...deselectedNotes].filter((id) => notes.has(id))))
    },
    onSuccess: afterRun,
    onError: () => setRunningPart(null),
  })

  const retry = useMutation({
    mutationFn: ({ partnerId, part }: { partnerId: number; part: MonthlyInvoicePart }) => {
      if (lastRun === null || outcome === null) return Promise.resolve(outcome ?? new Map())
      const customer = [...outcome.values()].find((candidate) => candidate.partnerId === partnerId)
      const again = retryRequests(lastRun.requests, partnerId, part, lastRun.customers, customer)
      return runParts(again, lastRun.customers, outcome)
    },
    onSuccess: afterRun,
    onError: () => setRunningPart(null),
  })

  const columns: Column<MonthlyCustomer>[] = [
    {
      key: 'customer',
      header: 'Kunde',
      render: (customer) => (
        <CustomerCell customer={customer} totals={customerTotals(customer, deselectedNotes)} />
      ),
    },
    ...(has('SUBSCRIPTION')
      ? [
          {
            key: 'subscription',
            header: 'Abo',
            align: 'right',
            hideBelow: 'sm',
            render: (customer: MonthlyCustomer) => {
              const contracts = subscriptionContractsDue(customer).length
              if (contracts === 0) return <span className="text-text-tertiary">–</span>
              const amounts = subscriptionAmounts(customer)
              return (
                <FigureCell
                  head={contractCountText(contracts)}
                  amount={amounts.length === 0 ? '–' : totalsText(amounts)}
                  note={subscriptionNeedsRate(customer) ? 'Kurs fehlt' : null}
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
      header: 'Summe netto',
      align: 'right',
      hideBelow: 'sm',
      render: (customer) => {
        const totals = customerTotals(customer, deselectedNotes)
        if (totals.length === 0) return <span className="text-text-tertiary">–</span>
        return (
          <span className="grid justify-items-end">
            {totals.map((total) => (
              <span
                key={total.currency}
                className="whitespace-nowrap font-mono font-medium tabular-nums"
              >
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
        subtitle="Je Kunde ein Sammelentwurf mit Abo, Lieferscheinen und Zeiten des Monats. Ausgestellt wird danach, in einem eigenen Schritt."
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
        {outcome === null && sendButton}
      </PageHeader>

      <div ref={content} tabIndex={-1} className="grid gap-4 px-8 pb-12 outline-none">
        {/* Mounted before anything is run, so the first result is announced, and afterwards only
            the sentence of the latest run or retry — not every list again. */}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>

        {run.error !== null && !confirming && <ErrorNotice error={run.error} />}
        {retry.error !== null && <ErrorNotice error={retry.error} />}

        {outcome !== null && lastRun !== null && (
          <RunOutcome
            outcome={outcome}
            month={lastRun.month}
            retrying={retry.isPending ? (retry.variables ?? null) : null}
            onRetry={(partnerId, part) => retry.mutate({ partnerId, part })}
            issued={issued}
            action={
              <span className="flex flex-wrap justify-end gap-2">
                {mayIssueMany(can) && toIssue.documentIds.length > 0 && (
                  <Button
                    disabled={run.isPending || retry.isPending}
                    onClick={() =>
                      setRunStep({
                        kind: 'issue',
                        documentIds: toIssue.documentIds,
                        warnings: missingPartWarnings(lastRun.notRun, can, runs),
                      })
                    }
                  >
                    {`Entwürfe ausstellen (${formatCount(toIssue.documentIds.length)})`}
                  </Button>
                )}
                {sendButton}
              </span>
            }
          />
        )}

        {heldBack !== null && <p className="text-body text-text-secondary">{heldBack}</p>}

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

        {dateWarning !== null && <WarningNotice>{dateWarning}</WarningNotice>}

        {missing.length > 0 && (
          <ul className="grid gap-1 text-body text-text-secondary" aria-label="Fehlende Teile">
            {missing.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}

        {queries
          .filter(({ query }) => query.isError)
          .map(({ part, query }) => (
            <ErrorNotice key={part} error={query.error}>
              {MONTHLY_INVOICE_PART_LABELS[part]}: Die Vorschau fehlt, dieser Teil läuft nicht mit.
            </ErrorNotice>
          ))}

        {!deliveryNotes.isError &&
          deliveryNotes.data !== undefined &&
          deliveryNotes.data.olderCount > 0 &&
          head.from !== '' && (
            <WarningNotice>
              {olderDeliveryNotesText(deliveryNotes.data.olderCount, head.from)}
            </WarningNotice>
          )}

        <Panel
          padded={false}
          title={`Vorschau ${monthLabel(head.month)}`}
          description="Alle Beträge ohne MWST, wie die Vorschauen sie nennen. Die Summe mit MWST steht im Entwurf."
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
                new Set([
                  ...[...deselected].filter(
                    (id) => !billable.some((customer) => customer.partnerId === id),
                  ),
                  ...billable.map((customer) => customer.partnerId).filter((id) => !next.has(id)),
                ]),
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
        {dateWarning !== null && <p className="mt-2 text-small text-text-secondary">{dateWarning}</p>}
        <p className="mt-2 text-small text-text-tertiary">
          Zuerst {partOrderText(parts)}; je Kunde und Währung ein Sammelentwurf. Jeder Teil rechnet
          beim Start neu, und nichts wird ausgestellt.
        </p>
        {run.isPending && runningPart !== null && (
          <p className="mt-2 text-small text-text-secondary" aria-live="polite">
            {runningText(runningPart)}
          </p>
        )}
      </ConfirmDialog>

      <InvoiceRunDialogs
        tenantId={tenantId}
        step={runStep}
        onStep={setRunStep}
        focusAfter={content}
      />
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

/**
 * The customer, and the collecting drafts of the month that are there already. On a phone the sum
 * stands under the name: beside it, the arrow and the box leave no room for an amount.
 */
function CustomerCell({
  customer,
  totals,
}: {
  customer: MonthlyCustomer
  totals: SubscriptionCurrencyTotal[]
}) {
  const drafts = existingDraftIds(customer)
  return (
    <span className="grid">
      <span className="font-medium">{customer.customerName}</span>
      {totals.map((total) => (
        <span key={total.currency} className="text-small text-text-secondary sm:hidden">
          Netto{' '}
          <span className="whitespace-nowrap font-mono tabular-nums">{totalsText([total])}</span>
        </span>
      ))}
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

/** A count or hours over an amount, right aligned and never broken: an amount reads in one line. */
function FigureCell({ head, amount, note }: { head: string; amount: string; note?: string | null }) {
  return (
    <span className="grid justify-items-end whitespace-nowrap">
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
    <ul className="grid max-w-[20rem] gap-0.5 text-small text-text-secondary">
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
