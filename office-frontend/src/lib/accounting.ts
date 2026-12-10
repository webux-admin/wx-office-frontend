/**
 * The accounting module: where its screens live, what rights they run on, and the calls behind
 * them.
 *
 * <p>Its own building block rather than addresses typed into the screens, the same way
 * `dunning.ts` and `banking.ts` do it: the settings are read by the state screen today and by
 * the archive later, the chart of accounts by one screen and three dialogs, and a query key
 * written twice is a cache that goes stale in one of them.
 */
import { ApiError, api } from './api'
import { formatDate, parseDecimal } from './format'
import { listQuery } from './paging'
import {
  clearSessionFamily,
  clearSessionText,
  readSessionText,
  writeSessionText,
} from './preferences'
import type {
  AccessAction,
  AccessLogRow,
  Account,
  AccountingReport,
  AccountingSettings,
  BankLedgerAccount,
  WriteOffAccount,
  AccountSheet,
  AccountRequest,
  AccountType,
  BoundarySource,
  ChainIntegrity,
  ChartCopyRequest,
  ChartCopyResult,
  ChartTemplate,
  ClosingCheck,
  ClosingPreview,
  ClosingRequest,
  ClosingResult,
  ClosingSummary,
  Entry,
  EntryAttention,
  EntryRequest,
  EntrySuggestion,
  EntryTemplate,
  EntryTemplateRequest,
  EquityLayout,
  FiscalYear,
  FiscalYearList,
  FiscalYearPreview,
  FiscalYearRequest,
  FiscalYearStatus,
  HandBookedAccount,
  JournalRow,
  OpeningEntryOutcome,
  OpeningEntryRequest,
  Page,
  PositionHint,
  PostOutcome,
  PostingStartProposal,
  PostRunPreview,
  PostRunResult,
  PriorYearBalances,
  PriorYearRequest,
  ReopenResult,
  ReversalRequest,
  SetupState,
  Statement,
  SystemKey,
  TrialBalance,
  TaxCode,
  TaxCodeCatalogue,
  YearLogLine,
} from './types'

/** Name of the backend `LicensedModule` value. */
export const ACCOUNTING_MODULE = 'ACCOUNTING'

/**
 * Path of the settings screen within the application.
 *
 * <p>Its menu entry was called «Zustand» until the fiscal year gave it something to set; the
 * address never moved. A label is cheap to change, an address people have learnt is not.
 */
export const ACCOUNTING_SETTINGS_PATH = '/buchhaltung/einstellungen'

/**
 * The five rights of the module.
 *
 * <p>`post` and `close` are deliberately not `write`: posting is the step after which nothing
 * is correctable any more, and closing a year is an act at the fiscal year (backend ADR-0110).
 *
 * <p>The lock date runs on `configure` and not on `close`: it is a row in the settings, not an
 * act at a fiscal year (backend ADR-0119).
 */
export const ACCOUNTING_RIGHTS = {
  read: 'ACCOUNTING_READ',
  write: 'ACCOUNTING_WRITE',
  post: 'ACCOUNTING_POST',
  configure: 'ACCOUNTING_CONFIGURE',
  close: 'ACCOUNTING_CLOSE',
} as const

/**
 * @param tenantId the tenant
 * @returns address of the accounting settings of that tenant
 */
export function accountingSettingsUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/accounting/settings`
}

/**
 * @param tenantId the tenant
 * @returns cache key of the accounting settings of that tenant
 */
export function accountingSettingsKey(tenantId: number): readonly unknown[] {
  return ['accounting-settings', tenantId]
}

/**
 * Whether any role of this tenant carries one of the five accounting rights.
 *
 * <p>A pure function over the role list, so the screen does not have to know the codes. The
 * roles are read from `user`, because that is the module the answer belongs to — the
 * accounting endpoints carry no such field on purpose (backend ADR-0110).
 *
 * @param roles the roles of the tenant, absent while they are still being read
 * @returns true as soon as one role holds one of the five rights
 */
export function someRoleHoldsAccounting(
  roles: readonly { permissions: readonly string[] }[] | undefined,
): boolean {
  const rights = new Set<string>(Object.values(ACCOUNTING_RIGHTS))
  return (roles ?? []).some((role) => role.permissions.some((code) => rights.has(code)))
}

// --- der Kontenplan ------------------------------------------------------------------------

/**
 * Path of the chart of accounts within the application.
 *
 * <p>Under `/buchhaltung/` although its menu entry sits in the module settings: the chart is
 * read by everything that posts, and its address should not move when the group «Buchhaltung»
 * appears (ADR-0044).
 */
export const CHART_OF_ACCOUNTS_PATH = '/buchhaltung/kontenplan'

/**
 * The shape of an account number, as every writing border of the backend checks it.
 *
 * <p>Digits and dots, beginning with a digit, at most twenty characters — the same
 * `^[0-9][0-9.]{0,19}$` that stands on the product, on the dunning settings and on these
 * settings (backend ADR-0127). Held here so a mask that offers a typed field rather than the
 * picker refuses the same values the backend would, instead of answering 400.
 */
const ACCOUNT_NUMBER = /^[0-9][0-9.]{0,19}$/

/**
 * Whether a typed account number could be stored at all.
 *
 * <p>Says nothing about whether the chart of accounts holds it: a number the tenant has since
 * renumbered stays valid, and only the backend knows the chart.
 *
 * @param value what somebody typed, untrimmed
 * @returns true where the format would pass the backend
 */
export function isAccountNumber(value: string): boolean {
  return ACCOUNT_NUMBER.test(value)
}

/**
 * Address everything the accounting of one tenant is served under.
 *
 * <p>Exported for `accountingReports.ts`, which builds the addresses of the PDF and the archive
 * on it: one spelling of the base, written once.
 *
 * @param tenantId the tenant
 * @returns the base address, without a trailing slash
 */
export function accountingUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/accounting`
}

/**
 * @param tenantId the tenant, for the right check and the tenant scope
 * @returns address of the shipped chart templates
 */
