import type { DocumentChainEntry, DocumentRelation } from '../../lib/types'

/** What each relation is called in the register. */
const RELATION_LABELS: Record<DocumentRelation, string> = {
  SELF: 'Dieser Beleg',
  PREDECESSOR: 'Vorgängerbeleg',
  SUCCESSOR: 'Nachfolgebeleg',
  REVERSAL: 'Storno',
  RELATED: 'Verwandt',
}

/**
 * What a relation is called.
 *
 * @param relation the relation as the API returned it
 * @returns its German name, and the code itself for one this version does not know
 */
export function relationLabel(relation: DocumentRelation): string {
  return RELATION_LABELS[relation] ?? relation
}

/**
 * The documents that were written from this one.
 *
 * <p>Only the direct ones would be a half answer: a Rechnung written from a Lieferschein of
 * this Auftrag came out of this Auftrag too, and whoever is about to take the document back
 * has to know about it.
 *
 * @param chain the chain as the API returned it
 * @returns the successors, oldest first, empty when nothing was written from this document
 */
export function successorsOf(
  chain: readonly DocumentChainEntry[] | undefined,
): DocumentChainEntry[] {
  return (chain ?? []).filter((entry) => entry.relation === 'SUCCESSOR')
}

/**
 * The sentence that warns about documents written from this one.
 *
 * <p>Named rather than counted: «2 Nachfolgebelege» sends the reader to the register, while
 * the numbers answer the question on the spot. Beyond three the count takes over, because a
 * header line is not a list.
 *
 * @param chain the chain as the API returned it
 * @returns the sentence, or `null` where nothing was written from this document
 */
export function successorNotice(
  chain: readonly DocumentChainEntry[] | undefined,
): string | null {
  const successors = successorsOf(chain)
  if (successors.length === 0) return null
  const named = successors
    .slice(0, 3)
    .map((entry) => entry.documentNumber ?? `Entwurf ${entry.id}`)
  const rest = successors.length - named.length
  const list = named.join(', ') + (rest > 0 ? ` und ${rest} weitere` : '')
  return successors.length === 1
    ? `Aus diesem Beleg wurde ${list} geschrieben.`
    : `Aus diesem Beleg wurden ${list} geschrieben.`
}

/**
 * The documents this one was taken over from directly.
 *
 * <p>One for an ordinary follow-up, several for a collecting invoice: its positions come out
 * of several Lieferscheine, and the backend names each of them as a predecessor one step up
 * (backend ADR-0175). The documents further up — the Auftrag behind a Lieferschein — are not
 * among them.
 *
 * @param chain the chain as the API returned it
 * @returns the direct predecessors, oldest first, empty when the document was written fresh
 */
export function directPredecessorsOf(
  chain: readonly DocumentChainEntry[] | undefined,
): DocumentChainEntry[] {
  return (chain ?? []).filter(
    (entry) => entry.relation === 'PREDECESSOR' && entry.distance === -1,
  )
}

/**
 * The sentence that names the documents a collecting invoice was taken over from.
 *
 * <p>Only for two or more: a single predecessor is the ordinary takeover, which the register
 * «Zusammenhänge» shows as it always did. Several stand on one invoice only when a run wrote
 * them into a collecting draft, and then the head of the document says which. Named up to
 * three, then counted, like {@link successorNotice}.
 *
 * @param chain the chain as the API returned it
 * @returns for example «Übernommen aus LS-2026-0001, LS-2026-0002 und LS-2026-0003.», or
 *          `null` where the document has fewer than two direct predecessors
 */
export function predecessorNotice(
  chain: readonly DocumentChainEntry[] | undefined,
): string | null {
  const predecessors = directPredecessorsOf(chain)
  if (predecessors.length < 2) return null
  const named = predecessors
    .slice(0, 3)
    .map((entry) => entry.documentNumber ?? `Entwurf ${entry.id}`)
  const rest = predecessors.length - named.length
  const list =
    rest > 0
      ? `${named.join(', ')} und ${rest} weiteren`
      : `${named.slice(0, -1).join(', ')} und ${named[named.length - 1]}`
  return `Übernommen aus ${list}.`
}

/**
 * The sentence that warns a draft about a document it was taken over from and that was
 * reversed since.
 *
 * <p>A takeover refuses a reversed document, and so does the monthly run; a predecessor that is
 * reversed now was reversed after its positions were copied. Issuing the draft would still
 * charge them — for a collecting invoice, and the goods of a Lieferschein whose Storno put them
 * back would leave the store a second time. Nothing is blocked: whoever reversed the
 * Lieferschein may well have meant the invoice to stand, so the head says it and the user
 * decides (backend ADR-0175).
 *
 * @param chain the chain as the API returned it
 * @returns for example «LS-2026-0001 wurde storniert, nachdem Positionen daraus übernommen
 *          wurden. Positionen prüfen.», or `null` where no direct predecessor is reversed
 */
export function cancelledPredecessorNotice(
  chain: readonly DocumentChainEntry[] | undefined,
): string | null {
  const cancelled = directPredecessorsOf(chain).filter((entry) => entry.status === 'CANCELLED')
  if (cancelled.length === 0) return null
  const names = cancelled.map((entry) => entry.documentNumber ?? `Entwurf ${entry.id}`)
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`
  return names.length === 1
    ? `${list} wurde storniert, nachdem Positionen daraus übernommen wurden. Positionen prüfen.`
    : `${list} wurden storniert, nachdem Positionen daraus übernommen wurden. Positionen prüfen.`
}

/**
 * How a chain entry is written in a row: number first, kind of document after it.
 *
 * @param entry one document of the chain
 * @returns for example «RE-2026-0007 · Rechnung», and the draft wording where there is no
 *          number yet
 */
export function chainEntryLabel(entry: DocumentChainEntry): string {
  return `${entry.documentNumber ?? `Entwurf ${entry.id}`} · ${entry.documentTypeName}`
}
