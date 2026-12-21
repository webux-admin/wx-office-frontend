import { readFileSync } from 'node:fs'
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { FRONTEND_URL } from './support/environment.mjs'
import { addProduct, amount, choose, field, issueDraft, literal, panel, recordPayment } from './support/ui'
import { sessionFile, world, type World } from './support/world'

/**
 * H. Statistik — docs/e2e-testszenarien.md. Signed in as the administrator of the third tenant,
 * where no other scenario issues an invoice: every figure on screen is one this scenario made.
 */
test.use({ storageState: sessionFile('statistics') })

/** What the file of the register «Rechnungen» starts with, after its byte order mark. */
const INVOICE_HEADER =
  'Nummer;Datum;Kunde;Kundennummer;Fällig;Währung;Betrag;Offen;Zustand;Überfällig;Bezahlt am;Tage bis Zahlung'

test('H1 Die Statistik zeigt, was ausgestellt und bezahlt wurde, und gibt es als CSV mit', async ({
  page,
  browser,
}) => {
  // Two invoices through the screens, the module mask and four registers: more than one process.
  test.setTimeout(180_000)
  const { statistics } = world()
  const { customer, product, tenant } = statistics
  const lastMonth = fifteenthOfLastMonth()
  const invoices = { paid: '', open: '' }

  await test.step('Abgeschaltet fehlt der Menüeintrag, eingeschaltet steht er da', async () => {
    await page.goto('/')
    await expect(menuEntry(page, 'Dashboard')).toBeVisible()
    await expect(menuEntry(page, 'Statistik')).toHaveCount(0)

    await page.goto('/module')
    await field(page, 'Statistik verwenden').setChecked(true)
    await page.getByRole('button', { name: 'Speichern' }).click()
    await expect(page.getByText('Keine Änderungen')).toBeVisible()

    await page.goto('/')
    await expect(menuEntry(page, 'Statistik')).toBeVisible()
  })

  await test.step('Eine Rechnung im Vormonat ausstellen und bezahlen, eine heute ausstellen', async () => {
    invoices.paid = await issueInvoiceDated(page, lastMonth.iso, statistics)
    await recordPayment(page, '1351.25')
    await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()

    invoices.open = await issueInvoiceDated(page, undefined, statistics)
  })

  await test.step('Übersicht: Umsatz, Anzahl und der Verlauf über zwei Monate', async () => {
    await page.goto('/')
    await menuEntry(page, 'Statistik').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Statistik' })).toBeVisible()
    // The choice lives in the address, and the second builds on what the first wrote there.
    await field(page, 'Zeitraum').selectOption({ label: 'Letzte 12 Monate' })
    await expect(page).toHaveURL(/zeitraum=letzte-12-monate/)
    await field(page, 'Vergleichen mit').selectOption({ label: 'Kein Vergleich' })
    await expect(page).toHaveURL(/zeitraum=letzte-12-monate&vergleich=kein/)

    await expectAmount(tile(page, 'Umsatz'), "2'500.00")
    await expectAmount(tile(page, 'Umsatz'), "2'702.50")
    await expectAmount(tile(page, 'Umsatz'), '202.50')
    await expect(tile(page, 'Anzahl Rechnungen')).toContainText(/(^|\D)2$/)
    await expectAmount(tile(page, 'Durchschnitt je Rechnung'), "1'250.00")

    // The chart keeps a table of its own for a screen reader; the one on screen is the last.
    const trend = panel(page, 'Verlauf je Monat').locator('table').last()
    const months = trend
      .locator('tbody tr')
      .filter({ has: page.getByRole('cell', { name: amount("1'250.00") }) })
    await expect(months).toHaveCount(2)
    await expect(months.filter({ hasText: 'laufend' })).toHaveCount(1)
    await expectAmount(trend.locator('tfoot tr'), "2'500.00")
  })

  await test.step('Rechnungen: bezahlt, offen und die Liste dahinter', async () => {
    await register(page, 'Rechnungen').click()
    await expect(page).toHaveURL(/\/statistik\/rechnungen\?.*zeitraum=letzte-12-monate/)

    await expectAmount(tile(page, 'Fakturiert'), "2'702.50")
    await expectAmount(tile(page, 'Bezahlt'), "1'351.25")
    await expectAmount(tile(page, 'Offen'), "1'351.25")
    await expect(stateTab(page, 'Alle')).toContainText('2')
    await expect(stateTab(page, 'Offen')).toContainText('1')
    await expect(stateTab(page, 'Bezahlt')).toContainText('1')

    const paid = page.getByRole('row', { name: literal(invoices.paid) })
    await expect(paid).toContainText(lastMonth.shown)
    await expect(paid).toContainText(customer.name)
    await expect(paid).toContainText('Bezahlt')
    await expectAmount(paid, '0.00')
    const open = page.getByRole('row', { name: literal(invoices.open) })
    await expect(open).toContainText('Offen')
    await expectAmount(open, "1'351.25")
    await expect(open).not.toContainText('Überfällig')
  })

  await test.step('Kunden: der Kunde trägt den ganzen Umsatz', async () => {
    await register(page, 'Kunden').click()
    await expect(page).toHaveURL(/\/statistik\/kunden\?.*zeitraum=letzte-12-monate/)
    // The register before stays on screen until this one is ready, and its rows name the customer too.
    await expect(field(page, 'Kunden suchen')).toBeVisible()

    const row = page.getByRole('row', { name: literal(customer.name) })
    await expectAmount(row, "2'500.00")
    await expect(row.getByRole('cell', { name: '100.0 %', exact: true })).toBeVisible()
    await expect(
      row.getByRole('link', { name: `2 Rechnungen an ${customer.name} im Zeitraum ansehen` }),
    ).toBeVisible()
    await expectAmount(page.locator('[data-summary-row="TOTAL"]'), "2'500.00")
  })

  await test.step('Produkte: Menge, Durchschnittspreis und Umsatz des Produkts', async () => {
    await register(page, 'Produkte').click()
    await expect(page).toHaveURL(/\/statistik\/produkte\?.*zeitraum=letzte-12-monate/)
    await expect(field(page, 'Produkte suchen')).toBeVisible()

    const row = page.getByRole('row', { name: literal(product.name) })
    await expect(row).toContainText(product.number)
    await expect(row.getByRole('cell', { name: /^2 Stk\.?$/ })).toBeVisible()
    await expectAmount(row, "1'250.00")
    await expectAmount(row, "2'500.00")
    await expectAmount(page.locator('[data-summary-row="TOTAL"]'), "2'500.00")
  })

  await test.step('Export: die Datei hält, was der Bildschirm zeigt', async () => {
    await register(page, 'Rechnungen').click()
    await stateTab(page, 'Bezahlt').click()
    await expect(page.getByRole('row', { name: literal(invoices.paid) })).toBeVisible()
    await expect(page.getByRole('row', { name: literal(invoices.open) })).toHaveCount(0)

    const waiting = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Als CSV exportieren' }).click()
    const download = await waiting

    const fileName = download.suggestedFilename()
    expect(fileName).toMatch(/^statistik-rechnungen-\d{4}-\d{2}-01-\d{4}-\d{2}-\d{2}\.csv$/)
    await expect(page.getByText(`Heruntergeladen: ${fileName}`)).toBeVisible()

    const bytes = readFileSync(await download.path())
    expect([...bytes.subarray(0, 3)], 'byte order mark').toEqual([0xef, 0xbb, 0xbf])
    const lines = bytes.subarray(3).toString('utf8').split('\r\n')
    expect(lines[0]).toBe(INVOICE_HEADER)
    // One invoice and the empty rest after the last line break.
    expect(lines).toHaveLength(3)
    expect(lines[2]).toBe('')
    const fields = lines[1].split(';')
    expect(fields.slice(0, 4)).toEqual([invoices.paid, lastMonth.shown, customer.name, customer.number])
    expect(fields.slice(5, 10)).toEqual(['CHF', '1351.25', '0.00', 'Bezahlt', 'nein'])
    expect(lines[1]).not.toContain(invoices.open)
  })

  await test.step('Ohne DATA_EXPORT stehen die Zahlen da, der Knopf fehlt', async () => {
    const reader = await signedIn(browser, 'statisticsReader')
    const screen = await reader.newPage()
    await screen.goto('/statistik/rechnungen?zeitraum=letzte-12-monate&vergleich=kein')

    await expectAmount(tile(screen, 'Fakturiert'), "2'702.50")
    await expect(screen.getByRole('row', { name: literal(invoices.paid) })).toBeVisible()
    await expect(screen.getByRole('button', { name: 'Als CSV exportieren' })).toHaveCount(0)

    const query = 'period=LAST_12_MONTHS&compare=NONE&state=ALL&currency=CHF'
    const list = await reader.request.get(`${statisticsOf(tenant)}/invoices?${query}`)
    const file = await reader.request.get(`${statisticsOf(tenant)}/invoices.csv?${query}`)
    expect(list.status()).toBe(200)
    expect(file.status()).toBe(403)
    await reader.close()
  })

  await test.step('Ohne REPORT_VIEW fehlt der Menüeintrag', async () => {
    const without = await signedIn(browser, 'statisticsWithout')
    const screen = await without.newPage()
    await screen.goto('/')

    await expect(menuEntry(screen, 'Dashboard')).toBeVisible()
    await expect(menuEntry(screen, 'Statistik')).toHaveCount(0)

    const sales = await without.request.get(
      `${statisticsOf(tenant)}/sales?period=LAST_12_MONTHS&compare=NONE`,
    )
    expect(sales.status()).toBe(403)
    await without.close()
  })
})

