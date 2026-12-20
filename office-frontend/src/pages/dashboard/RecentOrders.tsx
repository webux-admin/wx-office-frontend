import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Badge } from '../../components/Badge'
import { BADGE_ROW_REM, listRowsThatFit } from '../../dashboard/listRows'
import { formatAmount, formatDate } from '../../lib/format'
import { ORDER_KIND } from '../../lib/salesDocument'
import { useCatalogueLabel } from '../../masterdata/useMasterData'
import { ORIGIN } from './origin'
import { recentOrdersQuery } from './queries'
import { WidgetList, WidgetRow } from './WidgetList'

/**
 * The newest orders, as many as fit, so an unfinished draft is one click away.
 *
 * <p>Orders and nothing else, although there are four kinds of document now: every kind is a
 * list of its own, and one list across all four would be four requests for six rows. The
 * heading says which kind it is, and the tile leads to the rest.
 */
export function RecentOrders({ tenantId, height }: { tenantId: number; height: number }) {
  const statusLabel = useCatalogueLabel(tenantId, 'document-status')
  const rows = listRowsThatFit(height, BADGE_ROW_REM)
  const recent = useQuery({
    ...recentOrdersQuery(tenantId, rows),
    // A list that is made higher keeps its rows while the further ones arrive.
    placeholderData: keepPreviousData,
  })
  const orders = (recent.data?.content ?? []).slice(0, rows)

  return (
    <WidgetList title="Letzte Aufträge" state={recent} empty="Noch kein Auftrag erfasst.">
      {orders.map((order) => (
        <WidgetRow key={order.id} to={`${ORDER_KIND.path}/${order.id}`} state={ORIGIN}>
          <span className="hidden w-26 shrink-0 font-mono text-small text-text-tertiary @xs:block">
            {order.documentNumber ?? 'Entwurf'}
          </span>
          <span className="min-w-0 flex-1 truncate text-body">
            {order.partnerName ?? formatDate(order.documentDate)}
          </span>
          <span className="hidden shrink-0 font-mono text-small tabular-nums @3xs:block">
            {formatAmount(order.totalGross)}
          </span>
          <Badge tone={order.status === 'CANCELLED' ? 'danger' : 'muted'}>
            {statusLabel(order.status)}
          </Badge>
        </WidgetRow>
      ))}
    </WidgetList>
  )
}
