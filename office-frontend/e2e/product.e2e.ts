import { expect, test } from '@playwright/test'
import { choose, field, literal, unique, uniqueKey } from './support/ui'
import { world } from './support/world'

/** C. Produkte — docs/e2e-testszenarien.md. Signed in as the administrator of the run. */

test('C1 Dienstleistung mit Stundenpreis erfassen und über die Nummer finden', async ({ page }) => {
  const number = `DL-${uniqueKey()}`
  const name = unique('Montage Heizungsanlage')
  await page.goto('/produkte')
  await page.getByRole('link', { name: 'Produkt erfassen' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Neues Produkt' })).toBeVisible()

  await field(page, 'Art').selectOption({ label: 'Dienstleistung' })
  await field(page, 'Artikelnummer').fill(number)
  await field(page, 'Bezeichnung').fill(name)
  await choose(page, 'Einheit', 'Stunde')
  await field(page, 'Grundpreis').fill('118')
  await page.getByRole('button', { name: 'Speichern' }).click()

  await expect(page).toHaveURL('/produkte')
  await field(page, 'Suchen').fill(number)
  const row = page.getByRole('row', { name: literal(number) })
  await expect(row).toHaveCount(1)
  for (const text of [name, 'Dienstleistung', 'Std', 'Normalsatz', '118.00']) {
    await expect(row).toContainText(text)
  }
})

test('C2 Eine Artikelnummer gibt es im Mandanten nur einmal', async ({ page }) => {
  const { product } = world()
  await page.goto('/produkte/neu')
  // The unit is filled in from the tenant's list once it has loaded; a person sees it there
  // before saving, and without it the mask rightly asks for one.
  await expect(field(page, 'Einheit')).toHaveValue('Stück')
  await field(page, 'Artikelnummer').fill(product.number)
  await field(page, 'Bezeichnung').fill(unique('Doppelte Nummer'))
  await field(page, 'Grundpreis').fill('10')

  await page.getByRole('button', { name: 'Speichern' }).click()

  await expect(field(page, 'Artikelnummer')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('Diese Artikelnummer ist bereits vergeben.')).toBeVisible()
  await expect(page).toHaveURL('/produkte/neu')
})
