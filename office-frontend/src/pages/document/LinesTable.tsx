import { motion } from 'motion/react'
import { GripVertical, Pencil, TriangleAlert, Trash2 } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { FormattedText } from '../../components/FormattedText'
import { EmptyState } from '../../components/Notice'
import { ACCOUNTING_MODULE, ACCOUNTING_RIGHTS } from '../../lib/accounting'
import { isAdvanceDeduction } from '../../lib/advanceDeduction'
import { formatAmount, formatPercent, formatQuantity } from '../../lib/format'
import { shortLabelForCode, type SelectableEntry } from '../../lib/masterData'
import { useRunsModule } from '../../lib/modules'
import { exceedsOpenQuantity } from '../../lib/openQuantity'
import { INVOICE_KIND } from '../../lib/salesDocument'
import type { DocumentLine, OpenLineQuantity, SalesDocument } from '../../lib/types'
import { useCatalogueLabel, useMasterDataEntries } from '../../masterdata/useMasterData'
import { lotSummary } from './lineForm'
import { SectionPrint } from './SectionPrint'

/**
 * The columns of the position table, in the order they are printed.
 *
 * <p>Only an `ITEM` fills all of them. The other kinds pull several together, which is why
 * the rows are written out below instead of coming out of a generic table.
 */
const COLUMNS: { key: string; header: string; right: boolean; width: string }[] = [
  { key: 'position', header: 'Pos', right: false, width: 'w-[3.75rem]' },
  { key: 'description', header: 'Bezeichnung', right: false, width: '' },
  { key: 'account', header: 'Konto', right: false, width: 'w-[5rem]' },
  { key: 'quantity', header: 'Menge', right: true, width: 'w-[6.875rem]' },
  { key: 'open', header: 'Offen', right: true, width: 'w-[5.625rem]' },
  { key: 'unitPrice', header: 'Einzelpreis', right: true, width: 'w-[7.5rem]' },
  { key: 'discount', header: 'Rabatt', right: true, width: 'w-[6.875rem]' },
  { key: 'vat', header: 'MwSt', right: true, width: 'w-[5.625rem]' },
  { key: 'net', header: 'Netto', right: true, width: 'w-[7.5rem]' },
]

/**
 * The columns this document actually needs.
 *
 * <p>A document without a single discount does not get a Rabatt column: an empty column is a
 * question the reader has to answer for themselves, and the mask should say what the printed
 * document will say. The Offen column follows the same rule — it appears only where the
 * caller handed the open quantities in.
 *
 * @param lines    the lines of the document
 * @param showsOpen whether what is still open on each position is known
 * @param showsAccount whether this tenant keeps books and this session may read them
 * @returns the columns to draw, in the order they are printed
 */
function columnsFor(
  lines: readonly DocumentLine[],
  showsOpen: boolean,
  showsAccount: boolean,
) {
  return COLUMNS.filter(
    (column) =>
      (column.key !== 'discount' || hasDiscount(lines)) &&
      (column.key !== 'open' || showsOpen) &&
      (column.key !== 'account' || showsAccount),
  )
}

/**
 * Whether any line of the document carries a discount.
 *
 * @param lines the lines of the document
 * @returns true as soon as one line was given one, in either of its two forms
 */
function hasDiscount(lines: readonly DocumentLine[]): boolean {
  return lines.some(
    (line) =>
      (line.discountPercent !== undefined && line.discountPercent !== 0) ||
      (line.discountAmount !== undefined && line.discountAmount !== 0),
  )
}

/** How the grip of a line is named, for the reader and for the focus. */
function handleLabel(position: number): string {
  return `Position ${position} verschieben`
}

const CELL = 'px-5 py-2.5 align-middle'
const NUMBER_CELL = `${CELL} text-right font-mono tabular-nums`
/** The grip stands in front of everything else and takes no more room than the icon needs. */
const HANDLE_COLUMN = 'w-[2.75rem] pr-0'
const ACTION_COLUMN = 'w-[6.25rem]'

