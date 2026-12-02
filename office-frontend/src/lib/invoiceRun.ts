import { UnauthorizedError, api } from './api'
import { formatAmount, formatCount } from './format'
import type { LicensedModuleCode } from './modules'
import { OUTBOX_MODULE, OUTBOX_RIGHTS } from './outbox'
import { INVOICE_KIND } from './salesDocument'
import type {
  InvoiceFinaliseLeft,
  InvoiceFinaliseOutlook,
  InvoiceFinalisePreview,
  InvoiceFinaliseResult,
  InvoiceFinaliseTotal,
  InvoiceMailLeft,
  InvoiceMailPreview,
  InvoiceMailResult,
  InvoiceRunRequest,
} from './types'

/**
 * Issuing many invoice drafts at once and sending the issued ones by mail: addresses, the right,
 * the portions a selection goes out in, and the wording of previews and results (backend
 * ADR-0179, frontend ADR-0099).
 *
 * <p>Its own building block because two screens use it — the monthly invoices after their run and
 * the list of invoices with its multi-select — and the two must count, word and split alike.
 */

/**
 * The right that issues many invoices at once, as `ch.webux.office.user.Permission` spells it.
 *
 * <p>A right of its own and not `INVOICE_FINALISE`: issuing one invoice somebody looked at is
 * another decision than issuing a hundred (backend ADR-0179).
 */
export const INVOICE_FINALISE_RUN_RIGHT = 'INVOICE_FINALISE_RUN'

/**
 * How many invoices one request names. The backend takes 200; fifty keep each answer short enough
 * that a long run shows its progress and a request that breaks takes little with it.
 */
export const INVOICE_RUN_PORTION = 50

/** The sentence every confirmation of issuing carries. */
export const IMMUTABLE_WARNING = 'Ausgestellte Rechnungen sind unveränderlich.'

/**
 * @param tenantId the tenant
 * @returns address of the preview of issuing
 */
export function finalisePreviewUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/invoice-finalise-run/preview`
}

/**
 * @param tenantId the tenant
 * @returns address of the run that issues
 */
export function finaliseRunUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/invoice-finalise-run`
}

/**
 * @param tenantId the tenant
 * @returns address of the preview of sending
 */
export function mailPreviewUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/outbox/invoice-batch/preview`
}

/**
 * @param tenantId the tenant
 * @returns address of the run that sends
 */
export function mailRunUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/outbox/invoice-batch`
}

/**
 * Splits a selection into the portions it is sent in, keeping its order — the order the numbers
 * follow.
 *
 * @param ids the selection
 * @param size how many per portion, at least one
 * @returns the portions, none of them empty; no portion for an empty selection
 * @throws RangeError if the size is below one
 */
export function portionsOf(ids: readonly number[], size: number = INVOICE_RUN_PORTION): number[][] {
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError(`Eine Portion hat mindestens einen Beleg, nicht ${size}`)
  }
  const portions: number[][] = []
  for (let start = 0; start < ids.length; start += size) {
    portions.push(ids.slice(start, start + size))
  }
  return portions
}

/**
 * Asks for each portion in turn and stops at the first that breaks as a whole.
 *
 * <p>In turn and not at once, because the numbers follow the order of the selection. Stopping
 * because a broken request — a lost connection, a server that did not answer — may break the next
 * one too, and the portions after it would otherwise be issued ahead of the one that broke.
 *
 * @param ids the selection, in its order
 * @param ask asks the server for one portion
 * @param onAnswered told after each answer how many of the selection are answered
 * @param size how many per portion
 * @returns the answers in order, and the ids not answered with the error that stopped the run
 * @throws UnauthorizedError when the session is gone
 * @throws Error the one of the first portion: with no answer at all there is nothing to show
 */
export async function askInPortions<T>(
  ids: readonly number[],
  ask: (portion: number[]) => Promise<T>,
  onAnswered: (count: number) => void = () => {},
  size: number = INVOICE_RUN_PORTION,
): Promise<{ answers: T[]; unanswered: number[]; error: unknown }> {
  const portions = portionsOf(ids, size)
  const answers: T[] = []
  for (let index = 0; index < portions.length; index++) {
    try {
      answers.push(await ask(portions[index]))
    } catch (error) {
      if (index === 0 || error instanceof UnauthorizedError) throw error
      return { answers, unanswered: portions.slice(index).flat(), error }
    }
    onAnswered(portions.slice(0, index + 1).flat().length)
  }
  return { answers, unanswered: [], error: null }
}

