import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listRowsThatFit } from '../../dashboard/listRows'
import { ORIGIN } from './origin'
import { recentPartnersQuery } from './queries'
import { WidgetList, WidgetRow } from './WidgetList'

/** The partners entered last, as many as fit. */
export function RecentPartners({ tenantId, height }: { tenantId: number; height: number }) {
  const rows = listRowsThatFit(height)
  const recent = useQuery({
    ...recentPartnersQuery(tenantId, rows),
    // A list that is made higher keeps its rows while the further ones arrive.
    placeholderData: keepPreviousData,
  })
  const partners = (recent.data?.content ?? []).slice(0, rows)

  return (
    <WidgetList title="Zuletzt erfasst" state={recent} empty="Noch kein Partner erfasst.">
      {partners.map((partner) => (
        <WidgetRow
          key={partner.id}
          to={`${partner.isCustomer ? '/kunden' : '/lieferanten'}/${partner.id}`}
          state={ORIGIN}
        >
          <span className="hidden w-18 shrink-0 font-mono text-small text-text-tertiary @3xs:block">
            {partner.partnerNumber ?? '-'}
          </span>
          <span className="min-w-0 flex-1 truncate text-body">{partner.name}</span>
          <span className="shrink-0 text-small text-text-secondary">
            {[partner.isCustomer && 'Kunde', partner.isSupplier && 'Lieferant']
              .filter(Boolean)
              .join(' · ')}
          </span>
        </WidgetRow>
      ))}
    </WidgetList>
  )
}
