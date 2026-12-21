import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Circle, CircleAlert, CircleCheck, CircleDot, X } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Badge, type BadgeTone } from '../../components/Badge'
import { Button } from '../../components/Button'
import { DataTable, type Column } from '../../components/DataTable'
import { EmptyState, ErrorNotice, LoadingBlock } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Tabs } from '../../components/Tabs'
import { api } from '../../lib/api'
import { fieldErrorsOf, isToldByFields } from '../../lib/fieldErrors'
import { formatAmount, formatCount, formatDate, formatPercent } from '../../lib/format'
import { originState, type OriginState } from '../../lib/origin'
import { INVOICE_KIND } from '../../lib/salesDocument'
import {
  INVOICE_STATE_LABELS,
  INVOICE_STATE_OPTIONS,
  NO_INVOICE_IN_STATE,
  STATISTICS_FIELDS,
  STATISTICS_INVOICES_PATH,
  comparedCountText,
  daysToPaymentText,
  formatDays,
  invoiceCountOf,
  invoiceCountText,
  invoiceExportUrl,
  invoiceListKey,
  invoiceListUrl,
  invoiceSummaryKey,
  invoiceSummaryUrl,
  isAskable,
  moneyText,
  signedAmount,
  signedDays,
} from '../../lib/statistics'
import type {
  InvoiceList,
  InvoiceStateKey,
  InvoiceSummary,
  InvoiceSummaryInCurrency,
  InvoicedCustomer,
  PeriodInvoiceRow,
  StatisticsRange,
} from '../../lib/types'
import { ComparedTile } from './ComparedTile'
import { PeriodChooser } from './PeriodChooser'
import { StatisticsExport } from './StatisticsExport'
import { useInvoiceStatisticsAddress } from './useStatisticsAddress'

/** What the register says where the period holds no invoice at all. */
export const NO_INVOICE_IN_PERIOD = 'Im Zeitraum wurde keine Rechnung ausgestellt'

/**
 * A state as a symbol and a word. The tone only repeats what the two already say — <b>never a
 * colour alone</b>.
 */
const STATE_MARKS: Record<InvoiceStateKey, { icon: typeof Circle; tone: BadgeTone }> = {
  PAID: { icon: CircleCheck, tone: 'success' },
  PARTLY_PAID: { icon: CircleDot, tone: 'accent' },
  OPEN: { icon: Circle, tone: 'neutral' },
}

/**
 * The register «Rechnungen» of the statistics: the invoices of a period by where they stand
 * today — what was invoiced, what of it is paid, open and overdue, how long the paid ones took —
 * and the list behind every figure (#183, backend ADR-0208, frontend ADR-0122).
 *
 * <p><b>The screen adds nothing up and decides no state.</b> Every figure, every deviation and
 * the count beside each state come from the server; the list is filtered and ordered there.
 *
 * <p>The amounts stand in the currency of the invoices and are never added across two: each
 * currency has its block, a switch chooses between them, and <b>the list holds the invoices of
 * the block on screen</b>, so the count beside a state is the number of rows behind it.
 *
 * @param tenantId the tenant
 */
