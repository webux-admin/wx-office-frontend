import type { DocumentLine, MonthlyInvoiceDetail } from './types'

/** The two details a monthly invoice can be printed in, in the order a choice offers them. */
export const MONTHLY_INVOICE_DETAILS: readonly MonthlyInvoiceDetail[] = ['DETAILED', 'SUMMARY']

/**
 * How a detail of monthly invoices is named on screen.
 *
 * @param detail the detail as the backend sends it
 * @returns `detailliert` or `zusammengefasst`
 */
export function monthlyInvoiceDetailLabel(detail: MonthlyInvoiceDetail): string {
  return detail === 'SUMMARY' ? 'zusammengefasst' : 'detailliert'
}

/**
 * Reads the value of a choice back as a detail.
 *
 * @param value what the `select` holds
 * @returns the detail it names, `undefined` for the empty choice and anything else
 */
export function toMonthlyInvoiceDetail(value: string): MonthlyInvoiceDetail | undefined {
  return MONTHLY_INVOICE_DETAILS.find((detail) => detail === value)
}

/**
 * Whether a line stands inside a section that is printed collapsed: below its title, up to the
 * last line of the section, both as the backend sends them (backend ADR-0180).
 *
 * <p>The range is not worked out here. The backend says where each section ends
 * (`sectionEnd`); this only reads it, so the mask marks exactly what the paper leaves out.
 *
 * @param line  the line to mark
 * @param lines every line of the document, in printed order
 * @returns true when the paper shows the title of its section instead of this line
 */
export function inCollapsedSection(line: DocumentLine, lines: readonly DocumentLine[]): boolean {
  return lines.some(
    (title) =>
      title.printCollapsed === true &&
      title.sectionEnd !== undefined &&
      line.lineNumber > title.lineNumber &&
      line.lineNumber <= title.sectionEnd,
  )
}
