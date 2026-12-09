import { Link } from 'react-router-dom'
import { Badge } from '../../components/Badge'
import { DataTable, type Column } from '../../components/DataTable'
import { EmptyState } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { formatCount } from '../../lib/format'
import type { OriginState } from '../../lib/origin'
import { contactHitName, contactHitPath, contactHitReach } from '../../lib/partnerContacts'
import type { ContactHit, Page } from '../../lib/types'
import type { RoleWording } from './role'

/**
 * The contact persons that match the quick search of a customer or supplier list.
 *
 * <p>One remembers the person, not the firm: «Frau Keller aus der Buchhaltung», a mail address,
 * a number off a call list. The persons stand under the records the search found, and a hit
 * opens its record on the register «Kontaktpersonen» with the person marked (backend
 * ADR-0182). The caller draws this only while a term is typed and something came back.
 */
export function PartnerContactHits({
  hits,
  loading,
  error,
  term,
  wording,
  origin,
  onPageChange,
}: {
  hits: Page<ContactHit>
  loading: boolean
  error: unknown
  /** What was typed, named above the table. */
  term: string
  wording: RoleWording
  /** Where the record returns to, the list that was searched. */
  origin: OriginState
  onPageChange: (page: number) => void
}) {
  const columns: Column<ContactHit>[] = [
    {
      key: 'name',
      header: 'Kontaktperson',
      render: (hit) => (
        <Link
          to={contactHitPath(wording.path, hit)}
          state={origin}
          className="font-medium transition-colors hover:text-accent-text"
        >
          {contactHitName(hit)}
        </Link>
      ),
    },
    {
      key: 'job',
      header: 'Funktion',
      width: 'w-column-lg',
      hideBelow: 'sm',
      render: (hit) => <span className="text-text-secondary">{hit.jobTitle ?? '-'}</span>,
    },
    {
      key: 'record',
      header: wording.noun,
      render: (hit) => (
        <span className="flex flex-col">
          <span>{hit.partnerName}</span>
          <span className="font-mono text-small text-text-tertiary">
            {hit.partnerNumber ?? '-'}
          </span>
        </span>
      ),
    },
    {
      key: 'reach',
      header: 'Kontakt',
      hideBelow: 'sm',
      render: (hit) => <span className="text-text-secondary">{contactHitReach(hit)}</span>,
    },
    {
      key: 'state',
      header: '',
      width: 'w-column-lg',
      render: (hit) => (
        <span className="flex flex-wrap justify-end gap-1">
          {hit.isPrimary && <Badge tone="accent">Hauptkontakt</Badge>}
          {!hit.partnerActive && <Badge tone="muted">Deaktiviert</Badge>}
        </span>
      ),
    },
  ]

  return (
    <Panel
      title="Kontaktpersonen"
      description={`${formatCount(hits.totalElements)} passend zu «${term}»`}
      padded={false}
      className="mt-6"
    >
      <DataTable
        columns={columns}
        rows={hits.content}
        keyOf={(hit) => hit.contactId}
        rowTo={(hit) => contactHitPath(wording.path, hit)}
        rowState={origin}
        page={hits}
        onPageChange={onPageChange}
        loading={loading}
        error={error}
        empty={<EmptyState title="Keine Kontaktperson" />}
      />
    </Panel>
  )
}
