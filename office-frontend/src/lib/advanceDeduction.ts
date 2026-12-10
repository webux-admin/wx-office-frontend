import { formatAmount, formatDate, formatPercent } from './format'
import type {
  AdvanceDeductionCandidate,
  AdvanceDeductionShare,
  DocumentLine,
  ReceiptKind,
} from './types'

/**
 * The advance invoices a final invoice takes off: without VAT, rate by rate, and the VAT only on
 * what is left — MWSTG Art. 27 Abs. 2 and MWST-Branchen-Info 19, Ziff. E.1.4.2 (backend ADR-0196,
 * frontend ADR-0107).
 *
 * <p>Nothing here works out an amount. What an advance takes off comes from the backend, after
 * its Gutschriften and write-offs, and the totals of the draft come back with the draft.
 */

/**
 * @param documentUrl the address of the invoice draft, for example `/api/tenants/1/invoices/42`
 * @returns the address of the advance invoices it could take off
 */
export function advanceCandidatesUrl(documentUrl: string): string {
  return `${documentUrl}/advance-deductions/candidates`
}

/**
 * @param documentUrl the address of the invoice draft
 * @returns the address that takes one advance invoice off it
 */
export function advanceDeductionsUrl(documentUrl: string): string {
  return `${documentUrl}/advance-deductions`
}

/**
 * @param tenantId the tenant
 * @param documentId the invoice draft
 * @returns the query key of its candidates
 */
export function advanceCandidatesKey(tenantId: number, documentId: number) {
  return ['advance-deduction-candidates', tenantId, documentId] as const
}

/**
 * Whether a line takes an advance invoice off. Such a line is never edited: its amount follows
 * from the advance, and the backend refuses a change. It may be removed and written again.
 *
 * @param line a line of a document
 * @returns true for the deduction of an advance invoice
 */
export function isAdvanceDeduction(line: DocumentLine): boolean {
  return typeof line.settlesDocumentId === 'number'
}

/**
 * The advance invoices a document takes off already, each once and in order.
 *
 * @param lines the lines of the document; absent for none
 * @returns the ids of the advance invoices, ascending
 */
export function takenOffIds(lines: readonly DocumentLine[] | undefined): number[] {
  const ids = (lines ?? []).flatMap((line) =>
    typeof line.settlesDocumentId === 'number' ? [line.settlesDocumentId] : [],
  )
  return [...new Set(ids)].sort((left, right) => left - right)
}

/**
 * Names an advance invoice the way the position on the final invoice does.
 *
 * @param candidate the advance invoice
 * @returns «RE-2026-0041 vom 02.03.2026»
 */
export function candidateTitle(candidate: AdvanceDeductionCandidate): string {
  return `${candidate.documentNumber} vom ${formatDate(candidate.documentDate)}`
}

/**
 * One share of an advance invoice as the dialog lists it: the amount without VAT and its rate.
 *
 * @param share what comes off under one category and rate
 * @param currency the currency of the advance invoice
 * @returns «20’000.00 CHF ohne MWST zu 8.1 %»
 */
export function shareText(share: AdvanceDeductionShare, currency: string): string {
  return `${formatAmount(share.net)} ${currency} ohne MWST zu ${formatPercent(share.vatRate)}`
}

/**
 * What the dialog says about a choice before it is taken: one position per rate, without VAT.
 *
 * @param candidate the advance invoice
 * @returns «Eine Position» or «2 Positionen», with what they come to
 */
export function deductionSummary(candidate: AdvanceDeductionCandidate): string {
  const count = candidate.shares.length
  const positions = count === 1 ? 'Eine Position' : `${count} Positionen`
  return `${positions} über −${formatAmount(candidate.net)} ${candidate.currency} ohne MWST (${formatAmount(candidate.gross)} mit MWST).`
}

/**
 * The hint over a customer credit of the kind «Vorauszahlung» that is set against an invoice.
 *
 * <p>For a tenant that reports VAT the regular way is the Akontorechnung: it fixes the rate when
 * the money comes in (MWSTG Art. 40 Abs. 1 Bst. c), and the final invoice takes it off net, rate
 * by rate. Where the session may not read the tenant the liability is unknown, and the hint says
 * when it applies instead of staying away (frontend ADR-0107).
 *
 * @param kind the kind of the credit
 * @param vatLiable whether the tenant reports VAT; absent where it is not known
 * @returns the sentence, or `null` where it does not apply
 */
export function advanceCreditHint(
  kind: ReceiptKind,
  vatLiable: boolean | undefined,
): string | null {
  if (kind !== 'ADVANCE' || vatLiable === false) return null
  const way =
    'die Akontorechnung: sie hält den Steuersatz fest, sobald das Geld eingeht (MWSTG Art. 40 Abs. 1 Bst. c), und die Schlussrechnung verrechnet sie netto je Satz.'
  return vatLiable === true
    ? `Dieser Mandant rechnet die Mehrwertsteuer ab. Der reguläre Weg ist ${way}`
    : `Rechnet der Mandant die Mehrwertsteuer ab, ist der reguläre Weg ${way}`
}
