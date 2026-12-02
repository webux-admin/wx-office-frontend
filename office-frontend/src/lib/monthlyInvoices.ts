import { UnauthorizedError, api } from './api'
import { formatDurationShort } from './duration'
import { formatDate, toIsoDate } from './format'
import { MODULE_NAMES, type LicensedModuleCode } from './modules'
import { originState } from './origin'
import { INVOICE_KIND } from './salesDocument'
import {
  SKIP_REASON_LABELS,
  SUBSCRIPTION_MODULE,
  SUBSCRIPTION_RIGHTS,
  isCompleteMonth,
  subscriptionRunsUrl,
} from './subscription'
import { billingRunPreviewUrl, billingRunUrl, billingWorklistUrl } from './timeBilling'
import { TIMETRACKING_MODULE, TIMETRACKING_RIGHTS } from './timetracking'
import type {
  DeliveryNoteBillingPreview,
  DeliveryNoteBillingPreviewLine,
  DeliveryNoteBillingRequest,
  DeliveryNoteBillingResult,
  SubscriptionCollectingDraft,
  SubscriptionContractPlan,
  SubscriptionCurrencyTotal,
  SubscriptionPreview,
  SubscriptionRunRequest,
  SubscriptionRunResult,
  SubscriptionSkippedPeriod,
  TimeBillingRunPreviewLine,
  TimeBillingRunRequest,
  TimeBillingRunResult,
  TimeBillingRunTarget,
  TimeWorklistLine,
} from './types'

/**
 * «Monatsrechnungen»: one screen over the three runs that fill the collecting draft of a month —
 * the subscription run, the Lieferscheine and the time (#151, backend ADR-0172 to ADR-0178,
 * frontend ADR-0098).
 *
 * <p>The three previews are the backend's and stay three requests; this file only puts them side
 * by side per customer, as #147 decided against a merged preview in the backend. The one thing
 * added up here is what the customer row shows as its sum: amounts the backend sent, per currency,
 * to the rappen — never across currencies, and never in place of the total of the draft.
 */

/** Path of the screen within the application. */
export const MONTHLY_INVOICES_PATH = '/monatsrechnungen'

/** The way back from a draft or a contract opened on the screen. */
export const MONTHLY_INVOICES_ORIGIN = originState(MONTHLY_INVOICES_PATH, 'Monatsrechnungen')

/** The three parts of a monthly invoice, in the order the run writes them. */
export type MonthlyInvoicePart = 'SUBSCRIPTION' | 'DELIVERY_NOTES' | 'TIMES'

/**
 * The parts in the order they run: first the periods of the contracts, then the Lieferscheine,
 * then the time (#147). The draft carries its sections in this order.
 */
export const MONTHLY_INVOICE_PARTS: readonly MonthlyInvoicePart[] = [
  'SUBSCRIPTION',
  'DELIVERY_NOTES',
  'TIMES',
]

/** What a part needs: every right of the list, and the module where it has one. */
export type MonthlyInvoicePartAccess = {
  permissions: readonly string[]
  module?: LicensedModuleCode
}

/**
 * The rights and switches of each part, as its two endpoints ask for them: the preview reads and
 * the run writes, so a part needs both rights. The Lieferscheine have no switch — `document`
 * cannot be switched off.
 */
export const MONTHLY_INVOICE_PART_ACCESS: Record<MonthlyInvoicePart, MonthlyInvoicePartAccess> = {
  SUBSCRIPTION: {
    permissions: [SUBSCRIPTION_RIGHTS.read, SUBSCRIPTION_RIGHTS.run],
    module: SUBSCRIPTION_MODULE,
  },
  DELIVERY_NOTES: { permissions: [INVOICE_KIND.rights.read, INVOICE_KIND.rights.write] },
  TIMES: {
    permissions: [TIMETRACKING_RIGHTS.bill, INVOICE_KIND.rights.write],
    module: TIMETRACKING_MODULE,
  },
}

/** What each part is called in a column, a list and a button. */
export const MONTHLY_INVOICE_PART_LABELS: Record<MonthlyInvoicePart, string> = {
  SUBSCRIPTION: 'Abo',
  DELIVERY_NOTES: 'Lieferscheine',
  TIMES: 'Zeiten',
}

/**
 * Why a part is missing from the screen of this session.
 *
 * <p>The module is asked before the rights, as `RequireTenant` does: a right granted long ago
 * says nothing while the tenant does not run the module.
 *
 * @param part the part
 * @param can answers whether the session holds a right
 * @param runs answers whether the tenant runs a module
 * @returns `null` when the part is there, else one sentence, for example «Das Abo fehlt: Abo-Lauf
 *          ist für diesen Mandanten nicht eingeschaltet.»
 */
export function partMissingReason(
  part: MonthlyInvoicePart,
  can: (permission: string) => boolean,
  runs: (module: LicensedModuleCode) => boolean,
): string | null {
  const access = MONTHLY_INVOICE_PART_ACCESS[part]
  const head = PART_SUBJECTS[part]
  if (access.module !== undefined && !runs(access.module)) {
    return `${head}: ${MODULE_NAMES[access.module]} ist für diesen Mandanten nicht eingeschaltet.`
  }
  const missing = access.permissions.filter((permission) => !can(permission))
  if (missing.length === 0) return null
  return missing.length === 1
    ? `${head}: dazu fehlt das Recht ${missing[0]}.`
    : `${head}: dazu fehlen die Rechte ${listed(missing)}.`
}

/** How the sentence of a missing part begins; «Lieferscheine» and «Zeiten» are plural. */
const PART_SUBJECTS: Record<MonthlyInvoicePart, string> = {
  SUBSCRIPTION: 'Das Abo fehlt',
  DELIVERY_NOTES: 'Die Lieferscheine fehlen',
  TIMES: 'Die Zeiten fehlen',
}

/**
 * @param can answers whether the session holds a right
 * @param runs answers whether the tenant runs a module
 * @returns the parts this session may preview and run, in the order they run; the screen shows
 *          only with at least one
 */
export function availableParts(
  can: (permission: string) => boolean,
  runs: (module: LicensedModuleCode) => boolean,
): MonthlyInvoicePart[] {
  return MONTHLY_INVOICE_PARTS.filter((part) => partMissingReason(part, can, runs) === null)
}

// --- the head ------------------------------------------------------------------------

/**
 * @param today the day the screen opens on
 * @returns the month before it, `yyyy-MM`: the month a monthly invoice is written for
 */
export function previousMonth(today: Date = new Date()): string {
  const before = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  return `${before.getFullYear()}-${String(before.getMonth() + 1).padStart(2, '0')}`
}

/**
 * @param month a month, `yyyy-MM`
 * @returns its last day, `yyyy-MM-dd` — «2028-02-29» in a leap year; an empty string for no
 *          complete month
 */
export function lastDayOfMonth(month: string): string {
  if (!isCompleteMonth(month)) return ''
  const [year, number] = month.split('-').map(Number)
  return toIsoDate(new Date(year, number, 0))
}

/**
 * The lower bound of the Lieferscheine the screen opens with: twelve months up to the end of the
 * billing month, so a Lieferschein passed over for good stops standing in every preview
 * (backend ADR-0175, ADR-0178).
 *
 * @param month the billing month, `yyyy-MM`
 * @returns the first day of the month eleven months before, «2025-12-01» for «2026-11»; an
 *          empty string for no complete month
 */
export function deliveryNotesFromOf(month: string): string {
  if (!isCompleteMonth(month)) return ''
  const [year, number] = month.split('-').map(Number)
  return toIsoDate(new Date(year, number - 12, 1))
}

/** How far from today an invoice date may lie before the screen says something. */
export const INVOICE_DATE_WARNING_DAYS = 31

/**
 * A word about an invoice date that is allowed but unusual. Nothing is refused: the draft takes
 * any date, and a closed period is refused when it is issued (backend ADR-0178).
 *
 * @param invoiceDate the invoice date, `yyyy-mm-dd`
 * @param month the billing month, `yyyy-MM`
 * @param today the day the screen is open on
 * @returns the sentence, or `null` for a usual date or one not yet typed in full
 */
