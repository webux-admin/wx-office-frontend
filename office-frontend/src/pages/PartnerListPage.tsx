import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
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
import { formatCount, formatUid } from '../lib/format'
import { originState } from '../lib/origin'
import { emptyPage, listQuery, PAGE_SIZE } from '../lib/paging'
import { contactHitsQuery } from '../lib/partnerContacts'
import {
  PARTNER_LIST_DEFAULT_COLUMNS,
  PARTNER_LIST_FIXED_COLUMN,
  partnerPlace,
} from '../lib/partnerList'
import type { ContactHit, Page, Partner } from '../lib/types'
import { useCatalogueLabel } from '../masterdata/useMasterData'
import { PartnerContactHits } from './partner/PartnerContactHits'
import { holdsRole, wordingFor, type PartnerRole } from './partner/role'

/**
 * Customers or suppliers, depending on which mask was opened.
 *
 * <p>One screen serves both, because the records are the same and only their name on screen
 * differs. A record holding both roles appears in both lists. The quick search also finds the
 * contact persons of the list, in a table of their own under it (backend ADR-0182).
 *
 * <p>Which columns the list shows is the user's choice, else the default of the tenant, and the
 * search runs through the columns on screen (backend ADR-0185, ADR-0100).
 */
export function PartnerListPage({ role }: { role: PartnerRole }) {
  return (
    <RequireTenant permission="PARTNER_READ">
      {(tenantId) => <PartnerList key={role} tenantId={tenantId} role={role} />}
    </RequireTenant>
  )
}

