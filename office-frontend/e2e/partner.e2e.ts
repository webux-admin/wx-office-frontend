import { expect, test } from '@playwright/test'
import { choose, field, literal, unique } from './support/ui'

/** B. Kunden — docs/e2e-testszenarien.md. Signed in as the administrator of the run. */

test('B1 Kunde erfassen: Nummer wird vergeben, Liste und Schnellsuche finden ihn', async ({ page }) => {
  const name = unique('Alpina Bau GmbH')
  await page.goto('/kunden')
  await page.getByRole('link', { name: 'Kunde erfassen' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Neuer Kunde' })).toBeVisible()

  // Key by key, as a person types: the first key into a mask used to be swallowed by the
  // change tracker, and only a real keystroke shows it (useChangeTracker).
  await field(page, 'Firmenname').pressSequentially(name)
  await choose(page, 'Rechtsform', 'GmbH')
  await field(page, 'Strasse').fill('Gewerbeweg')
  await field(page, 'Nummer').fill('23')
  await field(page, 'PLZ').fill('3800')
  await field(page, 'Ort').fill('Interlaken')
  await page.getByRole('button', { name: 'Speichern' }).click()

  await expect(page).toHaveURL('/kunden')
  await field(page, 'Suchen').fill(name)
  const row = page.getByRole('row', { name: literal(name) })
  await expect(row).toHaveCount(1)
  await expect(row.getByRole('cell').nth(0)).toHaveText(/^\d{5}$/)
  await expect(row).toContainText('3800 Interlaken')
})

test('B2 Ohne Pflichtfelder wird nicht gespeichert, die Fehler stehen am Feld', async ({ page }) => {
  await page.goto('/kunden/neu')

  await page.getByRole('button', { name: 'Speichern' }).click()

  await expect(field(page, 'Firmenname')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('Ohne Namen lässt sich der Kunde nicht speichern.')).toBeVisible()
  await expect(field(page, 'Rechtsform')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('Eine Firma braucht eine Rechtsform.')).toBeVisible()
  await expect(page).toHaveURL('/kunden/neu')
})

test('B3 Eine UID mit falscher Prüfziffer weist das Backend am Feld ab', async ({ page }) => {
  const name = unique('Prüfziffer AG')
  await page.goto('/kunden/neu')
  await field(page, 'Firmenname').fill(name)
  await choose(page, 'Rechtsform', 'AG')
  // The placeholder of the field: its check digit would be 8, not 9.
  await field(page, 'UID').fill('CHE-123.456.789')
  await field(page, 'PLZ').fill('8001')
  await field(page, 'Ort').fill('Zürich')

  await page.getByRole('button', { name: 'Speichern' }).click()

  await expect(field(page, 'UID')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('Keine gültige Schweizer UID')).toBeVisible()
  await expect(page).toHaveURL('/kunden/neu')
  await page.goto('/kunden')
  await field(page, 'Suchen').fill(name)
  await expect(page.getByRole('heading', { name: 'Nichts gefunden' })).toBeVisible()
})

test('B4 Wer eine Eingabe verlassen will, wird gefragt', async ({ page }) => {
  await page.goto('/kunden')
  await page.getByRole('link', { name: 'Kunde erfassen' }).first().click()
  await field(page, 'Firmenname').pressSequentially('Halb erfasst AG')

  await page.keyboard.press('Escape')
  const question = page.getByRole('dialog', { name: 'Änderungen verwerfen?' })
  await expect(question).toBeVisible()
  await question.getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(question).toBeHidden()
  await expect(field(page, 'Firmenname')).toHaveValue('Halb erfasst AG')

  await page.keyboard.press('Escape')
  await question.getByRole('button', { name: 'Verwerfen' }).click()
  await expect(page).toHaveURL('/kunden')
})