export function invoiceDateWarning(
  invoiceDate: string,
  month: string,
  today: Date = new Date(),
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) return null
  if (isCompleteMonth(month) && invoiceDate < `${month}-01`) {
    return `Das Rechnungsdatum ${formatDate(invoiceDate)} liegt vor dem Abrechnungsmonat.`
  }
  const [year, number, day] = invoiceDate.split('-').map(Number)
  const date = Date.UTC(year, number - 1, day)
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const days = Math.round(Math.abs(date - now) / 86_400_000)
  if (days <= INVOICE_DATE_WARNING_DAYS) return null
  return date > now
    ? `Das Rechnungsdatum ${formatDate(invoiceDate)} liegt mehr als einen Monat in der Zukunft.`
    : `Das Rechnungsdatum ${formatDate(invoiceDate)} liegt mehr als einen Monat zurück.`
}

/** What the head of the screen holds, as typed. */
export type MonthlyInvoiceHead = {
  /** The billing month, `yyyy-MM`. */
  month: string
  /** The last day of Lieferscheine and time, `yyyy-mm-dd`. */
  until: string
  /** The first delivery date looked at, `yyyy-mm-dd`; empty for every Lieferschein. */
  from: string
  /** The date of a new collecting draft, `yyyy-mm-dd`. */
  invoiceDate: string
}

/**
 * @param today the day the screen opens on
 * @returns the head as the screen opens: the month before, its last day, twelve months of
 *          Lieferscheine and today as the invoice date
 */
export function defaultHead(today: Date = new Date()): MonthlyInvoiceHead {
  const month = previousMonth(today)
  return headForMonth(month, toIsoDate(today))
}

/**
 * @param month the month chosen
 * @param invoiceDate the invoice date, kept from before
 * @returns the head for another month: its last day and its twelve months of Lieferscheine
 */
export function headForMonth(month: string, invoiceDate: string): MonthlyInvoiceHead {
  return { month, until: lastDayOfMonth(month), from: deliveryNotesFromOf(month), invoiceDate }
}

// --- addresses, keys and the three previews -------------------------------------------

/**
 * @param tenantId the tenant
 * @returns key every query of the screen starts with, so a run refreshes them together
 */
export function monthlyInvoicesKey(tenantId: number): readonly unknown[] {
  return ['monthly-invoices', tenantId]
}

/**
 * @param tenantId the tenant
 * @returns address of the run over the Lieferscheine, and below it of its preview
 */
