import { formatDate, parseDecimal } from './format'
import { monthLabel } from './subscription'
import type {
  InvoiceFinaliseRate,
  InvoiceFinaliseRateGroup,
  IssueRateBody,
  IssueRateChoice,
  IssueRateOutlook,
  VatExchangeRateMethod,
} from './types'

/**
 * The rate an invoice in a foreign currency is issued at: the rate of the ESTV of its date, the
 * daily rate of that day or the monthly average of its month — MWSTV Art. 45 (backend ADR-0189,
 * frontend ADR-0101).
 *
 * <p>Nothing here fetches a rate. The backend suggests one — the rate of the invoice issued last
 * at that kind and day, else the rate in the draft — and whoever issues confirms it.
 */

/** How many decimals a rate may carry: the column on the document holds six. */
export const RATE_DECIMALS = 6

/**
 * @param documentUrl the address of the invoice draft
 * @returns the address of what issuing it asks about its rate
 */
export function issueRateUrl(documentUrl: string): string {
  return `${documentUrl}/issue-rate`
}

/**
 * Names a rate of the ESTV the way the masks show it.
 *
 * @param kind which rate of the ESTV
 * @param rateDate the day it is of, `yyyy-MM-dd`
 * @returns «Tageskurs der ESTV (Devisen Verkauf) vom 30.11.2026» or «Monatsmittelkurs der ESTV
 *   für November 2026»
 */
export function rateKindText(kind: VatExchangeRateMethod, rateDate: string): string {
  return kind === 'MONTHLY_AVERAGE'
    ? `Monatsmittelkurs der ESTV für ${monthLabel(rateDate.slice(0, 7))}`
    : `Tageskurs der ESTV (Devisen Verkauf) vom ${formatDate(rateDate)}`
}

/**
 * Shows a rate with the decimals it has, at most six, and without a thousands mark.
 *
 * @param rate the rate; absent for none
 * @returns «0.9387», or «–» for none
 */
export function formatRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return '–'
  return String(Number(rate.toFixed(RATE_DECIMALS)))
}

/**
 * Checks a rate typed into a field, with the sentences the backend answers.
 *
 * @param input what is in the field
 * @returns the message, or `null` for a rate the backend takes
 */
export function rateError(input: string): string | null {
  if (input.trim() === '') return 'Der Kurs fehlt.'
  const rate = parseDecimal(input)
  if (rate === null) return 'Der Kurs ist keine Zahl.'
  if (rate <= 0) return 'Der Kurs muss grösser als null sein.'
  if (decimalsOf(input) > RATE_DECIMALS) return 'Ein Kurs hat höchstens sechs Nachkommastellen.'
  return null
}