export function InvoicesRegister({ tenantId }: { tenantId: number }) {
  const address = useInvoiceStatisticsAddress()
  const { choice, list } = address
  const { search } = useLocation()
  const askable = isAskable(choice)

  const summary = useQuery({
    queryKey: invoiceSummaryKey(tenantId, choice, list.partnerId),
    queryFn: () => api.get<InvoiceSummary>(invoiceSummaryUrl(tenantId, choice, list.partnerId)),
    enabled: askable,
    // The figures of the question before stay while the next answer is on its way, so the
    // screen does not jump between two periods.
    placeholderData: keepPreviousData,
  })
  const data = askable ? summary.data : undefined
  const toldByFields = isToldByFields(summary.error, STATISTICS_FIELDS)

  return (
    <>
      <PeriodChooser
        choice={choice}
        onChange={address.setChoice}
        errors={summary.isError ? fieldErrorsOf(summary.error) : {}}
        range={data?.range}
      />

      {list.partnerId !== undefined && (
        <CustomerFilter customer={data?.partner} onClear={address.clearPartner} />
      )}

      {!askable ? (
        <Panel>
          <EmptyState
            title="Zeitraum unvollständig"
            description="Sobald jeder Tag gewählt ist, zeigt die Statistik die Rechnungen dazu."
          />
        </Panel>
      ) : summary.isError ? (
        toldByFields ? (
          <Panel>
            <EmptyState
              title="Eingabe prüfen"
              description="Am markierten Feld steht, was der Server so nicht annimmt."
            />
          </Panel>
        ) : (
          <ErrorNotice error={summary.error} />
        )
      ) : data === undefined ? (
        <Panel>
          <LoadingBlock label="Rechnungen werden geladen" />
        </Panel>
      ) : data.currencies.length === 0 ? (
        <Panel>
          <EmptyState
            title={NO_INVOICE_IN_PERIOD}
            description={
              list.partnerId === undefined
                ? 'Gezählt werden ausgestellte Rechnungen nach ihrem Belegdatum. Entwürfe und stornierte Rechnungen zählen nicht.'
                : 'An diesen Kunden wurde im Zeitraum keine Rechnung ausgestellt. Entwürfe und stornierte Rechnungen zählen nicht.'
            }
          />
        </Panel>
      ) : (
        <div
          aria-busy={summary.isPlaceholderData || undefined}
          className={`grid grid-cols-1 gap-4 transition-opacity ${summary.isPlaceholderData ? 'opacity-60' : ''}`}
        >
          {data.currencies.length > 1 && (
            <SegmentedControl
              label="Währung der Rechnungen"
              options={data.currencies.map(({ currencyCode }) => ({
                value: currencyCode,
                label: currencyCode,
              }))}
              value={blockOf(data, list.currency).currencyCode}
              onChange={address.setCurrency}
            />
          )}
          <Figures block={blockOf(data, list.currency)} range={data.range} />
          <InvoiceTable
            tenantId={tenantId}
            address={address}
            block={blockOf(data, list.currency)}
            origin={originState(`${STATISTICS_INVOICES_PATH}${search}`, 'Statistik')}
          />
        </div>
      )}
    </>
  )
}

/** The block of the chosen currency; the first one where nothing is chosen or it is gone. */
function blockOf(summary: InvoiceSummary, currency: string | undefined): InvoiceSummaryInCurrency {
  return (
    summary.currencies.find(({ currencyCode }) => currencyCode === currency) ??
    summary.currencies[0]
  )
}

function isCompared(range: StatisticsRange): boolean {
  return range.compareFrom !== undefined && range.compareTo !== undefined
}

/**
 * The customer the question is narrowed to, visible and removable: a link from another register
 * sets it, and nobody should read the figures of one customer as those of all.
 */
function CustomerFilter({
  customer,
  onClear,
}: {
  customer: InvoicedCustomer | undefined
  onClear: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface px-5 py-3">
      <p className="min-w-0 text-body text-text-primary">
        Nur Rechnungen an{' '}
        <span className="font-medium">
          {customer === undefined
            ? 'einen Kunden'
            : (customer.name ?? 'einen Kunden ohne Rechnung')}
        </span>
      </p>
      <Button variant="secondary" onClick={onClear} className="ml-auto">
        <X size={15} aria-hidden />
        Kundenfilter entfernen
      </Button>
    </div>
  )
}