export function deliveryNoteBillingUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/delivery-note-billing`
}

/**
 * The subscription part of the month, collected per customer and currency. Writes nothing.
 *
 * @param tenantId the tenant
 * @param month the billing month, `yyyy-MM`
 * @returns the preview of every customer; the choice happens on the screen
 */
export function fetchSubscriptionPart(
  tenantId: number,
  month: string,
): Promise<SubscriptionPreview> {
  return api.get<SubscriptionPreview>(
    `${subscriptionRunsUrl(tenantId)}/preview?month=${encodeURIComponent(month)}&collect=true`,
  )
}

/**
 * The Lieferscheine of the month. Writes nothing.
 *
 * @param tenantId the tenant
 * @param head the month, the cut-off and the lower bound
 * @returns the preview of every customer with an open Lieferschein
 */
export function fetchDeliveryNotePart(
  tenantId: number,
  head: Pick<MonthlyInvoiceHead, 'month' | 'until' | 'from'>,
): Promise<DeliveryNoteBillingPreview> {
  const query = new URLSearchParams({ month: head.month, until: head.until })
  if (head.from !== '') query.set('from', head.from)
  return api.get<DeliveryNoteBillingPreview>(
    `${deliveryNoteBillingUrl(tenantId)}/preview?${query.toString()}`,
  )
}

/** The time of the month: the rows of the worklist, and what the run would write for each. */
export type MonthlyTimePart = {
  worklist: TimeWorklistLine[]
  lines: TimeBillingRunPreviewLine[]
}

/** The most rows one billing run takes (backend `TimeBillingRun.MAX_TARGETS`). */
export const MAX_TIME_ROWS = 200

/**
 * Cuts the rows of a run into requests the backend takes, every customer whole: the rows of a
 * customer draw on the time of his contracts one after the other, and only within one request.
 *
 * @param targets the rows, in the order of the worklist
 * @param size the most rows per request
 * @returns the requests' rows; a customer with more rows than fit is cut where he must be
 */
export function timeTargetChunks(
  targets: readonly TimeBillingRunTarget[],
  size: number = MAX_TIME_ROWS,
): TimeBillingRunTarget[][] {
  const byCustomer = new Map<number, TimeBillingRunTarget[]>()
  for (const target of targets) {
    byCustomer.set(target.partnerId, [...(byCustomer.get(target.partnerId) ?? []), target])
  }
  const chunks: TimeBillingRunTarget[][] = []
  let current: TimeBillingRunTarget[] = []
  for (const rows of byCustomer.values()) {
    if (current.length > 0 && current.length + rows.length > size) {
      chunks.push(current)
      current = []
    }
    for (const row of rows) {
      if (current.length === size) {
        chunks.push(current)
        current = []
      }
      current.push(row)
    }
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

/**
 * @param worklist rows of the worklist
 * @returns them as the targets of a run, in their order
 */
export function timeTargetsOf(worklist: readonly TimeWorklistLine[]): TimeBillingRunTarget[] {
  return worklist.map((line) => ({ partnerId: line.partnerId, projectId: line.projectId ?? null }))
}

/**
 * The time of the month: the worklist up to the cut-off, then the preview of a run collecting in
 * the month over all of its rows. Writes nothing.
 *
 * @param tenantId the tenant
 * @param head the month and the cut-off
 * @returns the rows and their preview; no preview is asked for an empty worklist
 */
export async function fetchTimePart(
  tenantId: number,
  head: Pick<MonthlyInvoiceHead, 'month' | 'until'>,
): Promise<MonthlyTimePart> {
  const worklist = await api.get<TimeWorklistLine[]>(billingWorklistUrl(tenantId, head.until))
  const lines: TimeBillingRunPreviewLine[] = []
  for (const targets of timeTargetChunks(timeTargetsOf(worklist))) {
    const request: TimeBillingRunRequest = { until: head.until, targets, collectMonth: head.month }
    lines.push(...(await api.post<TimeBillingRunPreviewLine[]>(billingRunPreviewUrl(tenantId), request)))
  }
  return { worklist, lines }
}

// --- one row per customer -------------------------------------------------------------

/** What the subscription preview holds for one customer. */
export type SubscriptionShare = {
  /** The contracts with something due, in the order of the preview. */
  contracts: SubscriptionContractPlan[]
  /** His collecting drafts, one per currency. */
  drafts: SubscriptionCollectingDraft[]
  /** The periods the run leaves out, with the reason. */
  skipped: SubscriptionSkippedPeriod[]
  /** Sentences about his contracts, the contract number in front. */
  notices: string[]
}

/** One customer of the month, with what each part would write for him. */
export type MonthlyCustomer = {
  partnerId: number
  customerName: string
  /** `null` where the part has nothing for him or is not on the screen. */
  subscription: SubscriptionShare | null
  deliveryNotes: DeliveryNoteBillingPreviewLine[] | null
  times: TimeBillingRunPreviewLine[] | null
  /** Why a preview could not read him, in the words of the backend. */
  failures: string[]
}

/** The three previews as they came back; a part that is not on the screen is absent. */
export type MonthlyPreviews = {
  subscription?: SubscriptionPreview
  deliveryNotes?: DeliveryNoteBillingPreview
  times?: MonthlyTimePart
}

/**
 * Puts the three previews side by side, one row per customer, by name.
 *
 * <p>Nothing is worked out anew: each part keeps the lines its preview sent. A customer only
 * skipped or refused is listed too, so the reason can be read.
 *
 * @param previews the previews of the parts on the screen
 * @returns the customers, by name in Swiss German order
 */
export function mergePreviews(previews: MonthlyPreviews): MonthlyCustomer[] {
  const customers = new Map<number, MonthlyCustomer>()
  const customerOf = (partnerId: number, name: string | null | undefined): MonthlyCustomer => {
    const known = customers.get(partnerId)
    if (known !== undefined) {
      if (known.customerName === '' && name) known.customerName = name
      return known
    }
    const created: MonthlyCustomer = {
      partnerId,
      customerName: name ?? '',
      subscription: null,
      deliveryNotes: null,
      times: null,
      failures: [],
    }
    customers.set(partnerId, created)
    return created
  }

  for (const contract of previews.subscription?.contracts ?? []) {
    const skipped = worthReading(contract.skipped)
    if (contract.lines.length === 0 && skipped.length === 0 && contract.notices.length === 0) {
      continue
    }
    const share = subscriptionShareOf(customerOf(contract.partnerId, contract.customerName))
    if (contract.lines.length > 0) share.contracts.push(contract)
    share.skipped.push(...skipped)
    share.notices.push(...contract.notices.map((notice) => `${contract.contractNumber}: ${notice}`))
  }
  for (const draft of previews.subscription?.drafts ?? []) {
    subscriptionShareOf(customerOf(draft.partnerId, draft.customerName)).drafts.push(draft)
  }
  for (const line of previews.deliveryNotes?.lines ?? []) {
    const customer = customerOf(line.partnerId, line.customerName)
    customer.deliveryNotes = [...(customer.deliveryNotes ?? []), line]
  }
  for (const failure of previews.deliveryNotes?.failed ?? []) {
    customerOf(failure.partnerId, null).failures.push(`Lieferscheine: ${failure.message}`)
  }
  const worklist = previews.times?.worklist ?? []
  for (const line of previews.times?.lines ?? []) {
    const row = worklist.find(
      (candidate) =>
        candidate.partnerId === line.partnerId &&
        (candidate.projectId ?? null) === (line.projectId ?? null),
    )
    const customer = customerOf(line.partnerId, line.customerName ?? row?.customerName)
    customer.times = [...(customer.times ?? []), line]
  }

  return [...customers.values()]
    .map((customer) => ({
      ...customer,
      customerName: customer.customerName || `Kunde ${customer.partnerId}`,
    }))
    .sort((left, right) => left.customerName.localeCompare(right.customerName, 'de-CH'))
}

/**
 * The skipped periods somebody should know about. A month with only inclusive positions leaves
 * nothing unbilled, and the hours count all the same: a customer with a yearly price would stand
 * on the list eleven months a year for no reason (backend ADR-0180). The subscription run names
 * them on its own screen.
 */
function worthReading(
  skipped: readonly SubscriptionSkippedPeriod[],
): SubscriptionSkippedPeriod[] {
  return skipped.filter((period) => period.reason !== 'ONLY_INCLUSIVE')
}

function subscriptionShareOf(customer: MonthlyCustomer): SubscriptionShare {
  if (customer.subscription === null) {
    customer.subscription = { contracts: [], drafts: [], skipped: [], notices: [] }
  }
  return customer.subscription
}

/**
 * @param customer a row of the month
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @returns the Lieferscheine the run would write for him: takeable and not taken off
 */
export function deliveryNotesTaken(
  customer: MonthlyCustomer,
  deselectedNotes: ReadonlySet<number>,
): DeliveryNoteBillingPreviewLine[] {
  return (customer.deliveryNotes ?? []).filter(
    (line) => line.refusal == null && !deselectedNotes.has(line.deliveryNoteId),
  )
}

/**
 * @param customer a row of the month
 * @returns the rows of his time that write something
 */
export function timeLinesBilled(customer: MonthlyCustomer): TimeBillingRunPreviewLine[] {
  return (customer.times ?? []).filter((line) => line.refusal == null && line.entries > 0)
}

/**
 * @param customer a row of the month
 * @returns his contracts with something due, whatever their currency
 */
export function subscriptionContractsDue(customer: MonthlyCustomer): SubscriptionContractPlan[] {
  return customer.subscription?.contracts ?? []
}

/**
 * @param customer a row of the month
 * @returns his collecting drafts of the subscription the run can write: not one that lacks an
 *          exchange rate — the run skips its contracts, and they stay due (backend ADR-0178)
 */
export function subscriptionDraftsWritten(customer: MonthlyCustomer): SubscriptionCollectingDraft[] {
  return (customer.subscription?.drafts ?? []).filter((draft) => !draft.needsExchangeRate)
}

/**
 * @param customer a row of the month
 * @returns his contracts with something due whose draft can be written
 */
export function subscriptionContractsBilled(customer: MonthlyCustomer): SubscriptionContractPlan[] {
  const currencies = new Set(subscriptionDraftsWritten(customer).map((draft) => draft.currency))
  return (customer.subscription?.contracts ?? []).filter(
    (contract) => contract.currency != null && currencies.has(contract.currency),
  )
}

/**
 * @param customer a row of the month
 * @returns true when a contract of his waits for a collecting draft with a rate
 */
export function subscriptionNeedsRate(customer: MonthlyCustomer): boolean {
  return (customer.subscription?.drafts ?? []).some((draft) => draft.needsExchangeRate)
}

/**
 * Whether the run has something for the customer, so his row can be ticked.
 *
 * <p>A contract waiting for a rate counts: the run takes the customer, skips the contract with
 * the reason, and the month is covered (backend ADR-0178).
 *
 * @param customer a row of the month
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @returns true when at least one part has something due for him
 */
export function isBillable(
  customer: MonthlyCustomer,
  deselectedNotes: ReadonlySet<number>,
): boolean {
  return (
    subscriptionContractsDue(customer).length > 0 ||
    deliveryNotesTaken(customer, deselectedNotes).length > 0 ||
    timeLinesBilled(customer).length > 0
  )
}

/** Adds amounts per currency to the rappen, in the order the currencies first come. */
function sumPerCurrency(
  amounts: readonly { currency: string | null | undefined; amount: number }[],
): SubscriptionCurrencyTotal[] {
  const rappen = new Map<string, number>()
  for (const { currency, amount } of amounts) {
    if (!currency) continue
    rappen.set(currency, (rappen.get(currency) ?? 0) + Math.round(amount * 100))
  }
  return [...rappen.entries()].map(([currency, sum]) => ({ currency, amount: sum / 100 }))
}

/**
 * @param customer a row of the month
 * @returns what his contracts come to without VAT, per currency, as the preview sums them per
 *          draft — a price including VAT is split as the draft will split it (backend ADR-0178)
 */
export function subscriptionAmounts(customer: MonthlyCustomer): SubscriptionCurrencyTotal[] {
  return sumPerCurrency(
    subscriptionDraftsWritten(customer).map((draft) => ({
      currency: draft.currency,
      amount: draft.totalNet,
    })),
  )
}

/**
 * @param customer a row of the month
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @returns what his Lieferscheine come to without VAT, per currency
 */
export function deliveryNoteAmounts(
  customer: MonthlyCustomer,
  deselectedNotes: ReadonlySet<number>,
): SubscriptionCurrencyTotal[] {
  return sumPerCurrency(
    deliveryNotesTaken(customer, deselectedNotes).map((line) => ({
      currency: line.currency,
      amount: line.totalNet,
    })),
  )
}

/**
 * @param customer a row of the month
 * @returns what his time comes to without VAT, per currency
 */
export function timeAmounts(customer: MonthlyCustomer): SubscriptionCurrencyTotal[] {
  return sumPerCurrency(
    timeLinesBilled(customer).map((line) => ({ currency: line.currency, amount: line.totalNet })),
  )
}

/**
 * @param customer a row of the month
 * @returns the minutes his time puts on the draft: charged, and included in a contract
 */
export function timeMinutes(customer: MonthlyCustomer): { billed: number; included: number } {
  return timeLinesBilled(customer).reduce(
    (sum, line) => ({
      billed: sum.billed + line.billedMinutes,
      included: sum.included + line.includedMinutes,
    }),
    { billed: 0, included: 0 },
  )
}

/**
 * The sum of the row: the three parts per currency, each without VAT as its preview says it;
 * the total with VAT stands on the draft (frontend ADR-0098).
 *
 * @param customer a row of the month
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @returns one sum per currency, the currencies in the order the parts run
 */
export function customerTotals(
  customer: MonthlyCustomer,
  deselectedNotes: ReadonlySet<number>,
): SubscriptionCurrencyTotal[] {
  return sumPerCurrency([
    ...subscriptionAmounts(customer),
    ...deliveryNoteAmounts(customer, deselectedNotes),
    ...timeAmounts(customer),
  ])
}

/**
 * @param customer a row of the month
 * @returns the collecting drafts of the month that are there already, by id — they take the new
 *          sections under what they hold and keep their date
 */
export function existingDraftIds(customer: MonthlyCustomer): number[] {
  const ids = [
    ...(customer.subscription?.drafts ?? []).map((draft) => draft.documentId),
    ...(customer.deliveryNotes ?? []).map((line) => line.documentId),
    ...(customer.times ?? []).map((line) => line.documentId),
  ].filter((id): id is number => id != null)
  return [...new Set(ids)]
}

/**
 * What to read before the run, short, in the order the parts run.
 *
 * <p>Two currencies are said here because no single preview sees them all: a Lieferschein in
 * euros and time in francs meet only on this screen. The sentences of the backends follow as
 * they came, each once.
 *
 * @param customer a row of the month
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @returns the notices; empty for none
 */
export function customerNotices(
  customer: MonthlyCustomer,
  deselectedNotes: ReadonlySet<number>,
): string[] {
  const notices: string[] = []
  const currencies = customerTotals(customer, deselectedNotes).map((total) => total.currency)
  if (currencies.length > 1) notices.push(invoicesText(currencies))
  if (existingDraftIds(customer).length > 0) {
    notices.push('Sammelentwurf vorhanden: neue Teile kommen darunter, sein Rechnungsdatum bleibt.')
  }
  const subscription = customer.subscription
  if (subscription !== null) {
    notices.push(...subscription.drafts.flatMap((draft) => draft.notices), ...subscription.notices)
    if (subscription.skipped.length > 0) {
      notices.push(`Abo: ${periodCountText(subscription.skipped.length)} übersprungen.`)
    }
  }
  const refusedNotes = (customer.deliveryNotes ?? []).filter((line) => line.refusal != null)
  notices.push(...(customer.deliveryNotes ?? []).flatMap((line) => line.notices))
  if (refusedNotes.length > 0) {
    notices.push(`Lieferscheine: ${deliveryNoteCountText(refusedNotes.length)} übersprungen.`)
  }
  notices.push(...(customer.times ?? []).flatMap((line) => line.notices))
  const leftOpen = (customer.times ?? []).reduce((sum, line) => sum + line.skipped.length, 0)
  if (leftOpen > 0) {
    notices.push(`Zeiten: ${entryCountText(leftOpen)} ${leftOpen === 1 ? 'bleibt' : 'bleiben'} offen.`)
  }
  const refusedRows = (customer.times ?? []).filter((line) => line.refusal != null)
  notices.push(...refusedRows.map((line) => `Zeiten: ${line.refusal}`))
  notices.push(...customer.failures)
  return [...new Set(notices)]
}

// --- words ---------------------------------------------------------------------------

/** «A und B», «A, B und C». */
function listed(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`
}

