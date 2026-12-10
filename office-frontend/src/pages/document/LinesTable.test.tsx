// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { ACCOUNTING_RIGHTS } from '../../lib/accounting'
import type {
  DocumentLine,
  DocumentStatus,
  OpenLineQuantity,
  SalesDocument,
} from '../../lib/types'
import { LinesTable } from './LinesTable'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

const CATALOGUES = {
  'line-kind': [
    { code: 'ITEM', name: 'Position' },
    { code: 'SUBTOTAL', name: 'Zwischentotal' },
  ],
}

const UNITS = [{ code: 'PIECE', name: 'Stück', shortName: 'Stk', isDefault: true }]

/**
 * A session, with the modules and rights a case needs.
 *
 * <p>Nobody signed in by default: the Konto column then stays away, which is what every case
 * written before the account existed expects to see.
 */
function auth(modules: string[] = [], permissions: string[] = []): AuthState {
  return {
    user:
      modules.length === 0
        ? null
        : {
            userId: 1,
            username: 'muster',
            activeTenantId: TENANT,
            superuser: false,
            tenants: [{ id: TENANT, code: 'WX', name: 'Webux', isDefault: true, modules }],
            permissions,
          },
    loading: false,
    signIn: () => Promise.reject(new Error('not in this test')),
    completeSecondFactor: () => Promise.reject(new Error('not in this test')),
    sendSecondFactorCode: () => Promise.resolve(),
    adoptSession: () => {},
    signOut: () => Promise.resolve(),
    switchTenant: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    can: (permission: string) => permissions.includes(permission),
  }
}


function line(fields: Partial<DocumentLine> & { lineNumber: number }): DocumentLine {
  return {
    kind: 'ITEM',
    priceIncludesVat: false,
    lineNet: 0,
    lineVat: 0,
    lineGross: 0,
    ...fields,
  }
}

const LINES: DocumentLine[] = [
  line({ lineNumber: 1, description: 'Wartung', quantity: 3, unit: 'PIECE', unitPrice: 250, vatRate: 8.1, lineNet: 675 }),
  line({ lineNumber: 2, kind: 'SUBTOTAL', subtotalNet: 675, subtotalVat: 54.68, subtotalGross: 729.68 }),
  line({ lineNumber: 3, description: 'Ersatzteil', quantity: 1, unit: 'PIECE', unitPrice: 75, vatRate: 8.1, lineNet: 75 }),
]

/**
 * A position that moves two numbered pieces, the way a delivery note carries them.
 *
 * <p>With a comment and a product number around it, because the numbers stand between the two
 * and a row in the wrong place is a row nobody finds (backend ADR-0069).
 */
const TRACKED: DocumentLine[] = [
  line({
    lineNumber: 1,
    description: 'Bohrmaschine',
    note: 'Anlieferung Montag',
    productNumber: 'P-300',
    quantity: 2,
    unit: 'PIECE',
    unitPrice: 250,
    vatRate: 8.1,
    lineNet: 500,
    lots: [
      { lotNumber: 'SN-4711', tracking: 'SERIAL', quantity: 1 },
      { lotNumber: 'SN-4712', tracking: 'SERIAL', quantity: 1 },
    ],
  }),
]

function order(
  lines: DocumentLine[],
  status: DocumentStatus = 'DRAFT',
  subtotalsIncludeVat = false,
  /** How the lines are priced, which the table asks nowhere: only the subtotals decide. */
  pricesIncludeVat = subtotalsIncludeVat,
): SalesDocument {
  return {
    id: 42,
    documentTypeId: 1,
    category: 'ORDER',
    status,
    documentDate: '2026-08-21',
    partnerId: 3,
    currency: 'CHF',
    totalNet: 750,
    totalVat: 60.75,
    totalGross: 810.75,
    subtotalsIncludeVat,
    pricesIncludeVat,
    lines,
  }
}

let container: HTMLDivElement
let root: Root
const moved: { lineNumber: number; position: number }[] = []
/** Which line the table asked to have edited or taken off, by its number. */
const edited: number[] = []
const removed: number[] = []
/** Which section the table asked to print collapsed or in detail. */
const sectionPrints: { lineNumber: number; collapsed: boolean }[] = []