type LineAction = (line: DocumentLine) => void

/**
 * The positions of a document, in the four shapes a line can take.
 *
 * <p>Not a {@link DataTable}: a document line is not a record with one value per column. A
 * comment runs across the table, a subtotal carries sums instead of a price, and a page break
 * is a rule with a caption. Sorting and paging, which is what the shared table is for, a
 * document has none of — its order is the printed order.
 *
 * <p>Positions are sorted by dragging them at the grip in front of the row, or by holding the
 * grip with the keyboard and pressing an arrow key.
 *
 * <p>No amount is worked out here, the subtotals included. What the backend answers is what
 * is shown — the open quantities included.
 */
export function LinesTable({
  tenantId,
  document,
  editable,
  busy,
  onEdit,
  onMove,
  onRemove,
  openOfOwnLines,
  openOfPredecessorLines,
  shortfalls,
  positionErrors,
  onSectionPrint,
}: {
  tenantId: number
  document: SalesDocument
  /** False once the document is issued: nothing may change about a document that is out. */
  editable: boolean
  /** True while a change is on its way; the controls stay put but stop answering. */
  busy: boolean
  onEdit: LineAction
  /** Moves a line to another position, counted the way the lines are numbered. */
  onMove: (line: DocumentLine, position: number) => void
  onRemove: LineAction
  /**
   * What is still open on this document's own positions, by printed position. Draws the
   * Offen column, which answers what the customer is still waiting for.
   */
  openOfOwnLines?: ReadonlyMap<number, OpenLineQuantity>
  /**
   * What is still open on the lines this document was taken over from, by their line id.
   * Marks a position entered for more than the predecessor has left.
   */
  openOfPredecessorLines?: ReadonlyMap<number, OpenLineQuantity>
  /**
   * Which positions are not covered by the stock, by printed position, each with the sentence
   * that says why.
   *
   * <p>Deliberately not a column of its own. A stock column would be noise in most rows of
   * most documents — services, comments, subtotals — and `COLUMNS`, the value span and every
   * `colSpan` of the comment, subtotal and page-break rows would have to be pulled along for
   * a figure that matters on two lines out of twenty.
   */
  shortfalls?: ReadonlyMap<number, string>
  /**
   * The refusal of the issuing per printed position, for example a period over a VAT rate
   * change. Stands in the row of that position, where the user can act on it.
   */
  positionErrors?: ReadonlyMap<number, string>
  /**
   * Prints the section a title starts collapsed or in detail. Left out where the switch is not
   * offered; a collapsed section still says so on its title (backend ADR-0177).
   */
  onSectionPrint?: (line: DocumentLine, collapsed: boolean) => void
}) {
  const { can } = useAuth()
  const runs = useRunsModule()
  const units = useMasterDataEntries(tenantId, 'units')
  const kindLabel = useCatalogueLabel(tenantId, 'line-kind')
  const lines = document.lines ?? []
  const table = useRef<HTMLTableElement>(null)
  // The line the grip is holding and the line the pointer stands over, both by their number.
  const [dragged, setDragged] = useState<number | null>(null)
  const [target, setTarget] = useState<number | null>(null)
  // Where the moved line ended up, so its grip can be given the focus back once the change
  // has been answered. A grip that is disabled while the request runs loses the focus to the
  // page body, and the reader would otherwise have to tab through the whole table again to
  // move the line one place further.
  const chased = useRef<number | null>(null)

  useEffect(() => {
    if (busy) return
    const position = chased.current
    chased.current = null
    if (position === null) return
    table.current
      ?.querySelector<HTMLButtonElement>(`[aria-label="${handleLabel(position)}"]`)
      ?.focus()
  }, [busy, document])

  if (lines.length === 0) {
    return (
      <EmptyState
        title="Noch keine Position"
        description={
          document.status === 'DRAFT'
            ? 'Ein Beleg ohne Position lässt sich nicht ausstellen.'
            : 'Dieser Beleg trägt keine Positionen.'
        }
      />
    )
  }

  /**
   * Moves a line with the keyboard and remembers where its grip will be afterwards.
   *
   * <p>The backend renumbers the lines, so the grip that was held belongs to another line once
   * the answer is in. The focus follows the line, not the position.
   */
  const moveByKey = (line: DocumentLine, position: number) => {
    chased.current = position
    onMove(line, position)
  }

  /**
   * Moves the held line one place per arrow key.
   *
   * <p>Dragging needs a pointer. Without this the order of a document could not be changed
   * with the keyboard at all.
   */
  const pressKey = (
    event: KeyboardEvent<HTMLButtonElement>,
    line: DocumentLine,
    index: number,
  ) => {
    if (busy) return
    if (event.key === 'ArrowUp' && index > 0) {
      event.preventDefault()
      moveByKey(line, line.lineNumber - 1)
      return
    }
    if (event.key === 'ArrowDown' && index < lines.length - 1) {
      event.preventDefault()
      moveByKey(line, line.lineNumber + 1)
    }
  }

  const startDrag = (event: DragEvent<HTMLButtonElement>, line: DocumentLine) => {
    setDragged(line.lineNumber)
    const transfer = event.dataTransfer
    if (!transfer) return
    transfer.effectAllowed = 'move'
    // Firefox starts no drag at all when the transfer carries nothing.
    transfer.setData('text/plain', String(line.lineNumber))
    // The whole row travels under the pointer, not the grip: a lone icon says nothing about
    // which position is being moved.
    const row = event.currentTarget.closest('tr')
    if (row) transfer.setDragImage(row, 24, row.clientHeight / 2)
  }

  const dragOver = (event: DragEvent<HTMLTableRowElement>, line: DocumentLine) => {
    if (dragged === null) return
    // Without this the browser refuses the drop and no drop event ever arrives.
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    setTarget(line.lineNumber)
  }

  const endDrag = () => {
    setDragged(null)
    setTarget(null)
  }

  /** Drops the held line on the row under the pointer, whose position it takes over. */
  const drop = (event: DragEvent<HTMLTableRowElement>, line: DocumentLine) => {
    if (dragged === null) return
    event.preventDefault()
    const held = lines.find((one) => one.lineNumber === dragged)
    endDrag()
    // No focus is chased here: the mouse moved the line, and no grip was holding it.
    if (held && held.lineNumber !== line.lineNumber) onMove(held, line.lineNumber)
  }

  /**
   * A row is dimmed while it travels and tinted while it is the place the line would land. A
   * row the paper leaves out, because its section prints collapsed, is tinted as well: it is
   * still on the document, but the reader of the invoice will not see it.
   */
  const rowClass = (line: DocumentLine) => {
    const kind = line.kind === 'SUBTOTAL' || line.omittedInPrint === true ? 'bg-sunken' : ''
    if (dragged === line.lineNumber) return `${kind} opacity-40`
    if (dragged !== null && target === line.lineNumber) return `${kind} bg-accent/12`
    return kind
  }

  /**
   * The two controls of a row, locked for as long as a change to any line is on its way.
   *
   * <p>Both hand the line over as it is numbered in this render, and the backend numbers the
   * lines afresh after every change. A dialog opened on top of a running change would be
   * asking about position 3 and, once the answer is in, take position 3 off a document where
   * that is a different line. The grip has always refused a second move for the same reason;
   * these two do now as well.
   *
   * <p>The deduction of an advance invoice has no pencil: its amount follows from the advance,
   * and the backend refuses a change. Removing it and taking the advance off again is the way
   * (backend ADR-0196).
   */
  const actionsOf = (line: DocumentLine) =>
    editable ? (
      <td className={`${CELL} ${ACTION_COLUMN}`}>
        <span className="flex items-center justify-end gap-1">
          {!isAdvanceDeduction(line) && (
            <IconButton
              label={`Position ${line.lineNumber} bearbeiten`}
              disabled={busy}
              onClick={() => onEdit(line)}
            >
              <Pencil size={14} />
            </IconButton>
          )}
          <IconButton
            label={`Position ${line.lineNumber} entfernen`}
            danger
            disabled={busy}
            onClick={() => onRemove(line)}
          >
            <Trash2 size={14} />
          </IconButton>
        </span>
      </td>
    ) : null

  // Both, not just the right: without the module there is no chart of accounts, and a column
  // of dashes says less than no column at all.
  const columns = columnsFor(
    lines,
    openOfOwnLines !== undefined,
    runs(ACCOUNTING_MODULE) && can(ACCOUNTING_RIGHTS.read),
  )
  // Everything but "Pos": the span a row uses that has no figures of its own.
  const valueColumns = columns.length - 1
  const totalSpan = valueColumns + (editable ? 1 : 0)

  return (
    <div className="overflow-x-auto">
      <table ref={table} className="w-full min-w-[40rem] border-collapse text-body">
        <thead>
          <tr className="border-b border-line-subtle">
            {editable && <th scope="col" className={`${CELL} ${HANDLE_COLUMN}`} />}
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`text-overline whitespace-nowrap px-5 py-2.5 font-medium text-text-tertiary ${
                  column.right ? 'text-right' : 'text-left'
                } ${column.width}`}
              >
                {column.header}
              </th>
            ))}
            {editable && <th scope="col" className={`${ACTION_COLUMN} px-5 py-2.5`} />}
          </tr>
        </thead>

        <motion.tbody
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="divide-y divide-line-subtle"
        >
          {lines.map((line, index) => (
            <tr
              key={line.lineNumber}
              className={rowClass(line)}
              onDragOver={editable ? (event) => dragOver(event, line) : undefined}
              onDrop={editable ? (event) => drop(event, line) : undefined}
            >
              {editable && (
                <td className={`${CELL} ${HANDLE_COLUMN}`}>
                  <DragHandle
                    position={line.lineNumber}
                    disabled={busy}
                    onDragStart={(event) => startDrag(event, line)}
                    onDragEnd={endDrag}
                    onKeyDown={(event) => pressKey(event, line, index)}
                  />
                </td>
              )}
              <td className={`${CELL} font-mono text-small text-text-tertiary`}>
                {line.lineNumber}
                {line.omittedInPrint === true && (
                  <span className="sr-only"> (nicht gedruckt: Teil wird zusammengefasst)</span>
                )}
              </td>
              <LineCells
                line={line}
                sectionPrint={
                  line.startsSection === true ? (
                    <SectionPrint
                      line={line}
                      currency={document.currency}
                      editable={editable && onSectionPrint !== undefined}
                      busy={busy}
                      onChange={(collapsed) => onSectionPrint?.(line, collapsed)}
                    />
                  ) : undefined
                }
                units={units}
                currency={document.currency}
                subtotalsIncludeVat={document.subtotalsIncludeVat}
                kindLabel={kindLabel}
                valueColumns={valueColumns}
                showsDiscount={columns.some((column) => column.key === 'discount')}
                showsAccount={columns.some((column) => column.key === 'account')}
                showsOpen={openOfOwnLines !== undefined}
                open={openOfOwnLines?.get(line.lineNumber)}
                openOfPredecessor={
                  line.predecessorLineId === undefined
                    ? undefined
                    : openOfPredecessorLines?.get(line.predecessorLineId)
                }
                shortfall={shortfalls?.get(line.lineNumber)}
                refusal={positionErrors?.get(line.lineNumber)}
              />
              {actionsOf(line)}
            </tr>
          ))}
        </motion.tbody>

        <tfoot className="border-t border-line">
          {/* With a discount on the whole document the sum of the positions comes first,
              then what is taken off: a total nobody can get to from the positions is not a
              document that can be checked (ADR-0058 of the backend). */}
          {document.discountNet !== undefined && document.discountNet !== 0 && (
            <>
              <TotalRow label="Zwischentotal" span={totalSpan} pad="pt-3">
                {formatAmount(document.totalNet + document.discountNet)}
              </TotalRow>
              <TotalRow
                label={
                  document.discountPercent === undefined
                    ? 'Rabatt'
                    : `Rabatt ${formatPercent(document.discountPercent)}%`
                }
                span={totalSpan}
              >
                {`-${formatAmount(document.discountNet)}`}
              </TotalRow>
            </>
          )}
          <TotalRow
            label="Netto"
            span={totalSpan}
            pad={document.discountNet ? undefined : 'pt-3'}
          >
            {formatAmount(document.totalNet)}
          </TotalRow>
          <TotalRow label="MwSt" span={totalSpan}>
            {formatAmount(document.totalVat)}
          </TotalRow>
          <TotalRow label={`Total ${document.currency}`} span={totalSpan} strong pad="pb-3">
            {formatAmount(document.totalGross)}
          </TotalRow>
        </tfoot>
      </table>
    </div>
  )
}