export function chartTemplatesUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/chart-templates`
}

/**
 * @param tenantId the tenant
 * @returns cache key of the shipped chart templates
 */
export function chartTemplatesKey(tenantId: number): readonly unknown[] {
  return ['chart-templates', tenantId]
}

/**
 * The templates a chart of accounts can be copied from.
 *
 * <p>May answer one template or none, and both are states the screen renders. **Whoever reads
 * this names no template of their own**: which ones are shipped is decided by the migration
 * (backend ADR-0112).
 *
 * @param tenantId the tenant
 * @returns the templates, the one the dialog preselects first
 */
export function fetchChartTemplates(tenantId: number): Promise<ChartTemplate[]> {
  return api.get<ChartTemplate[]>(chartTemplatesUrl(tenantId))
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns address of the chart of accounts
 */
export function accountsUrl(tenantId: number, query = ''): string {
  return `${accountingUrl(tenantId)}/accounts${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values the page was asked for
 * @returns cache key of one page of the chart of accounts
 */
export function accountsKey(tenantId: number, query = ''): readonly unknown[] {
  return ['accounts', tenantId, query]
}

/** Hits an account search shows at a time: the list is read, not scrolled; another digit narrows it. */
export const ACCOUNT_HITS = 20

/**
 * What the field asks the chart for one term: active accounts a hand posting may touch, by
 * number.
 *
 * <p>`postable` on top of `activeOnly` on purpose. The two ask different questions: an account
 * can be active and still barred from being posted to by hand, and offering such an account
 * here would be a trap — whoever picks it gets a refusal at the far end (backend ADR-0112).
 *
 * @param term part of a number or of a name; empty for the first accounts of the chart
 * @param accountType the kind of account to offer, `ALL` for every kind
 * @returns the query string, without the leading `?`
 */
export function accountSearchQuery(term: string, accountType: AccountType | 'ALL'): string {
  return listQuery({
    q: term,
    accountType: accountType === 'ALL' ? undefined : accountType,
    activeOnly: true,
    postable: true,
    size: ACCOUNT_HITS,
    sort: 'accountNumber,asc',
  })
}

/**
 * How a chosen account reads in the field: number and name, the number being what a bookkeeper
 * reads and the name what everybody else does.
 *
 * @param account the account
 * @returns for example «3200 · Warenertrag»
 */
export function accountLabel(account: Pick<Account, 'accountNumber' | 'name'>): string {
  return `${account.accountNumber} · ${account.name}`
}

/**
 * One page of the chart of accounts. Answers while the module is off.
 *
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns the matching page, by account number unless another order was asked for
 */
export function fetchAccounts(tenantId: number, query = ''): Promise<Page<Account>> {
  return api.get<Page<Account>>(accountsUrl(tenantId, query))
}

/**
 * @param tenantId the tenant
 * @param accountId the account
 * @returns address of one account
 */
export function accountUrl(tenantId: number, accountId: number): string {
  return `${accountingUrl(tenantId)}/accounts/${accountId}`
}

/**
 * Where the write-off accounts are maintained.
 *
 * <p>Under `/buchhaltung/` like every other screen of this folder. The issue proposes
 * `/einstellungen/buchhaltung/...`, which no path of this application uses — the folder in the
 * menu is one thing, the address another (backend ADR-0128).
 */
export const WRITE_OFF_ACCOUNTS_PATH = '/buchhaltung/ausbuchungskonten'

/**
 * @param tenantId the tenant
 * @returns cache key of the accounts a write-off reason is booked on
 */
export function writeOffAccountsKey(tenantId: number): readonly unknown[] {
  return ['accounting', 'write-off-accounts', tenantId]
}

/**
 * On which accounts this tenant books each of its write-off reasons.
 *
 * <p>Answers empty for a tenant that has assigned nothing, which is every tenant on the day it
 * lays its chart out: none of these accounts is shipped.
 *
 * @param tenantId the tenant
 * @returns the mappings, reason by reason
 */
export function fetchWriteOffAccounts(tenantId: number): Promise<WriteOffAccount[]> {
  return api.get<WriteOffAccount[]>(`${accountingUrl(tenantId)}/write-off-accounts`)
}

/**
 * Says on which accounts one reason is booked.
 *
 * <p>The row is replaced as a whole, so both accounts travel every time — sending one of the
 * two would clear the other.
 *
 * @param tenantId the tenant
 * @param body the reason and its two accounts
 * @returns the mapping as it now stands
 */
export function saveWriteOffAccount(
  tenantId: number,
  body: { reason: string; debitAccount: string; creditAccount: string; taxCode?: string },
): Promise<WriteOffAccount> {
  return api.put<WriteOffAccount>(`${accountingUrl(tenantId)}/write-off-accounts`, body)
}

/**
 * @param tenantId the tenant
 * @returns cache key of the bank accounts mapped onto the chart
 */
export function bankLedgerAccountsKey(tenantId: number): readonly unknown[] {
  return ['accounting', 'bank-accounts', tenantId]
}

/**
 * Which account of the chart carries which bank account. Answers while the module is off:
 * what a tenant mapped explains the entries it already has.
 *
 * @param tenantId the tenant
 * @returns the mappings, IBAN by IBAN
 */
export function fetchBankLedgerAccounts(tenantId: number): Promise<BankLedgerAccount[]> {
  return api.get<BankLedgerAccount[]>(`${accountingUrl(tenantId)}/bank-accounts`)
}

/**
 * Maps a bank account onto the chart, or changes the mapping it has.
 *
 * <p>Keyed by the IBAN: sending the same one twice changes the one mapping instead of adding
 * a second. The IBAN may carry spaces here — the backend normalises it away.
 *
 * @param tenantId the tenant
 * @param body the IBAN and the number of the account that carries it
 * @returns the mapping as it now stands
 */
export function saveBankLedgerAccount(
  tenantId: number,
  body: { accountIban: string; accountNumber: string; active?: boolean },
): Promise<BankLedgerAccount> {
  return api.put<BankLedgerAccount>(`${accountingUrl(tenantId)}/bank-accounts`, body)
}

/**
 * Takes a mapping away. What it booked stays in the journal.
 *
 * @param tenantId the tenant
 * @param id the mapping
 */
export function deleteBankLedgerAccount(tenantId: number, id: number): Promise<void> {
  return api.delete<void>(`${accountingUrl(tenantId)}/bank-accounts/${id}`)
}

/**
 * Lays the chart out as a copy of a shipped template. Runs once.
 *
 * @param tenantId the tenant
 * @param request which template, and how the equity is broken down
 * @returns how many accounts were created, and the source note now stored on the settings
 */
export function copyChartFromTemplate(
  tenantId: number,
  request: ChartCopyRequest,
): Promise<ChartCopyResult> {
  return api.post<ChartCopyResult>(`${accountingUrl(tenantId)}/accounts/from-template`, request)
}

/**
 * Adds an account to the chart.
 *
 * @param tenantId the tenant
 * @param request what somebody typed
 * @returns the stored account
 */
export function createAccount(tenantId: number, request: AccountRequest): Promise<Account> {
  return api.post<Account>(accountsUrl(tenantId), request)
}

/**
 * Changes number, name, account type, position, note and `active` of one account.
 *
 * <p>**Never the system key.** It is not in the payload, so a save leaves the stored key
 * exactly where it is.
 *
 * @param tenantId the tenant
 * @param accountId the account
 * @param request what somebody typed
 * @returns the stored account
 */
export function updateAccount(
  tenantId: number,
  accountId: number,
  request: AccountRequest,
): Promise<Account> {
  return api.put<Account>(accountUrl(tenantId, accountId), request)
}

/**
 * Removes an account that was never used.
 *
 * <p>Answers 409 for an account that carries a system key and, from the first posting on, for
 * one an entry line points at. The sentence for both comes from the backend.
 *
 * @param tenantId the tenant
 * @param accountId the account
 */
export function deleteAccount(tenantId: number, accountId: number): Promise<void> {
  return api.delete<void>(accountUrl(tenantId, accountId))
}

/**
 * @param tenantId the tenant
 * @returns address of the system keys with their questions
 */
export function systemKeysUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/accounts/system-keys`
}

/**
 * @param tenantId the tenant
 * @returns cache key of the system keys
 */
export function systemKeysKey(tenantId: number): readonly unknown[] {
  return ['accounting-system-keys', tenantId]
}

/**
 * All system keys with their question and the account that answers each.
 *
 * <p>Answers while the module is off. **The questions come from here**, so no second copy of
 * them lives in this frontend.
 *
 * @param tenantId the tenant
 * @returns the keys in the order the backend declares them
 */
export function fetchSystemKeys(tenantId: number): Promise<SystemKey[]> {
  return api.get<SystemKey[]>(systemKeysUrl(tenantId))
}

/**
 * Points a system key at an account. The only way a key ever moves.
 *
 * @param tenantId the tenant
 * @param key the constant name of the key, as `GET /accounts/system-keys` gave it
 * @param accountId the account that takes it over
 * @returns the new carrier
 */
export function assignSystemKey(
  tenantId: number,
  key: string,
  accountId: number,
): Promise<Account> {
  return api.put<Account>(`${accountingUrl(tenantId)}/accounts/system-key/${key}`, { accountId })
}

/**
 * @param tenantId the tenant
 * @param accountNumber the number as it stands in the field
 * @returns cache key of the position proposal for that number
 */
export function positionSuggestionKey(
  tenantId: number,
  accountNumber: string,
): readonly unknown[] {
  return ['accounting-position-suggestion', tenantId, accountNumber]
}

/**
 * What the backend proposes as the position for a number being typed.
 *
 * <p>Answers `null` where there is no proposal — the endpoint replies 204 then, and the field
 * stays empty and compulsory, which is better than a proposal that is wrong. Never `undefined`:
 * a query function that answers nothing at all is an error in TanStack Query.
 *
 * @param tenantId the tenant
 * @param accountNumber the number as it stands in the field
 * @returns the proposal, or null where the template holds no neighbour
 */
export async function fetchPositionSuggestion(
  tenantId: number,
  accountNumber: string,
): Promise<PositionHint | null> {
  const hint = await api.get<PositionHint | null>(
    `${accountingUrl(tenantId)}/accounts/position-suggestion`
      + `?accountNumber=${encodeURIComponent(accountNumber)}`,
  )
  return hint ?? null
}

/**
 * What each account type is called while the catalogue `account-type` has not answered.
 *
 * <p>The catalogue is the source of the wording — a tenant may rename the values, and they are
 * shipped in four languages. This map is the fallback and, more importantly, the **closed** set:
 * a type missing here would not compile, and the filter would silently offer five of six.
 */
export const ACCOUNT_TYPES: Record<AccountType, string> = {
  ASSET: 'Aktivum',
  LIABILITY: 'Passivum',
  EQUITY: 'Eigenkapital',
  REVENUE: 'Ertrag',
  EXPENSE: 'Aufwand',
  CLOSING: 'Abschluss',
}

/**
 * The order the filter and the account dialog offer the types in.
 *
 * <p>Balance sheet, then profit and loss statement, then the closing — the order of the report,
 * not the order of the catalogue. A tenant may reorder the catalogue, and that would put
 * «Abschluss» between «Aktivum» and «Passivum» for no gain.
 */
export const ACCOUNT_TYPE_ORDER: readonly AccountType[] = [
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'REVENUE',
  'EXPENSE',
  'CLOSING',
]

/**
 * What one account type is called, with the tenant's own wording winning.
 *
 * <p>Not `labelForCode`: that one answers the raw code while the catalogue is on its way, and
 * «ASSET» in the account column reads as a fault of the software rather than as a moment of
 * waiting.
 *
 * @param entries the catalogue `account-type` as the API returned it, empty while loading
 * @param type the type an account carries
 * @returns the label of the tenant, the shipped German word while the catalogue is on its way
 */
export function accountTypeLabel(
  entries: readonly { code: string; name: string }[],
  type: AccountType,
): string {
  return entries.find((entry) => entry.code === type)?.name ?? ACCOUNT_TYPES[type]
}

/**
 * Which position codes an account of a given type may carry, by their prefix.
 *
 * <p>Word for word the rule of `AccountingRules.positionAllowedFor` and of the database check
 * `ck_accounting_account_position`. **In the browser it is a convenience, never a barrier**: the
 * two barriers stand in the backend, and `accountPosition.test.ts` holds all 240 pairs against
 * the same table `AccountingRulesTest` does, so the three cannot drift apart.
 *
 * <p>`ABSCHLUSS` is spelt out rather than given a prefix of its own: no other of the 40 codes
 * begins with it, so a prefix match and the equality the backend uses answer the same thing.
 */
export const POSITION_PREFIXES: Record<AccountType, readonly string[]> = {
  ASSET: ['UV_', 'AV_'],
  LIABILITY: ['KFK_', 'LFK_'],
  EQUITY: ['EK_'],
  REVENUE: ['ER_'],
  EXPENSE: ['ER_'],
  CLOSING: ['ABSCHLUSS'],
}

/**
 * The two positions that are computed from the others and therefore carry no account.
 *
 * <p>The result of the year appears in the profit and loss statement once, computed; an account
 * on it would print it twice. `ABSCHLUSS` carries account 9200 but is no reported position at
 * all.
 *
 * <p>**The database lets both through** — `ER_JAHRESERGEBNIS` begins with `ER_` and passes the
 * check. Refused they are by `AccountingManagement.saveAccount`; that they never appear in the
 * picker is the third of the three places, and the friendliest (backend ADR-0112).
 */
export const COMPUTED_POSITIONS: readonly string[] = ['ER_JAHRESERGEBNIS', 'ABSCHLUSS']

/**
 * The class of an account number: its first digit.
 *
 * <p>**Presentation and nothing else.** The chart draws a rule with the class heading wherever
 * the digit changes; no rule of this application ever reads it. The one selector for the
 * accounts of the profit and loss statement is `accountType`, because a self-built chart may
 * number as it likes (backend ADR-0112).
 *
 * @param accountNumber the number as the account carries it
 * @returns the class, or undefined for anything that does not begin with a digit
 */
export function accountClassOf(accountNumber: string): number | undefined {
  const first = (accountNumber ?? '').charAt(0)
  if (first < '0' || first > '9') return undefined
  return Number(first)
}

/**
 * What the rule above a class of accounts says.
 *
 * <p>Own wording, deliberately short: these are headings of a screen, not lines of a chart of
 * accounts. The source note in the footer covers the numbers and names that are quoted.
 */
export const ACCOUNT_CLASS_TITLES: Record<number, string> = {
  1: 'Aktiven',
  2: 'Passiven',
  3: 'Betriebsertrag',
  4: 'Material-, Waren- und Dienstleistungsaufwand',
  5: 'Personalaufwand',
  6: 'Übriger betrieblicher Aufwand',
  7: 'Betrieblicher Nebenerfolg',
  8: 'Ausserordentlicher, einmaliger oder periodenfremder Aufwand und Ertrag',
  9: 'Abschluss',
}

/**
 * The heading of one class, for the rule the chart draws.
 *
 * @param accountClass the first digit of the account number
 * @returns the heading, or a bare «Klasse 0» for a class this application has no word for
 */
export function accountClassTitle(accountClass: number): string {
  return ACCOUNT_CLASS_TITLES[accountClass] ?? `Klasse ${accountClass}`
}

// --- die Steuercodes -----------------------------------------------------------------------

/**
 * Path of the tax code screen within the application.
 *
 * <p>Under `/buchhaltung/` beside the chart of accounts although its menu entry sits in the
 * module settings: the codes are read by everything that posts, and their address should not
 * move when the group «Buchhaltung» appears (ADR-0044).
 */
export const TAX_CODES_PATH = '/buchhaltung/steuercodes'

/**
 * @param tenantId the tenant
 * @returns address of the tax codes of that tenant
 */
export function taxCodesUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/tax-codes`
}

/**
 * @param tenantId the tenant
 * @returns cache key of the tax codes of that tenant
 */
export function taxCodesKey(tenantId: number): readonly unknown[] {
  return ['accounting-tax-codes', tenantId]
}

/**
 * The tax codes of one tenant, unpaged and in the one business order.
 *
 * <p>Answers while the module is off: which code posts on which account under which digit
 * belongs to the bookkeeping and is kept for ten years (OR Art. 958f).
 *
 * <p>**Where the list is empty, `emptyReason` says why.** The screen never works that out
 * itself — the VAT position of the tenant is read with a right this screen does not require
 * (backend ADR-0118).
 *
 * @param tenantId the tenant
 * @returns the catalogue, empty with a reason where the tenant has none
 */
export function fetchTaxCodes(tenantId: number): Promise<TaxCodeCatalogue> {
  return api.get<TaxCodeCatalogue>(taxCodesUrl(tenantId))
}

// --- die Geschaeftsjahre -------------------------------------------------------------------

/**
 * Path of the fiscal year screen within the application.
 *
 * <p>Under `/buchhaltung/` beside the chart of accounts and the tax codes although its menu
 * entry sits in the module settings: the fiscal year is read by everything that posts, and its
 * address should not move when the group «Buchhaltung» appears (ADR-0044).
 */
export const FISCAL_YEARS_PATH = '/buchhaltung/geschaeftsjahre'

/**
 * The code of the number range a fiscal year brings with it.
 *
 * <p>Reserved: the backend refuses it on the ordinary number range endpoint, because the range
 * is laid out and removed together with the year it counts for. The number range screen leaves
 * it out of its table and out of its picker for the same reason — a range that cannot be
 * changed does not belong in a mask that invites changing it (backend ADR-0113).
 */
export const JOURNAL_NUMBER_RANGE_CODE = 'JOURNAL'

/**
 * What a fiscal year is called in each of its three states.
 *
 * <p>A closed set: a state missing here would not compile. No catalogue behind it — unlike the
 * account types these are not renamable, because the closing writes what `CLOSED` means.
 */
export const FISCAL_YEAR_STATUS: Record<FiscalYearStatus, string> = {
  OPEN: 'Offen',
  LOCKED: 'Gesperrt',
  CLOSED: 'Abgeschlossen',
}

/**
 * What holds the one posting boundary, in words.
 *
 * <p>Shown beside the sentence the backend sends, as the short name of the bolt. `NONE` reads
 * as a statement rather than as a blank, because the footer keeps its row either way.
 */
export const BOUNDARY_SOURCES: Record<BoundarySource, string> = {
  NONE: 'Nichts gesperrt',
  FISCAL_YEAR: 'Geschäftsjahr',
  LOCK_DATE: 'Sperrdatum der Buchhaltung',
  VAT_PERIOD: 'MWST-Abrechnung',
}

/**
 * @param tenantId the tenant
 * @returns address of the fiscal years of that tenant
 */