/**
 * @param currencies the currencies of one customer, more than one
 * @returns «2 Rechnungen: CHF und EUR», the currencies in alphabetical order
 */
export function invoicesText(currencies: readonly string[]): string {
  const sorted = [...new Set(currencies)].sort()
  return `${sorted.length} Rechnungen: ${listed(sorted)}`
}

/**
 * @param count how many contracts
 * @returns «1 Vertrag», «2 Verträge»
 */
export function contractCountText(count: number): string {
  return count === 1 ? '1 Vertrag' : `${count} Verträge`
}

/**
 * @param count how many Lieferscheine
 * @returns «1 Lieferschein», «3 Lieferscheine»
 */
export function deliveryNoteCountText(count: number): string {
  return count === 1 ? '1 Lieferschein' : `${count} Lieferscheine`
}

/**
 * @param count how many periods
 * @returns «1 Periode», «2 Perioden»
 */
export function periodCountText(count: number): string {
  return count === 1 ? '1 Periode' : `${count} Perioden`
}

/**
 * @param count how many entries
 * @returns «1 Eintrag», «2 Einträge»
 */
function entryCountText(count: number): string {
  return count === 1 ? '1 Eintrag' : `${count} Einträge`
}

/**
 * @param billed minutes charged
 * @param included minutes a contract includes
 * @returns «12:45 Std.» — the hours on the invoice, included time with them
 */
export function timeHoursText(billed: number, included: number): string {
  return `${formatDurationShort(billed + included)} Std.`
}

/**
 * @param included minutes a contract includes
 * @returns «davon 0:30 im Vertrag», or `null` for none
 */
export function includedText(included: number): string | null {
  return included > 0 ? `davon ${formatDurationShort(included)} im Vertrag` : null
}

/**
 * @param period a period the subscription run leaves out
 * @returns «V-00007 Hosting 01.11.2026 – 30.11.2026: Bereits verrechnet»
 */
export function skippedPeriodText(period: SubscriptionSkippedPeriod): string {
  return `${period.contractNumber} ${period.title} ${formatDate(period.periodStart)} – ${formatDate(period.periodEnd)}: ${SKIP_REASON_LABELS[period.reason]}`
}

/**
 * @param count Lieferscheine before the lower bound that may still be open
 * @param from the lower bound, `yyyy-mm-dd`
 * @returns «3 Lieferscheine vor dem 01.12.2025 sind nicht geprüft. «Lieferscheine ab» leeren, um
 *          sie einzubeziehen.»
 */
export function olderDeliveryNotesText(count: number, from: string): string {
  const subject = count === 1 ? '1 Lieferschein' : `${count} Lieferscheine`
  const verb = count === 1 ? 'ist' : 'sind'
  return `${subject} vor dem ${formatDate(from)} ${verb} nicht geprüft. «Lieferscheine ab» leeren, um sie einzubeziehen.`
}

// --- the run -------------------------------------------------------------------------

/** What each part sends for the customers ticked; a part with nothing to write sends nothing. */
export type MonthlyRunRequests = {
  SUBSCRIPTION?: SubscriptionRunRequest
  DELIVERY_NOTES?: DeliveryNoteBillingRequest
  TIMES?: TimeBillingRunRequest
}

/**
 * The requests of the run for the customers ticked, one per part on the screen.
 *
 * <p>A customer not ticked appears in no part. The subscription goes **without a choice** when
 * every customer with something due is ticked: one request, whatever their number, and the run
 * covers the month (backend ADR-0173). Otherwise it names the customers ticked with something
 * due, and with a customer left out the month stays open anyway. The Lieferscheine name each one
 * ticked: the run writes what the preview showed. The time names its rows, those of a customer
 * together.
 *
 * @param head the head of the screen
 * @param customers the rows of the month
 * @param ticked the customers ticked
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @param parts the parts on the screen
 * @returns one request per part that has something to write
 */
export function monthlyRunRequests(
  head: MonthlyInvoiceHead,
  customers: readonly MonthlyCustomer[],
  ticked: ReadonlySet<number>,
  deselectedNotes: ReadonlySet<number>,
  parts: readonly MonthlyInvoicePart[],
): MonthlyRunRequests {
  const chosen = customers.filter((customer) => ticked.has(customer.partnerId))
  const requests: MonthlyRunRequests = {}
  const due = customers.filter((customer) => subscriptionContractsDue(customer).length > 0)
  const subscribers = chosen.filter((customer) => subscriptionContractsDue(customer).length > 0)
  if (parts.includes('SUBSCRIPTION') && subscribers.length > 0) {
    const everyone = subscribers.length === due.length
    requests.SUBSCRIPTION = {
      month: head.month,
      collect: true,
      ...(everyone ? {} : { partnerIds: subscribers.map((customer) => customer.partnerId) }),
      invoiceDate: head.invoiceDate,
    }
  }
  const notes = chosen.flatMap((customer) => deliveryNotesTaken(customer, deselectedNotes))
  if (parts.includes('DELIVERY_NOTES') && notes.length > 0) {
    requests.DELIVERY_NOTES = {
      month: head.month,
      until: head.until,
      ...(head.from === '' ? {} : { from: head.from }),
      partnerIds: [...new Set(notes.map((line) => line.partnerId))],
      deliveryNoteIds: notes.map((line) => line.deliveryNoteId),
      invoiceDate: head.invoiceDate,
    }
  }
  const rows = chosen.flatMap(timeLinesBilled)
  if (parts.includes('TIMES') && rows.length > 0) {
    requests.TIMES = {
      until: head.until,
      collectMonth: head.month,
      targets: rows.map((line) => ({ partnerId: line.partnerId, projectId: line.projectId ?? null })),
      invoiceDate: head.invoiceDate,
    }
  }
  return requests
}

