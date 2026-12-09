import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Badge } from '../components/Badge'
import { CheckboxField } from '../components/CheckboxField'
import { ColumnChooser } from '../components/ColumnChooser'
import { DataTable, type Column } from '../components/DataTable'
import { EmptyState } from '../components/Notice'
import { LinkButton } from '../components/LinkButton'
import { PageHeader } from '../components/PageHeader'
import { Panel } from '../components/Panel'
import { QuickSearchField } from '../components/QuickSearch'
import { useListLayout } from '../components/useListLayout'
import { useQuickSearch } from '../components/useQuickSearch'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { api } from '../lib/api'
import { formatAmount, formatCount } from '../lib/format'
import { shortLabelForCode } from '../lib/masterData'
import { optionalOriginOf, originState } from '../lib/origin'
import { emptyPage, listQuery, PAGE_SIZE } from '../lib/paging'
import { PRODUCT_LIST_DEFAULT_COLUMNS, PRODUCT_LIST_FIXED_COLUMN } from '../lib/productList'
import { onlyBarCodeMatched } from '../lib/productSearch'
import type { Page, Product } from '../lib/types'
import { useCatalogueLabel, useMasterDataEntries } from '../masterdata/useMasterData'

/** What a product mask returns to when it is saved here. */
const ORIGIN = originState('/produkte', 'Produkte')

/**
 * The catalogue of goods and services the tenant sells.
 *
 * <p>Its columns are chosen like those of the partner list (ADR-0100, backend ADR-0186), and the
 * quick search looks into the visible ones and always into the bar code, since a scanner reads
 * it whichever columns are shown.
 */
export function ProductListPage() {
  return (
    <RequireTenant permission="PRODUCT_READ">
      {(tenantId) => <ProductList tenantId={tenantId} />}
    </RequireTenant>
  )
}

