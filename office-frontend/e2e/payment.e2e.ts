import { expect, test, type Page } from '@playwright/test'
import {
  amount,
  choose,
  expectNothingOpen,
  field,
  figure,
  issueInvoice,
  literal,
  unique,
} from './support/ui'
import { world } from './support/world'

/**
 * D. Rechnung, Zahlungen — docs/e2e-testszenarien.md. Signed in as the administrator of the run.
 *
 * <p>Payments that do not simply match one invoice: one transfer for two invoices, too much, too
 * early and too little.
 */

test('D5 Ein Zahlungseingang bezahlt zwei Rechnungen', async ({ page }) => {
  const reference = unique('Überweisung')
  const first = await issueInvoice(page, 1)
  const second = await issueInvoice(page, 2)

  await test.step('Den Eingang erfassen und auf beide Rechnungen verteilen', async () => {
    await page.goto('/zahlungen')
    await page.getByRole('button', { name: 'Zahlungseingang erfassen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Zahlungseingang erfassen' })
    await field(dialog, 'Betrag').fill('4053.75')
    await field(dialog, 'Referenz').fill(reference)

    for (const [number, open, left] of [
      [first, '1351.25', "2'702.50"],
      [second, '2702.50', '0.00'],
    ] as const) {
      await field(dialog, 'Rechnung suchen').fill(number)
      await dialog.getByRole('button', { name: 'Zuweisen' }).click()
      const row = dialog.getByRole('listitem').filter({ hasText: number })
      // The open amount of the invoice is proposed, as the backend computed it.
      await expect(field(row, 'Betrag')).toHaveValue(open)
      await expect(dialog.getByText('Noch nicht zugewiesen:')).toContainText(amount(left))
    }
    await dialog.getByRole('button', { name: 'Speichern' }).click()
    await expect(dialog).toBeHidden()
  })

  await test.step('Der Eingang ist ganz zugewiesen', async () => {
    await field(page, 'Suchen').fill(reference)
    const row = page.getByRole('row', { name: literal(reference) })
    await expect(row).toHaveCount(1)
    await expect(row).toContainText(amount("4'053.75"))
    await expect(row).toContainText('zugewiesen')
  })

  for (const [number, total] of [
    [first, "1'351.25"],
    [second, "2'702.50"],
  ] as const) {
    await test.step(`Rechnung über ${total} ist ausgeglichen`, async () => {
      await expectNothingOpen(page, number)
      await openSettled(page, number)
      await expect(figure(page, 'Offen')).toContainText(amount('0.00'))
      await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()
      const payment = page.getByRole('row', { name: /aus Zahlungseingang/ })
      await expect(payment).toHaveCount(1)
      await expect(payment).toContainText(amount(total))
    })
  }
})

test('D6 Ein kleiner Überschuss wird einbehalten', async ({ page }) => {
  await issueInvoice(page, 1)

  await test.step('Der Dialog nennt den Überschuss und schlägt den Einbehalt vor', async () => {
    await page.getByRole('tab', { name: 'Zahlungen' }).click()
    await page.getByRole('button', { name: 'Zahlung erfassen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Zahlung erfassen' })
    await field(dialog, 'Betrag').fill('1352')
    await expect(dialog).toContainText('0.75 CHF zu viel. Vorschlag: einbehalten')
    await dialog.getByRole('button', { name: 'Erfassen' }).click()
    await expect(dialog).toBeHidden()

    await expect(page.getByText('überzahlt', { exact: true })).toBeVisible()
    await expect(figure(page, 'Guthaben des Kunden')).toContainText(amount('0.75'))
  })

  await test.step('Einbehalten gleicht die Rechnung aus', async () => {
    await page.getByRole('button', { name: 'Einbehalten' }).click()
    const dialog = page.getByRole('dialog', { name: 'Ausbuchen' })
    await expect(field(dialog, 'Grund').locator('option:checked')).toHaveText(
      'Überzahlung einbehalten',
    )
    await expect(field(dialog, 'Betrag in CHF')).toHaveValue('0.75')
    await dialog.getByRole('button', { name: 'Ausbuchen' }).click()
    await expect(dialog).toBeHidden()

    await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()
    await expect(figure(page, 'Offen')).toContainText(amount('0.00'))
    await expect(figure(page, 'Ausgeglichen')).toContainText(amount("1'351.25"))
    await expect(page.getByRole('row', { name: /Überzahlung einbehalten/ })).toContainText(
      /[-−]0\.75 CHF/,
    )
  })
})