/**
 * @param requests the requests of a run
 * @param partnerId one customer
 * @param customers the rows of the month, which know his contracts and Lieferscheine
 * @returns the requests narrowed to him; a part he has nothing in is left out
 */
export function requestsFor(
  requests: MonthlyRunRequests,
  partnerId: number,
  customers: readonly MonthlyCustomer[],
): MonthlyRunRequests {
  const customer = customers.find((candidate) => candidate.partnerId === partnerId)
  const narrowed: MonthlyRunRequests = {}
  const subscription = requests.SUBSCRIPTION
  const subscribes =
    subscription?.partnerIds?.includes(partnerId) ??
    (customer !== undefined && subscriptionContractsDue(customer).length > 0)
  if (subscription !== undefined && subscribes) {
    narrowed.SUBSCRIPTION = { ...subscription, partnerIds: [partnerId] }
  }
  const delivery = requests.DELIVERY_NOTES
  const his = new Set((customer?.deliveryNotes ?? []).map((line) => line.deliveryNoteId))
  const notes = delivery?.deliveryNoteIds?.filter((id) => his.has(id)) ?? []
  if (delivery !== undefined && notes.length > 0) {
    narrowed.DELIVERY_NOTES = { ...delivery, partnerIds: [partnerId], deliveryNoteIds: notes }
  }
  const time = requests.TIMES
  const targets = time?.targets.filter((target) => target.partnerId === partnerId) ?? []
  if (time !== undefined && targets.length > 0) {
    narrowed.TIMES = { ...time, targets }
  }
  return narrowed
}

/**
 * The request that runs one part again for one customer, «… erneut abrechnen».
 *
 * <p>Only what failed goes again where the failure names it: the Lieferscheine and the rows of
 * time that broke. The subscription can only be named by customer; what it wrote the first time
 * comes back as billed already and does not replace what was written ({@link withPartOutcome}).
 *
 * @param requests the requests of the run
 * @param partnerId the customer
 * @param part the part to run again
 * @param customers the rows of the month the run was about
 * @param outcome what the run did for the customer so far
 * @returns the request of that part alone; empty when he has nothing in it
 */
export function retryRequests(
  requests: MonthlyRunRequests,
  partnerId: number,
  part: MonthlyInvoicePart,
  customers: readonly MonthlyCustomer[],
  outcome: CustomerOutcome | undefined,
): MonthlyRunRequests {
  const narrowed = requestsFor(requests, partnerId, customers)
  const failedKeys = (outcome?.parts[part]?.failed ?? []).map((item) => item.key)
  const named = (prefix: string) =>
    failedKeys.length > 0 && failedKeys.every((key) => key.startsWith(prefix))
  if (part === 'SUBSCRIPTION') {
    return narrowed.SUBSCRIPTION === undefined ? {} : { SUBSCRIPTION: narrowed.SUBSCRIPTION }
  }
  if (part === 'DELIVERY_NOTES') {
    const delivery = narrowed.DELIVERY_NOTES
    if (delivery === undefined) return {}
    if (!named(NOTE_KEY)) return { DELIVERY_NOTES: delivery }
    const failed = new Set(failedKeys)
    return {
      DELIVERY_NOTES: {
        ...delivery,
        deliveryNoteIds: (delivery.deliveryNoteIds ?? []).filter((id) => failed.has(noteKey(id))),
      },
    }
  }
  const time = narrowed.TIMES
  if (time === undefined) return {}
  if (!named(ROW_KEY)) return { TIMES: time }
  const failed = new Set(failedKeys)
  return {
    TIMES: {
      ...time,
      targets: time.targets.filter((target) => failed.has(rowKey(target.partnerId, target.projectId))),
    },
  }
}

/** The most customers or Lieferscheine one request of the subscription or Lieferscheine names. */
export const MAX_RUN_IDS = 1000

/** Cuts a list into pieces of at most `size`, in order. */
function piecesOf<T>(items: readonly T[], size: number): T[][] {
  const pieces: T[][] = []
  for (let start = 0; start < items.length; start += size) {
    pieces.push(items.slice(start, start + size))
  }
  return pieces
}

/** One request of a part, and the customers it is for. */
export type RunPiece<R> = { request: R; partnerIds: number[] }

/**
 * The requests the subscription part goes in. Without a choice it is one, for every customer
 * with something due; with one, at most {@link MAX_RUN_IDS} customers each.
 *
 * @param request what the part sends
 * @param customers the rows of the month
 * @returns the requests, in order
 */
export function subscriptionPieces(
  request: SubscriptionRunRequest,
  customers: readonly MonthlyCustomer[],
): RunPiece<SubscriptionRunRequest>[] {
  if (request.partnerIds === undefined) {
    const due = customers.filter((customer) => subscriptionContractsDue(customer).length > 0)
    return [{ request, partnerIds: due.map((customer) => customer.partnerId) }]
  }
  return piecesOf(request.partnerIds, MAX_RUN_IDS).map((partnerIds) => ({
    request: { ...request, partnerIds },
    partnerIds,
  }))
}

/**
 * The requests the Lieferscheine go in: at most {@link MAX_RUN_IDS} each, every request naming
 * the customers of its own Lieferscheine.
 *
 * @param request what the part sends
 * @param customers the rows of the month, which know the customer of each Lieferschein
 * @returns the requests, in order
 */
export function deliveryNotePieces(
  request: DeliveryNoteBillingRequest,
  customers: readonly MonthlyCustomer[],
): RunPiece<DeliveryNoteBillingRequest>[] {
  const named = new Set(request.partnerIds ?? [])
  const customerOf = new Map(
    customers
      .filter((customer) => named.has(customer.partnerId))
      .flatMap((customer) =>
        (customer.deliveryNotes ?? []).map((line) => [line.deliveryNoteId, customer.partnerId] as const),
      ),
  )
  return piecesOf(request.deliveryNoteIds ?? [], MAX_RUN_IDS).map((deliveryNoteIds) => {
    const partnerIds = [...new Set(deliveryNoteIds.map((id) => customerOf.get(id)))].filter(
      (id): id is number => id !== undefined,
    )
    return { request: { ...request, partnerIds, deliveryNoteIds }, partnerIds }
  })
}

/**
 * The requests the time goes in, as {@link timeTargetChunks} cuts the rows.
 *
 * @param request what the part sends
 * @returns the requests, in order
 */
export function timePieces(request: TimeBillingRunRequest): RunPiece<TimeBillingRunRequest>[] {
  return timeTargetChunks(request.targets).map((targets) => ({
    request: { ...request, targets },
    partnerIds: [...new Set(targets.map((target) => target.partnerId))],
  }))
}

/** A request that failed as a whole, and the customers it was for. */
type PieceFailure = { partnerIds: number[]; message: string }

/**
 * Sends the requests one after the other. One that fails is noted with the customers it was for,
 * and the others go all the same: what a request wrote stays written. A lost session ends it.
 */
async function sendPieces<R, A>(
  pieces: readonly RunPiece<R>[],
  send: (request: R) => Promise<A>,
): Promise<{ answers: A[]; failures: PieceFailure[] }> {
  const answers: A[] = []
  const failures: PieceFailure[] = []
  for (const piece of pieces) {
    try {
      answers.push(await send(piece.request))
    } catch (error) {
      if (error instanceof UnauthorizedError) throw error
      failures.push({
        partnerIds: piece.partnerIds,
        message: error instanceof Error ? error.message : 'Die Anfrage ist fehlgeschlagen.',
      })
    }
  }
  return { answers, failures }
}

