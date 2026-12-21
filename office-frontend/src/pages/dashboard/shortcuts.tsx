import type { NavEntry, NavGroup } from '../../layout/navigation'
import { isFolder, NAV_GROUPS } from '../../layout/navigation'
import { TILE, WIDGETS, type Widget } from './catalogue'
import { ShortcutTile } from './ShortcutTile'

/**
 * The name each screen of the menu is stored under, for the tile that leads to it.
 *
 * <p>**Never changed once it is out**, like every key of a widget: a renamed one is gone from every
 * overview it lies on. It stays when the address of the screen changes, and also when the screen
 * gets a tile with a number later on — that tile then takes over the key.
 *
 * <p>A new menu entry needs a line here; `shortcuts.test.ts` asks for it.
 */
export const SHORTCUT_KEYS: Readonly<Record<string, string>> = {
  '/statistik': 'statistics',

  '/zahlungen': 'paymentReceipts',
  '/guthaben': 'customerCredits',
  // «openItems» is the statistic.
  '/offene-posten': 'openItemList',
  '/kleindifferenzen': 'writeOffRun',
  '/bankauszuege': 'bankStatements',
  '/bankposten': 'bankTransactions',
  '/zahlungen/klaerung': 'clearing',
  '/bankkonten': 'bankAccounts',
  '/zuordnungsregeln': 'matchRules',
  '/mahnungen': 'dunningNotices',
  '/mahnvorschlag': 'dunningWorklist',
  '/mahnstopps': 'dunningBlocks',
  '/projekte': 'projects',
  // «myTickets» is the list.
  '/meine-tickets': 'myTicketList',
  '/tickets': 'allTickets',
  '/zeiten': 'ownTimes',
  '/zeiten-auswertung': 'timeEvaluation',
  '/zeiten-abrechnen': 'timeBilling',
  '/vertraege': 'contracts',
  '/abo-lauf': 'subscriptionRun',
  '/monatsrechnungen': 'monthlyInvoices',

  '/buchhaltung/buchen': 'accountingEntry',
  '/buchhaltung/entwuerfe': 'accountingDrafts',
  '/buchhaltung/journal': 'journal',
  '/buchhaltung/konten': 'accountBalances',
  '/buchhaltung/bilanz': 'balanceSheet',
  '/buchhaltung/erfolgsrechnung': 'incomeStatement',
  '/buchhaltung/abstimmung': 'reconciliation',
  '/buchhaltung/abschluss': 'closing',
  '/buchhaltung/archiv': 'accountingArchive',

  '/unterdeckung': 'stockShortages',
  '/reservierungen': 'stockReservations',
  '/lagerbewegungen': 'stockMovements',
  '/inventuren': 'stocktakes',
  '/inventar': 'stockAsOf',

  '/preise-erfassen': 'priceEntry',
  '/zahlungskonditionen': 'paymentTerms',

  '/basisdaten/zahlungsarten': 'paymentMethods',
  '/basisdaten/einheiten': 'units',
  '/basisdaten/waehrungen': 'currencies',
  '/basisdaten/sprachen': 'languages',
  '/basisdaten/laender': 'countries',
  '/basisdaten/rechtsformen': 'legalForms',
  '/basisdaten/anreden': 'salutations',
  '/feste-werte': 'fixedValues',
  '/mehrwertsteuer': 'vatRates',
  '/mandanten': 'tenants',
  '/postausgang-konto': 'mailAccount',
  '/module': 'modules',
  '/benutzer': 'users',
  '/rollen': 'roles',
  '/sicherheit': 'security',

  '/belegarten': 'documentTypes',
  '/druckvorlagen': 'printLayouts',
  '/nummernkreise': 'numberRanges',
  '/postausgang': 'outbox',
  '/mailvorlagen': 'mailTemplates',
  '/basisdaten/verrechnungsarten': 'billingTypes',
  '/buchhaltung/kontenplan': 'chartOfAccounts',
  '/buchhaltung/steuercodes': 'taxCodes',
  '/buchhaltung/ausbuchungskonten': 'writeOffAccounts',
  '/buchhaltung/geschaeftsjahre': 'fiscalYears',
  '/buchhaltung/einstellungen': 'accountingSettings',
  '/mahnwesen-einstellungen': 'dunningSettings',
  '/mahnstufen': 'dunningLevels',
  '/mahntexte': 'dunningTexts',
  '/basisdaten/mahnarten': 'dunningTypes',
  '/basisdaten/mahnstopp-gruende': 'dunningBlockReasons',
  '/lagerorte': 'stockLocations',
  '/produkt-freifelder': 'productFields',
  '/zeiterfassung-einstellungen': 'timeSettings',
}

/** The colour of the squares, one for each group of the menu. */
const TONES: Readonly<Record<string, string>> = {
  // The statistics stand there, and they are the figures of the sale.
  Übersicht: 'bg-module-zahlungen',
  Verkauf: 'bg-module-zahlungen',
  Buchhaltung: 'bg-module-buchhaltung',
  Lager: 'bg-module-lager',
  Stammdaten: 'bg-module-produkte',
  Moduleinstellungen: 'bg-module-rechnungen',
}

/** A screen of the menu and where it stands there. */
type Screen = { entry: NavEntry; place: string; group: string }

/** The screens of a menu, each with the folder it stands in, or else its group. */
function screensOf(groups: readonly NavGroup[]): Screen[] {
  return groups.flatMap(({ title: group, entries }) =>
    entries.flatMap((node) =>
      isFolder(node)
        ? node.children.map((entry) => ({
            entry,
            // «Bankauszüge, Bank» says something, «Mahnungen, Mahnungen» does not.
            place: entry.label === node.label ? group : node.label,
            group,
          }))
        : [{ entry: node, place: group, group }],
    ),
  )
}

/** What has a widget of its own already, which is more than a tile that only leads there. */
const WITH_A_TILE = new Set(WIDGETS.flatMap(({ href }) => (href === undefined ? [] : [href])))

/** How often a name occurs, over the whole menu and not only over what one user sees of it. */
const NAMES = [
  ...screensOf(NAV_GROUPS).map(({ entry }) => entry.label),
  ...WIDGETS.filter(({ kind }) => kind !== 'tile').map(({ name }) => name),
]
const isAmbiguous = (name: string) => NAMES.filter((other) => other === name).length > 1

/**
 * One tile for every screen of a menu that has none yet.
 *
 * <p>Takes the menu as the sidebar shows it, so there is one rule for who sees a screen and not a
 * second one for the overview: the right, the module switch of the tenant, and whatever else the
 * menu asks (frontend ADR-0119).
 *
 * @param groups the menu of this session, from `visibleNavGroups`
 * @returns the tiles, in the order of the menu
 */
export function shortcutWidgets(groups: readonly NavGroup[]): Widget[] {
  return screensOf(groups).flatMap(({ entry, place, group }) => {
    const { href, label, icon, counter } = entry
    const key = SHORTCUT_KEYS[href]
    // Only the overview itself has no key: it does not lead to itself.
    if (key === undefined || WITH_A_TILE.has(href)) return []
    // Three screens are called «Einstellungen», and in a list, on a single line or read out it
    // must be clear which one is meant.
    const name = isAmbiguous(label) ? `${label} (${place})` : label
    const look = { label, fullName: name, icon, href, tone: TONES[group] ?? 'bg-module-system' }
    return [
      {
        ...TILE,
        kind: 'shortcut' as const,
        key,
        name,
        description: place === group ? '' : place,
        icon,
        href,
        draw: (widget) => <ShortcutTile look={look} place={place} counter={counter} {...widget} />,
      },
    ]
  })
}