/**
 * Asks what issuing the drafts would do.
 *
 * @param tenantId the tenant
 * @param documentIds the drafts, in the order their numbers would follow
 * @returns one preview over all portions
 * @throws Error when a portion breaks: half a preview would count wrong
 */
export async function fetchFinalisePreview(
  tenantId: number,
  documentIds: readonly number[],
): Promise<InvoiceFinalisePreview> {
  const { answers, error } = await askInPortions(documentIds, (portion) =>
    api.post<InvoiceFinalisePreview>(finalisePreviewUrl(tenantId), requestOf(portion)),
  )
  if (error !== null) throw error
  return mergeFinalisePreviews(answers)
}

/**
 * Issues the drafts the preview showed as issuable, and no other.
 *
 * <p>What the preview refused stays out on purpose: somebody may have mended it since, and it
 * would be issued without ever having been in the count and the sum that were confirmed. Both the
 * refused and the skipped stand in the result with the reason of the preview, so nothing of the
 * selection is missing from the lists.
 *
 * @param tenantId the tenant
 * @param preview the preview that was confirmed
 * @param onAnswered told after each portion how many are done
 * @returns the three lists over the whole selection
 * @throws Error when not even the first portion was answered
 */
export async function runFinalise(
  tenantId: number,
  preview: InvoiceFinalisePreview,
  onAnswered?: (count: number) => void,
): Promise<InvoiceFinaliseResult> {
  const ids = preview.lines
    .filter((line) => line.outlook === 'ISSUE')
    .map((line) => line.documentId)
  const { answers, unanswered, error } = await askInPortions(
    ids,
    (portion) => api.post<InvoiceFinaliseResult>(finaliseRunUrl(tenantId), requestOf(portion)),
    onAnswered,
  )
  return withPreviewLeft(mergeFinaliseResults(answers, unanswered, unansweredText(error)), preview)
}

/**
 * Adds to a result what the preview had left out already, each with the reason it gave.
 *
 * @param result what the run did with the rest
 * @param preview the preview that was confirmed
 * @returns the result over the whole selection
 */
export function withPreviewLeft(
  result: InvoiceFinaliseResult,
  preview: InvoiceFinalisePreview,
): InvoiceFinaliseResult {
  const left = (outlook: InvoiceFinaliseOutlook): InvoiceFinaliseLeft[] =>
    preview.lines
      .filter((line) => line.outlook === outlook)
      .map((line) => ({
        documentId: line.documentId,
        documentNumber: line.documentNumber,
        partnerId: line.partnerId,
        recipientName: line.recipientName,
        message: line.reason ?? '',
      }))
  return {
    issued: result.issued,
    skipped: [...left('SKIP'), ...result.skipped],
    failed: [...left('REFUSE'), ...result.failed],
  }
}

/**
 * Asks who the invoices would go to by mail.
 *
 * @param tenantId the tenant
 * @param documentIds the invoices
 * @returns one preview over all portions
 * @throws Error when a portion breaks
 */
export async function fetchMailPreview(
  tenantId: number,
  documentIds: readonly number[],
): Promise<InvoiceMailPreview> {
  const { answers, error } = await askInPortions(documentIds, (portion) =>
    api.post<InvoiceMailPreview>(mailPreviewUrl(tenantId), requestOf(portion)),
  )
  if (error !== null) throw error
  return mergeMailPreviews(answers)
}

/**
 * Puts the invoices into the outbox.
 *
 * <p>All of them and not only the ones with an address: the backend queues none twice and
 * sorts the rest into its lists.
 *
 * @param tenantId the tenant
 * @param documentIds the invoices, in the order to queue
 * @param onAnswered told after each portion how many are done
 * @returns the four lists
 * @throws Error when not even the first portion was answered
 */
export async function runMail(
  tenantId: number,
  documentIds: readonly number[],
  onAnswered?: (count: number) => void,
): Promise<InvoiceMailResult> {
  const { answers, unanswered, error } = await askInPortions(
    documentIds,
    (portion) => api.post<InvoiceMailResult>(mailRunUrl(tenantId), requestOf(portion)),
    onAnswered,
  )
  return mergeMailResults(answers, unanswered, unansweredText(error))
}

function requestOf(documentIds: number[]): InvoiceRunRequest {
  return { documentIds }
}

