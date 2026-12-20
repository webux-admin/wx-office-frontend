import { expect, test } from '@playwright/test'
import {
  amount,
  choose,
  expectNothingOpen,
  field,
  figure,
  issueDraft,
  issueInvoice,
  literal,
  panel,
  recordPayment,
} from './support/ui'
import { world } from './support/world'

/**
 * D. Rechnung — docs/e2e-testszenarien.md. Signed in as the administrator of the run.
 *
 * <p>Every figure checked here is one the backend computed: 1'250.00 CHF at 8.1 %, never a sum
 * the test or the browser worked out.
 */

test('D1 Rechnung vom Entwurf über das Ausstellen bis zur Zahlung', async ({ page }) => {
  const { customer, product } = world()

  await test.step('Entwurf für den Kunden anlegen', async () => {
    await page.goto('/rechnungen')
    await page.getByRole('button', { name: 'Rechnung erfassen' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Neue Rechnung' })).toBeVisible()
    await choose(page, 'Kunde', customer.number, literal(customer.name))
    await expect(field(page, 'Belegart')).toHaveValue('RE · Rechnung')
    await expect(page.getByText(/CH-5600 Lenzburg/)).toBeVisible()

    await page.getByRole('button', { name: 'Entwurf anlegen' }).click()

    await expect(page).toHaveURL(/\/rechnungen\/\d+$/)
    await expect(page.getByRole('heading', { level: 1, name: /^Entwurf \d+$/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Noch keine Position' })).toBeVisible()
  })

  await test.step('Position aus dem Katalog mit dem Preis der Preisfindung', async () => {
    await page.getByRole('button', { name: 'Aus Katalog' }).click()
    const dialog = page.getByRole('dialog', { name: 'Position aus dem Katalog' })
    await choose(dialog, 'Produkt', product.number, literal(product.name))
    // The price the resolution of the backend answers for this customer, shown before adding.
    await expect(dialog.getByText('Einzelpreis', { exact: true })).toBeVisible()
    await expect(dialog).toContainText(amount("1'250.00"))
    await expect(dialog).not.toContainText('Der Preis konnte nicht gelesen werden.')
    await field(dialog, 'Menge').fill('3')
    await dialog.getByRole('button', { name: 'Hinzufügen', exact: true }).click()
    await expect(dialog).toBeHidden()

    const line = page.getByRole('row', { name: literal(product.name) })
    await expect(line).toContainText('3 Stk')
    await expect(line).toContainText('8.1 %')
    await expect(line).toContainText(amount("3'750.00"))
    await expect(page.getByRole('row', { name: /^Netto/ })).toContainText(amount("3'750.00"))
    await expect(page.getByRole('row', { name: /^MwSt/ })).toContainText(amount('303.75'))
    await expect(page.getByRole('row', { name: /^Total CHF/ })).toContainText(amount("4'053.75"))
  })

  await test.step('Ausstellen vergibt die Nummer und sperrt den Beleg', async () => {
    await page.getByRole('button', { name: 'Ausstellen', exact: true }).click()

    await expect(page.getByRole('heading', { level: 1, name: /^RE-\d{4}-\d{4}$/ })).toBeVisible()
    // The badge in the header; the status trail below names the step a second time.
    await expect(page.getByRole('banner').getByText('Finalisiert', { exact: true })).toBeVisible()
    await expect(page.getByText('Ausgestellte Belege ändern sich nicht mehr.')).toBeVisible()
    await expect(field(page, 'Belegdatum')).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Aus Katalog' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Stornieren' })).toBeVisible()
  })

  await test.step('Teilzahlung erfassen', async () => {
    await page.getByRole('tab', { name: 'Zahlungen' }).click()
    await expect(figure(page, 'Offen')).toContainText(amount("4'053.75"))

    await page.getByRole('button', { name: 'Zahlung erfassen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Zahlung erfassen' })
    await expect(field(dialog, 'Betrag')).toHaveValue('4053.75')
    await field(dialog, 'Betrag').fill('3000')
    // Key by key: the first key typed into a dialog used to be lost, like in a mask.
    await field(dialog, 'Notiz').pressSequentially('Teilzahlung')
    await dialog.getByRole('button', { name: 'Erfassen' }).click()
    await expect(dialog).toBeHidden()

    await expect(figure(page, 'Ausgeglichen')).toContainText(amount("3'000.00"))
    await expect(figure(page, 'Offen')).toContainText(amount("1'053.75"))
    await expect(page.getByRole('row', { name: /Zahlung.*Teilzahlung/ })).toContainText(amount("3'000.00"))
  })

  await test.step('Restzahlung gleicht die Rechnung aus', async () => {
    await page.getByRole('button', { name: 'Zahlung erfassen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Zahlung erfassen' })
    // The open rest is proposed, as the backend computed it.
    await expect(field(dialog, 'Betrag')).toHaveValue('1053.75')
    await dialog.getByRole('button', { name: 'Erfassen' }).click()
    await expect(dialog).toBeHidden()

    await expect(figure(page, 'Offen')).toContainText(amount('0.00'))
    await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()
  })
})

test('D2 Eine Gutschrift aus der Rechnung mindert den offenen Posten', async ({ page }) => {
  const { product } = world()
  const invoiceNumber = await issueInvoice(page, 3)

  await test.step('Gutschrift über eine der drei Einheiten erstellen', async () => {
    await page.getByRole('tab', { name: 'Gutschriften' }).click()
    await page.getByRole('button', { name: 'Gutschrift erstellen…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Gutschrift erstellen' })
    await expect(dialog).toContainText(`Rechnung ${invoiceNumber}`)
    await expect(dialog).toContainText(/Noch gutschreibbar: 4.053\.75 CHF von 4.053\.75 CHF/)

    await dialog.getByRole('checkbox', { name: literal(product.name) }).check()
    await field(dialog, 'Menge (Stk)').fill('1')
    await dialog.getByRole('button', { name: 'Gutschrift erstellen' }).click()

    await expect(page).toHaveURL(/\/gutschriften\/\d+$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Gutschrift (Entwurf)' })).toBeVisible()
    await expect(page.getByRole('row', { name: /^Total CHF/ })).toContainText(amount("1'351.25"))
  })

  await test.step('Gutschrift ausstellen', async () => {
    await page.getByRole('button', { name: 'Ausstellen', exact: true }).click()
    await expect(
      page.getByRole('heading', { level: 1, name: /^Gutschrift GS-\d{4}-\d{4}$/ }),
    ).toBeVisible()
  })

  await test.step('Die Rechnung ist um die Gutschrift gemindert', async () => {
    await page.getByRole('link', { name: `Rechnung ${invoiceNumber}` }).click()
    await expect(page.getByRole('heading', { level: 1, name: invoiceNumber })).toBeVisible()
    await page.getByRole('tab', { name: 'Zahlungen' }).click()

    await expect(figure(page, 'Ausgeglichen')).toContainText(amount("1'351.25"))
    await expect(figure(page, 'Offen')).toContainText(amount("2'702.50"))
    await expect(page.getByRole('row', { name: /Gutschrift GS-\d{4}-\d{4}/ })).toContainText(
      amount("1'351.25"),
    )
  })
})

test('D3 Eine stornierte Rechnung bleibt stehen und bekommt einen Gegenbeleg', async ({ page }) => {
  const reason = 'Falscher Kunde'
  const invoiceNumber = await issueInvoice(page, 1)

  await test.step('Stornieren verlangt einen Grund', async () => {
    await page.getByRole('button', { name: 'Stornieren' }).click()
    const dialog = page.getByRole('dialog', { name: 'Rechnung stornieren' })
    const confirm = dialog.getByRole('button', { name: 'Stornieren' })
    await expect(confirm).toBeDisabled()

    await field(dialog, 'Grund').pressSequentially(reason)
    await confirm.click()
    await expect(dialog).toBeHidden()
  })

  await test.step('Die Rechnung behält ihre Nummer und nennt den Grund', async () => {
    await expect(page.getByRole('heading', { level: 1, name: invoiceNumber })).toBeVisible()
    await expect(page.getByRole('banner').getByText('Storniert', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stornieren' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Zurückstellen' })).toHaveCount(0)
    await expect(panel(page, 'Verlauf').getByRole('listitem').first()).toContainText(reason)
  })

  await test.step('Der Gegenbeleg trägt eine eigene Nummer und den negativen Betrag', async () => {
    await page.getByRole('tab', { name: 'Zusammenhänge' }).click()
    await page.getByRole('listitem').filter({ hasText: 'Storno' }).getByRole('link').click()

    const heading = page.getByRole('heading', { level: 1, name: /^RE-\d{4}-\d{4}$/ })
    await expect(heading).not.toHaveText(invoiceNumber)
    await expect(heading).toBeVisible()
    await expect(page.getByRole('row', { name: /^Total CHF/ })).toContainText(/[-−]1.351\.25/)
  })

  await test.step('Es ist nichts mehr offen', async () => {
    await expectNothingOpen(page, invoiceNumber)
  })
})

test('D4 Eine zurückgestellte Rechnung wird korrigiert und behält ihre Nummer', async ({ page }) => {
  const { product } = world()
  const reason = 'Menge falsch'
  const invoiceNumber = await issueInvoice(page, 1)

  await test.step('Zurückstellen macht den Beleg wieder zum Entwurf', async () => {
    await page.getByRole('button', { name: 'Zurückstellen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Rechnung zurückstellen' })
    const confirm = dialog.getByRole('button', { name: 'Zurückstellen' })
    await expect(confirm).toBeDisabled()
    await field(dialog, 'Grund').pressSequentially(reason)
    await confirm.click()
    await expect(dialog).toBeHidden()

    await expect(page.getByRole('heading', { level: 1, name: invoiceNumber })).toBeVisible()
    await expect(page.getByRole('banner').getByText('Entwurf', { exact: true })).toBeVisible()
    // Its number belongs to the series, so the draft cannot be thrown away any more.
    await expect(page.getByRole('button', { name: 'Entwurf löschen' })).toHaveCount(0)
    await expect(panel(page, 'Verlauf').getByRole('listitem').first()).toContainText(reason)
  })

  await test.step('Menge ändern und unter derselben Nummer neu ausstellen', async () => {
    await page.getByRole('button', { name: 'Position 1 bearbeiten' }).click()
    const dialog = page.getByRole('dialog', { name: 'Position bearbeiten' })
    await field(dialog, 'Menge').fill('2')
    await dialog.getByRole('button', { name: 'Übernehmen' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('row', { name: literal(product.name) })).toContainText('2 Stk')

    expect(await issueDraft(page, 'RE')).toBe(invoiceNumber)
    await expect(page.getByRole('banner').getByText('Finalisiert', { exact: true })).toBeVisible()
    await expect(page.getByRole('row', { name: /^Total CHF/ })).toContainText(amount("2'702.50"))
  })

  await test.step('Mit einer Zahlung darauf weist das Backend das Zurückstellen ab', async () => {
    await recordPayment(page, '1000')
    await page.getByRole('button', { name: 'Zurückstellen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Rechnung zurückstellen' })
    await field(dialog, 'Grund').fill(reason)
    await dialog.getByRole('button', { name: 'Zurückstellen' }).click()

    await expect(dialog).toContainText('es wurde bereits eine Zahlung darauf erfasst')
    await dialog.getByRole('button', { name: 'Abbrechen' }).click()
    await expect(page.getByRole('banner').getByText('Finalisiert', { exact: true })).toBeVisible()
  })
})
