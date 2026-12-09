import type { SalesDocumentKind } from './salesDocument'

/**
 * The column that names the document and opens it; it cannot be hidden.
 *
 * <p>A draft has no number yet and shows «Entwurf 12» in its place, so the column names every
 * row all the same.
 */
export const DOCUMENT_LIST_FIXED_COLUMN = 'documentNumber'

/** The columns every document list showed before its columns could be chosen. */
const COMMON_DEFAULT_COLUMNS = [
  'documentNumber',
  'documentDate',
  'partnerName',
  'status',
  'totalNet',
  'totalGross',
]

/**
 * The columns a document list shows where nobody chose: the columns it always had.
 *
 * <p>Keys of the server's catalogue (backend ADR-0187), so the same word picks the column on
 * screen and the column the search runs through. «Offen» stands only where a document can owe
 * money; «Referenz», «Gültig bis» and «Fällig» are offered but not shown.
 *
 * @param kind the kind of document the list shows
 * @returns the keys, in the order the list always had them
 */
export function documentListDefaultColumns(kind: SalesDocumentKind): string[] {
  return kind.receivable ? [...COMMON_DEFAULT_COLUMNS, 'open'] : [...COMMON_DEFAULT_COLUMNS]
}