/**
 * The grip a position is dragged by, the six dots in front of every row.
 *
 * <p>It is a button and not a bare icon so that the keyboard reaches it: with the grip
 * focused, the arrow keys move the line, which is the only way to sort without a pointer.
 */
function DragHandle({
  position,
  disabled,
  onDragStart,
  onDragEnd,
  onKeyDown,
}: {
  /** The line being moved, as it is numbered on screen. */
  position: number
  /** True while a change is on its way; the grip stays visible but takes nothing. */
  disabled: boolean
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
  onDragEnd: () => void
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      type="button"
      draggable={!disabled}
      disabled={disabled}
      aria-label={handleLabel(position)}
      aria-keyshortcuts="ArrowUp ArrowDown"
      title="Ziehen oder mit den Pfeiltasten verschieben"
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onKeyDown={onKeyDown}
      className="grid h-7 w-6 cursor-grab place-items-center rounded-[var(--radius-sm)] text-text-tertiary transition-colors hover:bg-sunken hover:text-text-primary active:cursor-grabbing disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <GripVertical size={14} aria-hidden />
    </button>
  )
}

/** Everything of a row but its position and its controls, which every kind has. */
function LineCells({
  line,
  sectionPrint,
  units,
  currency,
  subtotalsIncludeVat,
  kindLabel,
  valueColumns,
  showsDiscount,
  showsAccount,
  showsOpen,
  open,
  openOfPredecessor,
  shortfall,
  refusal,
}: {
  line: DocumentLine
  /** Under the title of a section: its print, the switch on a draft (backend ADR-0177). */
  sectionPrint?: ReactNode
  units: readonly SelectableEntry[]
  /** Currency of the document, for a discount that was given as an amount. */
  currency: string
  /** Which of the two amounts a subtotal leads with, as the document itself is priced. */
  subtotalsIncludeVat: boolean
  kindLabel: (code: string) => string
  /** How wide a row is that carries no figures, which follows from the columns drawn. */
  valueColumns: number
  /** False where no line of this document has a discount, so the column is not drawn. */
  showsDiscount: boolean
  /** False where the session has no business seeing the chart of accounts. */
  showsAccount: boolean
  /** False where the open quantities of this document are unknown, so no column is drawn. */
  showsOpen: boolean
  /** What is still open on this very position, when it is known. */
  open?: OpenLineQuantity
  /** What is still open on the line this position was taken over from, when there is one. */
  openOfPredecessor?: OpenLineQuantity
  /** Why this position is not covered by the stock, when it is not. */
  shortfall?: string
  /** Why the issuing refused this position, when it did. */
  refusal?: string
}) {
  if (line.kind === 'COMMENT') {
    return (
      <td className={`${CELL} text-text-secondary`} colSpan={valueColumns}>
        <FormattedText text={line.description} />
        {sectionPrint}
      </td>
    )
  }

  if (line.kind === 'PAGE_BREAK') {
    return (
      <td className={`${CELL} py-1.5`} colSpan={valueColumns}>
        <span className="flex items-center gap-3 text-caption text-text-tertiary">
          <span aria-hidden className="h-px flex-1 border-t border-dashed border-line" />
          {kindLabel('PAGE_BREAK')}
          <span aria-hidden className="h-px flex-1 border-t border-dashed border-line" />
        </span>
      </td>
    )
  }

  if (line.kind === 'SUBTOTAL') {
    return (
      <>
        <td className={`${CELL} font-medium`} colSpan={valueColumns - 2}>
          {line.description ?? kindLabel('SUBTOTAL')}
        </td>
        <td className={NUMBER_CELL}>
          {formatAmount(line.subtotalVat)}{' '}
          <span className="text-text-tertiary">{currency}</span>
        </td>
        {/* A subtotal leads with the amount the document is written in: gross where every
            charged line carries a gross price, net otherwise. The other amount stands under
            it, named, so neither figure can be read as the wrong one. */}
        <td className={`${NUMBER_CELL} font-medium`}>
          {formatAmount(subtotalsIncludeVat ? line.subtotalGross : line.subtotalNet)}
          <span className="block text-caption font-normal text-text-tertiary">
            {subtotalsIncludeVat
              ? `${formatAmount(line.subtotalNet)} netto`
              : `${formatAmount(line.subtotalGross)} brutto`}
          </span>
        </td>
      </>
    )
  }

  return (
    <>
      {/* The three texts stand in the order they are printed in, so the mask says what the
          document will say: the comment with its lines, lists and marks, as printed. */}
      <td className={CELL}>
        <span className="block">
          {line.description}
          {/* A sign, not a column. The sentence is the title for a pointer and `sr-only` text
              for a reader, so neither of them has to guess what the triangle means. */}
          {shortfall !== undefined && (
            <span className="ml-1.5 inline-flex items-baseline text-warning" title={shortfall}>
              <TriangleAlert size={13} aria-hidden />
              <span className="sr-only">{shortfall}</span>
            </span>
          )}
        </span>
        {refusal !== undefined && (
          <span role="alert" className="block text-small text-danger">{refusal}</span>
        )}
        {line.subtitle && <span className="block text-text-secondary">{line.subtitle}</span>}
        <FormattedText text={line.note} className="text-small text-text-secondary" />
        {/* The way to the advance this position takes off. Its amount is fixed by the advance,
            at its rate; the price is what the advance still charges with VAT and the amount the
            same without it, so the row says why the two differ and where they come from
            (backend ADR-0196). */}
        {isAdvanceDeduction(line) && (
          <span className="block text-caption text-text-tertiary">
            {line.priceIncludesVat ? 'Preis mit MWST, Betrag ohne MWST, aus der' : 'Betrag aus der'}
            {' '}
            <Link
              className="text-accent-text hover:underline"
              to={`${INVOICE_KIND.path}/${line.settlesDocumentId}`}
            >
              Akontorechnung
            </Link>
          </span>
        )}
        {/* In the description cell and not in a column of its own: a column would have to be
            added to COLUMNS, to VALUE_COLUMNS and to the colSpan of every summary row, and it
            would stay empty on every document that follows no numbers. Shortened after three —
            the printed document carries all of them (backend ADR-0069). */}
        {lotSummary(line.lots) !== '' && (
          <span className="block font-mono text-caption text-text-tertiary">
            {lotSummary(line.lots)}
          </span>
        )}
        {line.productNumber && (
          <span className="block font-mono text-caption text-text-tertiary">
            {line.productNumber}
          </span>
        )}
      </td>
      {/* A dash and not an empty cell on a line that carries no account: existing lines from
          before the chain resolved one are never migrated (backend ADR-0127), and an empty
          cell reads as a rendering fault. */}
      {showsAccount && (
        <td className={`${CELL} font-mono text-small text-text-tertiary`}>
          {line.revenueAccount ?? '–'}
        </td>
      )}
      <td className={NUMBER_CELL}>
        {formatQuantity(line.quantity)}{' '}
        <span className="text-text-tertiary">{shortLabelForCode(units, line.unit)}</span>
        {/* Named, never refused: a subsequent delivery beyond the ordered quantity happens.
            The usual reason is a proposed quantity that was overwritten by accident. */}
        {exceedsOpenQuantity(line.quantity, openOfPredecessor?.openQuantity) && (
          <span className="block text-caption font-normal text-warning">
            mehr als offen ({formatQuantity(openOfPredecessor?.openQuantity)})
          </span>
        )}
      </td>
      {showsOpen && (
        <td className={NUMBER_CELL}>
          {open === undefined ? (
            <span className="text-text-tertiary">-</span>
          ) : (
            formatQuantity(open.openQuantity)
          )}
        </td>
      )}
      {line.inclusive === true ? (
        // As the paper has it: no price, rate and amount, because another position pays for it
        // (backend ADR-0180). One cell over the columns, so no empty cell reads as a fault.
        <td
          className={`${NUMBER_CELL} text-text-tertiary`}
          colSpan={showsDiscount ? 4 : 3}
        >
          inklusive
        </td>
      ) : (
        <>
          <td className={NUMBER_CELL}>{formatAmount(line.unitPrice)}</td>
          {showsDiscount && (
            <td className={NUMBER_CELL}>
              <Discount line={line} currency={currency} />
            </td>
          )}
          <td className={NUMBER_CELL}>
            {line.vatRate === undefined ? '-' : formatPercent(line.vatRate)}
          </td>
          <td className={NUMBER_CELL}>{formatAmount(line.lineNet)}</td>
        </>
      )}
    </>
  )
}

