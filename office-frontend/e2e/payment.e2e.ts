import { expect, test, type Page } from '@playwright/test'
import { amount, expectNothingOpen, field, figure, issueInvoice, literal, unique } from './support/ui'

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