/**
 * Runs one part of the month and says, per customer, what it did.
 *
 * <p>The part goes in as many requests as {@link subscriptionPieces}, {@link deliveryNotePieces}
 * and {@link timePieces} cut it into. A request that fails fails for its own customers only; the
 * answers of the others stand.
 *
 * @param tenantId the tenant
 * @param part the part to run
 * @param requests the requests of the run; the part runs only where one is there
 * @param customers the rows of the month the run is about
 * @returns what the part did, per customer
 * @throws UnauthorizedError when the session is gone
 */
export async function runPart(
  tenantId: number,
  part: MonthlyInvoicePart,
  requests: MonthlyRunRequests,
  customers: readonly MonthlyCustomer[],
): Promise<PartOutcomes> {
  const failed = (failures: PieceFailure[]) =>
    failures.map((failure) => wholePartFailed(failure.partnerIds, customers, failure.message))
  if (part === 'SUBSCRIPTION' && requests.SUBSCRIPTION !== undefined) {
    const { answers, failures } = await sendPieces(
      subscriptionPieces(requests.SUBSCRIPTION, customers),
      (request) => api.post<SubscriptionRunResult>(subscriptionRunsUrl(tenantId), request),
    )
    return combineOutcomes([
      ...answers.map((answer) => subscriptionOutcomes(answer, customers)),
      ...failed(failures),
    ])
  }
  if (part === 'DELIVERY_NOTES' && requests.DELIVERY_NOTES !== undefined) {
    const { answers, failures } = await sendPieces(
      deliveryNotePieces(requests.DELIVERY_NOTES, customers),
      (request) => api.post<DeliveryNoteBillingResult>(deliveryNoteBillingUrl(tenantId), request),
    )
    return combineOutcomes([
      ...answers.map((answer) => deliveryNoteOutcomes(answer, customers)),
      ...failed(failures),
    ])
  }
  if (part === 'TIMES' && requests.TIMES !== undefined) {
    const { answers, failures } = await sendPieces(timePieces(requests.TIMES), (request) =>
      api.post<TimeBillingRunResult>(billingRunUrl(tenantId), request),
    )
    return combineOutcomes([
      ...answers.map((answer) => timeOutcomes(answer, customers)),
      ...failed(failures),
    ])
  }
  return new Map()
}

// --- what the run did, per customer -----------------------------------------------------

/** A draft the run wrote into. */
export type DraftWritten = { documentId: number; currency: string; newDraft: boolean }

/**
 * One thing a part did for a customer, and what it was about: a contract, a Lieferschein, a row
 * of time, or the whole request. The key lets a second pass tell the same thing apart.
 */
export type OutcomeItem = { key: string; text: string }

/** What one part did for one customer. */
export type PartOutcome = {
  /** What was written: «Vertrag V-00007», «Lieferschein LS-00042». */
  written: OutcomeItem[]
  /** What was left alone, with the reason of the backend. */
  skipped: OutcomeItem[]
  /** What broke, with the sentence of the backend. */
  failed: OutcomeItem[]
  /** The drafts written into. */
  drafts: DraftWritten[]
  /**
   * The currencies of contracts the subscription skipped for want of a rate: a collecting draft
   * in one of them written by another part lets the subscription go again (backend ADR-0178).
   */
  awaitingRate: string[]
}

/** What the run did for one customer, part by part. */
export type CustomerOutcome = {
  /** The customer, `null` where the backend named none. */
  partnerId: number | null
  customerName: string
  parts: Partial<Record<MonthlyInvoicePart, PartOutcome>>
}

/** Outcomes by customer: the id, or the name where no id came back. */
export type MonthlyRunOutcome = Map<string, CustomerOutcome>

/**
 * @param partnerId the customer, `null` for none
 * @param name his name, for a customer without an id
 * @returns the key of his outcome
 */
export function outcomeKey(partnerId: number | null | undefined, name: string): string {
  return partnerId == null ? `name:${name}` : `id:${partnerId}`
}

const CONTRACT_KEY = 'contract:'
const NOTE_KEY = 'note:'
const ROW_KEY = 'row:'
/** The key of a failure of a whole request. */
const REQUEST_KEY = 'request'

function contractKey(contractId: number): string {
  return `${CONTRACT_KEY}${contractId}`
}

function noteKey(deliveryNoteId: number): string {
  return `${NOTE_KEY}${deliveryNoteId}`
}

function rowKey(partnerId: number, projectId: number | null | undefined): string {
  return `${ROW_KEY}${partnerId}-${projectId ?? 'ohne'}`
}

/** What one part did, per customer, by the key of {@link outcomeKey}. */
export type PartOutcomes = Map<
  string,
  { partnerId: number | null; customerName: string; outcome: PartOutcome }
>

function emptyPart(): PartOutcome {
  return { written: [], skipped: [], failed: [], drafts: [], awaitingRate: [] }
}

/** The outcome of the part for one customer, made where there is none yet. */
function partFor(
  outcomes: PartOutcomes,
  partnerId: number | null | undefined,
  customerName: string,
): PartOutcome {
  const key = outcomeKey(partnerId, customerName)
  const known = outcomes.get(key)
  if (known !== undefined) return known.outcome
  const outcome = emptyPart()
  outcomes.set(key, { partnerId: partnerId ?? null, customerName, outcome })
  return outcome
}

function withDraft(drafts: readonly DraftWritten[], draft: DraftWritten): DraftWritten[] {
  return drafts.some((known) => known.documentId === draft.documentId) ? [...drafts] : [...drafts, draft]
}

/**
 * Puts the outcomes of several requests of one part together, customer by customer.
 *
 * @param all what each request did
 * @returns one outcome of the part per customer
 */
export function combineOutcomes(all: readonly PartOutcomes[]): PartOutcomes {
  const combined: PartOutcomes = new Map()
  for (const outcomes of all) {
    for (const [, { partnerId, customerName, outcome }] of outcomes) {
      const part = partFor(combined, partnerId, customerName)
      part.written.push(...outcome.written)
      part.skipped.push(...outcome.skipped)
      part.failed.push(...outcome.failed)
      part.drafts = outcome.drafts.reduce(withDraft, part.drafts)
      part.awaitingRate.push(...outcome.awaitingRate.filter((code) => !part.awaitingRate.includes(code)))
    }
  }
  return combined
}

/**
 * What the subscription part did, per customer.
 *
 * @param result the answer of the run
 * @param customers the rows of the month, which know the customer and currency of each contract
 * @returns one outcome of the part per customer
 */
export function subscriptionOutcomes(
  result: SubscriptionRunResult,
  customers: readonly MonthlyCustomer[],
): PartOutcomes {
  const contractOf = (contractId: number) => {
    for (const customer of customers) {
      const contract = customer.subscription?.contracts.find((plan) => plan.contractId === contractId)
      if (contract !== undefined) return { customer, currency: contract.currency ?? null }
      if (customer.subscription?.skipped.some((period) => period.contractId === contractId)) {
        return { customer, currency: null }
      }
    }
    return undefined
  }
  const ownerOf = (contractId: number, fallbackName: string) => {
    const known = contractOf(contractId)
    return known === undefined
      ? { partnerId: null, name: fallbackName }
      : { partnerId: known.customer.partnerId, name: known.customer.customerName }
  }
  const outcomes: PartOutcomes = new Map()
  for (const created of result.created) {
    const owner = ownerOf(created.contractId, created.customerName)
    const part = partFor(outcomes, owner.partnerId, owner.name)
    part.written.push({ key: contractKey(created.contractId), text: `Vertrag ${created.contractNumber}` })
    part.drafts = withDraft(part.drafts, {
      documentId: created.documentId,
      currency: created.currency,
      newDraft: created.newDraft,
    })
  }
  for (const period of worthReading(result.skipped)) {
    const owner = ownerOf(period.contractId, period.contractNumber)
    const part = partFor(outcomes, owner.partnerId, owner.name)
    part.skipped.push({
      key: contractKey(period.contractId),
      text: `${skippedPeriodText(period)}. ${period.message}`,
    })
    const currency = contractOf(period.contractId)?.currency
    if (period.reason === 'NEEDS_EXCHANGE_RATE' && currency && !part.awaitingRate.includes(currency)) {
      part.awaitingRate.push(currency)
    }
  }
  for (const failed of result.failed) {
    const owner = ownerOf(failed.contractId, failed.customerName)
    partFor(outcomes, owner.partnerId, owner.name).failed.push({
      key: contractKey(failed.contractId),
      text: `Vertrag ${failed.contractNumber}: ${failed.message}`,
    })
  }
  return outcomes
}