function ProductList({ tenantId }: { tenantId: number }) {
  const { can } = useAuth()
  const typeLabel = useCatalogueLabel(tenantId, 'product-type')
  const vatLabel = useCatalogueLabel(tenantId, 'vat-category')
  const units = useMasterDataEntries(tenantId, 'units')
  // The term a link brought along, for example from the quick search of a position dialog.
  // Read once: the field takes over from here, and rewriting the address on every keystroke
  // would fill the history with half typed words.
  const [params] = useSearchParams()
  const search = useQuickSearch(params.get('suche') ?? '')
  // A list is normally reached through the navigation and shows no way back. It gets one
  // where another screen sent the user here, so the document is one click away again.
  const back = optionalOriginOf(useLocation().state)
  const [activeOnly, setActiveOnly] = useState(true)
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState('name,asc')

  const columns: Column<Product>[] = [
    {
      key: 'productNumber',
      header: 'Nummer',
      sortKey: 'productNumber',
      width: 'w-column-sm',
      render: (product) => (
        <span className="font-mono text-small text-text-tertiary">
          {product.productNumber ?? '-'}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Bezeichnung',
      sortKey: 'name',
      render: (product) => (
        <span className="inline-flex flex-col items-start">
          <Link
            to={`/produkte/${product.id}`}
            state={ORIGIN}
            className="font-medium transition-colors hover:text-accent-text"
          >
            {product.name}
          </Link>
          {/* Why a row was found when nothing on it shows the term. Where the bar code has a
              column of its own, it shows there and not twice. */}
          {!layout.keys.includes('ean') && onlyBarCodeMatched(product, search.term) && (
            <span className="font-mono text-caption text-text-tertiary">{product.eanCode}</span>
          )}
        </span>
      ),
    },
    {
      key: 'ean',
      header: 'Strichcode',
      width: 'w-column-lg',
      render: (product) => (
        <span className="font-mono text-small text-text-tertiary">{product.eanCode ?? '-'}</span>
      ),
    },
    {
      key: 'type',
      header: 'Art',
      width: 'w-column-md',
      render: (product) => (
        <span className="text-text-secondary">{typeLabel(product.productType)}</span>
      ),
    },
    {
      key: 'unit',
      header: 'Einheit',
      width: 'w-column-sm',
      render: (product) => (
        <span className="text-text-secondary">{shortLabelForCode(units, product.unit)}</span>
      ),
    },
    {
      key: 'vat',
      header: 'MwSt',
      width: 'w-column-xl',
      render: (product) => (
        <span className="text-text-secondary">{vatLabel(product.vatCategory)}</span>
      ),
    },
    {
      key: 'basePrice',
      header: 'Grundpreis',
      align: 'right',
      sortKey: 'basePrice',
      width: 'w-column-md',
      render: (product) => formatAmount(product.basePrice),
    },
    {
      key: 'state',
      header: '',
      label: 'Status',
      width: 'w-column-lg',
      render: (product) => (
        <span className="flex flex-wrap items-center gap-1">
          {/* No permission check: whoever does not use the inventory has the flag set
              nowhere, so the badge appears exactly where it means something. */}
          {product.stockManaged === true && <Badge tone="neutral">Lager</Badge>}
          {product.active === false && <Badge tone="muted">Deaktiviert</Badge>}
        </span>
      ),
    },
  ]
  const layout = useListLayout(
    tenantId,
    'products',
    columns,
    PRODUCT_LIST_DEFAULT_COLUMNS,
    PRODUCT_LIST_FIXED_COLUMN,
  )

  const query = listQuery({
    search: search.term,
    activeOnly,
    page,
    size: PAGE_SIZE,
    sort,
    columns: layout.keys,
  })
  const products = useQuery({
    queryKey: ['products', tenantId, query],
    queryFn: () => api.get<Page<Product>>(`/api/tenants/${tenantId}/products?${query}`),
    // The rows found last stay on screen while the next answer is on its way. Without it the
    // table is replaced by its loading state on every term, which flickers while it is read.
    placeholderData: keepPreviousData,
    // Asked once, with the columns chosen, rather than first with the default ones.
    enabled: layout.ready,
  })

  // Search and the active flag are combined by the server; nothing is filtered again here.
  const result = products.data ?? emptyPage<Product>()
  const rows = result.content

  return (
    <>
      <PageHeader
        title="Produkte"
        subtitle={`${formatCount(result.totalElements)} Artikel`}
        back={back && { to: back.from, label: back.label }}
      >
        {can('PRODUCT_WRITE') && (
          <LinkButton to="/produkte/neu" state={ORIGIN}>
            <Plus size={15} aria-hidden />
            Produkt erfassen
          </LinkButton>
        )}
      </PageHeader>

      <div className="px-8 pb-12">
        <Panel padded={false}>
          <div className="flex flex-wrap items-end gap-4 border-b border-line-subtle px-5 py-4">
            <QuickSearchField
              value={search.value}
              onChange={(next) => {
                search.setValue(next)
                setPage(0)
              }}
              placeholder="Sichtbare Spalten und Strichcode"
              maxLength={140}
            />
            <CheckboxField
              label="Nur aktive"
              checked={activeOnly}
              onChange={(event) => {
                setActiveOnly(event.target.checked)
                setPage(0)
              }}
              className="h-10 items-center"
            />
            <ColumnChooser layout={layout} className="ml-auto" />
          </div>

          <DataTable
            columns={layout.columns}
            rows={rows}
            keyOf={(product) => product.id}
            rowTo={(product) => `/produkte/${product.id}`}
            rowState={ORIGIN}
            page={result}
            onPageChange={setPage}
            sort={sort}
            onSortChange={(next) => {
              setSort(next)
              setPage(0)
            }}
            loading={products.isPending}
            error={products.error}
            empty={
              <EmptyState
                title={search.term ? 'Nichts gefunden' : 'Noch keine Produkte'}
                description={
                  search.term
                    ? `Für «${search.term}» gibt es in den sichtbaren Spalten und im Strichcode keinen Treffer. Ein anderer Begriff oder eine weitere Spalte hilft vielleicht.`
                    : 'Ohne Katalog lässt sich keine Belegzeile aus einem Produkt bilden.'
                }
              >
                {!search.term && can('PRODUCT_WRITE') && (
                  <LinkButton to="/produkte/neu" state={ORIGIN}>
                    <Plus size={15} aria-hidden />
                    Erstes Produkt erfassen
                  </LinkButton>
                )}
              </EmptyState>
            }
          />
        </Panel>
      </div>
    </>
  )
}
