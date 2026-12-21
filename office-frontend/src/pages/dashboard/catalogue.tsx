import {
  BellRing,
  CalendarClock,
  ChartColumn,
  ChartBarDecreasing,
  ClipboardList,
  FileText,
  Handshake,
  ListOrdered,
  Package,
  PackageCheck,
  ReceiptText,
  Tags,
  TicketCheck,
  Timer,
  Truck,
  UserRoundPlus,
  Users,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { Size, SizeLimits } from '../../dashboard/grid'
import { BADGE_ROW_REM, listRowsThatFit } from '../../dashboard/listRows'
import type { StandardWidget } from '../../dashboard/arrangement'
import { formatCount } from '../../lib/format'
import { INVENTORY_RIGHTS } from '../../lib/inventory'
import type { LicensedModuleCode } from '../../lib/modules'
import { myTicketsQuery } from '../../lib/myTickets'
import { OPEN_ITEM_RIGHTS } from '../../lib/openItem'
import { listQuery } from '../../lib/paging'
import {
  DELIVERY_NOTE_KIND,
  INVOICE_KIND,
  OFFER_KIND,
  ORDER_KIND,
  type SalesDocumentKind,
} from '../../lib/salesDocument'
import { TICKET_MODULE, TICKET_RIGHTS } from '../../lib/ticket'
import { TIMETRACKING_MODULE, TIMETRACKING_RIGHTS } from '../../lib/timetracking'
import { CountTile, type CountTileContent } from './CountTile'
import { CustomerRanking } from './CustomerRanking'
import { DueReminders } from './DueReminders'
import { InvoicedRevenue } from './InvoicedRevenue'
import { MyTickets } from './MyTickets'
import { Offers } from './Offers'
import { OpenItems } from './OpenItems'
import {
  countQuery,
  draftsQuery,
  dueRemindersQuery,
  priceGroupsQuery,
  recentOrdersQuery,
  recentPartnersQuery,
  type RecordsQuery,
} from './queries'
import { RecentOrders } from './RecentOrders'
import { RecentPartners } from './RecentPartners'
import { WorkedHours } from './WorkedHours'

/** Where and how big a widget is drawn. */
export type WidgetPlace = { tenantId: number; size: Size }

/**
 * One widget of the overview, with everything the overview has to know about it.
 *
 * <p>A widget draws itself in the size it gets, and only what is drawn asks the server: a widget
 * without its right or its module is never mounted, so it sends no request.
 */
export type Widget = {
  /**
   * The name it is stored under. **Never changed once it is out:** the server keeps it without
   * knowing what it means (backend ADR-0201), and a renamed widget is gone from every overview.
   */
  key: string
  /** What it is called on screen. */
  name: string
  /** What it shows, for the dialog that adds it. Empty where the name says it all. */
  description: string
  icon: LucideIcon
  /**
   * Tiles come first in the standard, lists below them. A statistic and a shortcut — a tile that
   * only leads to a screen — are not part of the standard: whoever wants one adds it.
   */
  kind: StandardWidget['kind'] | 'statistic' | 'shortcut'
  /** For a tile: the screen it leads to. */
  href?: string
  /** The size it starts in. */
  size: Size
  limits: SizeLimits
  /** For a list: what it shows at its starting size. The standard leaves a list without rows out. */
  records?: (tenantId: number) => RecordsQuery
  draw: (place: WidgetPlace) => ReactNode
}

/** A widget of the catalogue, which says itself who may see it. */
export type CatalogueWidget = Widget & {
  permission: string
  /** Set where it belongs to a module the tenant may have switched off. */
  module?: LicensedModuleCode
}

/** Three columns by two rows: four tiles stand side by side, as they always have. */
export const TILE: Pick<Widget, 'size' | 'limits'> = {
  size: { width: 3, height: 2 },
  limits: { min: { width: 2, height: 1 }, max: { width: 6, height: 4 } },
}

/** Half the width and six rows of records. */
const LIST: Pick<Widget, 'kind' | 'size' | 'limits'> = {
  kind: 'list',
  size: { width: 6, height: 4 },
  limits: { min: { width: 4, height: 2 }, max: { width: 12, height: 12 } },
}

/** Half the width, like a list, with the figure and its chart. */
const STATISTIC: Pick<Widget, 'kind' | 'size'> = {
  kind: 'statistic',
  size: { width: 6, height: 4 },
}

/** From the figure alone to a chart over the whole width. */
const WITH_CHART: SizeLimits = { min: { width: 4, height: 2 }, max: { width: 12, height: 8 } }

/** A tile with one number on it. */
function tile(
  content: CountTileContent,
  rest: Pick<CatalogueWidget, 'key' | 'description' | 'permission' | 'module'>,
): CatalogueWidget {
  return {
    ...TILE,
    ...rest,
    kind: 'tile',
    name: content.label,
    icon: content.icon,
    href: content.href,
    draw: (place) => <CountTile content={content} {...place} />,
  }
}

/** The tile of one kind of document: how many drafts are waiting. */
function draftsTile(
  key: string,
  kind: SalesDocumentKind,
  look: { icon: LucideIcon; tone: string },
): CatalogueWidget {
  return tile(
    {
      ...look,
      label: kind.plural,
      href: kind.path,
      query: draftsQuery(kind),
      detail: (count) => `${formatCount(count)} Entwürfe`,
    },
    { key, description: 'Anzahl Entwürfe', permission: kind.rights.read },
  )
}

/**
 * Every widget that shows something, in the order of the standard: the sale, the master data, then
 * the lists. The statistics come last and are not part of it.
 *
 * <p>The one place such a widget is named. A module without a controller has none: a number nobody
 * computed is worse than no tile at all. Every other screen of the menu is offered as a shortcut,
 * which `shortcuts.tsx` works out of the menu.
 */
export const WIDGETS: readonly CatalogueWidget[] = [
  draftsTile('offers', OFFER_KIND, { icon: FileText, tone: 'bg-module-offerten' }),
  // The Auftrag has no colour named after it and takes the one nothing else claims, rather than
  // a second copy of a neighbour's.
  draftsTile('orders', ORDER_KIND, { icon: ClipboardList, tone: 'bg-module-system' }),
  draftsTile('deliveryNotes', DELIVERY_NOTE_KIND, {
    icon: PackageCheck,
    tone: 'bg-module-lieferscheine',
  }),
  draftsTile('invoices', INVOICE_KIND, { icon: ReceiptText, tone: 'bg-module-rechnungen' }),
  tile(
    {
      label: 'Kunden',
      icon: Users,
      tone: 'bg-module-kunden',
      href: '/kunden',
      query: countQuery(
        'partners',
        listQuery({ role: 'customer', activeOnly: true, size: 1 }),
      ),
      detail: (count) => `${formatCount(count)} aktiv`,
    },
    { key: 'customers', description: 'Anzahl aktive Kunden', permission: 'PARTNER_READ' },
  ),
  tile(
    {
      // Not the Lieferschein colour: two squares in one view wearing it would read as one thing
      // split in two.
      label: 'Lieferanten',
      icon: Truck,
      tone: 'bg-module-zahlungen',
      href: '/lieferanten',
      query: countQuery(
        'partners',
        listQuery({ role: 'supplier', activeOnly: true, size: 1 }),
      ),
      detail: (count) => `${formatCount(count)} aktiv`,
    },
    { key: 'suppliers', description: 'Anzahl aktive Lieferanten', permission: 'PARTNER_READ' },
  ),
  tile(
    {
      label: 'Produkte',
      icon: Package,
      tone: 'bg-module-produkte',
      href: '/produkte',
      query: countQuery('products', listQuery({ activeOnly: true, size: 1 })),
      detail: (count) => `${formatCount(count)} aktiv`,
    },
    { key: 'products', description: 'Anzahl aktive Produkte', permission: 'PRODUCT_READ' },
  ),
  tile(
    {
      label: 'Preisgruppen',
      icon: Tags,
      tone: 'bg-module-buchhaltung',
      href: '/preisgruppen',
      query: priceGroupsQuery,
      detail: (count) => `${formatCount(count)} Gruppen`,
    },
    { key: 'priceGroups', description: 'Anzahl Preisgruppen', permission: 'PRODUCT_READ' },
  ),
  tile(
    {
      // The tile names the module and leads to its entrance; the number is a signal, not the
      // destination. Warning instead of blocking only works while somebody looks at it, and
      // this is where they look.
      label: 'Lager',
      icon: Warehouse,
      tone: 'bg-module-lager',
      href: '/bestand',
      // No figure endpoint of its own: the number is the total of the shortfall list, and a
      // second way of counting would be a second answer (backend ADR-0063).
      query: countQuery('inventory/stock/shortages', listQuery({ size: 1 })),
      detail: (count) =>
        count === 0 ? 'Bestand gedeckt' : `${formatCount(count)} in Unterdeckung`,
    },
    {
      key: 'inventory',
      // The tile is called after the module and the screen «Bestand»: found by either name.
      description: 'Bestand, mit der Anzahl Produkte in Unterdeckung',
      permission: INVENTORY_RIGHTS.read,
      module: 'INVENTORY',
    },
  ),
  {
    // Before the other lists: what is on one's own hands is what a day starts with.
    ...LIST,
    key: 'myTickets',
    name: 'Meine Tickets',
    description: 'Was Ihnen zugewiesen ist, Überfälliges zuerst',
    icon: TicketCheck,
    permission: TICKET_RIGHTS.read,
    module: TICKET_MODULE,
    records: (tenantId) => myTicketsQuery(tenantId, listRowsThatFit(LIST.size.height)),
    draw: ({ tenantId, size }) => <MyTickets tenantId={tenantId} height={size.height} />,
  },
  {
    ...LIST,
    key: 'dueReminders',
    name: 'Nachfassen',
    description: 'Ihre fälligen Erinnerungen zu Offerten',
    icon: BellRing,
    permission: OFFER_KIND.rights.read,
    records: dueRemindersQuery,
    draw: ({ tenantId, size }) => <DueReminders tenantId={tenantId} height={size.height} />,
  },
  {
    ...LIST,
    key: 'recentPartners',
    name: 'Zuletzt erfasst',
    description: 'Die neusten Kunden und Lieferanten',
    icon: UserRoundPlus,
    permission: 'PARTNER_READ',
    records: (tenantId) => recentPartnersQuery(tenantId, listRowsThatFit(LIST.size.height)),
    draw: ({ tenantId, size }) => <RecentPartners tenantId={tenantId} height={size.height} />,
  },
  {
    ...LIST,
    key: 'recentOrders',
    name: 'Letzte Aufträge',
    description: 'Die neusten Aufträge mit Betrag und Status',
    icon: ListOrdered,
    permission: ORDER_KIND.rights.read,
    records: (tenantId) =>
      recentOrdersQuery(tenantId, listRowsThatFit(LIST.size.height, BADGE_ROW_REM)),
    draw: ({ tenantId, size }) => <RecentOrders tenantId={tenantId} height={size.height} />,
  },
  {
    ...STATISTIC,
    key: 'invoicedRevenue',
    name: 'Fakturierter Umsatz',
    description: 'Laufendes Jahr und zwölf Monate, neben dem Vorjahr',
    icon: ChartColumn,
    permission: INVOICE_KIND.rights.read,
    limits: WITH_CHART,
    draw: (place) => <InvoicedRevenue {...place} />,
  },
  {
    ...STATISTIC,
    key: 'revenueByCustomer',
    name: 'Umsatz nach Kunde',
    description: 'Die grössten Kunden der letzten zwölf Monate',
    icon: ChartBarDecreasing,
    permission: INVOICE_KIND.rights.read,
    limits: { min: { width: 4, height: 3 }, max: { width: 12, height: 6 } },
    draw: ({ tenantId, size }) => <CustomerRanking tenantId={tenantId} height={size.height} />,
  },
  {
    ...STATISTIC,
    key: 'openItems',
    name: 'Offene Posten',
    description: 'Was Kunden schulden, davon überfällig, und nach Alter',
    icon: CalendarClock,
    permission: OPEN_ITEM_RIGHTS.read,
    // Five bars fill no more height than this.
    limits: { ...WITH_CHART, max: { width: 12, height: 6 } },
    draw: (place) => <OpenItems {...place} />,
  },
  {
    ...STATISTIC,
    // «offers» is the tile with the drafts.
    key: 'offerStatistics',
    name: 'Offene Offerten',
    description: 'Offene Summe, angenommen und abgelehnt, Erfolgsquote',
    icon: Handshake,
    permission: OFFER_KIND.rights.read,
    limits: WITH_CHART,
    draw: (place) => <Offers {...place} />,
  },
  {
    ...STATISTIC,
    key: 'workedHours',
    name: 'Geleistete Stunden',
    description: 'Laufende Woche und zwölf Wochen, alle zusammen',
    icon: Timer,
    permission: TIMETRACKING_RIGHTS.read,
    module: TIMETRACKING_MODULE,
    limits: WITH_CHART,
    draw: (place) => <WorkedHours {...place} />,
  },
]