/**
 * What the Lieferscheine part did, per customer.
 *
 * @param result the answer of the run
 * @param customers the rows of the month, for the names
 * @returns one outcome of the part per customer
 */
export function deliveryNoteOutcomes(
  result: DeliveryNoteBillingResult,
  customers: readonly MonthlyCustomer[],
): PartOutcomes {
  const nameOf = (partnerId: number | null | undefined) =>
    customers.find((customer) => customer.partnerId === partnerId)?.customerName ??
    (partnerId == null ? 'Ohne Kunde' : `Kunde ${partnerId}`)
  const keyOf = (left: { deliveryNoteId?: number | null; partnerId?: number | null }) =>
    left.deliveryNoteId == null ? REQUEST_KEY : noteKey(left.deliveryNoteId)
  const outcomes: PartOutcomes = new Map()
  for (const written of result.written) {
    const part = partFor(outcomes, written.partnerId, nameOf(written.partnerId))
    part.written.push({
      key: noteKey(written.deliveryNoteId),
      text: `Lieferschein ${written.deliveryNoteNumber}`,
    })
    part.drafts = withDraft(part.drafts, {
      documentId: written.documentId,
      currency: written.currency,
      newDraft: written.newDraft,
    })
  }
  for (const left of result.skipped) {
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).skipped.push({
      key: keyOf(left),
      text: left.message,
    })
  }
  for (const left of result.failed) {
    const subject = left.deliveryNoteNumber ? `Lieferschein ${left.deliveryNoteNumber}: ` : ''
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).failed.push({
      key: keyOf(left),
      text: `${subject}${left.message}`,
    })
  }
  return outcomes
}

/**
 * What the time part did, per customer.
 *
 * @param result the answer of the run
 * @param customers the rows of the month, for the names and the titles of the rows
 * @returns one outcome of the part per customer
 */
export function timeOutcomes(
  result: TimeBillingRunResult,
  customers: readonly MonthlyCustomer[],
): PartOutcomes {
  const customerOf = (partnerId: number) => customers.find((customer) => customer.partnerId === partnerId)
  const rowText = (partnerId: number, projectId: number | null | undefined) => {
    const line = customerOf(partnerId)?.times?.find(
      (candidate) => (candidate.projectId ?? null) === (projectId ?? null),
    )
    if (line?.sectionTitle) return line.sectionTitle
    if (projectId == null) return 'Weitere Leistungen'
    return [line?.projectNumber, line?.projectName].filter(Boolean).join(' ') || `Projekt ${projectId}`
  }
  const nameOf = (partnerId: number) => customerOf(partnerId)?.customerName ?? `Kunde ${partnerId}`
  const outcomes: PartOutcomes = new Map()
  for (const created of result.created) {
    const part = partFor(outcomes, created.partnerId, nameOf(created.partnerId))
    part.written.push({
      key: rowKey(created.partnerId, created.projectId),
      text: rowText(created.partnerId, created.projectId),
    })
    part.drafts = withDraft(part.drafts, {
      documentId: created.documentId,
      currency: created.currency,
      newDraft: created.newDraft,
    })
  }
  for (const left of result.skipped) {
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).skipped.push({
      key: rowKey(left.partnerId, left.projectId),
      text: `${rowText(left.partnerId, left.projectId)}: ${left.message}`,
    })
  }
  for (const left of result.failed) {
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).failed.push({
      key: rowKey(left.partnerId, left.projectId),
      text: `${rowText(left.partnerId, left.projectId)}: ${left.message}`,
    })
  }
  return outcomes
}

/**
 * A request that failed as a whole: every customer it was for failed in the part.
 *
 * @param partnerIds the customers the request named
 * @param customers the rows of the month, for the names
 * @param message what went wrong, the sentence of the backend
 * @returns one failed outcome of the part per customer
 */
export function wholePartFailed(
  partnerIds: readonly number[],
  customers: readonly MonthlyCustomer[],
  message: string,
): PartOutcomes {
  const outcomes: PartOutcomes = new Map()
  for (const partnerId of new Set(partnerIds)) {
    const name = customers.find((customer) => customer.partnerId === partnerId)?.customerName
    partFor(outcomes, partnerId, name ?? `Kunde ${partnerId}`).failed.push({
      key: REQUEST_KEY,
      text: message,
    })
  }
  return outcomes
}

