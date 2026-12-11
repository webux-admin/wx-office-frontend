import { expect, test, type Locator, type Page } from '@playwright/test'
import { world } from './world'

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
 * Creates and issues an invoice over the seeded product, through the screens.
 *
 * <p>For scenarios that start from an issued invoice; the scenario «Rechnung vom Entwurf bis
 * zur Zahlung» walks the same way step by step with its checks.
 *
 * @returns the number the invoice received
 */
export async function issueInvoice(page: Page, quantity: number): Promise<string> {
  const { customer, product } = world()
  await page.goto('/rechnungen/neu')
  await choose(page, 'Kunde', customer.number, literal(customer.name))
  await expect(field(page, 'Belegart')).toHaveValue('RE · Rechnung')
  await page.getByRole('button', { name: 'Entwurf anlegen' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^Entwurf \d+$/ })).toBeVisible()

  await page.getByRole('button', { name: 'Aus Katalog' }).click()
  const dialog = page.getByRole('dialog', { name: 'Position aus dem Katalog' })
  await choose(dialog, 'Produkt', product.number, literal(product.name))
  await field(dialog, 'Menge').fill(String(quantity))
  await dialog.getByRole('button', { name: 'Hinzufügen', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('row', { name: literal(product.name) })).toHaveCount(1)

  await page.getByRole('button', { name: 'Ausstellen', exact: true }).click()
  const heading = page.getByRole('heading', { level: 1, name: /^RE-\d{4}-\d{4}$/ })
  await expect(heading).toBeVisible()
  return (await heading.textContent()) ?? ''
}