/** What to say about the invoices whose request was never answered: nobody knows, so look. */
function unansweredText(error: unknown): string {
  const reason = error instanceof Error ? error.message : 'die Anfrage ist fehlgeschlagen'
  return `Ohne Antwort des Servers (${reason}). Den Beleg öffnen und prüfen.`
}

/**
 * @param can answers whether the session holds a right
 * @returns whether the session may issue many invoices at once — the run and its preview
 */
export function mayIssueMany(can: (permission: string) => boolean): boolean {
  return can(INVOICE_FINALISE_RUN_RIGHT) && can(INVOICE_KIND.rights.read)
}

/**
 * @param can answers whether the session holds a right
 * @param runs answers whether the tenant runs a module
 * @returns whether the session may send many invoices at once
 */
export function maySendMany(
  can: (permission: string) => boolean,
  runs: (module: LicensedModuleCode) => boolean,
): boolean {
  return runs(OUTBOX_MODULE) && can(OUTBOX_RIGHTS.send) && can(INVOICE_KIND.rights.read)
}

/**
 * The order drafts ticked in a list are issued in: by date, the oldest first, then by customer.
 *
 * <p>Not the order they were ticked in: nobody remembers it, and a number series that runs against
 * the dates on the paper asks for questions.
 *
 * @param rows the drafts ticked, in any order
 * @returns their ids in the order the numbers follow
 */
export function issueOrder(
  rows: readonly { id: number; documentDate: string; partnerName?: string | null }[],
): number[] {
  return [...rows]
    .sort(
      (left, right) =>
        left.documentDate.localeCompare(right.documentDate) ||
        (left.partnerName ?? '').localeCompare(right.partnerName ?? '', 'de-CH') ||
        left.id - right.id,
    )
    .map((row) => row.id)
}

/**
 * Joins the previews of several portions into one, adding the totals per currency.
 *
 * @param previews the previews, in the order of the portions
 * @returns one preview, the currencies in the order they first appear
 */
export function mergeFinalisePreviews(
  previews: readonly InvoiceFinalisePreview[],
): InvoiceFinalisePreview {
  const totals = new Map<string, InvoiceFinaliseTotal>()
  for (const total of previews.flatMap((preview) => preview.totals)) {
    const sum = totals.get(total.currency)
    totals.set(
      total.currency,
      sum === undefined
        ? { ...total }
        : {
            currency: total.currency,
            count: sum.count + total.count,
            totalGross: roundToRappen(sum.totalGross + total.totalGross),
          },
    )
  }
  return {
    lines: previews.flatMap((preview) => preview.lines),
    totals: [...totals.values()],
  }
}

/**
 * Joins the results of several portions, and lists what was never asked for as failed.
 *
 * @param results the results, in the order of the portions
 * @param unanswered the ids of the portions that were not answered
 * @param message why they were not, a sentence for the user
 * @returns one result in the order of the selection
 */
export function mergeFinaliseResults(
  results: readonly InvoiceFinaliseResult[],
  unanswered: readonly number[] = [],
  message = '',
): InvoiceFinaliseResult {
  const notAsked: InvoiceFinaliseLeft[] = unanswered.map((documentId) => ({ documentId, message }))
  return {
    issued: results.flatMap((result) => result.issued),
    skipped: results.flatMap((result) => result.skipped),
    failed: [...results.flatMap((result) => result.failed), ...notAsked],
  }
}

/**
 * Joins the previews of sending of several portions.
 *
 * @param previews the previews, in the order of the portions
 * @returns one preview
 */
export function mergeMailPreviews(previews: readonly InvoiceMailPreview[]): InvoiceMailPreview {
  return { lines: previews.flatMap((preview) => preview.lines) }
}

/**
 * Joins the results of sending of several portions, and lists what was never asked for as failed.
 *
 * @param results the results, in the order of the portions
 * @param unanswered the ids of the portions that were not answered
 * @param message why they were not, a sentence for the user
 * @returns one result
 */
export function mergeMailResults(
  results: readonly InvoiceMailResult[],
  unanswered: readonly number[] = [],
  message = '',
): InvoiceMailResult {
  const notAsked: InvoiceMailLeft[] = unanswered.map((documentId) => ({ documentId, message }))
  return {
    queued: results.flatMap((result) => result.queued),
    withoutAddress: results.flatMap((result) => result.withoutAddress),
    skipped: results.flatMap((result) => result.skipped),
    failed: [...results.flatMap((result) => result.failed), ...notAsked],
  }
}

