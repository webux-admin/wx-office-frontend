import { expect, test, type Locator, type Page } from '@playwright/test'
import { amount, draftDocument, field, issueDraft, literal, panel } from './support/ui'
import { world } from './support/world'

/**
 * F. Belegfluss — docs/e2e-testszenarien.md. Signed in as the administrator of the run.
 *
 * <p>No document after the offer is typed: each is taken over from the one before, so what is
 * checked is what the backend carried along.
 */

test('F1 Eine Bestellung läuft von der Offerte über Auftrag und Lieferschein zur Rechnung', async ({
  page,
}) => {
  const { customer } = world()
  const order = `Bestellung ${world().runId}-4711`
  const numbers = { offer: '', order: '', deliveryNote: '', invoice: '' }

  await test.step('Offerte ausstellen und als angenommen markieren', async () => {
    await draftDocument(page, '/offerten', 3)
    numbers.offer = await issueDraft(page, 'OF')
    await page.getByRole('button', { name: 'Angenommen' }).click()
    await expect(page.getByRole('banner').getByText('Angenommen', { exact: true })).toBeVisible()
  })

  await test.step('Auftrag aus der Offerte, mit der Bestellnummer des Kunden', async () => {
    await page.getByRole('button', { name: 'Auftrag erstellen…' }).click()
    const dialog = takeoverDialog(page)
    await expect(dialog.getByRole('button', { name: literal(numbers.offer) })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await dialog.getByRole('button', { name: 'Übernehmen' }).click()
    await expectDraftOfThree(page, /\/auftraege\/\d+$/)

    await field(page, 'Referenz des Kunden').pressSequentially(order)
    const saved = page.waitForResponse((response) => response.url().endsWith('/texts'))
    await panel(page, 'Texte').getByRole('button', { name: 'Übernehmen' }).click()
    expect((await saved).ok()).toBe(true)
    numbers.order = await issueDraft(page, 'AU')
    await expect(field(page, 'Referenz des Kunden')).toHaveValue(order)
  })

  await test.step('Lieferschein aus dem Auftrag', async () => {
    await takeOver(page, '/lieferscheine', 'Weitere Wege zu einem Lieferschein', numbers.order)
    await expectDraftOfThree(page, /\/lieferscheine\/\d+$/)
    await expect(field(page, 'Referenz des Kunden')).toHaveValue(order)
    numbers.deliveryNote = await issueDraft(page, 'LS')
  })

  await test.step('Rechnung aus dem Lieferschein', async () => {
    await takeOver(page, '/rechnungen', 'Weitere Wege zu einer Rechnung', numbers.deliveryNote)
    await expectDraftOfThree(page, /\/rechnungen\/\d+$/)
    await expect(field(page, 'Referenz des Kunden')).toHaveValue(order)
    await expect(page.getByText(customer.name).first()).toBeVisible()
    await expect(page.getByRole('row', { name: /^Netto/ })).toContainText(amount("3'750.00"))
    await expect(page.getByRole('row', { name: /^MwSt/ })).toContainText(amount('303.75'))
    await expect(page.getByRole('row', { name: /^Total CHF/ })).toContainText(amount("4'053.75"))
    numbers.invoice = await issueDraft(page, 'RE')
  })

  await test.step('Die Rechnung kennt alle vier Belege', async () => {
    await page.getByRole('tab', { name: 'Zusammenhänge' }).click()
    const chain = page.getByRole('listitem')
    for (const number of Object.values(numbers)) {
      await expect(chain.filter({ hasText: number })).toHaveCount(1)
    }
    await expect(chain.filter({ hasText: numbers.invoice })).toHaveAttribute('aria-current', 'true')
  })

  await test.step('Der Lieferschein ist erledigt und lässt sich kein zweites Mal verrechnen', async () => {
    const dialog = await openTakeover(page, '/rechnungen', 'Weitere Wege zu einer Rechnung')
    const row = dialog.getByRole('button', { name: literal(numbers.deliveryNote) })
    await expect(row).toContainText('erledigt')
    await row.click()
    await expect(dialog).toContainText(`Aus ${numbers.deliveryNote} ist nichts mehr offen`)
    await expect(dialog.getByRole('button', { name: 'Übernehmen' })).toBeDisabled()
  })
})

function takeoverDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Aus Vorgängerbeleg übernehmen' })
}

/** Opens the takeover dialog from the list of a kind of document. */
async function openTakeover(page: Page, path: string, menu: string): Promise<Locator> {
  await page.goto(path)
  await page.getByRole('button', { name: menu }).click()
  await page.getByRole('menuitem', { name: /^Aus Vorgängerbeleg übernehmen…/ }).click()
  return takeoverDialog(page)
}

/** Writes a document from an issued one, chosen by its number. */
async function takeOver(page: Page, path: string, menu: string, source: string): Promise<void> {
  const dialog = await openTakeover(page, path, menu)
  const row = dialog.getByRole('button', { name: literal(source) })
  await expect(row).toContainText('1 offen')
  await row.click()
  await dialog.getByRole('button', { name: 'Übernehmen' }).click()
}

/** A draft was written and carries the three pieces of the offer at their price. */
async function expectDraftOfThree(page: Page, url: RegExp): Promise<void> {
  await expect(page).toHaveURL(url)
  await expect(page.getByRole('heading', { level: 1, name: /^Entwurf \d+$/ })).toBeVisible()
  const line = page.getByRole('row', { name: literal(world().product.name) })
  await expect(line).toHaveCount(1)
  await expect(line).toContainText('3 Stk')
  await expect(line).toContainText(amount("3'750.00"))
}
