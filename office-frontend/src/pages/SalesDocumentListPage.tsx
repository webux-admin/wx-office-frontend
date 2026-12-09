import { useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { Copy, FileInput, Plus } from 'lucide-react'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { ColumnChooser } from '../components/ColumnChooser'
import { DataTable, type Column } from '../components/DataTable'
import { EmptyState } from '../components/Notice'
import { LinkButton } from '../components/LinkButton'
import { PageHeader } from '../components/PageHeader'
import { SplitButton, type SplitButtonAction } from '../components/SplitButton'
import { Panel } from '../components/Panel'
import { QuickSearchField } from '../components/QuickSearch'
import { useListLayout } from '../components/useListLayout'
import { useQuickSearch } from '../components/useQuickSearch'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { api } from '../lib/api'
import { DOCUMENT_LIST_FIXED_COLUMN, documentListDefaultColumns } from '../lib/documentList'
import { formatAmount, formatCount, formatDate } from '../lib/format'
import { invoiceLabel, issueOrder, mayIssueMany, maySendMany } from '../lib/invoiceRun'
import { useRunsModule } from '../lib/modules'
import { originState } from '../lib/origin'
import { emptyPage, listQuery, PAGE_SIZE } from '../lib/paging'
import {
  INVOICE_KIND,
  indefiniteArticle,
  salesDocumentListKey,
  type ListedSalesDocumentKind,
} from '../lib/salesDocument'
import type {
  DocumentStatus,
  DocumentSummary,
  DocumentType,
  OfferOutcome,
  Page,
  SalesDocument,
} from '../lib/types'
import { useCatalogueLabel } from '../masterdata/useMasterData'
import { CopyDocumentDialog } from './document/CopyDocumentDialog'
import { InvoiceRunDialogs, type InvoiceRunStep } from './document/InvoiceRunDialogs'
import { TakeoverDialog } from './document/TakeoverDialog'
import { useInvoiceRunMemory } from './document/useInvoiceRunMemory'

/** Status of the badge next to a document. */
const TONES: Record<DocumentStatus, 'muted' | 'accent' | 'danger'> = {
  DRAFT: 'muted',
  FINALISED: 'accent',
  CANCELLED: 'danger',
}

/** Badge tone of each outcome of an issued offer, matching the head of its mask. */
const OUTCOME_TONES: Record<OfferOutcome, 'accent' | 'success' | 'danger'> = {
  OPEN: 'accent',
  ACCEPTED: 'success',
  DECLINED: 'danger',
}

/** One filter chip: what it is called, and what it asks the server for. */
type DocumentFilter = {
  id: string
  label: string
  status?: DocumentStatus
  outcome?: OfferOutcome
  /**
   * Asks the server for offers past their valid-until day. Left undefined rather than false
   * everywhere else, so the other chips carry no `expired=false` in their query strings.
   */
  expired?: boolean
  /**
   * Asks the server for Rechnungen that still owe money past their due day. Left undefined
   * everywhere else, for the same reason as `expired`.
   */
  overdue?: boolean
}

const FILTERS: DocumentFilter[] = [
  { id: 'alle', label: 'Alle' },
  { id: 'DRAFT', label: 'Entwürfe', status: 'DRAFT' },
  { id: 'FINALISED', label: 'Ausgestellt', status: 'FINALISED' },
  { id: 'CANCELLED', label: 'Storniert', status: 'CANCELLED' },
]

/**
 * The chips of a kind that is followed up: the issued documents split by their outcome
 * instead of standing behind one «Ausgestellt».
 */
const TRACKING_FILTERS: DocumentFilter[] = [
  { id: 'alle', label: 'Alle' },
  { id: 'DRAFT', label: 'Entwürfe', status: 'DRAFT' },
  { id: 'OPEN', label: 'Offen', status: 'FINALISED', outcome: 'OPEN' },
  // A narrowing of «Offen», not a slice out of it: the open chip keeps showing the expired
  // ones too — an offer past its day is still waiting for an answer.
  { id: 'EXPIRED', label: 'Abgelaufen', status: 'FINALISED', outcome: 'OPEN', expired: true },
  { id: 'ACCEPTED', label: 'Angenommen', status: 'FINALISED', outcome: 'ACCEPTED' },
  { id: 'DECLINED', label: 'Abgelehnt', status: 'FINALISED', outcome: 'DECLINED' },
  { id: 'CANCELLED', label: 'Storniert', status: 'CANCELLED' },
]

/**
 * The chips of a kind that can owe money: «Ausgestellt» gains a narrowing for the ones
 * somebody has to chase.
 *
 * <p>«Überfällig» is a narrowing of «Ausgestellt», not a slice out of it: the issued chip
 * keeps showing the overdue ones too — an overdue Rechnung is still an issued Rechnung
 * (backend ADR-0091).
 */
const RECEIVABLE_FILTERS: DocumentFilter[] = [
  { id: 'alle', label: 'Alle' },
  { id: 'DRAFT', label: 'Entwürfe', status: 'DRAFT' },
  { id: 'FINALISED', label: 'Ausgestellt', status: 'FINALISED' },
  { id: 'OVERDUE', label: 'Überfällig', status: 'FINALISED', overdue: true },
  { id: 'CANCELLED', label: 'Storniert', status: 'CANCELLED' },
]

/**
 * The documents of one kind belonging to the tenant.
 *
 * <p>Status, order and count come from the server. The rows are heads without lines: what a
 * list shows is the head of a document, and loading the lines cost a query per row.
 *
 * <p>Which columns the list shows is the user's choice, else the default of the tenant, each
 * kind on its own; the quick search runs through the number, the recipient and the reference,
 * as far as they are on screen (backend ADR-0187, ADR-0100).
 *
 * @param kind which kind of document this list shows, named by the route
 */
export function SalesDocumentListPage({ kind }: { kind: ListedSalesDocumentKind }) {
  return (
    <RequireTenant permission={kind.rights.read}>
      {/* Keyed: what is ticked belongs to the tenant it was ticked in, and filter, search and
          order belong to the kind they were chosen for. The four routes render this same
          component, so without the kind in the key the Rechnungen would inherit a sorting by
          «Gültig bis» from the Offerten, which their server refuses (backend ADR-0187). */}
      {(tenantId) => (
        <DocumentList key={`${tenantId}:${kind.category}`} tenantId={tenantId} kind={kind} />
      )}
    </RequireTenant>
  )
}

function DocumentList({ tenantId, kind }: { tenantId: number; kind: ListedSalesDocumentKind }) {
  const statusLabel = useCatalogueLabel(tenantId, 'document-status')
  const outcomeLabel = useCatalogueLabel(tenantId, 'offer-outcome')
  const { can } = useAuth()
  const filters = kind.tracking
    ? TRACKING_FILTERS
    : kind.receivable
      ? RECEIVABLE_FILTERS
      : FILTERS
  const [filterId, setFilterId] = useState('alle')
  const search = useQuickSearch()
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState('documentDate,desc')

  /** What a mask opened from here returns to when it closes. */
  const origin = originState(kind.path, kind.plural)

  const filter = filters.find((entry) => entry.id === filterId) ?? filters[0]

  // Keys of the server's catalogue (backend ADR-0187): the same word picks the column on
  // screen, sorts it and decides what the search looks into.
  const columns: Column<DocumentSummary>[] = [
    {
      key: 'documentNumber',
      header: 'Nummer',
      width: 'w-[9.375rem]',
      sortKey: 'documentNumber',
      render: (row) => (
        <Link
          to={`${kind.path}/${row.id}`}
          state={origin}
          className="font-mono text-small transition-colors hover:text-accent-text"
        >
          {row.documentNumber ?? `Entwurf ${row.id}`}
        </Link>
      ),
    },
    {
      key: 'documentDate',
      header: 'Datum',
      width: 'w-[6.875rem]',
      sortKey: 'documentDate',
      render: (row) => formatDate(row.documentDate),
    },
    {
      key: 'partnerName',
      header: 'Empfänger',
      sortKey: 'partnerName',
      render: (row) => row.partnerName ?? `Kunde ${row.partnerId}`,
    },
    {
      key: 'reference',
      header: 'Referenz',
      render: (row) =>
        row.reference === undefined ? (
          <Nothing />
        ) : (
          <span className="text-text-secondary">{row.reference}</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-[8.125rem]',
      // An issued offer wears its outcome, the way the head of its mask does. Drafts and
      // cancelled documents read as everywhere else, and so does every other kind. Only the
      // open offer can be expired — a mark wins over the calendar.
      render: (row) =>
        kind.tracking && row.status === 'FINALISED' && row.offerOutcome !== undefined ? (
          row.offerOutcome === 'OPEN' && row.offerExpired ? (
            <Badge tone="danger">{outcomeLabel('EXPIRED')}</Badge>
          ) : (
            <Badge tone={OUTCOME_TONES[row.offerOutcome]}>{outcomeLabel(row.offerOutcome)}</Badge>
          )
        ) : (
          <Badge tone={TONES[row.status]}>{statusLabel(row.status)}</Badge>
        ),
    },
    {
      key: 'totalNet',
      header: 'Netto',
      align: 'right',
      width: 'w-[7.5rem]',
      render: (row) => formatAmount(row.totalNet),
    },
    {
      key: 'totalGross',
      header: 'Brutto',
      align: 'right',
      width: 'w-[8.125rem]',
      sortKey: 'totalGross',
      render: (row) => (
        <span className="font-medium">
          {formatAmount(row.totalGross)}{' '}
          <span className="text-text-tertiary">{row.currency}</span>
        </span>
      ),
    },
  ]

  // Only the Offerte stands until a day (backend ADR-0051); the server refuses the column on
  // every other list.
  if (kind.tracking) {
    columns.push({
      key: 'validUntil',
      header: 'Gültig bis',
      width: 'w-[6.875rem]',
      sortKey: 'validUntil',
      render: (row) => (row.validUntil === undefined ? <Nothing /> : formatDate(row.validUntil)),
    })
  }

  // Only where money can be owed. The columns are absent, not empty, on the other three
  // kinds — a «Offen» column full of dashes would suggest the question had been asked. A due
  // day can stand on an Auftrag too, but nothing there ever falls due.
  if (kind.receivable) {
    columns.push(
      {
        key: 'dueDate',
        header: 'Fällig',
        width: 'w-[6.875rem]',
        sortKey: 'dueDate',
        render: (row) => (row.dueDate === undefined ? <Nothing /> : formatDate(row.dueDate)),
      },
      {
        key: 'open',
        header: 'Offen',
        align: 'right',
        width: 'w-[8.75rem]',
        render: (row) => <OpenCell row={row} />,
      },
    )
  }

  const layout = useListLayout(
    tenantId,
    kind.listKey,
    columns,
    documentListDefaultColumns(kind),
    DOCUMENT_LIST_FIXED_COLUMN,
  )

  // The outcome travels in the query string and with it in the cache key, like every other
  // filter; the server does the narrowing.
  const query = listQuery({
    status: filter.status === undefined ? undefined : [filter.status],
    outcome: filter.outcome,
    expired: filter.expired,
    overdue: filter.overdue,
    search: search.term,
    page,
    size: PAGE_SIZE,
    sort,
    columns: layout.keys,
  })
  // The kind belongs in the key: the four lists read the same shape off four resources, and
  // without it the Rechnungen would be answered out of the cache with the Aufträge.
  const documents = useQuery({
    queryKey: salesDocumentListKey(kind, tenantId, query),
    queryFn: () =>
      api.get<Page<DocumentSummary>>(`/api/tenants/${tenantId}/${kind.resource}?${query}`),
    // The rows found last stay on screen while the next answer is on its way, instead of the
    // table being replaced by its loading state on every term.
    placeholderData: keepPreviousData,
    // Asked once, with the columns chosen, rather than first with the default ones.
    enabled: layout.ready,
  })

  // The status filter, the search, the order and the count are the server's answer. A list
  // row carries no lines any more, which is why this is a DocumentSummary and not a
  // SalesDocument.
  const result = documents.data ?? emptyPage<DocumentSummary>()
  const rows = result.content

  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [takeover, setTakeover] = useState(false)
  const [copying, setCopying] = useState(false)
  // The drafts ticked for issuing, as rows and not as ids: they stay ticked over the pages, and
  // the order their numbers follow hangs on date and customer.
  const [ticked, setTicked] = useState<ReadonlyMap<number, DocumentSummary>>(new Map())
  const [runStep, setRunStep] = useState<InvoiceRunStep | null>(null)
  const { memory } = useInvoiceRunMemory(tenantId)
  const runs = useRunsModule()
  const list = useRef<HTMLDivElement>(null)
  const isInvoiceList = kind.category === INVOICE_KIND.category
  const issuesMany = isInvoiceList && mayIssueMany(can)
  const sendsMany = isInvoiceList && maySendMany(can, runs) && memory.unsent.length > 0

  // The kinds of document of this category, so the takeover dialog knows which of them names
  // a predecessor. The catalogue has a right of its own, so asking without it would only
  // collect a 403 nobody shows.
  const documentTypes = useQuery({
    queryKey: ['document-types', tenantId],
    queryFn: () => api.get<DocumentType[]>(`/api/tenants/${tenantId}/document-types`),
    enabled: can(kind.rights.write) && can('DOCUMENT_TYPE_READ'),
  })
  const activeTypes = (documentTypes.data ?? []).filter(
    (type) => type.category === kind.category && type.active,
  )

  // A way that does not exist does not belong in the menu: where no kind names a predecessor,
  // there is nothing to take over from. For the Offerte that is the normal case and not a gap
  // in the settings — it stands at the beginning of the sale.
  //
  // Hidden only where that is known, which needs the catalogue to have arrived. Whoever may
  // not read it keeps the entry, and the dialog behind it says what is missing — an entry
  // that vanishes says nothing at all.
  const canTakeOver =
    !documentTypes.isSuccess || activeTypes.some((type) => (type.predecessorTypeIds ?? []).length > 0)

  const actions: SplitButtonAction[] = [
    ...(canTakeOver
      ? [
          {
            id: 'takeover',
            label: 'Aus Vorgängerbeleg übernehmen…',
            hint: 'Aus einem ausgestellten Vorgängerbeleg. Beträge werden übernommen.',
            icon: <FileInput size={15} aria-hidden />,
            onSelect: () => setTakeover(true),
          },
        ]
      : []),
    {
      id: 'copy',
      label: `${kind.singular} kopieren…`,
      hint: 'Positionen eines bestehenden Belegs als Vorlage.',
      icon: <Copy size={15} aria-hidden />,
      onSelect: () => setCopying(true),
    },
  ]

  // Somebody else may have issued a ticked draft meanwhile. The page on screen knows; of the others
  // the preview says it.
  const onPage = new Map(rows.map((row) => [row.id, row]))
  const toIssue = [...ticked.values()]
    .map((row) => onPage.get(row.id) ?? row)
    .filter((row) => row.status === 'DRAFT')

  const changeTicked = (next: Set<string | number>) => {
    const kept = [...toIssue, ...rows].filter((row) => next.has(row.id))
    setTicked(new Map(kept.map((row) => [row.id, row])))
  }

  // A document written this way is not finished: it opens straight away, the way a new one
  // does, and the way back out leads to this list. That list is a row longer from now on, so
  // it is marked stale before it is left — otherwise the way back shows the state from before.
  const openCreated = (created: SalesDocument) => {
    setTakeover(false)
    setCopying(false)
    void queryClient.invalidateQueries({ queryKey: salesDocumentListKey(kind, tenantId) })
    void navigate(`${kind.path}/${created.id}`, { state: origin })
  }

  return (
    <>
      <PageHeader title={kind.plural} subtitle={`${formatCount(result.totalElements)} Belege`}>
        {sendsMany && (
          <Button
            variant="secondary"
            onClick={() => setRunStep({ kind: 'send', documentIds: memory.unsent })}
          >
            {`Versenden (${formatCount(memory.unsent.length)})`}
          </Button>
        )}
        {issuesMany && (
          <Button
            variant="secondary"
            disabled={toIssue.length === 0}
            onClick={() => setRunStep({ kind: 'issue', documentIds: issueOrder(toIssue) })}
          >
            {toIssue.length === 0 ? 'Ausstellen' : `Ausstellen (${formatCount(toIssue.length)})`}
          </Button>
        )}
        {can(kind.rights.write) && (
          <SplitButton
            onClick={() => navigate(`${kind.path}/neu`, { state: origin })}
            menuLabel={`Weitere Wege zu ${indefiniteArticle(kind, 'dative')} ${kind.singular}`}
            actions={actions}
          >
            <Plus size={15} aria-hidden />
            {kind.singular} erfassen
          </SplitButton>
        )}
      </PageHeader>

      <div ref={list} tabIndex={-1} className="px-8 pb-12 outline-none">
        <Panel padded={false}>
          <div className="flex flex-wrap items-center gap-1 border-b border-line-subtle px-5 py-3">
            {filters.map((entry) => (
              <button
                key={entry.id}
                type="button"
                aria-pressed={filter.id === entry.id}
                onClick={() => {
                  setFilterId(entry.id)
                  setPage(0)
                  // What is ticked may not be on any page of the next filter, and what cannot be
                  // seen must not be issued.
                  setTicked(new Map())
                }}
                className={`h-8 rounded-[var(--radius-sm)] px-3 text-body transition-colors ${
                  filter.id === entry.id
                    ? 'bg-sunken text-text-primary'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-4 border-b border-line-subtle px-5 py-4">
            <QuickSearchField
              value={search.value}
              onChange={(next) => {
                search.setValue(next)
                setPage(0)
                // A search is a filter too: what is ticked may not be among the rows found.
                setTicked(new Map())
              }}
              placeholder="Sichtbare Spalten"
              maxLength={140}
            />
            <ColumnChooser layout={layout} className="ml-auto" />
          </div>

          <DataTable
            columns={layout.columns}
            rows={rows}
            keyOf={(row) => row.id}
            rowTo={(row) => `${kind.path}/${row.id}`}
            rowState={origin}
            page={result}
            onPageChange={setPage}
            sort={sort}
            onSortChange={(next) => {
              setSort(next)
              setPage(0)
            }}
            {...(issuesMany && {
              selected: new Set(toIssue.map((row) => row.id)),
              onSelectedChange: changeTicked,
              selectableRow: (row: DocumentSummary) => row.status === 'DRAFT',
              selectionLabel: (row: DocumentSummary) =>
                `${invoiceLabel({ documentId: row.id, documentNumber: row.documentNumber })} markieren`,
            })}
            loading={documents.isPending}
            error={documents.error}
            empty={
              <EmptyState
                title={
                  search.term
                    ? 'Nichts gefunden'
                    : filter.id === 'alle'
                      ? `Noch keine ${kind.plural}`
                      : 'Nichts in diesem Status'
                }
                description={
                  search.term
                    ? `Für «${search.term}» gibt es in den sichtbaren Spalten keinen Treffer. Ein anderer Begriff, eine weitere Spalte oder ein anderer Filter hilft vielleicht.`
                    : filter.id === 'alle'
                      ? 'Ein Beleg beginnt als Entwurf und bekommt seine Nummer erst beim Ausstellen.'
                      : 'Ein anderer Filter zeigt vielleicht mehr.'
                }
              >
                {!search.term && filter.id === 'alle' && can(kind.rights.write) && (
                  <LinkButton to={`${kind.path}/neu`} state={origin}>
                    <Plus size={15} aria-hidden />
                    {kind.singular} erfassen
                  </LinkButton>
                )}
              </EmptyState>
            }
          />
        </Panel>
      </div>

      <TakeoverDialog
        tenantId={tenantId}
        kind={kind}
        open={takeover}
        onClose={() => setTakeover(false)}
        documentTypes={activeTypes}
        onCreated={openCreated}
      />

      <CopyDocumentDialog
        tenantId={tenantId}
        kind={kind}
        open={copying}
        onClose={() => setCopying(false)}
        onCreated={openCreated}
      />

      <InvoiceRunDialogs
        tenantId={tenantId}
        step={runStep}
        onStep={setRunStep}
        focusAfter={list}
        onIssued={(done) => {
          // What is issued is no draft any more; what was refused stays ticked for another try.
          const left = new Map(ticked)
          for (const row of [...done.issued, ...done.skipped]) left.delete(row.documentId)
          setTicked(left)
        }}
      />
    </>
  )
}

/** The mark of a cell with nothing to show: a dash, quieter than the text beside it. */
function Nothing() {
  return <span className="text-text-tertiary">–</span>
}

/**
 * What one Rechnung of the list still owes.
 *
 * <p>Three answers and not one number: an overdue debt is what the reader is looking for,
 * a settled Rechnung should stop drawing the eye, and a negative amount is a credit the
 * customer is owed — printed as «-0.20 offen» it would read as a debt of minus twenty
 * rappen. A document that carries no receivable at all shows nothing, not a zero.
 */
function OpenCell({ row }: { row: DocumentSummary }) {
  if (row.openAmount === undefined || row.openAmount === null) {
    return <Nothing />
  }
  if (row.openAmount === 0) {
    return <Badge tone="success">bezahlt</Badge>
  }
  if (row.openAmount < 0) {
    return (
      <span className="text-text-secondary">
        {formatAmount(-row.openAmount)} <span className="text-text-tertiary">Guthaben</span>
      </span>
    )
  }
  return (
    <span className={row.overdue === true ? 'font-medium text-danger' : 'font-medium'}>
      {formatAmount(row.openAmount)}
    </span>
  )
}