/** The tiles of one currency and what they mean. */
function Figures({ block, range }: { block: InvoiceSummaryInCurrency; range: StatisticsRange }) {
  const compared = isCompared(range)
  const { currencyCode, paymentDays } = block
  const overpaid = block.overpaid.value ?? 0

  return (
    <>
      {(block.invoices.value ?? 0) === 0 && (
        <p className="text-body text-text-secondary">
          Im Zeitraum wurde keine Rechnung in {currencyCode} ausgestellt. Die Zahlen des Vergleichs
          stehen daneben.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <ComparedTile
          title="Fakturiert"
          figure={block.gross}
          compared={compared}
          format={formatAmount}
          formatChange={signedAmount}
          unit={currencyCode}
        >
          <p>{comparedCountText(block.invoices, compared, invoiceCountText)}</p>
        </ComparedTile>
        <ComparedTile
          title="Bezahlt"
          figure={block.settled}
          compared={compared}
          format={formatAmount}
          formatChange={signedAmount}
          unit={currencyCode}
        >
          <p>
            {comparedCountText(block.states.paid.invoices, compared, paidCountText)}
            {(block.states.partlyPaid.invoices.value ?? 0) > 0 &&
              `, dazu ${formatCount(block.states.partlyPaid.invoices.value)} teilbezahlt`}
          </p>
          <p>
            Zahlung, Gutschein und Guthaben{' '}
            <Amount value={block.settledByMoney.value} /> · gutgeschrieben{' '}
            <Amount value={block.credited.value} /> · ausgebucht{' '}
            <Amount value={block.writtenOff.value} />
          </p>
        </ComparedTile>
        <ComparedTile
          title="Offen"
          figure={block.open}
          compared={compared}
          format={formatAmount}
          formatChange={signedAmount}
          unit={currencyCode}
        >
          <p>{comparedCountText(block.owingInvoices, compared, invoiceCountText)}</p>
          {overpaid < 0 && (
            <p>
              Überzahlt{' '}
              <span className="whitespace-nowrap tabular-nums">
                {moneyText(currencyCode, -overpaid)}
              </span>{' '}
              auf {invoiceCountText(block.overpaidInvoices.value ?? 0)}, nicht verrechnet.
            </p>
          )}
        </ComparedTile>
        <ComparedTile
          title="Überfällig"
          figure={block.overdue}
          compared={compared}
          format={formatAmount}
          formatChange={signedAmount}
          unit={currencyCode}
        >
          <p>{comparedCountText(block.overdueInvoices, compared, invoiceCountText)}</p>
        </ComparedTile>
        <ComparedTile
          title="Zahlungsdauer im Durchschnitt"
          figure={paymentDays.average}
          compared={compared}
          format={(days) => `${formatDays(days)} Tage`}
          formatChange={signedDays}
          missing="Keine bezahlte Rechnung"
        >
          {paymentDays.median.value !== undefined && (
            <p>
              Median <span className="tabular-nums">{formatDays(paymentDays.median.value)}</span>{' '}
              Tage, aus {invoiceCountText(paymentDays.invoices.value ?? 0)}
            </p>
          )}
          {paymentDays.onTimePercent.value !== undefined && (
            <p>
              <span className="tabular-nums">{formatPercent(paymentDays.onTimePercent.value)}</span>{' '}
              bis zur Fälligkeit bezahlt
              {compared &&
                paymentDays.onTimePercent.comparison !== undefined &&
                `, im Vergleich ${formatPercent(paymentDays.onTimePercent.comparison)}`}
            </p>
          )}
        </ComparedTile>
      </div>
      <p className="max-w-[90ch] text-small text-text-secondary">
        <span className="font-medium text-text-primary">Zustand von heute:</span> Bezahlt, offen
        und überfällig gelten am {formatDate(range.today)}
        {compared && ' — auch für den Vergleichszeitraum'}. Wer denselben Zeitraum später ansieht,
        sieht, was bis dahin bezahlt wurde. «Bezahlt» ist alles, was eine Rechnung ausgleicht, auch
        eine Gutschrift oder eine Ausbuchung. Beträge in {currencyCode}, inklusive MWST, nach
        Belegdatum.
      </p>
    </>
  )
}

/** How many invoices are settled in full, as the line under «Bezahlt» says it. */
function paidCountText(invoices: number): string {
  return `${invoiceCountText(invoices)} ganz bezahlt`
}

/** An amount inside a sentence. */
function Amount({ value }: { value: number | undefined }) {
  return <span className="whitespace-nowrap tabular-nums">{formatAmount(value)}</span>
}

/**
 * The choice of the state with the count beside each, and the invoices behind it — on screen page
 * by page, and as a file all of them, with the state, the customer, the currency and the order of
 * the screen (#185).
 */
function InvoiceTable({
  tenantId,
  address,
  block,
  origin,
}: {
  tenantId: number
  address: ReturnType<typeof useInvoiceStatisticsAddress>
  block: InvoiceSummaryInCurrency
  origin: OriginState
}) {
  const { choice, list } = address
  const { currencyCode } = block

  const invoices = useQuery({
    queryKey: invoiceListKey(tenantId, choice, list, currencyCode),
    queryFn: () => api.get<InvoiceList>(invoiceListUrl(tenantId, choice, list, currencyCode)),
    // The rows of the page before stay while the next one is on its way.
    placeholderData: keepPreviousData,
  })
  const page = invoices.data?.invoices

  return (
    <div className="grid grid-cols-1 gap-4">
      <StatisticsExport url={invoiceExportUrl(tenantId, choice, list, currencyCode)} />
      <div>
        <Tabs
          label="Zustand der Rechnungen"
          tabs={INVOICE_STATE_OPTIONS.map((option) => ({
            id: option.value,
            label: option.label,
            count: invoiceCountOf(block, option.value),
          }))}
          active={list.state}
          onChange={address.setState}
        />
        <Panel padded={false}>
          <div
            aria-busy={invoices.isPlaceholderData || undefined}
            className={`transition-opacity ${invoices.isPlaceholderData ? 'opacity-60' : ''}`}
          >
            <DataTable
              columns={columnsOf(currencyCode, origin)}
              rows={page?.content ?? []}
              keyOf={(row) => row.documentId}
              rowTo={(row) => invoicePath(row)}
              rowState={origin}
              page={page}
              onPageChange={address.setPage}
              sort={list.sort}
              onSortChange={address.setSort}
              loading={invoices.isPending}
              error={invoices.error ?? undefined}
              empty={<EmptyState title={NO_INVOICE_IN_STATE[list.state].replace(/\.$/, '')} />}
            />
          </div>
        </Panel>
      </div>
    </div>
  )
}

function invoicePath(row: PeriodInvoiceRow): string {
  return `${INVOICE_KIND.path}/${row.documentId}`
}

/**
 * The columns of the list. The amounts carry the currency in their heading: the list holds one
 * currency, so it stands once and not in every row.
 */
function columnsOf(currencyCode: string, origin: OriginState): Column<PeriodInvoiceRow>[] {
  return [
    {
      key: 'documentNumber',
      header: 'Nummer',
      sortKey: 'documentNumber',
      render: (row) => (
        <Link
          to={invoicePath(row)}
          state={origin}
          className="font-medium transition-colors hover:text-accent-text"
        >
          {row.documentNumber}
        </Link>
      ),
    },
    {
      key: 'documentDate',
      header: 'Datum',
      sortKey: 'documentDate',
      render: (row) => <span className="tabular-nums">{formatDate(row.documentDate)}</span>,
    },
    {
      key: 'partnerName',
      header: 'Kunde',
      sortKey: 'partnerName',
      render: (row) => (
        <>
          {row.partnerName}{' '}
          <span className="whitespace-nowrap text-text-tertiary">{row.partnerNumber}</span>
        </>
      ),
    },
    {
      key: 'dueDate',
      header: 'Fällig',
      sortKey: 'dueDate',
      hideBelow: 'sm',
      render: (row) => <span className="tabular-nums">{formatDate(row.dueDate)}</span>,
    },
    {
      key: 'totalGross',
      header: `Betrag ${currencyCode}`,
      align: 'right',
      sortKey: 'totalGross',
      render: (row) => formatAmount(row.totalGross),
    },
    {
      key: 'openAmount',
      header: `Offen ${currencyCode}`,
      align: 'right',
      sortKey: 'openAmount',
      render: (row) => formatAmount(row.open),
    },
    {
      key: 'state',
      header: 'Zustand',
      render: (row) => <StateMark row={row} />,
    },
    {
      key: 'paidOn',
      header: 'Bezahlt am',
      hideBelow: 'sm',
      render: (row) =>
        row.paidOn === undefined ? (
          <span className="text-text-tertiary">-</span>
        ) : (
          <>
            <span className="tabular-nums">{formatDate(row.paidOn)}</span>
            {row.daysToPayment !== undefined && (
              <span className="block text-small text-text-secondary">
                {daysToPaymentText(row.daysToPayment)}
              </span>
            )}
          </>
        ),
    },
  ]
}

/** The state of one invoice as a symbol and a word, and «Überfällig» beside it where it is. */
function StateMark({ row }: { row: PeriodInvoiceRow }) {
  const { icon: Icon, tone } = STATE_MARKS[row.state]
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge tone={tone}>
        <Icon size={12} aria-hidden />
        {INVOICE_STATE_LABELS[row.state]}
      </Badge>
      {row.overdue && (
        <Badge tone="danger">
          <CircleAlert size={12} aria-hidden />
          Überfällig
        </Badge>
      )}
    </span>
  )
}