/**
 * @param count how many invoices
 * @returns «1 Rechnung» or «3 Rechnungen», with the Swiss thousands mark
 */
export function invoiceCountText(count: number): string {
  return count === 1 ? '1 Rechnung' : `${formatCount(count)} Rechnungen`
}

/**
 * The label of the button that issues, from the preview.
 *
 * @param preview what issuing would do
 * @returns «3 Rechnungen ausstellen», or «Nichts auszustellen» where none would be issued
 */
export function finaliseActionText(preview: InvoiceFinalisePreview): string {
  const count = issuableCount(preview)
  return count === 0 ? 'Nichts auszustellen' : `${invoiceCountText(count)} ausstellen`
}

/**
 * @param preview what issuing would do
 * @returns how many drafts would be issued
 */
export function issuableCount(preview: InvoiceFinalisePreview): number {
  return preview.lines.filter((line) => line.outlook === 'ISSUE').length
}

/**
 * The sum of what would be issued, per currency — never across currencies.
 *
 * @param totals the totals of the preview
 * @returns for example «1’250.00 CHF · 480.10 EUR», or «–» where nothing would be issued
 */
export function totalsText(totals: readonly InvoiceFinaliseTotal[]): string {
  if (totals.length === 0) return '–'
  return totals.map((total) => `${formatAmount(total.totalGross)} ${total.currency}`).join(' · ')
}

/**
 * The sentence above the lists of a run that issued.
 *
 * @param result what the run did
 * @returns for example «2 Rechnungen ausgestellt, 1 übersprungen, 1 fehlgeschlagen.»
 */
export function finaliseResultText(result: InvoiceFinaliseResult): string {
  const issued = `${invoiceCountText(result.issued.length)} ausgestellt`
  const rest = [
    result.skipped.length > 0 ? `${formatCount(result.skipped.length)} übersprungen` : null,
    result.failed.length > 0 ? `${formatCount(result.failed.length)} fehlgeschlagen` : null,
  ].filter((part) => part !== null)
  return `${[issued, ...rest].join(', ')}.`
}

/**
 * The numbers a run gave, as a range where they are more than one.
 *
 * @param result what the run did
 * @returns for example «RE-2026-0001 bis RE-2026-0030», one number alone, or null for none
 */
export function issuedNumbersText(result: InvoiceFinaliseResult): string | null {
  const numbers = result.issued.map((issued) => issued.documentNumber)
  if (numbers.length === 0) return null
  if (numbers.length === 1) return numbers[0]
  return `${numbers[0]} bis ${numbers[numbers.length - 1]}`
}

/**
 * The label of the button that sends, from the preview.
 *
 * @param preview who the invoices would go to
 * @returns «2 Rechnungen per Mail senden», or «Nichts zu senden» where none goes by mail
 */
export function mailActionText(preview: InvoiceMailPreview): string {
  const count = mailableCount(preview)
  return count === 0 ? 'Nichts zu senden' : `${invoiceCountText(count)} per Mail senden`
}

/**
 * @param preview who the invoices would go to
 * @returns how many would go into the outbox
 */
export function mailableCount(preview: InvoiceMailPreview): number {
  return preview.lines.filter((line) => line.outlook === 'MAIL').length
}

/**
 * The sentence above the lists of a run that sent.
 *
 * @param result what the run did
 * @returns for example «2 Rechnungen eingereiht, 1 ohne E-Mail-Adresse.»
 */
export function mailResultText(result: InvoiceMailResult): string {
  const queued = `${invoiceCountText(result.queued.length)} eingereiht`
  const rest = [
    result.withoutAddress.length > 0
      ? `${formatCount(result.withoutAddress.length)} ohne E-Mail-Adresse`
      : null,
    result.skipped.length > 0 ? `${formatCount(result.skipped.length)} übersprungen` : null,
    result.failed.length > 0 ? `${formatCount(result.failed.length)} fehlgeschlagen` : null,
  ].filter((part) => part !== null)
  return `${[queued, ...rest].join(', ')}.`
}

/**
 * The name to show for an invoice of a list: its number, else «Entwurf 17».
 *
 * @param row an invoice of a preview or a result
 * @returns its label
 */
export function invoiceLabel(row: { documentId: number; documentNumber?: string | null }): string {
  return row.documentNumber ?? `Entwurf ${row.documentId}`
}

function roundToRappen(value: number): number {
  return Math.round(value * 100) / 100
}