export function fiscalYearsUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/fiscal-years`
}

/**
 * @param tenantId the tenant
 * @returns cache key of the fiscal years of that tenant
 */
export function fiscalYearsKey(tenantId: number): readonly unknown[] {
  return ['accounting-fiscal-years', tenantId]
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns address of one fiscal year
 */
export function fiscalYearUrl(tenantId: number, fiscalYearId: number): string {
  return `${fiscalYearsUrl(tenantId)}/${fiscalYearId}`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns address the state of one fiscal year is switched at
 */
export function fiscalYearStatusUrl(tenantId: number, fiscalYearId: number): string {
  return `${fiscalYearUrl(tenantId, fiscalYearId)}/status`
}

/**
 * Address of the calculator behind the create dialog.
 *
 * <p>`label` and `numberYear` are what somebody has typed over the proposal. Sent, the backend
 * judges <b>those</b> instead of the two values it reads off the dates — which is what lets the
 * second period of a split year be laid out at all: its dates suggest a series that is already
 * taken, and only the typed one is free.
 *
 * @param tenantId the tenant
 * @param start the first day as it stands in the field
 * @param end the last day as it stands in the field
 * @param label the name somebody typed, left out while nobody has
 * @param numberYear the series somebody typed, left out while it is not a year yet
 * @returns address of the calculator behind the create dialog
 */
export function fiscalYearPreviewUrl(
  tenantId: number,
  start: string,
  end: string,
  label?: string,
  numberYear?: number,
): string {
  const overrides =
    (label === undefined || label === '' ? '' : `&label=${encodeURIComponent(label)}`)
    + (numberYear === undefined ? '' : `&numberYear=${numberYear}`)
  return `${fiscalYearsUrl(tenantId)}/preview`
    + `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}${overrides}`
}

/**
 * Cache key of one preview.
 *
 * <p>It carries the two overrides beside the dates, and it has to: the answer depends on them.
 * A key on the dates alone left the dialog stuck on a series error the reader had already
 * corrected — same key, so no request went out and the sentence never cleared.
 *
 * @param tenantId the tenant
 * @param start the first day as it stands in the field
 * @param end the last day as it stands in the field
 * @param label the name somebody typed, left out while nobody has
 * @param numberYear the series somebody typed, left out while it is not a year yet
 * @returns cache key of one preview
 */
export function fiscalYearPreviewKey(
  tenantId: number,
  start: string,
  end: string,
  label?: string,
  numberYear?: number,
): readonly unknown[] {
  return [
    'accounting-fiscal-year-preview',
    tenantId,
    start,
    end,
    label ?? '',
    numberYear ?? null,
  ]
}

/**
 * The fiscal years of one tenant with the posting boundary and the expiry warning.
 *
 * <p>Answers while the module is off: the books stay readable under GeBüV Art. 6 Abs. 1. The
 * screen still shows its module notice — what stays readable is the endpoint, not the mask.
 *
 * @param tenantId the tenant
 * @returns the years together with the boundary and the expiry
 */
export function fetchFiscalYears(tenantId: number): Promise<FiscalYearList> {
  return api.get<FiscalYearList>(fiscalYearsUrl(tenantId))
}

/**
 * What a range would become: name, series, length, the following year, and the two sentences.
 *
 * <p>A calculator and no store. Asked on every change to start, end, name or series, debounced.
 *
 * <p>`label` and `numberYear` in the <b>answer</b> stay the proposal read off the dates, also
 * where the two arguments were sent — only `error` speaks about what was typed. That is what
 * lets a dialog go on offering the proposal wherever nobody has typed and still hear whether
 * what somebody did type will be accepted.
 *
 * @param tenantId the tenant
 * @param start the first day
 * @param end the last day
 * @param label the name somebody typed, left out while nobody has
 * @param numberYear the series somebody typed, left out while it is not a year yet
 * @returns the proposal with `warning` and `error` filled where they apply
 */
export function fetchFiscalYearPreview(
  tenantId: number,
  start: string,
  end: string,
  label?: string,
  numberYear?: number,
): Promise<FiscalYearPreview> {
  return api.get<FiscalYearPreview>(
    fiscalYearPreviewUrl(tenantId, start, end, label, numberYear),
  )
}

/**
 * Lays out a fiscal year, and the following one where the tick stands.
 *
 * <p>One request and one transaction: where the following year collides, neither of the two is
 * stored, and the sentence says so.
 *
 * @param tenantId the tenant
 * @param request what somebody typed
 * @returns the whole list again, so boundary and expiry need no second round trip
 */
export function createFiscalYear(
  tenantId: number,
  request: FiscalYearRequest,
): Promise<FiscalYearList> {
  return api.post<FiscalYearList>(fiscalYearsUrl(tenantId), request)
}

/**
 * Changes name, series and dates of a year that carries no posting yet.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @param request what somebody typed
 * @returns the stored year
 */
export function updateFiscalYear(
  tenantId: number,
  fiscalYearId: number,
  request: FiscalYearRequest,
): Promise<FiscalYear> {
  return api.put<FiscalYear>(fiscalYearUrl(tenantId, fiscalYearId), request)
}

/**
 * Removes a fiscal year together with its log.
 *
 * <p>Answers 409 once a journal number has been drawn from it — then the year is corrected
 * rather than removed.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year
 */
export function deleteFiscalYear(tenantId: number, fiscalYearId: number): Promise<void> {
  return api.delete<void>(fiscalYearUrl(tenantId, fiscalYearId))
}

/**
 * Locks an open year or opens a locked one.
 *
 * <p>Only those two directions. `CLOSED` is reached by the closing run and never from here.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @param status the state it moves to
 * @returns the stored year
 */
export function setFiscalYearStatus(
  tenantId: number,
  fiscalYearId: number,
  status: FiscalYearStatus,
): Promise<FiscalYear> {
  return api.put<FiscalYear>(fiscalYearStatusUrl(tenantId, fiscalYearId), { status })
}

/**
 * The first day the create dialog opens with.
 *
 * <p>A prefill and nothing more: the preview corrects name, series and the two sentences the
 * moment it answers, and it is the backend that decides whether the range is allowed. Where
 * years exist the next one starts the day after the last one ends, because a gap in the middle
 * of a running bookkeeping is refused anyway. Where none exist the fiscal year the tenant is in
 * right now is proposed, read off its start month.
 *
 * @param years the years the tenant has, in any order
 * @param fiscalYearStartMonth the start month of the tenant, 1 to 12
 * @param today the day the dialog is opened on
 * @returns the first day as `yyyy-MM-dd`
 */
export function suggestFiscalYearStart(
  years: readonly { endDate: string }[],
  fiscalYearStartMonth: number,
  today: Date,
): string {
  const latest = [...years].map((year) => year.endDate).sort().at(-1)
  if (latest !== undefined) return addDays(latest, 1)
  const month = Math.min(Math.max(fiscalYearStartMonth, 1), 12)
  const year = today.getMonth() + 1 >= month ? today.getFullYear() : today.getFullYear() - 1
  return `${year}-${`${month}`.padStart(2, '0')}-01`
}

/**
 * The last day the create dialog opens with: twelve months on from the first, minus a day.
 *
 * <p>The same prefill reasoning as {@link suggestFiscalYearStart}. A 29th of February that has
 * no counterpart a year later lands on the 28th, which is the day a reader expects.
 *
 * @param startDate the first day as `yyyy-MM-dd`
 * @returns the last day as `yyyy-MM-dd`
 */
export function suggestFiscalYearEnd(startDate: string): string {
  const [year, month, day] = startDate.split('-').map(Number)
  return addDays(`${year + 1}-${`${month}`.padStart(2, '0')}-${`${day}`.padStart(2, '0')}`, -1)
}

/** Moves an ISO day by whole days, in UTC so no time zone can shift the date. */
function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number)
  const moved = new Date(Date.UTC(year, month - 1, date + days))
  return moved.toISOString().slice(0, 10)
}

// --- die Buchung ---------------------------------------------------------------------------

/**
 * Path of the entry screen within the application.
 *
 * <p>`/buchhaltung/buchen/:id` opens the same mask on a draft that is already stored. One mask
 * and not two: what is typed is the same thing either way, and a second one would be the second
 * place the live difference is worked out (ADR-0045).
 */
export const ENTRY_PATH = '/buchhaltung/buchen'

/** Path of the draft list within the application. */
export const DRAFT_PATH = '/buchhaltung/entwuerfe'

/** Path of the journal within the application. */
export const JOURNAL_PATH = '/buchhaltung/journal'

/** Path of the trial balance — the menu entry «Konten». */
export const ACCOUNT_BALANCE_PATH = '/buchhaltung/konten'

/**
 * Path of the archive.
 *
 * <p><b>The one accounting screen that stays reachable with the module switched off.</b> Its
 * route carries no `module`, because switching off closes the writing ways and must not hide the
 * books: GeBüV Art. 6 Abs. 1 wants a person holding the read right to be able to look at them
 * within a reasonable time.
 */
export const ACCOUNTING_ARCHIVE_PATH = '/buchhaltung/archiv'

/**
 * Path of the integrity screen, a sub-page of the archive.
 *
 * <p><b>It has no menu entry, and that is decided.</b> The proof that the books are unchanged is
 * asked for from the archive, where somebody already stands when the question arises; a menu
 * entry of its own would put a red button into the sidebar for a screen that is green all year.
 *
 * <p>Like the archive above it, its route carries no `module`: switching the module off closes
 * the writing ways and must not hide the proof that what is posted is unchanged (OR Art. 958f,
 * GeBüV Art. 6 Abs. 1, backend ADR-0126).
 */
export const ACCOUNTING_INTEGRITY_PATH = '/buchhaltung/archiv/integritaet'

/**
 * Path of one account sheet, which has no menu entry of its own.
 *
 * @param accountId the account
 * @returns where the drill-down out of the trial balance leads
 */
export function accountSheetPath(accountId: number): string {
  return `${ACCOUNT_BALANCE_PATH}/${accountId}`
}

/** Path of the balance sheet within the application. */
export const BALANCE_SHEET_PATH = '/buchhaltung/bilanz'


/**
 * Path of the reconciliation report.
 *
 * <p><b>Its route carries no `module`</b>, like the archive: switching the bookkeeping off
 * closes the writing ways and must not hide what stands open. It is exactly then that somebody
 * asks (OR Art. 958f, backend ADR-0119).
 */
export const RECONCILIATION_PATH = '/buchhaltung/abstimmung'

/** One collective account, held against the subsidiary ledger behind it. */
export type ReconciliationRow = {
  systemKey: string
  /** Absent where the tenant has not assigned the key — then nothing was compared either. */
  accountNumber?: string
  accountName?: string
  /**
   * What the ledger holds, positive on the side the account is kept on: 1100 on the debit side,
   * 2030 on the credit side — so a credit balance on 2030 reads as the plus it is and not as a
   * difference to the subsidiary ledger (backend ADR-0194).
   */
  ledgerAmount?: number
  /** What the subsidiary ledger behind it holds, on the same side. */
  subsidiaryAmount?: number
  /**
   * Ledger minus subsidiary ledger, absent where one of the two is missing.
   *
   * <p>Absent and **never zero** in that case: a difference of nothing where nothing was
   * compared reads as «geprüft und in Ordnung», which is the worse answer.
   */
  difference?: number
  /** Why nothing was compared, absent where it was. */
  reason?: string
  /** Whether the two were compared and agree. */
  balanced: boolean
}

/** The reconciliation report of one day. */
export type Reconciliation = {
  asOf?: string
  rows: ReconciliationRow[]
  /** The stretches the bookkeeping was off in this year, oldest first. */
  moduleOffPeriods: SwitchedOffPeriod[]
}

/** One stretch the bookkeeping was off, with the invoices it left without an entry. */
export type SwitchedOffPeriod = {
  from: string
  /** Cut to the day the report is read at. */
  to: string
  /** Still going on — then the sentence says «seit dem …» and names no end. */
  open: boolean
  unpostedDocuments: number
}

/**
 * The sentence under the reconciliation report for one switched-off stretch.
 *
 * <p>The first half is the one every evaluation carries; the count is the second half the
 * decision asked for, and it arrived once the documents answered the ledger's question.
 *
 * @param period the stretch, with its count
 * @returns what the reader is told, word for word the example of the decision
 */
export function switchedOffSentence(period: SwitchedOffPeriod): string {
  const opening = period.open
    ? `Die Buchhaltung ist seit dem ${formatDate(period.from)} abgeschaltet.`
    : `Die Buchhaltung war vom ${formatDate(period.from)} bis ${formatDate(period.to)} abgeschaltet.`
  const since = period.open ? 'Seither' : 'In dieser Zeit'
  if (period.unpostedDocuments === 0) {
    return `${opening} ${since} ist kein Beleg ohne Buchung ausgestellt worden.`
  }
  if (period.unpostedDocuments === 1) {
    return `${opening} ${since} ist 1 Beleg ausgestellt worden, zu dem keine Buchung besteht.`
  }
  return `${opening} ${since} sind ${period.unpostedDocuments} Belege ausgestellt worden, zu`
    + ' denen keine Buchung besteht.'
}

/**
 * The register of the reconciliation screen that lists what never reached the ledger, as it
 * stands in the address — so «Ansehen» beside a counter lands on it.
 */
export const UNPOSTED_REGISTER = 'nicht-gebucht'

/** Where «Ansehen» beside the invoice counter leads. */
export const UNPOSTED_PATH = `${RECONCILIATION_PATH}?ansicht=${UNPOSTED_REGISTER}`

/**
 * What stands where no changeover day is confirmed — the same words as the backend
 * `StatementNotes.NO_POSTING_START`, so screen and paper agree.
 */
export const NO_POSTING_START_SENTENCE =
  'Es ist noch kein Stichtag bestätigt — bis dahin wird nichts gebucht.'

/**
 * How many issued invoices no entry stands for — word for word the backend
 * `StatementNotes.unpostedDocumentsSentence`.
 *
 * @param count how many, at least one
 * @returns the sentence, singular for one
 */
export function unpostedDocumentsSentence(count: number): string {
  return count === 1
    ? '1 ausgestellte Rechnung ist noch nicht verbucht.'
    : `${count} ausgestellte Rechnungen sind noch nicht verbucht.`
}

/**
 * How many bank movements reached neither an invoice nor an account — word for word the backend
 * `StatementNotes.unpostedBankSentence`.
 *
 * @param count how many, at least one
 * @returns the sentence, singular for one
 */
export function unpostedBankSentence(count: number): string {
  return count === 1
    ? '1 Bankposten ist noch nicht gebucht.'
    : `${count} Bankposten sind noch nicht gebucht.`
}

/**
 * @param tenantId the tenant
 * @returns address of the proposal the confirmation dialog for the changeover day reads
 */
export function postingStartProposalUrl(tenantId: number): string {
  return `${accountingSettingsUrl(tenantId)}/posting-start-proposal`
}

/**
 * @param tenantId the tenant
 * @returns cache key of that proposal
 */
export function postingStartProposalKey(tenantId: number): readonly unknown[] {
  return ['accounting-posting-start-proposal', tenantId]
}

/**
 * Reads what the confirmation dialog proposes.
 *
 * <p>Only a read. The day is confirmed through `PUT /settings` and nothing else: two writers
 * for the same date would be a second truth (backend ADR-0120).
 */
export function fetchPostingStartProposal(tenantId: number): Promise<PostingStartProposal> {
  return api.get<PostingStartProposal>(postingStartProposalUrl(tenantId))
}

/**
 * The sentence the dialog says about the hand entries on one collective account.
 *
 * @param account the account and what stands on it
 * @returns «Auf dem Konto 1100 … stehen 148 Handbuchungen bis zum 30.06.2026.», or that none
 *          stands
 */
export function handEntriesSentence(account: HandBookedAccount): string {
  const label = `${account.accountNumber} ${account.accountName}`
  if (account.manualEntries === 0) {
    return `Auf dem Konto ${label} steht keine Handbuchung.`
  }
  const until = ` bis zum ${formatDate(account.bookedUntil)}`
  if (account.manualEntries === 1) {
    return `Auf dem Konto ${label} steht 1 Handbuchung${until}.`
  }
  return `Auf dem Konto ${label} stehen ${account.manualEntries} Handbuchungen${until}.`
}

/** One record of a subsidiary ledger that never reached the ledger. */
export type UnpostedSource = {
  sourceKind: string
  sourceId: number
  /** What it is called in the subsidiary ledger — a document number, a reference. */
  reference: string
  day: string
  /**
   * What it would book on its collective account, on the side that account is kept on: a
   * document on 1100, a receipt on 2030 (backend ADR-0194). Negative where it lowers it — a
   * Gutschrift, the counter document of an invoice (backend ADR-0156).
   */
  amount: number
  /** Whom it was issued to, as the record froze the name; absent where it names nobody. */
  partner?: string | null
  /** What kind of record it is — «Rechnung», «Gutschrift», «Storno einer Rechnung». */
  label?: string | null
}

/**
 * @param tenantId the tenant
 * @param query the year and the cut-off day, as a query string without the `?`
 * @returns the key the report is cached under
 */
export function reconciliationKey(tenantId: number, query: string): readonly unknown[] {
  return ['accounting-reconciliation', tenantId, query]
}

/**
 * Holds every collective account against the subsidiary ledger behind it.
 *
 * <p>Answers while the module is off, like every other evaluation.
 */
export function fetchReconciliation(tenantId: number, query: string): Promise<Reconciliation> {
  return api.get<Reconciliation>(
    `${accountingUrl(tenantId)}/reconciliation${query === '' ? '' : `?${query}`}`,
  )
}

/**
 * @param tenantId the tenant
 * @param systemKey the collective account
 * @param query the year and the cut-off day
 * @returns the key one expansion is cached under
 */
export function reconciliationDetailKey(
  tenantId: number,
  systemKey: string,
  what: string,
  query: string,
): readonly unknown[] {
  return ['accounting-reconciliation', tenantId, systemKey, what, query]
}

/** The hand entries that stand on one collective account. */
export function fetchManualEntriesOn(
  tenantId: number,
  systemKey: string,
  query: string,
): Promise<Page<JournalRow>> {
  return api.get<Page<JournalRow>>(
    `${accountingUrl(tenantId)}/reconciliation/${systemKey}/manual-entries?${query}`,
  )
}

/** The records of one subsidiary ledger that never reached the ledger. */
export function fetchSourcesWithoutEntry(
  tenantId: number,
  systemKey: string,
  query: string,
): Promise<UnpostedSource[]> {
  return api.get<UnpostedSource[]>(
    `${accountingUrl(tenantId)}/reconciliation/${systemKey}/sources-without-entry?${query}`,
  )
}

/** The entries on one collective account whose source the subsidiary ledger no longer holds. */
export function fetchEntriesWithoutSource(
  tenantId: number,
  systemKey: string,
  query: string,
): Promise<JournalRow[]> {
  return api.get<JournalRow[]>(
    `${accountingUrl(tenantId)}/reconciliation/${systemKey}/entries-without-source?${query}`,
  )
}

// --- the catch-up run --------------------------------------------------------------------------

/** One row of the proposal of the catch-up run, as `PendingSourcesDto.RowDto` sends it. */
export type PendingSource = UnpostedSource & {
  /** Why it cannot be booked — «Nicht nachbuchbar: …»; absent where it can. */
  reason?: string | null
  /** Whether it may be ticked. A row with a reason may not. */
  bookable: boolean
}

/**
 * The proposal of the catch-up run.
 *
 * <p>One list and not a page: the run is chosen from it with ticks, and a tick on a page nobody
 * looks at is a booking nobody chose. `total` says how many wait beyond the rows shown.
 */
export type PendingSources = {
  /** The first day listed; absent where no changeover day is confirmed, and then it is empty. */
  from?: string | null
  total: number
  rows: PendingSource[]
}

/** What became of one record in a catch-up run, as `CatchUpRunResultDto.OutcomeDto` sends it. */
export type CatchUpOutcome = {
  sourceKind: string
  sourceId: number
  /** Its number; absent where the run did not get as far as reading it. */
  reference?: string | null
  outcome: PostOutcome
  /** The journal number of its booking; absent unless it was posted. */
  entryNumber?: string | null
  /** Why it was skipped or what went wrong; absent on a posted record. */
  message?: string | null
}

/**
 * What a catch-up run did: three lists, because the run opens one transaction per record and
 * «12 gebucht» is never the whole story (backend ADR-0102, ADR-0109).
 */
export type CatchUpRunResult = {
  posted: CatchUpOutcome[]
  skipped: CatchUpOutcome[]
  failed: CatchUpOutcome[]
}

/** How many rows the register asks for at once — the backend caps at 500. */
export const PENDING_SOURCES_LIMIT = 200

/**
 * @param tenantId the tenant
 * @returns the key the proposal is cached under
 */
export function pendingSourcesKey(tenantId: number): readonly unknown[] {
  return ['accounting-pending-sources', tenantId]
}

/**
 * The proposal of the catch-up run: what was issued from the changeover day on and has no entry.
 *
 * <p>Answers 409 while the module is off — it announces a write — and empty while no changeover
 * day is confirmed.
 */
export function fetchPendingSources(tenantId: number): Promise<PendingSources> {
  return api.get<PendingSources>(
    `${accountingUrl(tenantId)}/pending-sources?limit=${PENDING_SOURCES_LIMIT}`,
  )
}

/**
 * Books the ticked records, one transaction per record.
 *
 * <p>`POST /catch-up-run` and not `/posting-run`: that name belongs to the run over drafts.
 */
export function runCatchUp(
  tenantId: number,
  sources: readonly Pick<UnpostedSource, 'sourceKind' | 'sourceId'>[],
): Promise<CatchUpRunResult> {
  return api.post<CatchUpRunResult>(`${accountingUrl(tenantId)}/catch-up-run`, {
    sources: sources.map(({ sourceKind, sourceId }) => ({ sourceKind, sourceId })),
  })
}

/**
 * The key a row of the proposal is ticked under — kind and id, because the ids of two kinds of
 * record live in different number spaces.
 */
export function pendingSourceKey(source: Pick<UnpostedSource, 'sourceKind' | 'sourceId'>): string {
  return `${source.sourceKind}-${source.sourceId}`
}

/**
 * The rows that are ticked and may be booked, in the order of the list.
 *
 * <p>A ticked row that has since got a reason — the proposal was asked again — is left out: the
 * tick narrows what is booked, it never overrules the reason.
 */
export function chosenSources(
  rows: readonly PendingSource[],
  selected: ReadonlySet<string | number>,
): PendingSource[] {
  return rows.filter((row) => row.bookable && selected.has(pendingSourceKey(row)))
}

/**
 * The sum of what the ticked rows would book.
 *
 * <p>Added up in cents, so 0.1 + 0.2 is 0.30 and not 0.30000000000000004. The amounts carry
 * their sign from the server, so a Gutschrift takes off what it takes off 1100.
 */
export function chosenTotal(rows: readonly Pick<UnpostedSource, 'amount'>[]): number {
  return rows.reduce((cents, row) => cents + Math.round(row.amount * 100), 0) / 100
}

/**
 * «1 Beleg» or «12 Belege» — the words on the button and in the dialog. Not «Rechnungen»: a
 * Gutschrift and a counter document wait in the same list.
 */
export function documentCountText(count: number): string {
  return count === 1 ? '1 Beleg' : `${count} Belege`
}

/**
 * «1 Zahlungseingang» or «3 Zahlungseingänge» — a prepayment counts among them, it is a receipt
 * of its own kind (backend ADR-0104).
 */
export function receiptCountText(count: number): string {
  return count === 1 ? '1 Zahlungseingang' : `${count} Zahlungseingänge`
}

/** The kind a receipt waits under — `SourceKind.ADVANCE`, the one kind of every receipt (backend ADR-0194). */
const RECEIPT_SOURCE_KIND = 'ADVANCE'

/** What the dialog of the catch-up run says about the ticked records of one collective account. */
export type ChosenGroup = {
  /** «1 Beleg», «3 Zahlungseingänge». */
  count: string
  /** What they move on their account together, with the sign each carries. */
  total: number
  /** Where they move it, as the end of the sentence. */
  account: string
}

/**
 * The ticked records, one group per collective account they book on, in the order the kinds
 * first appear: documents on the receivables, receipts on the advances.
 *
 * <p><b>Never one sum across both.</b> A document moves 1100 on the debit side and a receipt
 * moves 2030 on the credit side; added up, the figure would describe no account at all
 * (backend ADR-0194).
 *
 * @param rows the ticked rows, as `chosenSources` gives them
 * @returns one group per kind of record; empty where nothing is ticked
 */
export function chosenGroups(
  rows: readonly Pick<UnpostedSource, 'sourceKind' | 'amount'>[],
): ChosenGroup[] {
  const byKind = new Map<string, Pick<UnpostedSource, 'amount'>[]>()
  for (const row of rows) {
    byKind.set(row.sourceKind, [...(byKind.get(row.sourceKind) ?? []), row])
  }
  return [...byKind].map(([kind, members]) =>
    kind === RECEIPT_SOURCE_KIND
      ? {
          count: receiptCountText(members.length),
          total: chosenTotal(members),
          account: 'auf dem Konto der erhaltenen Anzahlungen',
        }
      : {
          count: documentCountText(members.length),
          total: chosenTotal(members),
          account: 'auf dem Sammelkonto der Debitoren',
        },
  )
}


/** The one sentence above the three lists of a finished catch-up run. */
export function catchUpResultText(result: CatchUpRunResult): string {
  return (
    `${result.posted.length} gebucht, ${result.skipped.length} übersprungen, `
    + `${result.failed.length} fehlgeschlagen.`
  )
}

/** Path of the income statement within the application. */
export const INCOME_STATEMENT_PATH = '/buchhaltung/erfolgsrechnung'

/**
 * Path of the setup wizard.
 *
 * <p><b>It has no menu entry, and that is decided.</b> A menu entry for something a tenant does
 * once in its life would stand there for ever afterwards. The four ways in are the empty states
 * of «Buchen», of the chart and of the fiscal years, and the notice on a filled fiscal year
 * screen that has no opening entry.
 */
export const ACCOUNTING_SETUP_PATH = '/buchhaltung/einrichten'

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year to read
 * @param asOf the cut-off day, absent for the whole year
 * @returns address of the balance sheet
 */
export function balanceSheetUrl(tenantId: number, fiscalYearId: number, asOf?: string): string {
  return `${accountingUrl(tenantId)}/balance-sheet${statementQuery(fiscalYearId, asOf)}`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year to read
 * @param asOf the cut-off day, absent for the whole year
 * @returns address of the income statement
 */
export function incomeStatementUrl(tenantId: number, fiscalYearId: number, asOf?: string): string {
  return `${accountingUrl(tenantId)}/income-statement${statementQuery(fiscalYearId, asOf)}`
}

/**
 * The query of both statements — and nothing else in it.
 *
 * <p>No `page`, no `size`, no `sort` and neither of the two presentation switches: the endpoint
 * answers 400 for every one of them, because a caller that leafed through the answer would take
 * the whole report for a first page.
 */
function statementQuery(fiscalYearId: number, asOf?: string): string {
  const cutOff = asOf === undefined || asOf === '' ? '' : `&asOf=${asOf}`
  return `?fiscalYearId=${fiscalYearId}${cutOff}`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns address of the opening entry, for reading and for writing
 */
export function openingEntryUrl(tenantId: number, fiscalYearId?: number): string {
  const year = fiscalYearId === undefined ? '' : `?fiscalYearId=${fiscalYearId}`
  return `${accountingUrl(tenantId)}/opening-entry${year}`
}

/**
 * Path of the prior year screen, «Vorjahressaldi».
 *
 * <p><b>It has no menu entry, and that is decided.</b> The figures of the year before the
 * changeover are captured once in the life of a tenant; the screen is meant to be reached from
 * where the question arises — the fiscal year screen, the note under a statement without a prior
 * year, and step three of the setup wizard — and never from the menu.
 */
export const PRIOR_YEAR_PATH = '/buchhaltung/vorjahr'

/**
 * The year stands in the path and the booking date in none of it: the server derives the day
 * — always the last one of the year being captured (backend ADR-0125).
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year whose figures are read or captured
 * @returns address of the prior year balances, for reading and for writing
 */
export function priorYearBalancesUrl(tenantId: number, fiscalYearId: number): string {
  return `${accountingUrl(tenantId)}/fiscal-years/${fiscalYearId}/prior-year-balances`
}

/**
 * @param tenantId the tenant
 * @returns address of the setup state
 */
export function setupStateUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/setup-state`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @param asOf the cut-off day, absent for the whole year
 * @returns cache key of the balance sheet
 */
