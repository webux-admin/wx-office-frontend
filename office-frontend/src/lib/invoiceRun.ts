import { api } from './api'
import { formatAmount, formatCount } from './format'
import { mergeRateGroups } from './issueRate'
import type { LicensedModuleCode } from './modules'
import { OUTBOX_MODULE, OUTBOX_RIGHTS } from './outbox'
import { INVOICE_KIND } from './salesDocument'
import type {
  InvoiceFinaliseLeft,
  InvoiceFinaliseOutlook,
  InvoiceFinalisePreview,
  InvoiceFinaliseRate,
  InvoiceFinaliseResult,
  InvoiceFinaliseRunRequest,
  InvoiceFinaliseTotal,
  InvoiceMailLeft,
  InvoiceMailOutlook,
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

/** What came of asking portion by portion. */
export type AskedInPortions<T> = {
  answers: T[]
  /** The ids of the portion that broke: the server may have worked on them, nobody knows here. */
  unanswered: number[]
  /** The ids of the portions after it, which were never sent. */
  notAsked: number[]
  /** What broke, `null` where everything was answered. */
  error: unknown
}

/**
 * Asks for each portion in turn and stops at the first that breaks as a whole.
 *
 * <p>In turn and not at once, because the numbers follow the order of the selection. Stopping
 * because a broken request — a lost connection, a session that ended — may break the next one
 * too, and the portions after it would otherwise be issued ahead of the one that broke. What the
 * portions before it answered is kept in every case.
 *
 * @param ids the selection, in its order
 * @param ask asks the server for one portion
 * @param onAnswered told after each answer how many of the selection are answered
 * @param size how many per portion
 * @returns the answers in order, and what was left open
 * @throws Error the one of the first portion: with no answer at all there is nothing to show
 */
export async function askInPortions<T>(
  ids: readonly number[],
  ask: (portion: number[]) => Promise<T>,
  onAnswered: (count: number) => void = () => {},
  size: number = INVOICE_RUN_PORTION,
): Promise<AskedInPortions<T>> {
  const portions = portionsOf(ids, size)
  const answers: T[] = []
  for (let index = 0; index < portions.length; index++) {
    try {
      answers.push(await ask(portions[index]))
    } catch (error) {
      if (index === 0) throw error
      return {
        answers,
        unanswered: portions[index],
        notAsked: portions.slice(index + 1).flat(),
        error,
      }
    }
    onAnswered(portions.slice(0, index + 1).flat().length)
  }
  return { answers, unanswered: [], notAsked: [], error: null }
}

/**
 * Asks what issuing the drafts would do.
 *
 * @param tenantId the tenant
 * @param documentIds the drafts, in the order their numbers would follow
 * @param rates the rates of the ESTV given in the block «Kurse», each for every draft of its
 *   group (backend ADR-0189); every portion gets all of them
 * @returns one preview over all portions
 * @throws Error when a portion breaks: half a preview would count wrong
 */
export async function fetchFinalisePreview(
  tenantId: number,
  documentIds: readonly number[],
  rates: readonly InvoiceFinaliseRate[] = [],
): Promise<InvoiceFinalisePreview> {
  const { answers, error } = await askInPortions(documentIds, (portion) =>
    api.post<InvoiceFinalisePreview>(
      finalisePreviewUrl(tenantId),
      finaliseRequestOf(portion, rates),
    ),
  )
  if (error !== null) throw error
  return mergeFinalisePreviews(answers)
}

/** An invoice the server said nothing about: what the preview knew, and what to tell. */
type InvoiceWithoutAnswer = Pick<
  InvoiceFinaliseLeft,
  'documentId' | 'documentNumber' | 'recipientName' | 'message'
>

/** What a run that issues came to on this screen: the lists of the backend and what stayed open. */
export type InvoiceFinaliseOutcome = InvoiceFinaliseResult & {
  /** Asked for without an answer: issued or not, only the document itself says. */
  unanswered: InvoiceWithoutAnswer[]
  /** Never asked for, because the run stopped before. */
  notAsked: InvoiceWithoutAnswer[]
  /** What was confirmed, for the invoices issued with another amount, by document. */
  changed: ReadonlyMap<number, string>
}

/**
 * Issues the drafts the preview showed as issuable, and no other.
 *
 * <p>What the preview refused stays out on purpose: somebody may have mended it since, and it
 * would be issued without ever having been in the count and the sum that were confirmed. Both the
 * refused and the skipped stand in the outcome with the reason of the preview, so nothing of the
 * selection is missing from the lists. An invoice issued with another amount than confirmed — its
 * draft was changed in between — is marked.
 *
 * @param tenantId the tenant
 * @param preview the preview that was confirmed
 * @param rates the rates that preview was worked out with: the run issues at exactly those
 * @param onAnswered told after each portion how many are done
 * @returns the lists over the whole selection
 * @throws Error when not even the first portion was answered
 */
export async function runFinalise(
  tenantId: number,
  preview: InvoiceFinalisePreview,
  rates: readonly InvoiceFinaliseRate[] = [],
  onAnswered?: (count: number) => void,
): Promise<InvoiceFinaliseOutcome> {
  const ids = preview.lines
    .filter((line) => line.outlook === 'ISSUE')
    .map((line) => line.documentId)
  const asked = await askInPortions(
    ids,
    (portion) =>
      api.post<InvoiceFinaliseResult>(finaliseRunUrl(tenantId), finaliseRequestOf(portion, rates)),
    onAnswered,
  )
  const result = mergeFinaliseResults(asked.answers)
  return {
    ...withPreviewLeft(result, preview),
    unanswered: leftOf(preview.lines, asked.unanswered, unansweredText(asked.error)),
    notAsked: leftOf(preview.lines, asked.notAsked, NOT_ASKED),
    changed: changedSince(preview, result),
  }
}

/**
 * The invoices issued with another amount or currency than the confirmed preview showed.
 *
 * @param preview the preview that was confirmed
 * @param result what the run issued
 * @returns per document what had been confirmed, for example «108.10 CHF»
 */
export function changedSince(
  preview: InvoiceFinalisePreview,
  result: InvoiceFinaliseResult,
): ReadonlyMap<number, string> {
  const confirmed = new Map(preview.lines.map((line) => [line.documentId, line]))
  const changed = new Map<number, string>()
  for (const issued of result.issued) {
    const line = confirmed.get(issued.documentId)
    if (line === undefined || line.totalGross == null) continue
    const same =
      line.currency === issued.currency &&
      roundToRappen(line.totalGross) === roundToRappen(issued.totalGross)
    if (!same) {
      changed.set(issued.documentId, `${formatAmount(line.totalGross)} ${line.currency ?? ''}`.trim())
    }
  }
  return changed
}

/**
 * What a run that issued leaves to be sent: the invoices it issued, and the ones it found issued
 * already — after a request that broke, those are the ones it had issued itself. A reversed one is
 * found issued too, and nothing of it is sent. The backend looks again at each before it queues
 * anything.
 *
 * @param outcome what the run did
 * @returns the documents, the ones issued first
 */
export function sendableOf(outcome: Pick<InvoiceFinaliseOutcome, 'issued' | 'skipped'>): number[] {
  const found = outcome.skipped.filter((row) => row.documentNumber != null && !row.cancelled)
  return [...outcome.issued, ...found].map((row) => row.documentId)
}

/** The rows of the preview an answer never came for, with what to tell about them. */
function leftOf(
  lines: readonly { documentId: number; documentNumber?: string | null; recipientName?: string | null }[],
  ids: readonly number[],
  message: string,
): InvoiceWithoutAnswer[] {
  const wanted = new Set(ids)
  return lines
    .filter((line) => wanted.has(line.documentId))
    .map((line) => ({
      documentId: line.documentId,
      documentNumber: line.documentNumber,
      recipientName: line.recipientName,
      message,
    }))
}

/** Why a portion was never sent. */
const NOT_ASKED = 'Nicht gesendet: der Lauf hat vorher angehalten.'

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
        cancelled: line.cancelled,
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

/** What a run that sends came to on this screen. */
export type InvoiceMailOutcome = InvoiceMailResult & {
  /** Asked for without an answer: queued or not, only the outbox says. */
  unanswered: InvoiceMailLeft[]
  /** Never asked for, because the run stopped before. */
  notAsked: InvoiceMailLeft[]
  /** Taken out of the confirmed preview by hand. */
  deselected: InvoiceMailLeft[]
  /** What still waits to be sent: everything that may go another time. */
  waiting: number[]
}

/**
 * Puts the invoices the preview showed by mail, and that stayed ticked, into the outbox — and no
 * other: a mail cannot be called back, so it goes only to an address somebody has seen.
 *
 * @param tenantId the tenant
 * @param preview the preview that was confirmed
 * @param deselected the invoices taken out of it, for example for a wrong address
 * @param onAnswered told after each portion how many are done
 * @returns the lists over the whole selection
 * @throws Error when not even the first portion was answered
 */
export async function runMail(
  tenantId: number,
  preview: InvoiceMailPreview,
  deselected: ReadonlySet<number>,
  onAnswered?: (count: number) => void,
): Promise<InvoiceMailOutcome> {
  const byMail = preview.lines.filter((line) => line.outlook === 'MAIL')
  const asked = await askInPortions(
    byMail.map((line) => line.documentId).filter((documentId) => !deselected.has(documentId)),
    (portion) => api.post<InvoiceMailResult>(mailRunUrl(tenantId), requestOf(portion)),
    onAnswered,
  )
  const result = mergeMailResults(asked.answers)
  const left = (outlook: InvoiceMailOutlook): InvoiceMailLeft[] =>
    preview.lines
      .filter((line) => line.outlook === outlook)
      .map((line) => ({
        documentId: line.documentId,
        documentNumber: line.documentNumber,
        recipientName: line.recipientName,
        message: line.reason ?? '',
      }))
  const unanswered = leftOf(byMail, asked.unanswered, unansweredText(asked.error))
  const notAsked = leftOf(byMail, asked.notAsked, NOT_ASKED)
  const heldBack = leftOf(byMail, [...deselected], 'Abgewählt, nicht gesendet.')
  return {
    queued: result.queued,
    withoutAddress: [...left('NO_ADDRESS'), ...result.withoutAddress],
    skipped: [...left('SKIP'), ...result.skipped],
    failed: [...left('REFUSE'), ...result.failed],
    unanswered,
    notAsked,
    deselected: heldBack,
    waiting: [...result.failed, ...unanswered, ...notAsked, ...heldBack].map((row) => row.documentId),
  }
}

function requestOf(documentIds: number[]): InvoiceRunRequest {
  return { documentIds }
}

/** The drafts of one portion with the rates; without rates the field is left out, as before. */
function finaliseRequestOf(
  documentIds: number[],
  rates: readonly InvoiceFinaliseRate[],
): InvoiceFinaliseRunRequest {
  return rates.length === 0 ? { documentIds } : { documentIds, rates: [...rates] }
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
 * Joins the previews of several portions into one, adding the totals per currency and the drafts
 * of each group of rates.
 *
 * @param previews the previews, in the order of the portions
 * @returns one preview, the currencies and groups in the order they first appear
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
    rates: mergeRateGroups(previews.flatMap((preview) => preview.rates)),
  }
}