/**
 * The discount of a line, as whichever of the two forms it was given in.
 *
 * <p>An amount is shown with its currency so it cannot be read as a percentage; the two never
 * stand together on one line.
 */
function Discount({ line, currency }: { line: DocumentLine; currency: string }) {
  if (line.discountPercent) return <>{formatPercent(line.discountPercent)}</>
  if (line.discountAmount) {
    return (
      <>
        {formatAmount(line.discountAmount)}{' '}
        <span className="text-text-tertiary">{currency}</span>
      </>
    )
  }
  return <>-</>
}

/** One line of the totals under the table. */
function TotalRow({
  label,
  span,
  strong = false,
  pad = '',
  children,
}: {
  label: string
  span: number
  strong?: boolean
  /** Extra space above the first line of the block and below the last. */
  pad?: string
  children: ReactNode
}) {
  return (
    <tr>
      <td
        colSpan={span}
        className={`px-5 py-1.5 text-right ${pad} ${
          strong ? 'font-medium' : 'text-text-secondary'
        }`}
      >
        {label}
      </td>
      <td
        className={`px-5 py-1.5 text-right font-mono tabular-nums ${pad} ${
          strong ? 'font-medium' : ''
        }`}
      >
        {children}
      </td>
    </tr>
  )
}

/**
 * One of the small square controls at the end of a row.
 *
 * <p>A locked one is locked with the `disabled` of the button itself and not by dropping its
 * handler: that is the one state a reader is told about without being able to see it, and it
 * takes the control out of the tab order along the way.
 */
function IconButton({
  label,
  danger = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string
  danger?: boolean
  /** True while a change is on its way; the control stays visible but takes nothing. */
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      // Marked as unavailable rather than switched off. A button carrying the DOM `disabled`
      // attribute cannot hold the focus, and the browser hands it to the page body the moment
      // the attribute appears — which is exactly the moment a change starts, right after this
      // very button opened the dialog that started it. The dialog gives the focus back to
      // whatever opened it when it closes, and that would then land nowhere, leaving a reader
      // to tab through the whole mask again. `aria-disabled` says the same thing to a reader
      // and keeps the button where the focus can return to it; the click is refused below.
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return
        onClick()
      }}
      aria-label={label}
      className={`grid h-7 w-7 place-items-center rounded-[var(--radius-sm)] text-text-tertiary transition-colors ${
        disabled
          ? 'cursor-default opacity-40'
          : danger
            ? 'hover:bg-danger/12 hover:text-danger'
            : 'hover:bg-sunken hover:text-text-primary'
      }`}
    >
      {children}
    </button>
  )
}