export function balanceSheetKey(
  tenantId: number,
  fiscalYearId: number,
  asOf?: string,
): readonly unknown[] {
  return ['accounting-balance-sheet', tenantId, fiscalYearId, asOf ?? '']
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @param asOf the cut-off day, absent for the whole year
 * @returns cache key of the income statement
 */
export function incomeStatementKey(
  tenantId: number,
  fiscalYearId: number,
  asOf?: string,
): readonly unknown[] {
  return ['accounting-income-statement', tenantId, fiscalYearId, asOf ?? '']
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns cache key of the opening entry
 */
export function openingEntryKey(tenantId: number, fiscalYearId: number): readonly unknown[] {
  return ['accounting-opening-entry', tenantId, fiscalYearId]
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns cache key of the prior year balances
 */
export function priorYearBalancesKey(
  tenantId: number,
  fiscalYearId: number,
): readonly unknown[] {
  return ['accounting-prior-year-balances', tenantId, fiscalYearId]
}

/**
 * @param tenantId the tenant
 * @returns cache key of the setup state
 */
export function setupStateKey(tenantId: number): readonly unknown[] {
  return ['accounting-setup-state', tenantId]
}

/**
 * The balance sheet of one fiscal year, OR Art. 959a.
 *
 * <p>It answers while the module is off, like everything that reads here (OR Art. 958f).
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year to read
 * @param asOf the cut-off day, absent for the whole year
 * @returns the lines, the notes and the proof
 */
export function fetchBalanceSheet(
  tenantId: number,
  fiscalYearId: number,
  asOf?: string,
): Promise<Statement> {
  return api.get<Statement>(balanceSheetUrl(tenantId, fiscalYearId, asOf))
}

/**
 * The income statement of one fiscal year by nature of expense, OR Art. 959b Abs. 2.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year to read
 * @param asOf the cut-off day, absent for the whole year
 * @returns the lines and the notes
 */
export function fetchIncomeStatement(
  tenantId: number,
  fiscalYearId: number,
  asOf?: string,
): Promise<Statement> {
  return api.get<Statement>(incomeStatementUrl(tenantId, fiscalYearId, asOf))
}

/**
 * The opening entry of one fiscal year.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns the opening entry with its lines; the call fails with 404 where the year has none
 */
export function fetchOpeningEntry(tenantId: number, fiscalYearId: number): Promise<Entry> {
  return api.get<Entry>(openingEntryUrl(tenantId, fiscalYearId))
}

/**
 * Books the opening balance sheet, or replaces the one that stands.
 *
 * <p>There is no booking date in the payload: the server derives it from `posting_starts_on`,
 * which travels through `PUT /settings` and nowhere else.
 *
 * @param tenantId the tenant
 * @param request the year, the balances and whether an existing opening may be replaced
 * @returns the new entry, and the journal numbers of what it replaced
 */
export function recordOpeningEntry(
  tenantId: number,
  request: OpeningEntryRequest,
): Promise<OpeningEntryOutcome> {
  return api.post<OpeningEntryOutcome>(openingEntryUrl(tenantId), request)
}

/**
 * The figures of a year kept somewhere else, as far as they were captured.
 *
 * <p>Answers 200 with `captured: false` and not 404 where nothing is captured yet, and answers
 * while the module is off — the screen has to be able to show where the tenant got to.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year whose figures are read
 * @returns what stands, with `blockedBy` and `notice` beside it
 */
export function fetchPriorYearBalances(
  tenantId: number,
  fiscalYearId: number,
): Promise<PriorYearBalances> {
  return api.get<PriorYearBalances>(priorYearBalancesUrl(tenantId, fiscalYearId))
}

/**
 * Captures the figures of a year kept somewhere else, as the opening entry of that year.
 *
 * <p>`PUT` and not `POST`: a fiscal year has at most one set of these figures, and sending them
 * twice leads to the same state — the second time by replacing, which the payload has to ask
 * for. It writes the <b>same</b> record as `recordOpeningEntry`, so a year that already carries an
 * opening entry answers 409 and names its journal number unless `replaceExisting` is set.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year whose figures are captured
 * @param request the balances, and whether an entry that stands may be replaced
 * @returns the new entry, and the journal numbers of what it replaced
 */
export function capturePriorYearBalances(
  tenantId: number,
  fiscalYearId: number,
  request: PriorYearRequest,
): Promise<OpeningEntryOutcome> {
  return api.put<OpeningEntryOutcome>(priorYearBalancesUrl(tenantId, fiscalYearId), request)
}

/**
 * Where the tenant stands in setting up its bookkeeping.
 *
 * @param tenantId the tenant
 * @returns the state of the three steps
 */
export function fetchSetupState(tenantId: number): Promise<SetupState> {
  return api.get<SetupState>(setupStateUrl(tenantId))
}

/** The fields the trial balance may be sorted by — word for word the whitelist of the server. */
export const TRIAL_BALANCE_SORT_FIELDS = [
  'accountNumber',
  'accountName',
  'debitTotal',
  'creditTotal',
  'balance',
] as const

/**
 * Which reports the printout knows — five since #95.
 *
 * <p>Declared in `types.ts` beside the DTOs that carry it, because `ArchivedReport.report` is
 * the same five keys; re-exported here so every screen keeps reading it from the module that
 * owns the addresses.
 */
export type { AccountingReport } from './types'

/**
 * What a report may be narrowed or laid out with, on the printable page and on the PDF alike.
 *
 * <p>The account is for `account-sheets`; the two switches are for the two laid-out reports only,
 * because the other three answer 400 for them.
 */
export type ReportOptions = {
  accountId?: number
  asOf?: string
  hideEmpty?: boolean
  withAccounts?: boolean
}

/**
 * The query of a report, without the `?`.
 *
 * <p><b>The two presentation switches travel with the link</b>, so the paper shows what the
 * screen showed. One builder for the page and the PDF: two of them would be two orders of the
 * same five parameters, and the tests that pin the address would pin two.
 *
 * @param fiscalYearId the year to print; compulsory at both endpoints
 * @param options the account for `account-sheets`, the cut-off day, and the two switches
 * @returns the query, starting with `fiscalYearId`
 */
export function reportQuery(fiscalYearId: number, options: ReportOptions = {}): string {
  const parts = [`fiscalYearId=${fiscalYearId}`]
  if (options.accountId !== undefined) {
    parts.push(`accountId=${options.accountId}`)
  }
  if (options.asOf !== undefined && options.asOf !== '') {
    parts.push(`asOf=${options.asOf}`)
  }
  if (options.hideEmpty !== undefined) {
    parts.push(`hideEmpty=${options.hideEmpty}`)
  }
  if (options.withAccounts !== undefined) {
    parts.push(`withAccounts=${options.withAccounts}`)
  }
  return parts.join('&')
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns address of the trial balance
 */
export function trialBalanceUrl(tenantId: number, query = ''): string {
  return `${accountingUrl(tenantId)}/trial-balance${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param accountId the account
 * @param query the paging values, as a query string without the `?`
 * @returns address of one account sheet
 */
export function accountSheetUrl(tenantId: number, accountId: number, query = ''): string {
  return `${accountingUrl(tenantId)}/account-sheet/${accountId}${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year to pack; one per call
 * @returns address of the archive as a ZIP
 */
export function accountingExportUrl(tenantId: number, fiscalYearId: number): string {
  return `${accountingUrl(tenantId)}/export?fiscalYearId=${fiscalYearId}`
}

/**
 * The address of a printable page.
 *
 * <p>The self-contained HTML page of #94. It stays beside the PDF of `accountingPdfUrl` as the
 * way that works without one — no library, no embedded font, no render error — and GeBüV
 * Art. 6 Abs. 3 is satisfied by printing either of them.
 *
 * @param tenantId the tenant
 * @param report which report
 * @param fiscalYearId the year to print
 * @param options the account for `account-sheets`, the cut-off day, and the two switches
 * @returns address of the printable page
 */
export function accountingPrintUrl(
  tenantId: number,
  report: AccountingReport,
  fiscalYearId: number,
  options: ReportOptions = {},
): string {
  return `${accountingUrl(tenantId)}/print/${report}?${reportQuery(fiscalYearId, options)}`
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns cache key of the trial balance
 */
export function trialBalanceKey(tenantId: number, query: string): readonly unknown[] {
  return ['accounting-trial-balance', tenantId, query]
}

/**
 * @param tenantId the tenant
 * @param accountId the account
 * @param query the paging values, as a query string without the `?`
 * @returns cache key of one account sheet
 */
export function accountSheetKey(
  tenantId: number,
  accountId: number,
  query: string,
): readonly unknown[] {
  return ['accounting-account-sheet', tenantId, accountId, query]
}

/**
 * The fields the two lists may be sorted by.
 *
 * <p>Word for word the whitelist of `PageRequests`: the server answers 400 for anything else, so
 * a column offering a sort the endpoint does not know would be a table nobody can click.
 */
export const ENTRY_SORT_FIELDS: readonly string[] = [
  'entryNumber',
  'description',
  'documentReference',
  'bookingDate',
  'postedAt',
  'createdAt',
]

/**
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns address of the drafts of that tenant
 */
export function entriesUrl(tenantId: number, query = ''): string {
  return `${accountingUrl(tenantId)}/entries${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values the page was asked for
 * @returns cache key of one page of drafts
 */
export function entriesKey(tenantId: number, query = ''): readonly unknown[] {
  return ['accounting-entries', tenantId, query]
}

/**
 * @param tenantId the tenant
 * @param entryId the entry
 * @returns address of one entry, draft or posted
 */
export function entryUrl(tenantId: number, entryId: number): string {
  return `${accountingUrl(tenantId)}/entries/${entryId}`
}

/**
 * @param tenantId the tenant
 * @param entryId the entry
 * @returns cache key of one entry
 */
export function entryKey(tenantId: number, entryId: number): readonly unknown[] {
  return ['accounting-entry', tenantId, entryId]
}

/**
 * @param tenantId the tenant
 * @returns address of what the draft list says about itself
 */
export function attentionUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/entries/attention`
}

/**
 * @param tenantId the tenant
 * @returns cache key of the draft summary
 */
export function attentionKey(tenantId: number): readonly unknown[] {
  return ['accounting-attention', tenantId]
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns address of the journal
 */
export function journalUrl(tenantId: number, query = ''): string {
  return `${accountingUrl(tenantId)}/journal${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values the page was asked for
 * @returns cache key of one page of the journal
 */
export function journalKey(tenantId: number, query = ''): readonly unknown[] {
  return ['accounting-journal', tenantId, query]
}

/**
 * @param tenantId the tenant
 * @returns address of the run over the hash chain
 */
export function integrityUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/integrity`
}

/**
 * @param tenantId the tenant
 * @returns cache key of the integrity answer
 */
export function integrityKey(tenantId: number): readonly unknown[] {
  return ['accounting-integrity', tenantId]
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns address of the access log of that tenant
 */
export function accessLogUrl(tenantId: number, query = ''): string {
  return `${accountingUrl(tenantId)}/access-log${query === '' ? '' : `?${query}`}`
}

/**
 * @param tenantId the tenant
 * @param query the filter and paging values the page was asked for
 * @returns cache key of one page of the access log
 */
export function accessLogKey(tenantId: number, query = ''): readonly unknown[] {
  return ['accounting-access-log', tenantId, query]
}

/**
 * The fields the access log may be sorted by — word for word the whitelist of the server.
 *
 * <p>Anything else answers 400 rather than being ignored, so a column offering a sort the
 * endpoint does not know would be a table nobody can click (backend ADR-0026).
 */
export const ACCESS_LOG_SORT_FIELDS = [
  'accessedAt',
  'accessedBy',
  'action',
  'fiscalYearLabel',
  'outcome',
] as const

/**
 * One field out of {@link ACCESS_LOG_SORT_FIELDS}.
 *
 * <p>The whitelist as a type, so the columns of the log carry it instead of a plain string: a
 * sort key the endpoint does not know is then a build error here and never a 400 in front of a
 * reader.
 */
export type AccessLogSortField = (typeof ACCESS_LOG_SORT_FIELDS)[number]

/** The order the access log is read in unless somebody clicks a column: newest first. */
export const ACCESS_LOG_DEFAULT_SORT = 'accessedAt,desc'

/**
 * The four actions a reader may narrow the access log to, with their wording.
 *
 * <p><b>This is not a translation table for the rows.</b> A row shows `actionLabel` as the
 * server sent it, and this list is never consulted for one — it exists because a filter has to
 * offer choices that may not be on the page being read, and there is no endpoint that hands out
 * the catalogue. The wording is the same as `AccessLogConverter.actionLabel`, and the stored
 * values are pinned by a `CHECK` constraint on the column.
 */
export const ACCESS_LOG_ACTIONS: readonly { value: AccessAction; label: string }[] = [
  { value: 'EXPORT', label: 'Export gezogen' },
  { value: 'PRINT', label: 'Ausdruck gezogen' },
  { value: 'ARCHIVE_READ', label: 'Aus dem Archiv geholt' },
  { value: 'INTEGRITY_CHECK', label: 'Integrität geprüft' },
]

/**
 * Name of the search parameter carrying the action filter of the access log.
 *
 * <p>In the address and not only in the component, so «schau dir die Befunde an» can be sent as
 * a link and a reload keeps what somebody narrowed to.
 */
export const ACCESS_LOG_ACTION_PARAM = 'vorgang'

/** Name of the search parameter carrying the «nur Befunde» filter, for the same reason. */
export const ACCESS_LOG_FINDINGS_PARAM = 'befunde'

/**
 * Reads the action filter out of a query string.
 *
 * <p>Anything outside the four is «alle Vorgänge»: a hand-edited address must not put the list
 * into a state the endpoint refuses with 400.
 *
 * @param value what stood in the address, may be anything
 * @returns the action, or the empty string for no filter
 */
export function accessLogActionOf(value: string | null): AccessAction | '' {
  const known = ACCESS_LOG_ACTIONS.find((entry) => entry.value === value)
  return known === undefined ? '' : known.value
}

/**
 * Reads the «nur Befunde» filter out of a query string.
 *
 * <p>Only the literal `true` switches it on. Anything else — an empty value, a hand-typed word,
 * nothing at all — leaves the whole log showing, which is the state that hides nothing.
 *
 * @param value what stood in the address, may be anything
 * @returns whether only the lines with a finding are wanted
 */
export function findingsOnlyOf(value: string | null): boolean {
  return value === 'true'
}

/**
 * One page of drafts. Answers while the module is off.
 *
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns the matching page, oldest booking date first unless another order was asked for
 */
export function fetchEntries(tenantId: number, query = ''): Promise<Page<Entry>> {
  return api.get<Page<Entry>>(entriesUrl(tenantId, query))
}

/**
 * One entry with its lines.
 *
 * @param tenantId the tenant
 * @param entryId the entry
 * @returns the entry, posted or not
 */
export function fetchEntry(tenantId: number, entryId: number): Promise<Entry> {
  return api.get<Entry>(entryUrl(tenantId, entryId))
}

/**
 * How many drafts are waiting, what they add up to and since when.
 *
 * @param tenantId the tenant
 * @returns the summary the draft list carries above its rows
 */
export function fetchAttention(tenantId: number): Promise<EntryAttention> {
  return api.get<EntryAttention>(attentionUrl(tenantId))
}

/**
 * The trial balance of one fiscal year: a page of accounts, the proof, and the notices.
 *
 * <p>The proof arrives with the rows and never in a second call — one that loaded afterwards
 * would not be a proof, and one that never arrived would not be noticed.
 *
 * <p>It answers while the module is off, like everything that reads here.
 *
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns the page, the proof and what stands above them
 */
export function fetchTrialBalance(tenantId: number, query: string): Promise<TrialBalance> {
  return api.get<TrialBalance>(trialBalanceUrl(tenantId, query))
}

/**
 * One account read the other way round from the journal.
 *
 * @param tenantId the tenant
 * @param accountId the account
 * @param query the paging values, as a query string without the `?`
 * @returns the head, the totals and one page of lines
 */
export function fetchAccountSheet(
  tenantId: number,
  accountId: number,
  query: string,
): Promise<AccountSheet> {
  return api.get<AccountSheet>(accountSheetUrl(tenantId, accountId, query))
}

/**
 * One page of the journal. Posted entries only, and it answers while the module is off — what is
 * booked stays readable (OR Art. 958f).
 *
 * @param tenantId the tenant
 * @param query the filter and paging values, the fiscal year among them
 * @returns the matching page
 */
export function fetchJournal(tenantId: number, query = ''): Promise<Page<JournalRow>> {
  return api.get<Page<JournalRow>>(journalUrl(tenantId, query))
}

/**
 * Walks the hash chain over the whole journal and says whether anything was changed underneath
 * it.
 *
 * <p>Every fiscal year, every posted entry, and no way to narrow it: a run over part of the
 * books carries no statement. It answers while the module is off, and it appends a line to the
 * access log — which is why the screen invalidates {@link accessLogKey} after a run.
 *
 * @param tenantId the tenant
 * @returns what the run found: the figures, the first break and the gaps, without a sentence
 */
export function fetchIntegrity(tenantId: number): Promise<ChainIntegrity> {
  return api.get<ChainIntegrity>(integrityUrl(tenantId))
}

/**
 * One page of the access log: who pulled the books out of this application, and when.
 *
 * <p>Answers while the module is off, like everything else that reads here. <b>The quick search
 * parameter is called `search` and not `q`</b> — the four older accounting lists call it `q`,
 * this one follows the rest of the application (backend ADR-0126).
 *
 * @param tenantId the tenant
 * @param query the filter and paging values, as a query string without the `?`
 * @returns the matching page, newest first unless another order was asked for
 */
export function fetchAccessLog(tenantId: number, query = ''): Promise<Page<AccessLogRow>> {
  return api.get<Page<AccessLogRow>>(accessLogUrl(tenantId, query))
}

/**
 * Stores a draft.
 *
 * <p>Answers 400 where the entry does not balance, has fewer than two lines, sits outside its
 * fiscal year or breaks one of the posting rules. The sentence comes from the backend and names
 * both sums — the screen never writes one of its own.
 *
 * @param tenantId the tenant
 * @param request what somebody typed
 * @returns the stored draft, its lines numbered 1..n
 */
export function createEntry(tenantId: number, request: EntryRequest): Promise<Entry> {
  return api.post<Entry>(entriesUrl(tenantId), request)
}

/**
 * Changes a draft that is not posted yet.
 *
 * @param tenantId the tenant
 * @param entryId the draft
 * @param request what somebody typed
 * @returns the stored draft
 */
export function updateEntry(
  tenantId: number,
  entryId: number,
  request: EntryRequest,
): Promise<Entry> {
  return api.put<Entry>(entryUrl(tenantId, entryId), request)
}

/**
 * Removes a draft. Answers 409 once it is posted — from then on only a counter entry corrects
 * it.
 *
 * @param tenantId the tenant
 * @param entryId the draft
 */
export function deleteEntry(tenantId: number, entryId: number): Promise<void> {
  return api.delete<void>(entryUrl(tenantId, entryId))
}

/**
 * Posts one draft: journal number, chain position, the frozen columns and the tax line.
 *
 * <p>After this nothing about the entry can be changed or removed any more.
 *
 * @param tenantId the tenant
 * @param entryId the draft
 * @returns the entry as it now stands in the journal
 */
export function postEntry(tenantId: number, entryId: number): Promise<Entry> {
  return api.post<Entry>(`${entryUrl(tenantId, entryId)}/post`, {})
}

/**
 * Reverses a posted entry with a counter entry that is posted at once.
 *
 * @param tenantId the tenant
 * @param entryId the posted entry
 * @param request the reason, and the day the counter entry sits on
 * @returns the counter entry
 */
export function reverseEntry(
  tenantId: number,
  entryId: number,
  request: ReversalRequest,
): Promise<Entry> {
  return api.post<Entry>(`${entryUrl(tenantId, entryId)}/reverse`, request)
}

/**
 * How many characters of a reversal reason fit, given the journal number it is written beside.
 *
 * <p>The reason is not stored on its own. The backend builds «Storno zu &lt;Journalnummer&gt;:
 * &lt;Grund&gt;» out of it and writes that sentence to the description of the counter entry and
 * to the text of every one of its lines — two `VARCHAR(200)` columns. So the room is 200 less
 * the prefix, and it shrinks as the journal number grows: 177 characters beside «2026-000045».
 *
 * <p><b>The three constants are copied from `PostingManagement`, not guessed.</b> The mask uses
 * this to stop the typing where the endpoint stops it, so nobody writes two sentences and reads
 * a refusal only after pressing the button. The refusal itself stays where it belongs: this is
 * a convenience, and the backend remains the one that decides.
 *
 * @param entryNumber the journal number of the entry being reversed
 * @returns how many characters the reason may have, never below zero
 */
export function reversalReasonRoom(entryNumber: string): number {
  const room = REVERSAL_TEXT_LIMIT - REVERSAL_PREFIX.length - entryNumber.length
    - REVERSAL_SEPARATOR.length
  return Math.max(0, room)
}

/** `accounting_entry.description` and `accounting_entry_line.text` are both `VARCHAR(200)`. */
const REVERSAL_TEXT_LIMIT = 200
const REVERSAL_PREFIX = 'Storno zu '
const REVERSAL_SEPARATOR = ': '

/**
 * What a posting run would do, before anything is written.
 *
 * <p>The one reading way of this module that answers 409 while the module is off: it writes
 * nothing but it announces a write. `firstNumber` and `lastNumber` come back empty in this
 * stage, so the dialog names no number range (backend ADR-0114).
 *
 * @param tenantId the tenant
 * @param entryIds the drafts that were ticked
 * @returns which would be posted, and why the others would not
 */
export function previewPostRun(
  tenantId: number,
  entryIds: readonly number[],
): Promise<PostRunPreview> {
  const query = listQuery({ entryIds: entryIds.map(String) })
  return api.get<PostRunPreview>(
    `${accountingUrl(tenantId)}/entries/post-run/preview${query === '' ? '' : `?${query}`}`,
  )
}

/**
 * Posts the ticked drafts, one transaction each.
 *
 * <p>The run does not tip over: a draft that cannot be posted lands in `skipped` or `failed`
 * with its sentence, and the others go into the journal all the same.
 *
 * @param tenantId the tenant
 * @param entryIds the drafts that were ticked; empty posts nothing
 * @returns the three result lists
 */
export function runPost(tenantId: number, entryIds: readonly number[]): Promise<PostRunResult> {
  return api.post<PostRunResult>(`${accountingUrl(tenantId)}/entries/post-run`, {
    entryIds: [...entryIds],
  })
}

// --- die Buchungsvorlagen und der Textvorschlag ---------------------------------------------

/**
 * The address a tenant's posting templates are served under, relative to its accounting.
 *
 * <p>Not a screen path like {@link ENTRY_PATH}: templates have no route of their own. They hang
 * off the entry mask, and the two dialogs that maintain them open from its split button.
 */
export const ENTRY_TEMPLATE_PATH = 'entry-templates'

/** How many suggestions the text field asks for. The server caps at the same number. */
export const SUGGESTION_LIMIT = 8

/** From how many characters the text field asks at all. Under it the server answers empty. */
export const SUGGESTION_MINIMUM = 2

/**
 * @param tenantId the tenant
 * @returns the address of its posting templates
 */
export function entryTemplatesUrl(tenantId: number): string {
  return `${accountingUrl(tenantId)}/${ENTRY_TEMPLATE_PATH}`
}

/**
 * @param tenantId the tenant
 * @param templateId the template
 * @returns the address of that one template
 */
export function entryTemplateUrl(tenantId: number, templateId: number): string {
  return `${entryTemplatesUrl(tenantId)}/${templateId}`
}

/**
 * The address of the text suggestions.
 *
 * <p>The term is encoded, so a `%`, an `&` or a space in what somebody typed stays part of the
 * search instead of becoming a second parameter.
 *
 * @param tenantId the tenant
 * @param term what has been typed into the text field so far
 * @param limit how many suggestions to ask for; the server cuts a bigger wish quietly
 * @returns the address of the suggestion endpoint
 */
export function suggestionsUrl(tenantId: number, term: string, limit = SUGGESTION_LIMIT): string {
  return `${accountingUrl(tenantId)}/entries/suggestions`
    + `?q=${encodeURIComponent(term)}&limit=${limit}`
}

/**
 * @param tenantId the tenant
 * @returns the cache key of its template list
 */
export function entryTemplatesKey(tenantId: number): readonly unknown[] {
  return ['accounting-entry-templates', tenantId]
}

/**
 * @param tenantId the tenant
 * @param term the settled term the list was asked for
 * @returns the cache key of one suggestion list
 */
export function suggestionsKey(tenantId: number, term: string): readonly unknown[] {
  return ['accounting-entry-suggestions', tenantId, term]
}

/**
 * Reads the posting templates of one tenant, in menu order.
 *
 * <p>A bare array and no page: a template list is a picking list, and ADR-0026 leaves short
 * holdings unpaginated. It answers while the module is switched off as well.
 *
 * @param tenantId the tenant
 * @returns its templates, each with its lines, its version and its problems
 */
export function fetchEntryTemplates(tenantId: number): Promise<EntryTemplate[]> {
  return api.get<EntryTemplate[]>(entryTemplatesUrl(tenantId))
}

/**
 * Stores a new posting template.
 *
 * <p>It is appended: whatever `sortOrder` the payload names is ignored. The left half of the
 * split button fires the **first** template, so a new one at the top would rehang the main
 * button on every save.
 *
 * @param tenantId the tenant
 * @param request name, description, the two header fields and the lines
 * @returns the stored template, with the place it was given
 */
export function createEntryTemplate(
  tenantId: number,
  request: EntryTemplateRequest,
): Promise<EntryTemplate> {
  return api.post<EntryTemplate>(entryTemplatesUrl(tenantId), request)
}

/**
 * Changes a posting template: its name, its description, its lines or its place in the menu.
 *
 * <p>The payload carries the `version` the list delivered, and that is the whole optimistic
 * lock. A template somebody else changed in the meantime answers 409 rather than overwriting
 * their work; the answer carries the new version for the next `PUT`.
 *
 * @param tenantId the tenant
 * @param templateId the template
 * @param request the whole template — the endpoint replaces what it is given
 * @returns the changed template, with its new version
 */
export function updateEntryTemplate(
  tenantId: number,
  templateId: number,
  request: EntryTemplateRequest,
): Promise<EntryTemplate> {
  return api.put<EntryTemplate>(entryTemplateUrl(tenantId, templateId), request)
}

/**
 * Removes a posting template.
 *
 * <p>The one delete of this module: a template carries no booking date and no journal number,
 * and entries already posted from it stay untouched.
 *
 * @param tenantId the tenant
 * @param templateId the template
 */
export function deleteEntryTemplate(tenantId: number, templateId: number): Promise<void> {
  return api.delete<void>(entryTemplateUrl(tenantId, templateId))
}

/**
 * What has been posted under a text like this before, with the accounts it went to.
 *
 * <p>Only posted entries: the text of a draft is no fact yet, and a typo in an open draft would
 * otherwise be suggested forever — while its author is correcting it.
 *
 * @param tenantId the tenant
 * @param term the settled term; under two characters nothing is asked at all
 * @param limit how many to ask for
 * @returns the suggestions, most used first; empty while the term is too short
 */
export function fetchEntrySuggestions(
  tenantId: number,
  term: string,
  limit = SUGGESTION_LIMIT,
): Promise<EntrySuggestion[]> {
  const needle = term.trim()
  if (needle.length < SUGGESTION_MINIMUM) return Promise.resolve([])
  return api.get<EntrySuggestion[]>(suggestionsUrl(tenantId, needle, limit))
}

// --- was die Erfassungsmaske selbst rechnet ------------------------------------------------

/**
 * One row of the entry grid while it is being typed.
 *
 * <p>The amounts are the raw field values and not numbers: a field somebody is in the middle of
 * typing holds «1'2» for a moment, and turning that into a number would move the caret. The one
 * place they become numbers is {@link entryBalance} and the request builder.
 */
export type EntryDraftRow = {
  /** Identifies the row inside the mask. Never sent — the server numbers the lines. */
  key: number
  accountId: number | null
  /** What stands in the account field, so a half typed number survives a page change too. */
  accountText: string
  debit: string
  credit: string
  taxCodeId: number | null
}

/** What the entry mask keeps while somebody is typing. */
export type EntryDraftState = {
  bookingDate: string
  documentReference: string
  description: string
  rows: EntryDraftRow[]
  /**
   * When it was last rescued, ISO. Written by the mask, read by the banner that offers it back
   * — «zuletzt heute um 14:12». Absent on a state that was never in the rescue store.
   */
  savedAt?: string
}

/**
 * The family of keys the rescued typing state is kept under, without the `webux.` prefix.
 *
 * <p>The tenant id is part of the key and has to be: without it, whoever switches tenant would
 * get the half typed entry of **another business** into their mask — account numbers and
 * amounts included (ADR-0045).
 */
export const ENTRY_DRAFT_PREFIX = 'accounting.draft.'

/**
 * @param tenantId the tenant
 * @returns the key of the rescued typing state, without the `webux.` prefix
 */
export function entryDraftKey(tenantId: number): string {
  return `${ENTRY_DRAFT_PREFIX}${tenantId}`
}

/**
 * The typing state left behind for this tenant, and nothing else.
 *
 * <p>Reading also throws away what was left lying for **every other** tenant, which is what
 * makes a tenant change clear the mask. A value that cannot be read as a state is dropped
 * rather than reported: a rescued draft is a convenience, and a broken one is worth no error
 * message.
 *
 * @param tenantId the tenant the mask is open for
 * @returns what was typed, or null where nothing was left
 */
export function readEntryDraft(tenantId: number): EntryDraftState | null {
  clearSessionFamily(ENTRY_DRAFT_PREFIX, entryDraftKey(tenantId))
  const stored = readSessionText(entryDraftKey(tenantId))
  if (stored === null) return null
  try {
    const state: unknown = JSON.parse(stored)
    return isEntryDraftState(state) ? state : null
  } catch {
    return null
  }
}

/**
 * Whether a parsed value really is a state this mask can open with.
 *
 * <p><b>Parsing is not reading.</b> `JSON.parse` succeeds on anything well formed, and what
 * comes back is handed straight to code that trims strings and walks rows. A stored value of
 * another shape — a tampered key, or a row shape a later version of this file changes — throws
 * inside the `useState` initialiser of the mask, and a throw there means the screen does not
 * open at all. That is the opposite of what the function above promises, and far worse than
 * losing a rescued draft: the rescue is a convenience, the mask is the work.
 *
 * <p>Checked field by field rather than through a schema library: five names and one row shape
 * do not carry a dependency. `savedAt` is let through when absent — it is optional by
 * declaration, and a state without it is what the mask holds before the first rescue.
 */
function isEntryDraftState(value: unknown): value is EntryDraftState {
  if (typeof value !== 'object' || value === null) return false
  const state = value as Partial<EntryDraftState>
  if (typeof state.bookingDate !== 'string') return false
  if (typeof state.documentReference !== 'string') return false
  if (typeof state.description !== 'string') return false
  if (state.savedAt !== undefined && typeof state.savedAt !== 'string') return false
  if (!Array.isArray(state.rows)) return false
  return state.rows.every((row: unknown) => {
    if (typeof row !== 'object' || row === null) return false
    const line = row as Partial<EntryDraftRow>
    return (
      typeof line.key === 'number' &&
      typeof line.accountText === 'string' &&
      typeof line.debit === 'string' &&
      typeof line.credit === 'string' &&
      (line.accountId === null || typeof line.accountId === 'number') &&
      (line.taxCodeId === null || typeof line.taxCodeId === 'number')
    )
  })
}

/**
 * Keeps what is being typed, so a page change does not lose it.
 *
 * @param tenantId the tenant the mask is open for
 * @param state what stands in the mask
 */
export function writeEntryDraft(tenantId: number, state: EntryDraftState): void {
  writeSessionText(entryDraftKey(tenantId), JSON.stringify(state))
}

/**
 * Throws the rescued state away.
 *
 * <p>Called after a successful save. Without it a state stays behind that looks like an unsaved
 * entry, and the next person types the same booking a second time (ADR-0045).
 *
 * @param tenantId the tenant the mask is open for
 */
export function clearEntryDraft(tenantId: number): void {
  clearSessionText(entryDraftKey(tenantId))
}

/** An empty mask: today, no voucher, no text, and two rows, because an entry has two sides. */
export function emptyEntryDraft(today: string): EntryDraftState {
  return {
    bookingDate: today,
    documentReference: '',
    description: '',
    rows: [emptyEntryRow(1), emptyEntryRow(2)],
  }
}

/**
 * @param key the row key
 * @returns a row with nothing in it
 */
export function emptyEntryRow(key: number): EntryDraftRow {
  return { key, accountId: null, accountText: '', debit: '', credit: '', taxCodeId: null }
}

/**
 * The accounts a typed term may mean, by number **or** by name.
 *
 * <p>Somebody types «miete» and gets «6000 Raumaufwand»; somebody types «6000» and gets the
 * same. Accounts that are switched off or that only the closing posts to do not appear at all —
 * **a convenience and no barrier**: the barrier stands in `PostingRules` and in a database guard
 * (ADR-0045).
 *
 * @param accounts the chart as it was read
 * @param term what stands in the field, trimmed
 * @param limit how many to offer at most
 * @returns the matches, by account number
 */
export function searchAccounts(
  accounts: readonly Account[],
  term: string,
  limit = 8,
): Account[] {
  const needle = term.trim().toLowerCase()
  const open = accounts.filter((account) => account.active && account.directPostingAllowed)
  const matching =
    needle === ''
      ? open
      : open.filter(
          (account) =>
            account.accountNumber.toLowerCase().startsWith(needle)
            || account.name.toLowerCase().includes(needle),
        )
  return [...matching]
    .sort((one, other) => one.accountNumber.localeCompare(other.accountNumber))
    .slice(0, limit)
}

/**
 * The two system keys whose hand posting lock depends on the changeover day: the receivables
 * (1100) and the advances (2030). Both are kept by a subsidiary ledger once the documents book
 * themselves (backend ADR-0120, `SystemAccountKey.keptBySubsidiaryLedger`).
 */
const COLLECTIVE_KEYS: readonly string[] = ['DEBITOR_SAMMEL', 'ERHALTENE_ANZAHLUNGEN']

/**
 * Whether an account is closed to hand entries by date rather than for good.
 *
 * @param account the account as the chart was read
 * @returns true for 1100 and 2030 while they are closed to hand postings
 */
export function isCollectiveAccount(account: Account): boolean {
  return !account.directPostingAllowed && COLLECTIVE_KEYS.includes(account.systemKey ?? '')
}

/**
 * The chart as it holds for one booking day: the two collective accounts take a hand entry
 * before `postingStartsOn` and while no day is confirmed, and are closed from that day on.
 *
 * <p>The same three cases as `PostingRules.accountRefusal` and the database guard. Here it only
 * decides what the account picker offers — **a convenience and no barrier**; the server answers
 * with its own sentence where the two disagree.
 *
 * @param accounts the chart as it was read
 * @param bookingDate the day of the entry, `YYYY-MM-DD`
 * @param postingStartsOn the confirmed changeover day, absent where none is
 * @returns the chart with `directPostingAllowed` as it holds on that day
 */
export function accountsForBookingDay(
  accounts: readonly Account[],
  bookingDate: string,
  postingStartsOn?: string | null,
): Account[] {
  const open = !postingStartsOn || (bookingDate !== '' && bookingDate < postingStartsOn)
  return accounts.map((account) =>
    open && isCollectiveAccount(account) ? { ...account, directPostingAllowed: true } : account,
  )
}

/**
 * What the chart of accounts says beside an account closed to hand postings.
 *
 * @param account the account as the chart was read
 * @param postingStartsOn the confirmed changeover day, absent where none is
 * @returns the mark and its explanation; `null` where the account takes hand entries
 */
export function handPostingLock(
  account: Account,
  postingStartsOn?: string | null,
): { label: string; title: string } | null {
  if (account.directPostingAllowed) {
    return null
  }
  if (!isCollectiveAccount(account)) {
    return { label: 'nur fürs System', title: 'nur fürs System — der Abschluss bucht darauf' }
  }
  const why =
    'Dieses Konto wird von den Rechnungen geführt. Eine Handbuchung darauf liesse sich nicht '
    + 'mehr gegen die offenen Posten abstimmen.'
  if (!postingStartsOn) {
    return {
      label: 'noch kein Stichtag',
      title: `${why} Noch kein Stichtag bestätigt; die Sperre greift nicht.`,
    }
  }
  const day = formatDate(postingStartsOn)
  return { label: `ab ${day} gesperrt`, title: `${why} Gesperrt für Handbuchungen ab ${day}.` }
}

/** What the two columns of the grid add up to, and what is missing between them. */
export type EntryBalance = {
  debit: number
  credit: number
  /** Debit minus credit. Zero is the only value the entry may be stored with. */
  difference: number
}

/**
 * Adds the two columns up as they stand in the fields.
 *
 * <p>Counted in whole rappen rather than in francs: adding 0.1 and 0.2 as binary fractions
 * leaves a difference of 0.00000000000000004, which would be shown as 0.00 and be red.
 *
 * <p><b>This is a display and no validation.</b> The server adds the same two columns in
 * `EntryBalance` and is the only one that says «ausgeglichen»; the figure is not sent along
 * (ADR-0045).
 *
 * @param rows the rows as they stand in the mask
 * @returns both sums and the difference between them
 */
export function entryBalance(
  rows: readonly { debit: string; credit: string }[],
): EntryBalance {
  const rappen = (raw: string) => Math.round((parseDecimal(raw) ?? 0) * 100)
  const debit = rows.reduce((sum, row) => sum + rappen(row.debit), 0)
  const credit = rows.reduce((sum, row) => sum + rappen(row.credit), 0)
  return { debit: debit / 100, credit: credit / 100, difference: (debit - credit) / 100 }
}

/**
 * What one line does to its account, in words — the weak read-back of ADR-0045.
 *
 * <p>It stands **at one place only**, under its line in the box «So wird gebucht», and nowhere
 * else: not as a column heading, not as a placeholder, not in the journal. Soll and Haben stay
 * the only vocabulary everywhere else.
 *
 * <p>A `CLOSING` account gets none. It is not in the table the decision names, and the only one
 * shipped cannot be posted to by hand at all.
 *
 * @param accountType the type of the account the line sits on
 * @param side which column carries the amount
 * @returns the sentence without the amount, or undefined where there is nothing to say
 */
export function effectPhrase(
  accountType: AccountType | null | undefined,
  side: 'debit' | 'credit',
): string | undefined {
  if (!accountType) return undefined
  const phrases = EFFECT_PHRASES[accountType]
  return phrases === undefined ? undefined : phrases[side]
}

/** The table of ADR-0045 section 3, and the only place it is written down. */
const EFFECT_PHRASES: Partial<Record<AccountType, { debit: string; credit: string }>> = {
  ASSET: { debit: 'Guthaben steigt um', credit: 'Guthaben sinkt um' },
  LIABILITY: { debit: 'Schuld sinkt um', credit: 'Schuld steigt um' },
  EQUITY: { debit: 'Eigenkapital sinkt um', credit: 'Eigenkapital steigt um' },
  EXPENSE: { debit: 'Aufwand steigt um', credit: 'Aufwand sinkt um' },
  REVENUE: { debit: 'Ertrag sinkt um', credit: 'Ertrag steigt um' },
}

/** What a gross amount falls apart into at one rate. */
export type TaxSplit = { net: number; tax: number }

/**
 * Takes the tax out of a gross amount, the way `TaxSplit.splitOf` does it.
 *
 * <p>Two decimals, half up, and the tax as gross minus net rather than rounded on its own, so
 * the three figures always add up exactly. A rate of zero splits nothing.
 *
 * <p><b>A preview and no calculation of record.</b> The server works the same split out again
 * when the entry is posted, and what it writes is what counts.
 *
 * @param gross what stands in the field
 * @param rate the percentage of the tax code, three decimals
 * @returns the net that stays on the typed account and the tax that moves, or null at rate zero
 */
export function taxSplitOf(gross: number, rate: number): TaxSplit | null {
  if (!Number.isFinite(gross) || !Number.isFinite(rate) || rate === 0) return null
  const grossRappen = Math.round(gross * 100)
  const netRappen = Math.round(grossRappen / (1 + rate / 100))
  const taxRappen = grossRappen - netRappen
  if (taxRappen === 0) return null
  return { net: netRappen / 100, tax: taxRappen / 100 }
}

/** One line of the box «So wird gebucht». */
export type PostingPreviewLine = {
  accountNumber: string
  accountName: string
  accountType: AccountType | null
  side: 'debit' | 'credit'
  amount: number
  /** What the application writes itself: the tax line. It is no input row. */
  generated: boolean
  /** The text the generated line carries, word for word the one the backend writes. */
  text?: string
}

/**
 * The finished entry as posting will write it, tax line included.
 *
 * <p>Mirrors the order of the backend: the typed lines first, in the order they stand, then the
 * generated tax lines. Where a line carries a tax code with a rate, the typed amount shrinks to
 * the net and the tax moves to the tax account **on the same side** — that is what keeps the
 * entry balanced (backend `TaxSplit`).
 *
 * <p><b>«zu Zeile n» counts the lines that are sent, not the rows of the grid.</b>
 * {@link entryRequestOf} leaves out what carries no account, and the backend numbers what
 * arrives 1..n. Counting the grid instead would let an empty row above a taxed one name a line
 * number the journal never shows.
 *
 * @param rows the rows as they stand in the mask
 * @param accounts the chart, to resolve number, name and type
 * @param taxCodes the tax codes of the tenant
 * @returns the lines to show, empty while nothing usable is typed
 */
export function postingPreviewOf(
  rows: readonly EntryDraftRow[],
  accounts: readonly Account[],
  taxCodes: readonly TaxCode[],
): PostingPreviewLine[] {
  const typed: PostingPreviewLine[] = []
  const generated: PostingPreviewLine[] = []
  let lineNumber = 0
  rows.forEach((row) => {
    if (row.accountId === null) return
    lineNumber += 1
    const account = accounts.find((candidate) => candidate.id === row.accountId)
    if (account === undefined) return
    const debit = parseDecimal(row.debit) ?? 0
    const credit = parseDecimal(row.credit) ?? 0
    const side: 'debit' | 'credit' = debit !== 0 ? 'debit' : 'credit'
    const gross = debit !== 0 ? debit : credit
    if (gross === 0) return

    const code = taxCodes.find((candidate) => candidate.id === row.taxCodeId)
    const split = code === undefined ? null : taxSplitOf(gross, code.rate)
    typed.push({
      accountNumber: account.accountNumber,
      accountName: account.name,
      accountType: account.accountType,
      side,
      amount: split === null ? gross : split.net,
      generated: false,
    })
    if (split === null || code === undefined || !code.taxAccountNumber) return
    const taxAccount = accounts.find(
      (candidate) => candidate.accountNumber === code.taxAccountNumber,
    )
    generated.push({
      accountNumber: code.taxAccountNumber,
      accountName: code.taxAccountName ?? '',
      accountType: taxAccount?.accountType ?? null,
      side,
      amount: split.tax,
      generated: true,
      text: `MWST ${code.code} zu Zeile ${lineNumber}`,
    })
  })
  return [...typed, ...generated]
}

/**
 * Turns the mask into what the endpoint takes.
 *
 * <p>Rows without an account and without an amount are left out: the last row of a grid is
 * almost always the empty one somebody stopped typing in.
 *
 * @param state what stands in the mask
 * @returns the payload of `POST /entries` and `PUT /entries/{id}`
 */
export function entryRequestOf(state: EntryDraftState): EntryRequest {
  return {
    bookingDate: state.bookingDate,
    description: state.description,
    documentReference: state.documentReference,
    lines: state.rows
      .filter((row) => row.accountId !== null)
      .map((row) => ({
        accountId: row.accountId as number,
        debit: parseDecimal(row.debit),
        credit: parseDecimal(row.credit),
        taxCodeId: row.taxCodeId,
      })),
  }
}

// --- der Jahresabschluss -------------------------------------------------------------------

/**
 * Path of the year-end run within the application.
 *
 * <p>Its own screen and not a tab of the fiscal year list: the close is a run of thirteen steps
 * in one transaction, asked for through a wizard of its own over three, and a tab that opened
 * one would hide it behind a list of years.
 */
export const CLOSING_PATH = '/buchhaltung/abschluss'

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns address of the closing preview
 */
export function closingPreviewUrl(tenantId: number, fiscalYearId: number): string {
  return `${accountingUrl(tenantId)}/fiscal-years/${fiscalYearId}/closing/preview`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns address of the run itself, and of what it left behind
 */
export function closingUrl(tenantId: number, fiscalYearId: number): string {
  return `${accountingUrl(tenantId)}/fiscal-years/${fiscalYearId}/closing`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns address of the reopening
 */
export function reopenUrl(tenantId: number, fiscalYearId: number): string {
  return `${accountingUrl(tenantId)}/fiscal-years/${fiscalYearId}/reopen`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns address of the trail of one fiscal year
 */
export function yearLogUrl(tenantId: number, fiscalYearId: number): string {
  return `${accountingUrl(tenantId)}/fiscal-years/${fiscalYearId}/log`
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns cache key of the closing preview
 */
export function closingPreviewKey(tenantId: number, fiscalYearId: number): readonly unknown[] {
  return ['accounting-closing-preview', tenantId, fiscalYearId]
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns cache key of what a close left behind
 */
export function closingKey(tenantId: number, fiscalYearId: number): readonly unknown[] {
  return ['accounting-closing', tenantId, fiscalYearId]
}

/**
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns cache key of the trail of one fiscal year
 */
export function yearLogKey(tenantId: number, fiscalYearId: number): readonly unknown[] {
  return ['accounting-year-log', tenantId, fiscalYearId]
}

/**
 * What the close of one year would do, before anything is written.
 *
 * <p>Needs `ACCOUNTING_CLOSE` and not the read right: it serves the closing wizard alone and
 * shares its right. It writes no entry and moves no state.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year that would be closed
 * @returns the ten findings, the accrual accounts, the figures and the following year
 */
export function fetchClosingPreview(
  tenantId: number,
  fiscalYearId: number,
): Promise<ClosingPreview> {
  return api.get<ClosingPreview>(closingPreviewUrl(tenantId, fiscalYearId))
}

/**
 * Closes one fiscal year: the two closing entries, the carry forward and the state.
 *
 * <p>Needs `ACCOUNTING_CLOSE`. A refusal answers 400 and carries all ten findings under
 * `checks`, so the wizard keeps its list rather than showing «geht nicht».
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year to close
 * @param body the accrual confirmation and where the result is carried
 * @returns the journal numbers, the following year and what was carried
 */
export function closeFiscalYear(
  tenantId: number,
  fiscalYearId: number,
  body: ClosingRequest,
): Promise<ClosingResult> {
  return api.post<ClosingResult>(closingUrl(tenantId, fiscalYearId), body)
}

/**
 * Opens a closed year again, with counter entries and a compulsory reason.
 *
 * <p>Needs `ACCOUNTING_CLOSE`. Nothing is deleted: the closing entries stay in the journal and
 * carry a counter entry each (OR Art. 958f).
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year to open again
 * @param reason why, in the words of the person doing it
 * @returns the journal numbers of the counter entries
 */
export function reopenFiscalYear(
  tenantId: number,
  fiscalYearId: number,
  reason: string,
): Promise<ReopenResult> {
  return api.post<ReopenResult>(reopenUrl(tenantId, fiscalYearId), { reason })
}

/**
 * What the close of one year did, and the trail beside it.
 *
 * <p>Answers while the module is off, like everything that reads here (OR Art. 958f), and
 * answers for an open year as well — then without entries.
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns the state, the result, the entries of the run and the history of the year
 */
export function fetchClosing(tenantId: number, fiscalYearId: number): Promise<ClosingSummary> {
  return api.get<ClosingSummary>(closingUrl(tenantId, fiscalYearId))
}

/**
 * What has happened to one fiscal year, newest first.
 *
 * <p>Answers while the module is off, and that is not an oversight: it is the trail that says
 * the module **was** switched off (GeBüV Art. 6 Abs. 1).
 *
 * @param tenantId the tenant
 * @param fiscalYearId the year
 * @returns its history, newest first
 */
export function fetchYearLog(tenantId: number, fiscalYearId: number): Promise<YearLogLine[]> {
  return api.get<YearLogLine[]>(yearLogUrl(tenantId, fiscalYearId))
}

/**
 * The findings a refused close carried, out of the `ProblemDetail` of the answer.
 *
 * <p><b>The refusal carries all ten and not only the red ones</b>, so the wizard shows the same
 * list before and after the attempt. Anything that is not a list of findings gives an empty
 * one — a network failure and a 500 have no findings, and a screen that read a `detail` as a
 * check would show a sentence in a column of ticks.
 *
 * @param error whatever the call threw
 * @returns the ten findings, or an empty list where the failure carries none
 */
export function closingChecksOf(error: unknown): ClosingCheck[] {
  const details = error instanceof ApiError ? error.details : undefined
  const checks = (details as { checks?: unknown } | null | undefined)?.checks
  if (!Array.isArray(checks)) {
    return []
  }
  return checks.filter(
    (check): check is ClosingCheck =>
      typeof check === 'object' &&
      check !== null &&
      typeof (check as ClosingCheck).step === 'string' &&
      typeof (check as ClosingCheck).message === 'string',
  )
}

/**
 * The findings that stop the run, out of all ten.
 *
 * <p>The wizard shows every finding and puts these at the top: a list of ten in which the one
 * that matters sits seventh is a list nobody reads to the end.
 *
 * @param checks the ten findings
 * @returns the ones that block, in the order of the run
 */
export function blockingChecks(checks: ClosingCheck[]): ClosingCheck[] {
  return checks.filter((check) => check.blocking && !check.passed)
}

/**
 * What one line of the trail says, in words.
 *
 * <p>The event and the state are two columns in the database and one sentence on the screen:
 * «Abgeschlossen» reads better than «STATUS · CLOSED», and a reader of a history is not reading
 * an enum.
 *
 * @param line one line of the trail
 * @returns what happened, in German
 */
export function yearLogLabel(line: YearLogLine): string {
  if (line.event === 'MODULE_ON') {
    return 'Buchhaltung eingeschaltet'
  }
  if (line.event === 'MODULE_OFF') {
    return 'Buchhaltung abgeschaltet'
  }
  if (line.event === 'ACCRUALS') {
    return 'Abgrenzungen bestätigt'
  }
  return line.status ? FISCAL_YEAR_STATUS[line.status] : 'Zustand geändert'
}

/**
 * What `PUT /settings` takes.
 *
 * <p><b>Every value left out stays as it is</b>, and clearing the posting lock is said outright.
 * Three screens write this row — the state screen, and steps 1 and 3 of the setup wizard — and
 * each knows one field of it; a missing field read as «leeren» would let step 3 lift the bolt on
 * its way past.
 */
export type AccountingSettingsUpdate = {
  postingsLockedUntil?: string | null
  clearPostingsLock?: boolean
  equityLayout?: EquityLayout
  postingStartsOn?: string
  /**
   * Takes the changeover day off again.
   *
   * <p>Step 3 sets it to undo its own first call when the opening entry that follows is refused:
   * the day and the entry are two writes, and a day left behind without an entry would tell
   * `GET /setup-state` that the setup is finished — which would take the only way back to that
   * step away.
   */
  clearPostingStartsOn?: boolean
  /**
   * The account a document line falls back to when its product names none — step 2 of the
   * chain (backend ADR-0127). Left out, the stored default stays as it is.
   */
  defaultRevenueAccountNo?: string
  /**
   * Takes the default away again, so the chain walks on to the system account.
   *
   * <p>Said with a flag and not with an absence, like the two above it: a screen that does not
   * know this field sends neither key, and an absence read as «leeren» would let it wipe the
   * default on its way past.
   */
  clearDefaultRevenueAccountNo?: boolean
}

/**
 * Writes the settings of the bookkeeping.
 *
 * <p>Needs `ACCOUNTING_CONFIGURE`. `posting_starts_on` travels through here and nowhere else:
 * the opening entry derives its booking date from it, and two writers for the same date would be
 * a second truth.
 *
 * @param tenantId the tenant
 * @param body the fields to write
 * @returns the stored settings
 */
export function updateAccountingSettings(
  tenantId: number,
  body: AccountingSettingsUpdate,
): Promise<AccountingSettings> {
  return api.put<AccountingSettings>(accountingSettingsUrl(tenantId), body)
}