/**
 * Joins the results of several portions.
 *
 * @param results the results, in the order of the portions
 * @returns one result in the order of the selection
 */
export function mergeFinaliseResults(
  results: readonly InvoiceFinaliseResult[],
): InvoiceFinaliseResult {
  return {
    issued: results.flatMap((result) => result.issued),
    skipped: results.flatMap((result) => result.skipped),
    failed: results.flatMap((result) => result.failed),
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
 * Joins the results of sending of several portions.
 *
 * @param results the results, in the order of the portions
 * @returns one result
 */
export function mergeMailResults(results: readonly InvoiceMailResult[]): InvoiceMailResult {
  return {
    queued: results.flatMap((result) => result.queued),
    withoutAddress: results.flatMap((result) => result.withoutAddress),
    skipped: results.flatMap((result) => result.skipped),
    failed: results.flatMap((result) => result.failed),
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
 * @param outcome what the run did
 * @returns for example «2 Rechnungen ausgestellt, 1 übersprungen, 1 fehlgeschlagen.»
 */
export function finaliseResultText(outcome: InvoiceFinaliseOutcome): string {
  return sentenceOf(`${invoiceCountText(outcome.issued.length)} ausgestellt`, [
    [outcome.skipped.length, 'übersprungen'],
    [outcome.failed.length, 'fehlgeschlagen'],
    [outcome.unanswered.length, 'ohne Antwort'],
    [outcome.notAsked.length, 'nicht gesendet'],
  ])
}

/** «2 Rechnungen ausgestellt, 1 übersprungen.», a part with nothing in it left out. */
function sentenceOf(head: string, parts: readonly (readonly [number, string])[]): string {
  const rest = parts
    .filter(([count]) => count > 0)
    .map(([count, word]) => `${formatCount(count)} ${word}`)
  return `${[head, ...rest].join(', ')}.`
}

/**
 * The numbers a run gave. «bis» only where every number between is there: same kind and year, one
 * after the other, rising. Everything else is named one by one.
 *
 * @param result what the run did
 * @returns for example «RE-2026-0001 bis RE-2026-0030, RE-2027-0001», or null for none
 */
export function issuedNumbersText(result: Pick<InvoiceFinaliseResult, 'issued'>): string | null {
  const ranges: { first: string; last: string }[] = []
  for (const { documentNumber } of result.issued) {
    const range = ranges.at(-1)
    if (range !== undefined && follows(range.last, documentNumber)) range.last = documentNumber
    else ranges.push({ first: documentNumber, last: documentNumber })
  }
  if (ranges.length === 0) return null
  return ranges
    .map(({ first, last }) => (first === last ? first : `${first} bis ${last}`))
    .join(', ')
}

/** Whether the second number is the very next one of the same series. */
function follows(before: string, after: string): boolean {
  const one = /^(.*?)(\d+)$/.exec(before)
  const next = /^(.*?)(\d+)$/.exec(after)
  if (one === null || next === null) return false
  return one[1] === next[1] && Number(next[2]) === Number(one[2]) + 1
}

/**
 * The label of the button that sends.
 *
 * @param count how many invoices are ticked to go by mail
 * @returns «2 Rechnungen per Mail senden», or «Nichts zu senden» for none
 */
export function mailActionText(count: number): string {
  return count === 0 ? 'Nichts zu senden' : `${invoiceCountText(count)} per Mail senden`
}

/**
 * The invoices of a preview that would go into the outbox.
 *
 * @param preview who the invoices would go to
 * @param deselected the ones taken out by hand
 * @returns how many are left
 */
export function mailableCount(
  preview: InvoiceMailPreview,
  deselected: ReadonlySet<number> = new Set(),
): number {
  return preview.lines.filter(
    (line) => line.outlook === 'MAIL' && !deselected.has(line.documentId),
  ).length
}

/**
 * The sentence above the lists of a run that sent.
 *
 * @param outcome what the run did
 * @returns for example «2 Rechnungen eingereiht, 1 ohne E-Mail-Adresse.»
 */
export function mailResultText(outcome: InvoiceMailOutcome): string {
  return sentenceOf(`${invoiceCountText(outcome.queued.length)} eingereiht`, [
    [outcome.withoutAddress.length, 'ohne E-Mail-Adresse'],
    [outcome.skipped.length, 'übersprungen'],
    [outcome.failed.length, 'fehlgeschlagen'],
    [outcome.unanswered.length, 'ohne Antwort'],
    [outcome.notAsked.length, 'nicht gesendet'],
    [outcome.deselected.length, 'abgewählt'],
  ])
}

// --- what this session has issued and not sent yet ---------------------------------------------

/**
 * What was issued in the runs of this session, what of it still waits to be sent, and which drafts
 * the monthly invoices hold back — kept over the screens, so a link out of a result loses nothing.
 *
 * <p>Ids and numbers only, in the memory of the browser tab: a reload forgets them.
 */
export type InvoiceRunMemory = {
  issued: { documentId: number; documentNumber: string }[]
  unsent: number[]
  heldBack: number[]
}

/** Nothing issued, nothing to send, nothing held back. */
export const NO_INVOICE_RUN_MEMORY: InvoiceRunMemory = { issued: [], unsent: [], heldBack: [] }

/**
 * @param tenantId the tenant
 * @param userId the user: another one at the same browser starts with nothing
 * @returns where the memory of the runs lies in the cache
 */
export function invoiceRunMemoryKey(tenantId: number, userId: number | undefined): readonly unknown[] {
  return ['invoice-run-memory', tenantId, userId ?? null]
}

/**
 * @param memory what was kept so far
 * @param outcome what a run that issues did
 * @returns the memory with what is issued now — by the run, or found issued by it — and waits to
 *          be sent; what it found reversed does not wait
 */
export function withIssued(
  memory: InvoiceRunMemory,
  outcome: Pick<InvoiceFinaliseOutcome, 'issued' | 'skipped'>,
): InvoiceRunMemory {
  const known = new Set(memory.issued.map((row) => row.documentId))
  const found = [...outcome.issued, ...outcome.skipped].flatMap((row) =>
    row.documentNumber == null || known.has(row.documentId)
      ? []
      : [{ documentId: row.documentId, documentNumber: row.documentNumber }],
  )
  const ids = new Set(found.map((row) => row.documentId))
  const reversed = new Set(
    outcome.skipped.filter((row) => row.cancelled).map((row) => row.documentId),
  )
  return {
    issued: [...memory.issued, ...found],
    unsent: [...memory.unsent, ...ids].filter((documentId) => !reversed.has(documentId)),
    heldBack: memory.heldBack.filter((documentId) => !ids.has(documentId)),
  }
}

/**
 * @param memory what was kept so far
 * @param documentIds the invoices a run was asked to send
 * @param outcome what it did
 * @returns the memory without what is sent, printed or skipped; what may go another time stays
 */
export function withSent(
  memory: InvoiceRunMemory,
  documentIds: readonly number[],
  outcome: Pick<InvoiceMailOutcome, 'waiting'>,
): InvoiceRunMemory {
  const asked = new Set(documentIds)
  const waiting = new Set(outcome.waiting)
  return {
    ...memory,
    unsent: memory.unsent.filter(
      (documentId) => !asked.has(documentId) || waiting.has(documentId),
    ),
  }
}

/**
 * @param memory what was kept so far
 * @param preview who the invoices would go to, as somebody has seen it
 * @returns the memory without what does not go by mail: printed, in the outbox already, or not to
 *          be sent at all. It would wait forever, because no run takes it
 */
export function withoutUnmailable(
  memory: InvoiceRunMemory,
  preview: InvoiceMailPreview,
): InvoiceRunMemory {
  const left = new Set(
    preview.lines.filter((line) => line.outlook !== 'MAIL').map((line) => line.documentId),
  )
  return { ...memory, unsent: memory.unsent.filter((documentId) => !left.has(documentId)) }
}

/**
 * @param memory what was kept so far
 * @param heldBack the drafts the last monthly run holds back
 * @param complete the drafts it does not
 * @returns the memory with both applied; drafts of earlier runs stay as they were
 */
export function withHeldBack(
  memory: InvoiceRunMemory,
  heldBack: readonly number[],
  complete: readonly number[],
): InvoiceRunMemory {
  const done = new Set(complete)
  return {
    ...memory,
    heldBack: [...new Set([...memory.heldBack, ...heldBack])].filter((id) => !done.has(id)),
  }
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
