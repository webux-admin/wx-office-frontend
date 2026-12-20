import { expect, test, type Locator, type Page } from '@playwright/test'
import { world, type Trade } from './world'

let counter = 0

/**
 * A short key no other test of the run has used, such as `K3F9A-1-2`: run, worker, count.
 *
 * <p>The tests of a run share one tenant and run side by side, so a list that is searched for
 * a name must find exactly the record the test made.
 */
export function uniqueKey(): string {
  counter += 1
  return `${world().runId}-${test.info().workerIndex}-${counter}`
}

/** A name with a {@link uniqueKey}, such as `Alpina Bau GmbH K3F9A-1-2`. */
export function unique(base: string): string {
  return `${base} ${uniqueKey()}`
}

/**
 * An amount as the screens print it, for example `amount("4'053.75")`.
 *
 * <p>Two decimals and an apostrophe between the thousands. Which apostrophe depends on the ICU
 * data of the browser — the typographic one or the straight one — so both are accepted.
 */
export function amount(text: string): RegExp {
  const pattern = text.replace(/\./g, '\\.').replace(/'/g, "['’]")
  return new RegExp(`(^|[^0-9'’.])${pattern}([^0-9]|$)`)
}

/** Escapes a literal for a regular expression, for names that carry dots or brackets. */
export function literal(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
}

/** The field with exactly this label, never the «Hinweis zu …» button beside it. */
export function field(scope: Page | Locator, label: string): Locator {
  return scope.getByLabel(label, { exact: true })
}

/** The panel of a mask with this title, for a button such as «Übernehmen» several of them have. */
export function panel(page: Page, title: string): Locator {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { level: 2, name: title, exact: true }) })
}

/**
 * Picks an entry in a search field: types the term, then clicks the option.
 *
 * <p>Every list the tenant maintains is searched, not chosen from a dropdown (ADR-0097), so
 * this is how a legal form, a unit, a customer or a product is chosen.
 */
export async function choose(
  scope: Page | Locator,
  label: string,
  term: string,
  option: string | RegExp = term,
): Promise<void> {
  await field(scope, label).fill(term)
  const choice =
    typeof option === 'string'
      ? scope.getByRole('option', { name: option, exact: true })
      : scope.getByRole('option', { name: option })
  await choice.click()
}

/** The value under a figure such as «Offen» or «Ausgeglichen» on the payments register. */
export function figure(page: Page, label: string): Locator {
  return page.getByText(label, { exact: true }).locator('xpath=..')
}

/**
 * Adds the seeded product to the draft on screen, through «Aus Katalog».
 *
 * @param quantity how many pieces
 * @param product the product, by default the one of the main tenant
 */
export async function addProduct(
  page: Page,
  quantity: number,
  { product }: Pick<Trade, 'product'> = world(),
): Promise<void> {
  await page.getByRole('button', { name: 'Aus Katalog' }).click()
  const dialog = page.getByRole('dialog', { name: 'Position aus dem Katalog' })
  await choose(dialog, 'Produkt', product.number, literal(product.name))
  await field(dialog, 'Menge').fill(String(quantity))
  await dialog.getByRole('button', { name: 'Hinzufügen', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('row', { name: literal(product.name) })).toHaveCount(1)
}

/**
 * Creates a draft for the seeded customer with one line over the seeded product.
 *
 * @param path route of the kind of document, for example `/rechnungen`
 * @param quantity how many pieces
 * @param trade customer and product, by default those of the main tenant
 */
export async function draftDocument(
  page: Page,
  path: string,
  quantity: number,
  trade: Trade = world(),
): Promise<void> {
  const { customer } = trade
  await page.goto(`${path}/neu`)
  await choose(page, 'Kunde', customer.number, literal(customer.name))
  // The kind arrives with the customer's defaults; a draft created before has none.
  await expect(field(page, 'Belegart')).not.toHaveValue('')
  await page.getByRole('button', { name: 'Entwurf anlegen' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^Entwurf \d+$/ })).toBeVisible()
  await addProduct(page, quantity, trade)
}

/**
 * Issues the draft on screen and returns the number it received.
 *
 * @param prefix prefix of the number series, for example `RE`
 */
export async function issueDraft(page: Page, prefix: string): Promise<string> {
  await page.getByRole('button', { name: 'Ausstellen', exact: true }).click()
  const heading = page.getByRole('heading', { level: 1, name: new RegExp(`^${prefix}-\\d{4}-\\d{4}$`) })
  await expect(heading).toBeVisible()
  return (await heading.textContent()) ?? ''
}

/**
 * Creates and issues an invoice over the seeded product, through the screens.
 *
 * <p>For scenarios that start from an issued invoice; the scenario «Rechnung vom Entwurf bis
 * zur Zahlung» walks the same way step by step with its checks.
 *
 * @param quantity how many pieces
 * @param trade customer and product, by default those of the main tenant
 * @returns the number the invoice received
 */
export async function issueInvoice(
  page: Page,
  quantity: number,
  trade: Trade = world(),
): Promise<string> {
  await draftDocument(page, '/rechnungen', quantity, trade)
  return issueDraft(page, 'RE')
}

/**
 * Records a payment on the invoice on screen, through its register «Zahlungen».
 *
 * @param paid the amount as typed, for example `1350.00`
 */
export async function recordPayment(page: Page, paid: string): Promise<void> {
  await page.getByRole('tab', { name: 'Zahlungen' }).click()
  await page.getByRole('button', { name: 'Zahlung erfassen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Zahlung erfassen' })
  await field(dialog, 'Betrag').fill(paid)
  await dialog.getByRole('button', { name: 'Erfassen' }).click()
  await expect(dialog).toBeHidden()
}

/**
 * Opens «Offene Posten», searches an invoice and checks that nothing of it is open.
 *
 * <p>The empty state is what proves the search ran: an invoice missing from a list that has not
 * answered yet would look the same.
 */
export async function expectNothingOpen(page: Page, invoiceNumber: string): Promise<void> {
  await page.goto('/offene-posten')
  await field(page, 'Suchen').fill(invoiceNumber)
  await expect(page.getByRole('heading', { name: 'Nichts offen' })).toBeVisible()
  await expect(page.getByRole('row', { name: literal(invoiceNumber) })).toHaveCount(0)
}