/** The 15th of the month before this one in Zurich, as a date field takes it and as it is shown. */
function fifteenthOfLastMonth(): { iso: string; shown: string } {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' })
    .format(new Date())
    .split('-')
    .map(Number)
  const lastYear = month === 1 ? year - 1 : year
  const lastMonth = String(month === 1 ? 12 : month - 1).padStart(2, '0')
  return { iso: `${lastYear}-${lastMonth}-15`, shown: `15.${lastMonth}.${lastYear}` }
}

/** An entry of the sidebar. A tile of the overview with the same name is no entry of it. */
function menuEntry(page: Page, name: string): Locator {
  return page.locator('aside').getByRole('link', { name, exact: true })
}

/** A register of the screen «Statistik», in the strip above its title. */
function register(page: Page, name: string): Locator {
  return page.getByRole('navigation', { name: 'Statistik' }).getByRole('link', { name, exact: true })
}

/** A tile of a register by its title: the title is its heading, and the figures stand beside it. */
function tile(page: Page, title: string): Locator {
  return page.getByRole('heading', { level: 3, name: title, exact: true }).locator('xpath=..')
}

/**
 * Expects an amount in a row or a tile, read as the screen lays it out: cell by cell and line by
 * line. The plain text of a row runs its cells together, and «…2026» right before «1'250.00» is
 * no amount any more.
 */