test('D7 Ein grosser Überschuss bleibt Guthaben und wird zurückgezahlt', async ({ page }) => {
  const { customer } = world()
  const payer = unique('Zahler')
  const invoiceNumber = await issueInvoice(page, 1)

  await test.step('Nur den geschuldeten Teil des Eingangs zuweisen', async () => {
    await page.goto('/zahlungen')
    await page.getByRole('button', { name: 'Zahlungseingang erfassen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Zahlungseingang erfassen' })
    await field(dialog, 'Betrag').fill('1451.25')
    await choose(dialog, 'Kunde', customer.number, literal(customer.name))
    await field(dialog, 'Name des Zahlers').fill(payer)
    await field(dialog, 'Rechnung suchen').fill(invoiceNumber)
    await dialog.getByRole('button', { name: 'Zuweisen' }).click()
    await expect(
      field(dialog.getByRole('listitem').filter({ hasText: invoiceNumber }), 'Betrag'),
    ).toHaveValue('1351.25')
    await expect(dialog.getByText('Noch nicht zugewiesen:')).toContainText(amount('100.00'))
    await dialog.getByRole('button', { name: 'Speichern' }).click()
    await expect(dialog).toBeHidden()
  })

  const credit = page.getByRole('row', { name: literal(payer) })

  await test.step('Der Rest steht als Guthaben des Kunden da', async () => {
    await page.goto('/guthaben')
    await page.getByRole('tab', { name: 'Eingänge' }).click()
    await expect(credit.getByRole('cell', { name: amount("1'451.25") })).toBeVisible()
    await expect(credit.getByRole('cell', { name: amount('100.00') })).toBeVisible()
  })

  await test.step('Zurückzahlen verbraucht das Guthaben', async () => {
    await credit.getByRole('button', { name: 'Zurückzahlen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Guthaben zurückzahlen' })
    await expect(field(dialog, 'Betrag in CHF')).toHaveValue('100.00')
    await field(dialog, 'Grund').selectOption('Auf Wunsch des Kunden')
    await dialog.getByRole('button', { name: 'Zurückzahlen' }).click()
    await expect(dialog).toBeHidden()

    await expect(credit).toHaveCount(0)
    await field(page, 'Verbrauchte mitzeigen').check()
    await expect(credit.getByRole('cell', { name: amount('0.00') })).toBeVisible()
    await expect(credit.getByRole('button', { name: 'Zurückzahlen' })).toHaveCount(0)
  })

  await test.step('Die Rechnung ist genau ausgeglichen, nicht überzahlt', async () => {
    await expectNothingOpen(page, invoiceNumber)
    await openSettled(page, invoiceNumber)
    await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()
    await expect(page.getByText('überzahlt', { exact: true })).toHaveCount(0)
    await expect(figure(page, 'Ausgeglichen')).toContainText(amount("1'351.25"))
  })
})

/**
 * Opens a settled invoice from «Offene Posten», which shows it as «bezahlt» when asked to.
 *
 * <p>Called with the list already searched for the invoice, and leads to its payments.
 */
async function openSettled(page: Page, invoiceNumber: string): Promise<void> {
  await field(page, 'Ausgeglichene mitzeigen').check()
  const row = page.getByRole('row', { name: literal(invoiceNumber) })
  await expect(row).toContainText('bezahlt')
  await row.getByText(invoiceNumber).click()
  await expect(page.getByRole('heading', { level: 1, name: invoiceNumber })).toBeVisible()
  await page.getByRole('tab', { name: 'Zahlungen' }).click()
}