/** Keeps each item once, by key and text. */
function onceEach(items: readonly OutcomeItem[]): OutcomeItem[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const id = `${item.key}|${item.text}`
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/**
 * What a part did for a customer after a second pass — «erneut abrechnen» — on top of the first.
 *
 * <p>What either pass wrote stays written. What the second pass leaves alone because the first
 * wrote it — a period billed already — is not said, and what the first left alone and the second
 * wrote is gone. The failures are the second pass's: it ran exactly what had failed.
 */
function mergePart(before: PartOutcome, after: PartOutcome): PartOutcome {
  const writtenBefore = new Set(before.written.map((item) => item.key))
  const writtenAfter = new Set(after.written.map((item) => item.key))
  return {
    written: onceEach([...before.written, ...after.written]),
    skipped: onceEach([
      ...before.skipped.filter((item) => !writtenAfter.has(item.key)),
      ...after.skipped.filter((item) => !writtenBefore.has(item.key)),
    ]),
    failed: after.failed,
    drafts: after.drafts.reduce(withDraft, before.drafts),
    awaitingRate: after.awaitingRate,
  }
}

/**
 * Puts the outcome of one part into the outcome of the run. A customer named again — «erneut
 * abrechnen» — keeps what the part wrote before; his other parts stay as they were.
 *
 * @param outcome the outcome so far
 * @param part the part
 * @param byCustomer what the part did, per customer
 * @returns the new outcome; the old one is not changed
 */
export function withPartOutcome(
  outcome: MonthlyRunOutcome,
  part: MonthlyInvoicePart,
  byCustomer: PartOutcomes,
): MonthlyRunOutcome {
  const next: MonthlyRunOutcome = new Map(outcome)
  for (const [key, { partnerId, customerName, outcome: fresh }] of byCustomer) {
    const known = next.get(key)
    const before = known?.parts[part]
    next.set(key, {
      partnerId,
      customerName: known?.customerName ?? customerName,
      parts: { ...(known?.parts ?? {}), [part]: before === undefined ? fresh : mergePart(before, fresh) },
    })
  }
  return next
}

/** The outcome sorted into the three lists of the screen. */
export type OutcomeLists = {
  /** Customers with something written and nothing failed. */
  written: CustomerOutcome[]
  /** Customers with nothing written and nothing failed, only left alone. */
  skipped: CustomerOutcome[]
  /** Customers with a part that broke, whatever the others did. */
  failed: CustomerOutcome[]
}

/**
 * @param outcome what the run did, per customer
 * @returns the three lists, each by name
 */
export function outcomeLists(outcome: MonthlyRunOutcome): OutcomeLists {
  const lists: OutcomeLists = { written: [], skipped: [], failed: [] }
  for (const customer of outcome.values()) {
    const parts = Object.values(customer.parts)
    if (parts.some((part) => part.failed.length > 0)) lists.failed.push(customer)
    else if (parts.some((part) => part.written.length > 0)) lists.written.push(customer)
    else if (parts.some((part) => part.skipped.length > 0)) lists.skipped.push(customer)
  }
  const byName = (left: CustomerOutcome, right: CustomerOutcome) =>
    left.customerName.localeCompare(right.customerName, 'de-CH')
  lists.written.sort(byName)
  lists.skipped.sort(byName)
  lists.failed.sort(byName)
  return lists
}

/**
 * @param customer what the run did for one customer
 * @returns the parts that broke for him, in the order they run
 */
export function failedParts(customer: CustomerOutcome): MonthlyInvoicePart[] {
  return MONTHLY_INVOICE_PARTS.filter((part) => (customer.parts[part]?.failed.length ?? 0) > 0)
}

/**
 * The currencies in which the subscription waits for a rate and another part has written a
 * collecting draft since: there the subscription can go again.
 *
 * @param customer what the run did for one customer
 * @returns the currencies, empty for none
 */
export function rateReadyCurrencies(customer: CustomerOutcome): string[] {
  const waiting = customer.parts.SUBSCRIPTION?.awaitingRate ?? []
  const written = new Set(
    MONTHLY_INVOICE_PARTS.filter((part) => part !== 'SUBSCRIPTION').flatMap((part) =>
      (customer.parts[part]?.drafts ?? []).map((draft) => draft.currency),
    ),
  )
  return waiting.filter((currency) => written.has(currency))
}

/**
 * @param customer what the run did for one customer
 * @returns the parts that can run again for him: those that broke, and the subscription where a
 *          collecting draft it waited for is there now
 */
export function retryableParts(customer: CustomerOutcome): MonthlyInvoicePart[] {
  const failed = failedParts(customer)
  if (failed.includes('SUBSCRIPTION') || rateReadyCurrencies(customer).length === 0) return failed
  return MONTHLY_INVOICE_PARTS.filter((part) => part === 'SUBSCRIPTION' || failed.includes(part))
}

/**
 * @param customer what the run did for one customer
 * @returns «Der Sammelentwurf in EUR ist jetzt da: das Abo lässt sich nachholen.», or `null`
 */
export function rateReadyText(customer: CustomerOutcome): string | null {
  const currencies = rateReadyCurrencies(customer)
  if (currencies.length === 0) return null
  const drafts = currencies.length === 1 ? 'Der Sammelentwurf' : 'Die Sammelentwürfe'
  const verb = currencies.length === 1 ? 'ist' : 'sind'
  return `${drafts} in ${listed(currencies)} ${verb} jetzt da: das Abo lässt sich nachholen.`
}

/**
 * @param customer what the run did for one customer
 * @returns the drafts written into for him, each once
 */
export function draftsOf(customer: CustomerOutcome): DraftWritten[] {
  return MONTHLY_INVOICE_PARTS.flatMap((part) => customer.parts[part]?.drafts ?? []).reduce(
    withDraft,
    [] as DraftWritten[],
  )
}

/**
 * The drafts of a run that can be issued now, by customer in the order of the lists — which is
 * the order their numbers follow.
 *
 * <p>Only of customers whose month is complete: where a part broke, or can be made up for, the
 * draft still waits for it, and issued it could not take it any more.
 *
 * @param outcome what the run did, per customer
 * @param issued the invoices issued from here already
 * @returns the drafts, the ones held back, and how many customers these belong to
 */
export function issuableDrafts(
  outcome: MonthlyRunOutcome,
  issued: ReadonlySet<number>,
): { documentIds: number[]; heldBackIds: number[]; heldBack: number } {
  const lists = outcomeLists(outcome)
  const openOf = (customer: CustomerOutcome) =>
    draftsOf(customer)
      .map((draft) => draft.documentId)
      .filter((documentId) => !issued.has(documentId))
  const complete = lists.written.filter((customer) => retryableParts(customer).length === 0)
  const waiting = [...lists.written, ...lists.failed].filter(
    (customer) => retryableParts(customer).length > 0 && openOf(customer).length > 0,
  )
  return {
    documentIds: [...new Set(complete.flatMap(openOf))],
    heldBackIds: [...new Set(waiting.flatMap(openOf))],
    heldBack: waiting.length,
  }
}

/**
 * What the box that issues has to say about parts that are not in the drafts at all: a part whose
 * preview was not there when the run started, and a part this session may not run.
 *
 * <p>Nobody knows here what such a part would have brought, so no customer can be told apart and
 * no draft is held back; issued, a draft takes nothing more, and whoever issues has to know. A
 * part whose module is off brings nothing and is no reason to warn.
 *
 * @param notRun the parts that were to run and did not, for want of their preview
 * @param can answers whether the session holds a right
 * @param runs answers whether the tenant runs a module
 * @returns one sentence per part, in the order of the parts
 */
export function missingPartWarnings(
  notRun: readonly MonthlyInvoicePart[],
  can: (permission: string) => boolean,
  runs: (module: LicensedModuleCode) => boolean,
): string[] {
  return MONTHLY_INVOICE_PARTS.flatMap((part) => {
    const { module, permissions } = MONTHLY_INVOICE_PART_ACCESS[part]
    if (module !== undefined && !runs(module)) return []
    const missing = permissions.filter((permission) => !can(permission))
    const why =
      missing.length > 0
        ? `dazu ${missing.length === 1 ? 'fehlt das Recht' : 'fehlen die Rechte'} ${listed(missing)}`
        : notRun.includes(part)
          ? `${part === 'SUBSCRIPTION' ? 'seine' : 'ihre'} Vorschau war beim Lauf nicht da`
          : null
    if (why === null) return []
    const verb = part === 'SUBSCRIPTION' ? 'ist' : 'sind'
    return [
      `${PART_NAMES[part]} ${verb} nicht dabei: ${why}. Was dort offen ist, kommt auf diese Rechnungen nicht mehr.`,
    ]
  })
}

/** Each part with its article, at the start of a sentence. */
const PART_NAMES: Record<MonthlyInvoicePart, string> = {
  SUBSCRIPTION: 'Das Abo',
  DELIVERY_NOTES: 'Die Lieferscheine',
  TIMES: 'Die Zeiten',
}

/**
 * @param heldBack how many customers with a draft wait for a part
 * @returns «1 Kunde wartet noch auf einen Teil und wird nicht ausgestellt.», or `null` for none
 */
export function heldBackText(heldBack: number): string | null {
  if (heldBack === 0) return null
  return heldBack === 1
    ? '1 Kunde wartet noch auf einen Teil; seine Entwürfe werden hier nicht ausgestellt.'
    : `${heldBack} Kunden warten noch auf einen Teil; ihre Entwürfe werden hier nicht ausgestellt.`
}

/**
 * What a failed row says about the parts that did write.
 *
 * @param customer what the run did for one customer, with at least one part that broke
 * @returns «Abo und Lieferscheine stehen schon im Entwurf.», or «Für diesen Kunden ist nichts
 *          geschrieben.» when no part wrote anything
 */
export function failedHintText(customer: CustomerOutcome): string {
  const written = MONTHLY_INVOICE_PARTS.filter(
    (part) => (customer.parts[part]?.written.length ?? 0) > 0,
  ).map((part) => MONTHLY_INVOICE_PART_LABELS[part])
  if (written.length === 0) return 'Für diesen Kunden ist nichts geschrieben.'
  // «Lieferscheine» and «Zeiten» are plural, «Abo» alone is not.
  const verb = written.length === 1 && written[0] === MONTHLY_INVOICE_PART_LABELS.SUBSCRIPTION
    ? 'steht'
    : 'stehen'
  return `${listed(written)} ${verb} schon im Entwurf.`
}

/**
 * @param part a part that broke for a customer
 * @returns «Abo erneut abrechnen», «Lieferscheine erneut abrechnen», «Zeiten erneut abrechnen»
 */
export function retryLabel(part: MonthlyInvoicePart): string {
  return `${MONTHLY_INVOICE_PART_LABELS[part]} erneut abrechnen`
}

/**
 * @param part the part running
 * @returns «Abo läuft …», «Lieferscheine laufen …», «Zeiten laufen …»
 */
export function runningText(part: MonthlyInvoicePart): string {
  return part === 'SUBSCRIPTION'
    ? `${MONTHLY_INVOICE_PART_LABELS[part]} läuft …`
    : `${MONTHLY_INVOICE_PART_LABELS[part]} laufen …`
}

/**
 * The sentence over the result.
 *
 * @param lists the three lists
 * @returns «2 Kunden mit Entwurf, 1 übersprungen, 1 fehlgeschlagen.»
 */
export function outcomeText(lists: OutcomeLists): string {
  const customers = lists.written.length === 1 ? '1 Kunde' : `${lists.written.length} Kunden`
  return `${customers} mit Entwurf, ${lists.skipped.length} übersprungen, ${lists.failed.length} fehlgeschlagen.`
}