async function expectAmount(place: Locator, text: string): Promise<void> {
  await expect(place).toContainText(amount(text), { useInnerText: true })
}

/** A state above the list of invoices; its name carries the count behind it. */
function stateTab(page: Page, state: string): Locator {
  return page
    .getByRole('tablist', { name: 'Zustand der Rechnungen' })
    .getByRole('tab', { name: new RegExp(`^${state}`) })
}

function statisticsOf(tenant: World['tenant']): string {
  return `/api/tenants/${tenant.id}/statistics`
}

/**
 * A browser of its own for another user of the tenant, as the scenario's own browser is set up.
 *
 * @param user whose stored session it starts from
 */
function signedIn(browser: Browser, user: keyof World['users']): Promise<BrowserContext> {
  return browser.newContext({
    storageState: sessionFile(user),
    baseURL: FRONTEND_URL,
    locale: 'de-CH',
    timezoneId: 'Europe/Zurich',
  })
}

/**
 * Creates and issues an invoice over one piece of the tenant's product, through the screens.
 *
 * @param date the document date as a date field takes it; today where none is given
 * @returns the number the invoice received
 */
async function issueInvoiceDated(
  page: Page,
  date: string | undefined,
  trade: World['statistics'],
): Promise<string> {
  const { customer } = trade
  await page.goto('/rechnungen/neu')
  await choose(page, 'Kunde', customer.number, literal(customer.name))
  // The kind arrives with the customer's defaults; a draft created before has none.
  await expect(field(page, 'Belegart')).not.toHaveValue('')
  if (date !== undefined) await field(page, 'Belegdatum').fill(date)
  await page.getByRole('button', { name: 'Entwurf anlegen' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^Entwurf \d+$/ })).toBeVisible()
  if (date !== undefined) await expect(field(page, 'Belegdatum')).toHaveValue(date)
  await addProduct(page, 1, trade)
  return issueDraft(page, 'RE')
}