function PartnerList({ tenantId, role }: { tenantId: number; role: PartnerRole }) {
  const { can } = useAuth()
  const typeLabel = useCatalogueLabel(tenantId, 'partner-type')
  const wording = wordingFor(role)
  const search = useQuickSearch()
  const [activeOnly, setActiveOnly] = useState(true)
  const [page, setPage] = useState(0)
  const [contactPage, setContactPage] = useState(0)
  const [sort, setSort] = useState('name,asc')
  // Which of the two lists the mask returns to, so a supplier saved here does not land
  // among the customers.
  const origin = originState(wording.path, wording.listTitle)

  const columns: Column<Partner>[] = [
    {
      key: 'partnerNumber',
      header: 'Nummer',
      width: 'w-column-sm',
      sortKey: 'partnerNumber',
      render: (partner) => (
        <span className="font-mono text-small text-text-tertiary">
          {partner.partnerNumber ?? '-'}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Name',
      sortKey: 'name',
      render: (partner) => (
        <Link
          to={`${wording.path}/${partner.id}`}
          state={origin}
          className="font-medium transition-colors hover:text-accent-text"
        >
          {partner.name}
        </Link>
      ),
    },
    {
      key: 'type',
      header: 'Art',
      width: 'w-column-md',
      render: (partner) => (
        <span className="text-text-secondary">{typeLabel(partner.partnerType)}</span>
      ),
    },
    {
      key: 'place',
      header: 'Ort',
      width: 'w-column-lg',
      sortKey: 'place',
      render: (partner) => <span className="text-text-secondary">{partnerPlace(partner)}</span>,
    },
    {
      key: 'contact',
      header: 'Kontakt',
      render: (partner) => (
        <span className="text-text-secondary">{partner.email ?? partner.phone ?? '-'}</span>
      ),
    },
    {
      key: 'email',
      header: 'E-Mail',
      render: (partner) => <span className="text-text-secondary">{partner.email ?? '-'}</span>,
    },
    {
      key: 'phone',
      header: 'Telefon',
      width: 'w-column-lg',
      render: (partner) => <span className="text-text-secondary">{partner.phone ?? '-'}</span>,
    },
    {
      key: 'uid',
      header: 'UID',
      width: 'w-column-lg',
      render: (partner) => (
        <span className="font-mono text-small text-text-secondary">{formatUid(partner.uid)}</span>
      ),
    },
    {
      key: 'language',
      header: 'Sprache',
      width: 'w-column-md',
      render: (partner) => (
        <span className="text-text-secondary">{partner.languageLabel ?? partner.language ?? '-'}</span>
      ),
    },
    {
      key: 'state',
      header: '',
      label: 'Status',
      width: 'w-column-lg',
      render: (partner) => (
        <span className="flex flex-wrap justify-end gap-1">
          {holdsRole(partner, wording.other) && <Badge tone="neutral">{wording.alsoBadge}</Badge>}
          {partner.active === false && <Badge tone="muted">Deaktiviert</Badge>}
        </span>
      ),
    },
  ]
  const layout = useListLayout(
    tenantId,
    wording.layoutList,
    columns,
    PARTNER_LIST_DEFAULT_COLUMNS,
    PARTNER_LIST_FIXED_COLUMN,
  )

  const query = listQuery({
    role,
    search: search.term,
    activeOnly,
    page,
    size: PAGE_SIZE,
    sort,
    columns: layout.keys,
  })
  const partners = useQuery({
    queryKey: ['partners', tenantId, query],
    queryFn: () => api.get<Page<Partner>>(`/api/tenants/${tenantId}/partners?${query}`),
    // The rows found last stay on screen while the next answer is on its way, instead of the
    // table being replaced by its loading state on every term.
    placeholderData: keepPreviousData,
    // Asked once, with the columns chosen, rather than first with the default ones.
    enabled: layout.ready,
  })

  // Asked only while a term is typed: without one, every person of every record would come
  // back, and that is not a search but the address book.
  const contactQuery = contactHitsQuery(role, search.term, activeOnly, contactPage)
  const contacts = useQuery({
    queryKey: ['partners', tenantId, 'contacts', contactQuery],
    queryFn: () =>
      api.get<Page<ContactHit>>(`/api/tenants/${tenantId}/partners/contacts?${contactQuery}`),
    enabled: search.term !== '',
    placeholderData: keepPreviousData,
  })
  const contactHits = contacts.data ?? emptyPage<ContactHit>()
  const showsContacts =
    search.term !== '' && (contactHits.totalElements > 0 || contacts.error != null)
  const contactsFound = search.term !== '' && contactHits.totalElements > 0

  // Filtering, sorting and counting all happen in the database now. This screen holds one
  // page and cannot know what is on the others, so it must not sift through the rows itself.
  const result = partners.data ?? emptyPage<Partner>()
  const rows = result.content

  return (
    <>
      <PageHeader
        title={wording.listTitle}
        subtitle={`${formatCount(result.totalElements)} ${wording.countedNoun}`}
      >
        {can('PARTNER_WRITE') && (
          <LinkButton to={`${wording.path}/neu`} state={origin}>
            <Plus size={15} aria-hidden />
            {wording.createAction}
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
                setContactPage(0)
              }}
              placeholder={wording.searchPlaceholder}
              maxLength={70}
            />
            <CheckboxField
              label="Nur aktive"
              checked={activeOnly}
              onChange={(event) => {
                setActiveOnly(event.target.checked)
                setPage(0)
                setContactPage(0)
              }}
              className="h-10 items-center"
            />
            <ColumnChooser layout={layout} className="ml-auto" />
          </div>

          <DataTable
            columns={layout.columns}
            rows={rows}
            keyOf={(partner) => partner.id}
            rowTo={(partner) => `${wording.path}/${partner.id}`}
            rowState={origin}
            page={result}
            onPageChange={setPage}
            sort={sort}
            onSortChange={(next) => {
              setSort(next)
              setPage(0)
            }}
            loading={partners.isPending}
            error={partners.error}
            empty={
              <EmptyState
                title={
                  contactsFound
                    ? 'Nur Kontaktpersonen gefunden'
                    : search.term
                      ? 'Nichts gefunden'
                      : wording.emptyTitle
                }
                description={
                  contactsFound
                    ? `Auf «${search.term}» passt nichts in den sichtbaren Spalten, aber die Kontaktpersonen darunter.`
                    : search.term
                      ? `Für «${search.term}» gibt es in den sichtbaren Spalten keinen Treffer. Ein anderer Begriff oder eine weitere Spalte hilft vielleicht.`
                      : wording.emptyBody
                }
              >
                {!search.term && can('PARTNER_WRITE') && (
                  <LinkButton to={`${wording.path}/neu`} state={origin}>
                    <Plus size={15} aria-hidden />
                    {wording.firstAction}
                  </LinkButton>
                )}
              </EmptyState>
            }
          />
        </Panel>

        {showsContacts && (
          <PartnerContactHits
            hits={contactHits}
            loading={contacts.isPending}
            error={contacts.error}
            term={search.term}
            wording={wording}
            origin={origin}
            onPageChange={setContactPage}
          />
        )}
      </div>
    </>
  )
}
