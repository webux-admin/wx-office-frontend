import { api } from './api'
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
    if (contract.lines.length === 0 && contract.skipped.length === 0 && contract.notices.length === 0) {
      continue
    }
    const share = subscriptionShareOf(customerOf(contract.partnerId, contract.customerName))
    if (contract.lines.length > 0) share.contracts.push(contract)
    share.skipped.push(...contract.skipped)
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
 * @returns his collecting drafts of the subscription the run can write: not one that lacks an
 *          exchange rate — its contracts fail (backend ADR-0173)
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
 * Whether the run would write anything for the customer, so his row can be ticked.
 *
 * @param customer a row of the month
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @returns true when at least one part writes a section for him
 */
export function isBillable(
  customer: MonthlyCustomer,
  deselectedNotes: ReadonlySet<number>,
): boolean {
  return (
    subscriptionContractsBilled(customer).length > 0 ||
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
 * @returns what his contracts come to as agreed, per currency, as the preview sums them per draft
 */
export function subscriptionAmounts(customer: MonthlyCustomer): SubscriptionCurrencyTotal[] {
  return sumPerCurrency(
    subscriptionDraftsWritten(customer).map((draft) => ({
      currency: draft.currency,
      amount: draft.total,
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
 * The sum of the row: the three parts per currency.
 *
 * <p>The subscription counts as agreed, the Lieferscheine and the time without VAT — what each
 * preview has; the total with VAT stands on the draft (frontend ADR-0098).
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
 * <p>Every part names its customers, so a customer not ticked appears in no run. The subscription
 * names only the customers with something due — sending all of them covers the month (backend
 * ADR-0173). The Lieferscheine name each one ticked: the run writes what the preview showed.
 * The time names its rows: the rows of a customer go together, the time without a project last.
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
  const subscribers = chosen.filter((customer) => subscriptionContractsBilled(customer).length > 0)
  if (parts.includes('SUBSCRIPTION') && subscribers.length > 0) {
    requests.SUBSCRIPTION = {
      month: head.month,
      collect: true,
      partnerIds: subscribers.map((customer) => customer.partnerId),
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
 * @param customers the rows of the month, which know his Lieferscheine
 * @returns the requests narrowed to him, for «… erneut abrechnen»; a part he has nothing in is
 *          left out
 */
export function requestsFor(
  requests: MonthlyRunRequests,
  partnerId: number,
  customers: readonly MonthlyCustomer[],
): MonthlyRunRequests {
  const narrowed: MonthlyRunRequests = {}
  if (requests.SUBSCRIPTION?.partnerIds?.includes(partnerId)) {
    narrowed.SUBSCRIPTION = { ...requests.SUBSCRIPTION, partnerIds: [partnerId] }
  }
  const delivery = requests.DELIVERY_NOTES
  const his = new Set(
    (customers.find((customer) => customer.partnerId === partnerId)?.deliveryNotes ?? []).map(
      (line) => line.deliveryNoteId,
    ),
  )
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

/**
 * Writes the subscription part: a section per contract in the collecting draft of its customer.
 * More than {@link MAX_RUN_IDS} customers go in several requests, one after the other.
 *
 * @param tenantId the tenant
 * @param request what to write
 * @returns the lists of every request, put together
 */
export async function runSubscriptionPart(
  tenantId: number,
  request: SubscriptionRunRequest,
): Promise<SubscriptionRunResult> {
  const results: SubscriptionRunResult[] = []
  for (const partnerIds of piecesOf(request.partnerIds ?? [], MAX_RUN_IDS)) {
    results.push(
      await api.post<SubscriptionRunResult>(subscriptionRunsUrl(tenantId), { ...request, partnerIds }),
    )
  }
  return {
    runId: results[results.length - 1]?.runId ?? 0,
    month: request.month,
    created: results.flatMap((result) => result.created),
    skipped: results.flatMap((result) => result.skipped),
    failed: results.flatMap((result) => result.failed),
    notices: results.flatMap((result) => result.notices),
  }
}

/**
 * Writes the Lieferscheine: a section each in the collecting draft of its customer and currency.
 * More than {@link MAX_RUN_IDS} go in several requests, each naming the customers of its own.
 *
 * @param tenantId the tenant
 * @param request what to write
 * @param customers the rows of the month, which know the customer of each Lieferschein
 * @returns the lists of every request, put together
 */
export async function runDeliveryNotePart(
  tenantId: number,
  request: DeliveryNoteBillingRequest,
  customers: readonly MonthlyCustomer[],
): Promise<DeliveryNoteBillingResult> {
  const named = new Set(request.partnerIds ?? [])
  const customerOf = new Map(
    customers
      .filter((customer) => named.has(customer.partnerId))
      .flatMap((customer) =>
        (customer.deliveryNotes ?? []).map((line) => [line.deliveryNoteId, customer.partnerId] as const),
      ),
  )
  const results: DeliveryNoteBillingResult[] = []
  for (const deliveryNoteIds of piecesOf(request.deliveryNoteIds ?? [], MAX_RUN_IDS)) {
    const partnerIds = [...new Set(deliveryNoteIds.map((id) => customerOf.get(id)))].filter(
      (id): id is number => id !== undefined,
    )
    results.push(
      await api.post<DeliveryNoteBillingResult>(deliveryNoteBillingUrl(tenantId), {
        ...request,
        partnerIds,
        deliveryNoteIds,
      }),
    )
  }
  return {
    written: results.flatMap((result) => result.written),
    skipped: results.flatMap((result) => result.skipped),
    failed: results.flatMap((result) => result.failed),
  }
}

/**
 * Writes the time: a section per row in the collecting draft of its customer.
 *
 * @param tenantId the tenant
 * @param request what to write
 * @returns the lists of every request, put together
 */
export async function runTimePart(
  tenantId: number,
  request: TimeBillingRunRequest,
): Promise<TimeBillingRunResult> {
  const results: TimeBillingRunResult[] = []
  for (const targets of timeTargetChunks(request.targets)) {
    results.push(await api.post<TimeBillingRunResult>(billingRunUrl(tenantId), { ...request, targets }))
  }
  return {
    created: results.flatMap((result) => result.created),
    skipped: results.flatMap((result) => result.skipped),
    failed: results.flatMap((result) => result.failed),
  }
}

// --- what the run did, per customer -----------------------------------------------------

/** A draft the run wrote into. */
export type DraftWritten = { documentId: number; currency: string; newDraft: boolean }

/** What one part did for one customer. */
export type PartOutcome = {
  /** What was written, one sentence each: «Vertrag V-00007», «Lieferschein LS-00042». */
  written: string[]
  /** What was left alone, with the reason of the backend. */
  skipped: string[]
  /** What broke, with the sentence of the backend. */
  failed: string[]
  /** The drafts written into. */
  drafts: DraftWritten[]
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

/** What one part did, per customer, by the key of {@link outcomeKey}. */
export type PartOutcomes = Map<
  string,
  { partnerId: number | null; customerName: string; outcome: PartOutcome }
>

/** The outcome of the part for one customer, made where there is none yet. */
function partFor(
  outcomes: PartOutcomes,
  partnerId: number | null | undefined,
  customerName: string,
): PartOutcome {
  const key = outcomeKey(partnerId, customerName)
  const known = outcomes.get(key)
  if (known !== undefined) return known.outcome
  const outcome: PartOutcome = { written: [], skipped: [], failed: [], drafts: [] }
  outcomes.set(key, { partnerId: partnerId ?? null, customerName, outcome })
  return outcome
}

function draftOnce(part: PartOutcome, draft: DraftWritten): void {
  if (part.drafts.some((known) => known.documentId === draft.documentId)) return
  part.drafts.push(draft)
}

/**
 * What the subscription part did, per customer.
 *
 * @param result the answer of the run
 * @param customers the rows of the month, which know the customer of each contract
 * @returns one outcome of the part per customer
 */
export function subscriptionOutcomes(
  result: SubscriptionRunResult,
  customers: readonly MonthlyCustomer[],
): PartOutcomes {
  const ownerOf = (contractId: number, fallbackName: string) => {
    const owner = customers.find((customer) =>
      customer.subscription?.contracts.some((contract) => contract.contractId === contractId) ||
      customer.subscription?.skipped.some((period) => period.contractId === contractId),
    )
    return owner === undefined
      ? { partnerId: null, name: fallbackName }
      : { partnerId: owner.partnerId, name: owner.customerName }
  }
  const outcomes: PartOutcomes = new Map()
  for (const created of result.created) {
    const owner = ownerOf(created.contractId, created.customerName)
    const part = partFor(outcomes, owner.partnerId, owner.name)
    part.written.push(`Vertrag ${created.contractNumber}`)
    draftOnce(part, { documentId: created.documentId, currency: created.currency, newDraft: created.newDraft })
  }
  for (const period of result.skipped) {
    const owner = ownerOf(period.contractId, period.contractNumber)
    partFor(outcomes, owner.partnerId, owner.name).skipped.push(`${skippedPeriodText(period)}. ${period.message}`)
  }
  for (const failed of result.failed) {
    const owner = ownerOf(failed.contractId, failed.customerName)
    partFor(outcomes, owner.partnerId, owner.name).failed.push(`Vertrag ${failed.contractNumber}: ${failed.message}`)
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
  const outcomes: PartOutcomes = new Map()
  for (const written of result.written) {
    const part = partFor(outcomes, written.partnerId, nameOf(written.partnerId))
    part.written.push(`Lieferschein ${written.deliveryNoteNumber}`)
    draftOnce(part, { documentId: written.documentId, currency: written.currency, newDraft: written.newDraft })
  }
  for (const left of result.skipped) {
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).skipped.push(left.message)
  }
  for (const left of result.failed) {
    const subject = left.deliveryNoteNumber ? `Lieferschein ${left.deliveryNoteNumber}: ` : ''
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).failed.push(`${subject}${left.message}`)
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
    part.written.push(rowText(created.partnerId, created.projectId))
    draftOnce(part, { documentId: created.documentId, currency: created.currency, newDraft: created.newDraft })
  }
  for (const left of result.skipped) {
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).skipped.push(
      `${rowText(left.partnerId, left.projectId)}: ${left.message}`,
    )
  }
  for (const left of result.failed) {
    partFor(outcomes, left.partnerId, nameOf(left.partnerId)).failed.push(
      `${rowText(left.partnerId, left.projectId)}: ${left.message}`,
    )
  }
  return outcomes
}

/**
 * A part whose request failed as a whole: every customer it was for failed in it.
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
    partFor(outcomes, partnerId, name ?? `Kunde ${partnerId}`).failed.push(message)
  }
  return outcomes
}

/**
 * @param request what a part sent
 * @returns the customers it named, in order
 */
export function customersOfRequest(
  request: SubscriptionRunRequest | DeliveryNoteBillingRequest | TimeBillingRunRequest,
): number[] {
  if ('targets' in request) return [...new Set(request.targets.map((target) => target.partnerId))]
  return [...(request.partnerIds ?? [])]
}

/**
 * Puts the outcome of one part into the outcome of the run. A customer named again — «erneut
 * abrechnen» — has his former outcome of the part replaced; his other parts stay as they were.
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
  for (const [key, { partnerId, customerName, outcome: partOutcome }] of byCustomer) {
    const known = next.get(key)
    next.set(key, {
      partnerId,
      customerName: known?.customerName ?? customerName,
      parts: { ...(known?.parts ?? {}), [part]: partOutcome },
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
 * @param customer what the run did for one customer
 * @returns the drafts written into for him, each once
 */
export function draftsOf(customer: CustomerOutcome): DraftWritten[] {
  const drafts: DraftWritten[] = []
  for (const part of MONTHLY_INVOICE_PARTS) {
    for (const draft of customer.parts[part]?.drafts ?? []) {
      if (!drafts.some((known) => known.documentId === draft.documentId)) drafts.push(draft)
    }
  }
  return drafts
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
 * The sentence over the result.
 *
 * @param lists the three lists
 * @returns «2 Kunden mit Entwurf, 1 übersprungen, 1 fehlgeschlagen.»
 */
export function outcomeText(lists: OutcomeLists): string {
  const customers = lists.written.length === 1 ? '1 Kunde' : `${lists.written.length} Kunden`
  return `${customers} mit Entwurf, ${lists.skipped.length} übersprungen, ${lists.failed.length} fehlgeschlagen.`
}
