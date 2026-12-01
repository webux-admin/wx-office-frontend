import { CheckboxField } from '../../components/CheckboxField'
import { FormattedText } from '../../components/FormattedText'
import { formatAmount, formatDate, formatPercent } from '../../lib/format'
import { plainLine } from '../../lib/markdownLite'
import type { DocumentLine, SectionPrintRow } from '../../lib/types'

/**
 * What the title of a section says about its print, under the title itself.
 *
 * <p>On a draft the switch «Zusammengefasst drucken». When the section prints collapsed, the
 * rows the paper shows instead of its positions — one per VAT rate, as the backend worked them
 * out from the same place the PDF takes them from (backend ADR-0180). The mask itself keeps
 * showing every position: they stay on the document, only the paper leaves them out.
 *
 * <p>On an issued document nothing can be switched, and a section printed in detail says
 * nothing here: every position is on the paper, as on the screen.
 */
export function SectionPrint({
  line,
  currency,
  editable,
  busy,
  onChange,
}: {
  /** The title of the section. */
  line: DocumentLine
  /** Currency of the document, beside the amounts. */
  currency: string
  /** Whether the switch is offered: only on a draft, and only with the right to write it. */
  editable: boolean
  /** True while a change is on its way; the switch stays but takes nothing. */
  busy: boolean
  /** Switches the section between collapsed and in detail. */
  onChange?: (collapsed: boolean) => void
}) {
  const collapsed = line.printCollapsed === true
  const rows = line.sectionPrint ?? []
  const switchable = editable && onChange !== undefined
  if (!switchable && !collapsed) return null

  return (
    <div className="mt-2 grid gap-2 text-text-primary">
      {switchable && (
        <CheckboxField
          label="Zusammengefasst drucken"
          // Every title of a draft has one of these; the name says which section it switches.
          aria-label={`Zusammengefasst drucken: ${plainLine(line.description)}`}
          checked={collapsed}
          disabled={busy}
          onChange={(event) => onChange(event.target.checked)}
          tooltip="Gedruckt wird der Zwischentitel mit dem Betrag je MWST-Satz. Die Positionen bleiben am Beleg und zählen wie bisher."
        />
      )}
      {collapsed && (
        <div className="grid gap-1 rounded-[var(--radius-md)] bg-sunken px-3 py-2">
          <p className="text-caption text-text-tertiary">
            {rows.length === 0
              ? 'Wird zusammengefasst gedruckt; ohne Positionen steht nur der Zwischentitel da.'
              : 'Wird zusammengefasst gedruckt:'}
          </p>
          {rows.length > 0 && (
            <ul className="grid gap-1" aria-label="Gedruckte Zeilen">
              {rows.map((row, index) => (
                <PrintedRow key={index} row={row} currency={currency} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** One row of the print: the title with its period, then the rate and the amount. */
function PrintedRow({ row, currency }: { row: SectionPrintRow; currency: string }) {
  const period = periodOf(row)
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-small">
      <span className="min-w-0">
        <FormattedText text={row.text} />
        {period !== '' && (
          <span className="block text-caption text-text-secondary">{period}</span>
        )}
      </span>
      <span className="flex shrink-0 gap-3 font-mono tabular-nums">
        {row.vatRate !== undefined && (
          <span className="text-text-secondary">{formatPercent(row.vatRate)}</span>
        )}
        <span>
          {formatAmount(row.amount)} <span className="text-text-tertiary">{currency}</span>
        </span>
      </span>
    </li>
  )
}

/**
 * The period of supply of a printed row, as the paper writes it.
 *
 * @param row the row
 * @returns «03.11.2026 – 24.11.2026», one day alone, or nothing when no position names one
 */
function periodOf(row: SectionPrintRow): string {
  if (row.serviceDateFrom === undefined) return ''
  if (row.serviceDateTo === undefined) return formatDate(row.serviceDateFrom)
  return `${formatDate(row.serviceDateFrom)} – ${formatDate(row.serviceDateTo)}`
}