beforeEach(() => {
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      new Response(JSON.stringify(url.includes('/units') ? UNITS : CATALOGUES), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  )
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  moved.length = 0
  edited.length = 0
  removed.length = 0
  sectionPrints.length = 0
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

/** What is still open, in the two shapes the table takes it in. */
type OpenProps = {
  openOfOwnLines?: ReadonlyMap<number, OpenLineQuantity>
  openOfPredecessorLines?: ReadonlyMap<number, OpenLineQuantity>
  positionErrors?: ReadonlyMap<number, string>
}

/** Draws the table, and draws it again when a test needs a second state. */
async function draw(
  document: SalesDocument,
  editable = true,
  busy = false,
  open: OpenProps = {},
  session: AuthState = auth(),
) {
  await act(async () => {
    root.render(
      <MemoryRouter>
      <AuthContext.Provider value={session}>
      <QueryClientProvider client={client}>
        <LinesTable
          tenantId={TENANT}
          document={document}
          editable={editable}
          busy={busy}
          onEdit={(one) => edited.push(one.lineNumber)}
          onMove={(one, position) => moved.push({ lineNumber: one.lineNumber, position })}
          onRemove={(one) => removed.push(one.lineNumber)}
          openOfOwnLines={open.openOfOwnLines}
          openOfPredecessorLines={open.openOfPredecessorLines}
          positionErrors={open.positionErrors}
          onSectionPrint={(one, collapsed) =>
            sectionPrints.push({ lineNumber: one.lineNumber, collapsed })
          }
        />
      </QueryClientProvider>
      </AuthContext.Provider>
      </MemoryRouter>,
    )
  })
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

function text(): string {
  return container.textContent ?? ''
}

/** A session that keeps books here and may read the chart of accounts. */
const ACCOUNTING = auth(['ACCOUNTING'], [ACCOUNTING_RIGHTS.read])

/** One answer of the open-quantity endpoint, with only the numbers spelled out. */
function openLine(
  lineNumber: number,
  lineId: number,
  ordered: number,
  delivered: number,
  open: number,
): OpenLineQuantity {
  return {
    lineId,
    lineNumber,
    productNumber: 'P-100',
    description: 'Wartung',
    unit: 'Stk',
    orderedQuantity: ordered,
    deliveredQuantity: delivered,
    openQuantity: open,
  }
}

function byLabel(label: string): HTMLButtonElement {
  const found = container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)
  if (!found) throw new Error(`Kein Element mit der Beschriftung "${label}"`)
  return found
}

/**
 * Which grid column a cell ends in, counted by adding up the spans before it.
 *
 * <p>That is the only way to see whether the total stands under the amounts: a `colSpan` that
 * is one too wide pushes the figure into the next column without changing a single character
 * of the text.
 */
function lastColumnOf(row: HTMLTableRowElement): number {
  return [...row.cells].reduce((column, cell) => column + cell.colSpan, 0)
}

/** The columns the table draws, by their heading; the two empty ones carry grip and controls. */
function headers(): string[] {
  return [...container.querySelectorAll('thead th')].map((cell) => cell.textContent ?? '')
}

function click(element: HTMLElement) {
  act(() => {
    element.click()
  })
}

/** Presses a key on an element the way a browser does, so React sees it bubble up. */
function press(element: HTMLElement, key: string) {
  act(() => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
}

/**
 * Fires one step of a drag the way a browser does.
 *
 * <p>jsdom knows no `DragEvent` and carries no `dataTransfer`; the table reads the transfer
 * only when there is one, so a plain bubbling event is enough to walk through a drag.
 */
function drag(element: HTMLElement, step: 'dragstart' | 'dragover' | 'drop') {
  act(() => {
    element.dispatchEvent(new Event(step, { bubbles: true, cancelable: true }))
  })
}

/**
 * A monthly invoice with one Lieferschein under its title and a position typed by hand after
 * it, the section printed collapsed or in detail (backend ADR-0177).
 */
function monthlyInvoice(collapsed: boolean, status: DocumentStatus = 'DRAFT'): SalesDocument {
  return {
    ...order(
      [
        line({
          lineNumber: 1,
          kind: 'COMMENT',
          description: 'Lieferung vom 07.12.2026, Lieferschein LS-00042',
          startsSection: true,
          printCollapsed: collapsed,
          sectionPrint: [
            {
              text: 'Lieferung vom 07.12.2026, Lieferschein LS-00042',
              vatRate: 8.1,
              amount: 1450,
              serviceDateFrom: '2026-12-07',
            },
            {
              text: 'Lieferung vom 07.12.2026, Lieferschein LS-00042',
              vatRate: 2.6,
              amount: 50,
              serviceDateFrom: '2026-12-07',
            },
          ],
        }),
        line({ lineNumber: 2, description: 'Schraube M4', quantity: 145, unit: 'PIECE', unitPrice: 10, vatRate: 8.1, lineNet: 1450, omittedInPrint: collapsed }),
        line({ lineNumber: 3, description: 'Fachbuch', quantity: 2, unit: 'PIECE', unitPrice: 25, vatRate: 2.6, lineNet: 50, omittedInPrint: collapsed }),
        line({ lineNumber: 4, description: 'Porto', quantity: 1, unit: 'PIECE', unitPrice: 9, vatRate: 8.1, lineNet: 9 }),
      ],
      status,
    ),
    category: 'INVOICE',
  }
}

/** The switch of a section title, if the table draws one. */
function sectionSwitch(): HTMLInputElement | undefined {
  const caption = [...container.querySelectorAll('label')].find(
    (entry) => entry.textContent === 'Zusammengefasst drucken',
  )
  if (!caption) return undefined
  return (document.getElementById(caption.htmlFor) as HTMLInputElement | null) ?? undefined
}

/** Whether a row says to a reader that the paper leaves it out. */
function leftOffThePaper(rowIndex: number): boolean {
  const row = container.querySelector('tbody')?.rows[rowIndex]
  return row?.textContent?.includes('nicht gedruckt: Teil wird zusammengefasst') === true
}

describe('LinesTable', () => {
  // --- a section printed collapsed (backend ADR-0177) ------------------------

  it('linesTableOffersToPrintASectionCollapsedTest', async () => {
    await draw(monthlyInvoice(false))

    const toggle = sectionSwitch()
    expect(toggle?.checked).toBe(false)
    click(toggle as HTMLInputElement)

    expect(sectionPrints).toEqual([{ lineNumber: 1, collapsed: true }])
    expect(text()).not.toContain('Wird zusammengefasst gedruckt')
  })

  it('linesTableShowsWhatACollapsedSectionPrintsTest', async () => {
    await draw(monthlyInvoice(true))

    expect(sectionSwitch()?.checked).toBe(true)
    expect(text()).toContain('Wird zusammengefasst gedruckt:')
    const printed = [...container.querySelectorAll('[aria-label="Gedruckte Zeilen"] li')]
    expect(printed).toHaveLength(2)
    expect(printed[0].textContent).toContain('07.12.2026')
    expect(printed[0].textContent).toContain('8.1 %')
    expect(printed[0].textContent).toContain('1’450.00')
    expect(printed[1].textContent).toContain('2.6 %')
    // Every position stays on the screen; the two of the section are marked, the one after it
    // is not.
    expect(text()).toContain('Schraube M4')
    expect(leftOffThePaper(1)).toBe(true)
    expect(leftOffThePaper(2)).toBe(true)
    expect(leftOffThePaper(3)).toBe(false)
  })

  /**
   * Time a contract includes stands at 0.00 in the section: the row names all the hours and the
   * part without charge, word for word as the paper does; the mask adds nothing up.
   */
  it('linesTableShowsTheHoursWithoutChargeOfACollapsedSectionTest', async () => {
    await draw(
      order([
        line({
          lineNumber: 1,
          kind: 'COMMENT',
          description: 'Projekt P-00012 Website',
          startsSection: true,
          printCollapsed: true,
          sectionPrint: [
            {
              text: 'Projekt P-00012 Website (Konzeption), 12:30 Std, davon 0:30 ohne Berechnung',
              vatRate: 8.1,
              amount: 1800,
              serviceDateFrom: '2026-11-03',
              serviceDateTo: '2026-11-24',
            },
          ],
        }),
        line({ lineNumber: 2, description: 'Konzeption', subtitle: 'Im Vertrag V-00007 enthalten', quantity: 0.5, unit: 'HOUR', unitPrice: 0, vatRate: 8.1, lineNet: 0, omittedInPrint: true }),
        line({ lineNumber: 3, description: 'Konzeption', quantity: 12, unit: 'HOUR', unitPrice: 150, vatRate: 8.1, lineNet: 1800, omittedInPrint: true }),
      ]),
    )

    const printed = [...container.querySelectorAll('[aria-label="Gedruckte Zeilen"] li')]
    expect(printed).toHaveLength(1)
    expect(printed[0].textContent).toContain(
      'Projekt P-00012 Website (Konzeption), 12:30 Std, davon 0:30 ohne Berechnung',
    )
    expect(printed[0].textContent).toContain('1’800.00')
    expect(leftOffThePaper(1)).toBe(true)
    expect(leftOffThePaper(2)).toBe(true)
  })

  it('linesTableSwitchesACollapsedSectionBackToDetailTest', async () => {
    await draw(monthlyInvoice(true))

    click(sectionSwitch() as HTMLInputElement)

    expect(sectionPrints).toEqual([{ lineNumber: 1, collapsed: false }])
  })

  it('linesTableLocksTheSectionSwitchWhileBusyTest', async () => {
    await draw(monthlyInvoice(false), true, true)

    expect(sectionSwitch()?.disabled).toBe(true)
  })

  it('linesTableShowsTheCollapsedPrintOfAnIssuedInvoiceWithoutASwitchTest', async () => {
    await draw(monthlyInvoice(true, 'FINALISED'), false)

    expect(sectionSwitch()).toBeUndefined()
    expect(text()).toContain('Wird zusammengefasst gedruckt:')
  })

  it('linesTableSaysNothingOfADetailedSectionOnAnIssuedInvoiceTest', async () => {
    await draw(monthlyInvoice(false, 'FINALISED'), false)

    expect(sectionSwitch()).toBeUndefined()
    expect(text()).not.toContain('zusammengefasst')
    expect(leftOffThePaper(1)).toBe(false)
  })

  /** The backend leaves nothing out under a collapsed title without rows; nor does the mask. */
  it('linesTableShadesNothingUnderACollapsedTitleWithoutRowsTest', async () => {
    await draw(
      order([
        line({
          lineNumber: 1,
          kind: 'COMMENT',
          description: 'Weitere Leistungen',
          startsSection: true,
          printCollapsed: true,
          sectionPrint: [],
        }),
        line({ lineNumber: 2, description: 'Porto', quantity: 1, unit: 'PIECE', unitPrice: 9, vatRate: 8.1, lineNet: 9, omittedInPrint: false }),
      ]),
    )

    expect(leftOffThePaper(1)).toBe(false)
    expect(container.querySelector('tbody')?.rows[1].className).not.toContain('bg-sunken')
    expect(text()).toContain('ohne Positionen steht nur der Zwischentitel da')
  })

  /** Two sections, two switches: each names the section it switches. */
  it('linesTableNamesTheSectionOfEachSwitchTest', async () => {
    await draw(
      order([
        line({ lineNumber: 1, kind: 'COMMENT', description: '**Vertrag** V-00007', startsSection: true, sectionPrint: [] }),
        line({ lineNumber: 2, kind: 'COMMENT', description: 'Projekt P-00012 Website', startsSection: true, sectionPrint: [] }),
      ]),
    )

    const names = [...container.querySelectorAll('input[type="checkbox"]')].map((box) =>
      box.getAttribute('aria-label'),
    )
    expect(names).toEqual([
      'Zusammengefasst drucken: Vertrag V-00007',
      'Zusammengefasst drucken: Projekt P-00012 Website',
    ])
  })

  it('linesTableOffersNoSwitchOnAPlainCommentTest', async () => {
    await draw(order([line({ lineNumber: 1, kind: 'COMMENT', description: 'Hinweis' })]))

    expect(sectionSwitch()).toBeUndefined()
  })

  it('linesTableWithoutTheAccountingModuleTest', async () => {
    await draw(order(LINES))

    // No module, no chart, no column: a row of dashes would answer a question nobody asked.
    expect(text()).not.toContain('Konto')
  })

  it('linesTableShowsTheRevenueAccountTest', async () => {
    const booked = [
      line({ ...LINES[0], lineNumber: 1, revenueAccount: '3400' }),
      // An existing line from before the chain resolved anything: never migrated, because a
      // finalised line is a booking voucher (backend ADR-0127).
      line({ lineNumber: 2, description: 'Altbestand', quantity: 1, unit: 'PIECE', unitPrice: 50 }),
    ]

    await draw(order(booked), true, false, {}, ACCOUNTING)

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    expect(text()).toContain('Konto')
    // Second cell after the grip and the position number, which is where the column sits.
    expect(body.rows[0].cells[3].textContent).toBe('3400')
    // A line from before the chain resolved anything: a dash, never an empty cell.
    expect(body.rows[1].cells[3].textContent).toBe('–')
  })

  it('linesTableHidesTheAccountWithoutTheRightTest', async () => {
    await draw(order(LINES), true, false, {}, auth(['ACCOUNTING']))

    // The module runs, the session may not read the chart: the endpoint behind the column
    // would answer 403, so the column stays away rather than standing empty.
    expect(text()).not.toContain('Konto')
  })

  it('linesTableTotalsStandUnderTheLineAmountsTest', async () => {
    await draw(order(LINES))

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    const foot = container.querySelector('tfoot') as HTMLTableSectionElement
    // A row carries the grip, the position, the five value columns and the controls; the
    // amount of the first position and the net total have to end in the same column. Five,
    // not six: without a discount anywhere the Rabatt column is not drawn.
    expect(lastColumnOf(body.rows[0])).toBe(8)
    expect(lastColumnOf(foot.rows[0])).toBe(7)
    expect(foot.rows[0].cells[0].colSpan).toBe(6)
  })

  /** With a discount the column is back, and everything still lines up. */
  it('linesTableTotalsStandUnderTheLineAmountsWithADiscountTest', async () => {
    await draw(order([{ ...LINES[0], discountPercent: 5 }, LINES[1], LINES[2]]))

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    const foot = container.querySelector('tfoot') as HTMLTableSectionElement
    expect(lastColumnOf(body.rows[0])).toBe(9)
    expect(lastColumnOf(foot.rows[0])).toBe(8)
    expect(foot.rows[0].cells[0].colSpan).toBe(7)
  })

  it('linesTableTotalsStandUnderTheLineAmountsWhenIssuedTest', async () => {
    await draw(order(LINES), false)

    const foot = container.querySelector('tfoot') as HTMLTableSectionElement
    expect(lastColumnOf(foot.rows[0])).toBe(6)
  })


  /**
   * The deduction of an advance invoice of vector 1, as the backend writes it: priced at the
   * 21'620.00 the advance charged with VAT, 20'000.00 without (ADR-0196).
   */
  const DEDUCTION = line({
    lineNumber: 2,
    description: 'Akontorechnung RE-2026-0041 vom 02.03.2026',
    quantity: -1,
    unit: 'PIECE',
    unitPrice: 21620,
    vatRate: 8.1,
    priceIncludesVat: true,
    lineNet: -20000,
    settlesDocumentId: 41,
  })

  /** Its amount follows from the advance: the pencil stays away, removing stays open. */
  it('linesTableOffersNoEditOnAnAdvanceDeductionTest', async () => {
    await draw(order([LINES[0], DEDUCTION]))

    expect(container.querySelector('[aria-label="Position 2 bearbeiten"]')).toBeNull()
    click(byLabel('Position 2 entfernen'))
    expect(removed).toEqual([2])
    expect(byLabel('Position 1 bearbeiten')).toBeDefined()
  })

  it('linesTableLinksAnAdvanceDeductionToItsAdvanceTest', async () => {
    await draw(order([LINES[0], DEDUCTION]))

    const link = [...container.querySelectorAll('a')].find(
      (anchor) => anchor.textContent === 'Akontorechnung',
    )
    expect(link?.getAttribute('href')).toBe('/rechnungen/41')
    expect(text()).toContain('Preis mit MWST, Betrag ohne MWST, aus der Akontorechnung')
  })

  /** On a document without VAT the price is the amount itself, and the row says only where. */
  it('linesTableLinksAnAdvanceDeductionWithoutVatTest', async () => {
    const plain = line({
      ...DEDUCTION,
      unitPrice: 20000,
      vatRate: 0,
      lineNet: -20000,
      priceIncludesVat: false,
    })

    await draw(order([LINES[0], plain]))

    expect(text()).toContain('Betrag aus der Akontorechnung')
    expect(text()).not.toContain('Preis mit MWST')
  })

  it('linesTableLinksNoOrdinaryPositionTest', async () => {
    await draw(order(LINES))

    expect(container.querySelector('a')).toBeNull()
  })
  /** As on the paper: «inklusive» over price, rate and amount, and no 0.00 (backend ADR-0180). */
  it('linesTableShowsAnInclusivePositionWithoutAPriceTest', async () => {
    const hours = line({
      lineNumber: 2,
      description: 'Support',
      quantity: 6,
      unit: 'PIECE',
      unitPrice: 0,
      vatRate: 8.1,
      inclusive: true,
    })

    await draw(order([LINES[0], hours]))

    const row = [...container.querySelectorAll('tr')].find((entry) =>
      entry.textContent?.includes('Support'),
    )
    expect(row?.textContent).toContain('inklusive')
    expect(row?.textContent).not.toContain('0.00')
    expect(row?.textContent).not.toContain('8.1')
    expect(row?.querySelector('td[colspan="3"]')?.textContent).toBe('inklusive')
  })

  /** A free position that is not inclusive still says its 0.00. */
  it('linesTableShowsTheZeroOfAFreePositionTest', async () => {
    await draw(
      order([line({ lineNumber: 1, description: 'Muster', quantity: 1, unit: 'PIECE', unitPrice: 0, vatRate: 8.1 })]),
    )

    expect(text()).toContain('0.00')
    expect(text()).not.toContain('inklusive')
  })

  it('linesTableKeepsTheColumnsOfAnInclusivePositionWithADiscountTest', async () => {
    await draw(
      order([
        { ...LINES[0], discountPercent: 5 },
        line({ lineNumber: 2, description: 'Support', quantity: 6, unit: 'PIECE', unitPrice: 0, vatRate: 8.1, inclusive: true }),
      ]),
    )

    expect(container.querySelector('td[colspan="4"]')?.textContent).toBe('inklusive')
  })

  /** The point of it: an empty column is a question the reader has to answer themselves. */
  it('linesTableHidesTheDiscountColumnWithoutADiscountTest', async () => {
    await draw(order(LINES))

    expect(text()).not.toContain('Rabatt')
  })

  it('linesTableShowsTheDiscountColumnWithADiscountTest', async () => {
    await draw(order([{ ...LINES[0], discountPercent: 5 }, LINES[1], LINES[2]]))

    expect(text()).toContain('Rabatt')
  })

  /** Same rule as the Rabatt column: it appears where there is something to say. */
  it('linesTableHidesTheOpenColumnWithoutOpenQuantitiesTest', async () => {
    await draw(order(LINES))

    expect(text()).not.toContain('Offen')
  })

  it('linesTableShowsTheRefusalInTheRowOfThePositionTest', async () => {
    await draw(order(LINES), true, false, {
      positionErrors: new Map([[3, 'Die Position 3 läuft über einen Wechsel des MWST-Satzes.']]),
    })

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    expect(body.rows[2].querySelector('[role="alert"]')?.textContent).toContain('Position 3')
    expect(body.rows[0].querySelector('[role="alert"]')).toBeNull()
  })

  it('linesTableShowsNoRefusalWithoutOnesTest', async () => {
    await draw(order(LINES))

    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('linesTableShowsWhatIsStillOpenPerPositionTest', async () => {
    await draw(order(LINES, 'FINALISED'), false, false, {
      openOfOwnLines: new Map([[1, openLine(1, 101, 3, 2, 1)]]),
    })

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    expect(text()).toContain('Offen')
    // The position with an answer shows it; the one without shows a dash rather than a zero,
    // which would read as "nothing left".
    expect(body.rows[0].textContent).toContain('1')
    expect(body.rows[2].textContent).toContain('-')
  })

  it('linesTableMarksAPositionEnteredAboveWhatIsOpenTest', async () => {
    const taken = [{ ...LINES[0], predecessorLineId: 101, quantity: 6 }]

    await draw(order(taken), true, false, {
      openOfPredecessorLines: new Map([[101, openLine(1, 101, 10, 6, 4)]]),
    })

    // Never refused — a subsequent delivery beyond the ordered quantity happens.
    expect(text()).toContain('mehr als offen')
  })

  it('linesTableMarksNoPositionWithinWhatIsOpenTest', async () => {
    const taken = [{ ...LINES[0], predecessorLineId: 101, quantity: 4 }]

    await draw(order(taken), true, false, {
      openOfPredecessorLines: new Map([[101, openLine(1, 101, 10, 6, 4)]]),
    })

    expect(text()).not.toContain('mehr als offen')
  })

  it('linesTableMarksNoPositionWrittenFromScratchTest', async () => {
    await draw(order([{ ...LINES[0], quantity: 99 }]), true, false, {
      openOfPredecessorLines: new Map([[101, openLine(1, 101, 10, 6, 4)]]),
    })

    expect(text()).not.toContain('mehr als offen')
  })

  it('linesTableShowsTheCurrencyOnASubtotalTaxTest', async () => {
    await draw(order(LINES))

    // In the column headed "MwSt" a position shows a rate; a subtotal shows an amount, and
    // without its currency the 54.68 would read as a rate of 54.68 per cent.
    expect(text()).toContain('54.68 CHF')
  })

  it('linesTableLeadsTheSubtotalWithTheNetAmountTest', async () => {
    await draw(order(LINES))

    // The lines of this document are priced net, so the subtotal is the net one and the
    // gross amount stands under it, named.
    expect(text()).toContain('729.68 brutto')
    expect(text()).not.toContain('netto')
  })

  it('linesTableLeadsTheSubtotalWithTheGrossAmountTest', async () => {
    await draw(order(LINES, 'DRAFT', true))

    // Every charged line carries a gross price, so the subtotal the user adds up to is the
    // gross one — the same figure the document is going to print.
    expect(text()).toContain('675.00 netto')
    expect(text()).not.toContain('brutto')
  })

  it('linesTableLeadsTheSubtotalWithTheNetAmountWithoutAVatStatementTest', async () => {
    // A delivery note of a tenant who sells gross: the lines are priced gross, but the
    // document states no VAT and so its subtotals stay net. The row follows the subtotals,
    // never the price base — the two answer different questions.
    await draw(order(LINES, 'DRAFT', false, true))

    expect(text()).toContain('729.68 brutto')
    expect(text()).not.toContain('netto')
  })

  it('linesTableShowsTheSecondDescriptionAndTheCommentTest', async () => {
    await draw(
      order([
        line({
          lineNumber: 1,
          description: 'Beratung vor Ort',
          subtitle: 'Anfahrt inbegriffen',
          note: 'Termin nach Absprache,\nMaterial separat verrechnet',
          quantity: 4,
          unit: 'PIECE',
          unitPrice: 180,
          vatRate: 8.1,
          lineNet: 720,
        }),
      ]),
    )

    // Both are printed, so the mask has to show them too — otherwise the document says more
    // than the screen it was written on.
    expect(text()).toContain('Anfahrt inbegriffen')
    expect(text()).toContain('Material separat verrechnet')
  })

  /** The comment and a comment line stand as set and printed: bold as bold, a list as a list. */
  it('linesTableShowsTheCommentFormattedTest', async () => {
    await draw(
      order([
        line({ lineNumber: 1, kind: 'COMMENT', description: 'Gilt **ab sofort**' }),
        line({
          lineNumber: 2,
          description: 'Beratung vor Ort',
          note: 'Termin nach *Absprache*\n- Material\n- Montage',
          quantity: 1,
          unit: 'PIECE',
          unitPrice: 180,
          vatRate: 8.1,
          lineNet: 180,
        }),
      ]),
    )

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    expect(body.querySelector('strong')?.textContent).toBe('ab sofort')
    expect(body.querySelector('em')?.textContent).toBe('Absprache')
    expect([...body.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
      'Material',
      'Montage',
    ])
    expect(text()).not.toContain('**')
  })

  it('linesTableWithoutASecondDescriptionTest', async () => {
    await draw(order(LINES))

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    // A line without the two texts keeps its cell to the one description.
    expect(body.rows[0].cells[2].textContent).toBe('Wartung')
  })

  it('linesTableShowsTheNumbersInTheDescriptionCellTest', async () => {
    await draw(order(TRACKED))

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    const cell = body.rows[0].cells[2].textContent ?? ''
    // The numbers are printed under the position, so the mask has to show them too — and it
    // shows them where the printed document has them: after the comment, before the number
    // of the product.
    expect(cell).toContain('Serien: SN-4711, SN-4712')
    expect(cell.indexOf('Serien:')).toBeGreaterThan(cell.indexOf('Anlieferung Montag'))
    expect(cell.indexOf('Serien:')).toBeLessThan(cell.indexOf('P-300'))
  })

  it('linesTableAddsNoColumnForTheNumbersTest', async () => {
    await draw(order(TRACKED))

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    const foot = container.querySelector('tfoot') as HTMLTableSectionElement
    // A column of its own would stay empty on every document that follows no numbers, and
    // `COLUMNS`, the value span and every colSpan under it would have to be pulled along.
    // The same arithmetic as a document without a single number, to the cell.
    expect(headers()).toEqual(['', 'Pos', 'Bezeichnung', 'Menge', 'Einzelpreis', 'MwSt', 'Netto', ''])
    expect(lastColumnOf(body.rows[0])).toBe(8)
    expect(lastColumnOf(foot.rows[0])).toBe(7)
    expect(foot.rows[0].cells[0].colSpan).toBe(6)
  })

  it('linesTableWithoutLinesInADraftTest', async () => {
    await draw(order([]), false)

    expect(text()).toContain('Noch keine Position')
    expect(text()).toContain('lässt sich nicht ausstellen')
    expect(text()).not.toContain('ausgestellt.')
  })

  it('linesTableWithoutLinesOnAnIssuedDocumentTest', async () => {
    await draw(order([], 'FINALISED'), false)

    expect(text()).toContain('trägt keine Positionen')
  })

  it('linesTableSortsWithTheGripInsteadOfArrowsTest', async () => {
    await draw(order(LINES))

    // Every position carries a grip, and no line is moved by an arrow any more.
    expect(container.querySelectorAll('[aria-label$="verschieben"]')).toHaveLength(3)
    expect(container.querySelector('[aria-label="Position 1 nach unten"]')).toBeNull()
    expect(container.querySelector('[aria-label="Position 3 nach oben"]')).toBeNull()
  })

  it('linesTableMovesALineWithTheArrowKeysTest', async () => {
    await draw(order(LINES))

    press(byLabel('Position 3 verschieben'), 'ArrowUp')

    expect(moved).toEqual([{ lineNumber: 3, position: 2 }])
  })

  it('linesTableKeepsTheFirstLineWhereItIsTest', async () => {
    await draw(order(LINES))

    press(byLabel('Position 1 verschieben'), 'ArrowUp')
    press(byLabel('Position 3 verschieben'), 'ArrowDown')

    // There is nothing above the first line and nothing below the last.
    expect(moved).toEqual([])
  })

  it('linesTableMovesNoLineWhileBusyTest', async () => {
    await draw(order(LINES), true, true)

    press(byLabel('Position 3 verschieben'), 'ArrowUp')

    // A second move on top of a running one would be counted against lines the backend has
    // already renumbered.
    expect(moved).toEqual([])
  })

  it('linesTableLocksTheLineControlsWhileBusyTest', async () => {
    await draw(order(LINES), true, true)

    // The backend numbers the lines afresh after every change, so an action begun on top of a
    // running one names a position that is about to be a different line. The grip has always
    // refused one; the pencil and the bin now do the same, and say so to a reader.
    expect(byLabel('Position 3 bearbeiten').getAttribute('aria-disabled')).toBe('true')
    expect(byLabel('Position 3 entfernen').getAttribute('aria-disabled')).toBe('true')
    expect(byLabel('Position 3 verschieben').disabled).toBe(true)

    click(byLabel('Position 3 bearbeiten'))
    click(byLabel('Position 3 entfernen'))

    expect(edited).toEqual([])
    expect(removed).toEqual([])
  })

  it('linesTableKeepsTheLockedControlsFocusableTest', async () => {
    await draw(order(LINES), true, true)

    // Said to be unavailable, not switched off. A dialog gives the focus back to the control
    // that opened it, and that control is locked at exactly that moment — the change it
    // started is still running. With the DOM attribute the focus would land nowhere and the
    // reader would tab through the whole mask again.
    byLabel('Position 3 entfernen').focus()

    expect(document.activeElement).toBe(byLabel('Position 3 entfernen'))
  })

  it('linesTableFreesTheLineControlsOnceTheChangeIsThroughTest', async () => {
    await draw(order(LINES), true, true)
    await draw(order(LINES))

    click(byLabel('Position 3 bearbeiten'))
    click(byLabel('Position 3 entfernen'))

    // Locked is only for as long as the change runs: afterwards the table works again.
    expect(byLabel('Position 3 bearbeiten').getAttribute('aria-disabled')).toBe(null)
    expect(edited).toEqual([3])
    expect(removed).toEqual([3])
  })

  it('linesTableKeepsTheFocusOnTheMovedLineTest', async () => {
    await draw(order(LINES))

    byLabel('Position 3 verschieben').focus()
    press(byLabel('Position 3 verschieben'), 'ArrowUp')
    expect(moved).toEqual([{ lineNumber: 3, position: 2 }])

    // While the change is on its way the grip is disabled and the browser drops the focus.
    await draw(order(LINES), true, true)
    // The backend has answered and renumbered: the line that was third is now second.
    await draw(
      order([LINES[0], { ...LINES[2], lineNumber: 2 }, { ...LINES[1], lineNumber: 3 }]),
    )

    // The focus follows the line, not the position it was pressed at.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Position 2 verschieben')
  })

  it('linesTableDropsALineOnThePositionItLandsOnTest', async () => {
    await draw(order(LINES))

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    drag(byLabel('Position 1 verschieben'), 'dragstart')
    drag(body.rows[2], 'dragover')
    drag(body.rows[2], 'drop')

    // The line the grip held takes over the position it was dropped on.
    expect(moved).toEqual([{ lineNumber: 1, position: 3 }])
  })

  it('linesTableDropsALineOnItselfWithoutMovingTest', async () => {
    await draw(order(LINES))

    const body = container.querySelector('tbody') as HTMLTableSectionElement
    drag(byLabel('Position 2 verschieben'), 'dragstart')
    drag(body.rows[1], 'dragover')
    drag(body.rows[1], 'drop')

    // A line dropped where it started is no change, and must not be sent as one.
    expect(moved).toEqual([])
  })
})