/** The decimals a typed number carries, without trailing zeros: 0.938700 has four. */
function decimalsOf(input: string): number {
  const cleaned = input.trim().replace(/[’']/g, '').replace(',', '.')
  const point = cleaned.indexOf('.')
  if (point < 0) return 0
  return cleaned.slice(point + 1).replace(/0+$/, '').length
}

/**
 * The body `…/finalise` gets for a confirmed rate.
 *
 * <p>Kind and day travel with the rate. The backend refuses a kind that is not the method of the
 * tenant, and a day the invoice no longer asks for: a dialog that stood open while somebody moved
 * the invoice date is refused instead of issued at the rate of another day.
 *
 * @param choice the kind of rate confirmed, with its day
 * @param rate the rate confirmed
 * @returns the body
 */
export function issueRateBodyOf(choice: IssueRateChoice, rate: number): IssueRateBody {
  return {
    exchangeRate: rate,
    exchangeRateKind: choice.exchangeRateKind,
    rateDate: choice.rateDate,
  }
}

/**
 * What the dialog says about the rate in the draft.
 *
 * @param outlook what issuing asked
 * @returns «Im Entwurf steht 0.9412 vom 07.11.2026.», or «… ohne Kursdatum.» without a day
 */
export function draftRateText(outlook: IssueRateOutlook): string {
  const day =
    outlook.draftRateDate == null ? 'ohne Kursdatum' : `vom ${formatDate(outlook.draftRateDate)}`
  return `Im Entwurf steht ${formatRate(outlook.draftRate)} ${day}.`
}

/**
 * Whether issuing has to ask for a rate first: the invoice needs one of the ESTV, and the one in
 * the draft is not of the day its date asks for.
 *
 * @param outlook what issuing asked
 * @returns true where the dialog «Kurs bestätigen» opens
 */
export function asksForRate(outlook: IssueRateOutlook): boolean {
  return outlook.required && !outlook.fits && outlook.choices.length > 0
}

/** What tells the groups of drafts apart: currency, kind and day of the rate. */
export type RateGroupKey = Pick<
  InvoiceFinaliseRateGroup,
  'currency' | 'exchangeRateKind' | 'rateDate'
>

/**
 * @param group a group of drafts, or a rate given for one
 * @returns the key a rate stands under: currency, kind and day
 */
export function rateKeyOf(group: RateGroupKey): string {
  return `${group.currency}|${group.exchangeRateKind}|${group.rateDate}`
}

/** What is typed for one group in the block «Kurse», with the group it is for. */
export type TypedRate = RateGroupKey & { input: string }

/**
 * The rates to send for what is typed in the block «Kurse»: one per group with a rate the backend
 * takes. An empty field gives none, and so does a wrong one: its message stands at the field, and
 * the drafts that need the rate stay out.
 *
 * @param typed what is in the field of each group
 * @returns the rates, in the order of the fields
 */
export function ratesOf(typed: readonly TypedRate[]): InvoiceFinaliseRate[] {
  return typed.flatMap(({ input, currency, exchangeRateKind, rateDate }) => {
    const rate = parseDecimal(input)
    if (rateError(input) !== null || rate === null) return []
    return [{ currency, exchangeRateKind, rateDate, exchangeRate: rate }]
  })
}

/**
 * Joins the groups of rates of several portions: a group that stands in several adds up its
 * drafts.
 *
 * <p>The suggestion follows the backend over the whole selection: the rate of the invoice issued
 * last at that kind and day — the same in every portion —, else that of the first draft whose
 * own rate fits, else that of the first draft. A portion holds a fitting draft where not each of
 * its drafts needs the rate.
 *
 * @param groups the groups of all portions, in the order of the portions
 * @returns one group per currency, kind and day, in the order they first appear
 */
export function mergeRateGroups(
  groups: readonly InvoiceFinaliseRateGroup[],
): InvoiceFinaliseRateGroup[] {
  const merged = new Map<string, InvoiceFinaliseRateGroup>()
  const suggestedByFit = new Set<string>()
  for (const group of groups) {
    const key = rateKeyOf(group)
    const fits = group.needingRate < group.count
    const before = merged.get(key)
    const takesSuggestion = before === undefined || (fits && !suggestedByFit.has(key))
    if (fits) suggestedByFit.add(key)
    if (before === undefined) {
      merged.set(key, { ...group })
      continue
    }
    merged.set(key, {
      ...before,
      count: before.count + group.count,
      needingRate: before.needingRate + group.needingRate,
      draftRate: sameRate(before.draftRate, group.draftRate),
      exchangeRate: before.exchangeRate ?? group.exchangeRate,
      suggestedRate: takesSuggestion ? group.suggestedRate : before.suggestedRate,
      suggestionOrigin: takesSuggestion ? group.suggestionOrigin : before.suggestionOrigin,
    })
  }
  return [...merged.values()]
}

/** The rate two portions share, or none where they differ or one has none. */
function sameRate(left?: number | null, right?: number | null): number | null {
  return left != null && right != null && left === right ? left : null
}

/**
 * What the row of a group says about its drafts.
 *
 * @param group the group
 * @returns «3 Entwürfe, 2 mit einem Kurs eines anderen Tages» or «1 Entwurf»
 */
export function groupCountText(
  group: Pick<InvoiceFinaliseRateGroup, 'count' | 'needingRate'>,
): string {
  const drafts = group.count === 1 ? '1 Entwurf' : `${group.count} Entwürfe`
  if (group.needingRate === 0) return drafts
  return `${drafts}, ${group.needingRate} mit einem Kurs eines anderen Tages`
}
