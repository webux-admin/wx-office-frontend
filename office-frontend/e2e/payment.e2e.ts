import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  amount,
  choose,
  draftDocument,
  expectNothingOpen,
  field,
  figure,
  issueDraft,
  issueInvoice,
  literal,
  recordPayment,
  unique,
} from './support/ui'
import { sessionFile, world, type Trade } from './support/world'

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

test('D8 Mit MWST geht eine Vorauszahlung über Akonto- und Schlussrechnung', async ({ page }) => {
  const { customer, product } = world()

  await test.step('Das Backend weist eine Vorauszahlung ohne Rechnung ab', async () => {
    const dialog = await fillAdvance(page, customer, '1351.25', unique('Zahler'))
    await dialog.getByRole('button', { name: 'Speichern' }).click()
    await expect(dialog).toContainText('Dieser Mandant ist mehrwertsteuerpflichtig')
    await expect(dialog).toContainText('Erfassen Sie eine Akontorechnung')
    await dialog.getByRole('button', { name: 'Abbrechen' }).click()
  })

  const advance = await test.step('Akontorechnung ausstellen und bezahlen', async () => {
    const number = await issueInvoice(page, 1)
    await recordPayment(page, '1351.25')
    await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()
    return number
  })

  await test.step('Die Schlussrechnung zieht die Akontorechnung netto mit ihrem Satz ab', async () => {
    await draftDocument(page, '/rechnungen', 3)
    await page.getByRole('button', { name: 'Akontorechnung verrechnen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Akontorechnung verrechnen' })
    await dialog.getByRole('radio', { name: literal(advance) }).check()
    await dialog.getByRole('button', { name: 'Verrechnen' }).click()
    await expect(dialog).toBeHidden()

    const deduction = page.getByRole('row', { name: literal(`Akontorechnung ${advance}`) })
    await expect(deduction).toContainText('8.1 %')
    await expect(deduction).toContainText(/[-−]1.250\.00/)
    await expect(page.getByRole('row', { name: literal(product.name) })).toHaveCount(1)
    await expect(page.getByRole('row', { name: /^Netto/ })).toContainText(amount("2'500.00"))
    await expect(page.getByRole('row', { name: /^MwSt/ })).toContainText(amount('202.50'))
    await expect(page.getByRole('row', { name: /^Total CHF/ })).toContainText(amount("2'702.50"))
  })

  await test.step('Offen ist nur, was die Akontorechnung nicht schon verlangt hat', async () => {
    await issueDraft(page, 'RE')
    await page.getByRole('tab', { name: 'Zahlungen' }).click()
    await expect(figure(page, 'Offen')).toContainText(amount("2'702.50"))
  })
})

test.describe('Ohne MWST', () => {
  test.use({ storageState: sessionFile('untaxed') })

  test('D9 Ohne MWST wird eine Vorauszahlung als Guthaben erfasst und verrechnet', async ({
    page,
  }) => {
    const { untaxed } = world()
    const payer = unique('Zahler')
    const credit = page.getByRole('row', { name: literal(payer) })
    const invoiceNumber = await issueInvoice(page, 1, untaxed)

    await test.step('Die Vorauszahlung steht als Guthaben da und mindert keine Rechnung', async () => {
      const dialog = await fillAdvance(page, untaxed.customer, '500', payer)
      await dialog.getByRole('button', { name: 'Speichern' }).click()
      await expect(dialog).toBeHidden()

      await page.getByRole('tab', { name: 'Eingänge' }).click()
      await expect(credit).toContainText('Vorauszahlung')
      await expect(credit.getByRole('cell', { name: amount('500.00') }).first()).toBeVisible()

      await page.goto('/offene-posten')
      await field(page, 'Suchen').fill(invoiceNumber)
      const item = page.getByRole('row', { name: literal(invoiceNumber) })
      await expect(item.getByRole('cell', { name: amount('0.00') })).toBeVisible()
      // Twice: the amount of the invoice, and all of it still open.
      await expect(item.getByRole('cell', { name: amount("1'250.00") })).toHaveCount(2)
    })

    await test.step('Verrechnen mindert die Rechnung und verbraucht das Guthaben', async () => {
      await page.goto('/guthaben')
      await page.getByRole('tab', { name: 'Eingänge' }).click()
      await credit.getByRole('button', { name: 'Verrechnen' }).click()
      const dialog = page.getByRole('dialog', { name: 'Guthaben verrechnen' })
      await dialog.getByText(invoiceNumber).click()
      await expect(field(dialog, 'Betrag in CHF')).toHaveValue('500.00')
      await dialog.getByRole('button', { name: 'Verrechnen' }).click()
      await expect(dialog).toBeHidden()
      await expect(credit).toHaveCount(0)
    })

    await test.step('Die Rechnung nennt die Vorauszahlung', async () => {
      await page.goto('/offene-posten')
      await field(page, 'Suchen').fill(invoiceNumber)
      await page.getByRole('row', { name: literal(invoiceNumber) }).getByText(invoiceNumber).click()
      await page.getByRole('tab', { name: 'Zahlungen' }).click()
      await expect(figure(page, 'Ausgeglichen')).toContainText(amount('500.00'))
      await expect(figure(page, 'Offen')).toContainText(amount('750.00'))
      await expect(page.getByRole('row', { name: /Vorauszahlung verrechnet/ })).toContainText(
        amount('500.00'),
      )
    })
  })
})

test('D10 Der Rest einer Unterzahlung wird aus den offenen Posten ausgebucht', async ({ page }) => {
  const invoiceNumber = await issueInvoice(page, 1)
  await recordPayment(page, '1350.00')
  await expect(figure(page, 'Offen')).toContainText(amount('1.25'))

  await test.step('Die Rechnung steht mit ihrem Rest in der Liste', async () => {
    await page.goto('/offene-posten')
    await field(page, 'Suchen').fill(invoiceNumber)
    const item = page.getByRole('row', { name: literal(invoiceNumber) })
    await expect(item.getByRole('cell', { name: amount("1'350.00") })).toBeVisible()
    await expect(item.getByRole('cell', { name: amount('1.25') })).toBeVisible()
    await item.getByRole('button', { name: 'Ausbuchen' }).click()
  })

  await test.step('Mehr als den Rest lässt der Dialog nicht zu', async () => {
    const dialog = page.getByRole('dialog', { name: 'Ausbuchen' })
    const confirm = dialog.getByRole('button', { name: 'Ausbuchen' })
    await expect(dialog).toContainText(invoiceNumber)
    await expect(field(dialog, 'Betrag in CHF')).toHaveValue('1.25')

    await field(dialog, 'Betrag in CHF').fill('1.30')
    await expect(dialog).toContainText('Es sind nur 1.25 offen; mehr lässt sich nicht ausbuchen.')
    await expect(confirm).toBeDisabled()

    await field(dialog, 'Betrag in CHF').fill('1.25')
    await field(dialog, 'Grund').selectOption('Kleindifferenz')
    await confirm.click()
    await expect(dialog).toBeHidden()
  })

  await test.step('Die Rechnung ist ausgeglichen, mit Zahlung und Ausbuchung', async () => {
    await expectNothingOpen(page, invoiceNumber)
    await openSettled(page, invoiceNumber)
    await expect(figure(page, 'Offen')).toContainText(amount('0.00'))
    await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()
    await expect(page.getByRole('row', { name: /Zahlung/ })).toContainText(amount("1'350.00"))
    await expect(page.getByRole('row', { name: /Rundung/ })).toContainText(amount('1.25'))
  })
})

test('D11 Ein Überschuss auf der Rechnung wird als Guthaben geführt und zurückbezahlt', async ({
  page,
}) => {
  await issueInvoice(page, 1)

  await test.step('Zu viel auf die Rechnung erfassen und als Guthaben führen', async () => {
    await recordPayment(page, '1551.25')
    await expect(page.getByText('überzahlt', { exact: true })).toBeVisible()
    await expect(figure(page, 'Guthaben des Kunden')).toContainText(amount('200.00'))

    await page.getByRole('button', { name: 'Als Guthaben führen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Als Guthaben führen' })
    await expect(dialog).toContainText(amount('200.00'))
    await dialog.getByRole('button', { name: 'Als Guthaben führen' }).click()
    await expect(dialog).toBeHidden()
  })

  await test.step('Die Rechnung ist ausgeglichen und zeigt, woher das Geld kommt', async () => {
    await expect(page.getByText('ausgeglichen', { exact: true })).toBeVisible()
    await expect(figure(page, 'Ausgeglichen')).toContainText(amount("1'351.25"))
    await expect(page.getByRole('row', { name: /aus Zahlungseingang/ })).toContainText(
      amount("1'351.25"),
    )
    await expect(page.getByRole('row', { name: /[-−]1.551\.25/ })).toHaveCount(1)
  })

  const credit = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: amount("1'551.25") }) })

  await test.step('Der Hinweis führt zum Guthaben, und dort lässt es sich zurückzahlen', async () => {
    await page.getByRole('link', { name: 'Zum Guthaben' }).click()
    await page.getByRole('tab', { name: 'Eingänge' }).click()
    await expect(credit.getByRole('cell', { name: amount('200.00') })).toBeVisible()

    await credit.getByRole('button', { name: 'Zurückzahlen' }).click()
    const dialog = page.getByRole('dialog', { name: 'Guthaben zurückzahlen' })
    await expect(field(dialog, 'Betrag in CHF')).toHaveValue('200.00')
    await field(dialog, 'Grund').selectOption('Auf Wunsch des Kunden')
    await dialog.getByRole('button', { name: 'Zurückzahlen' }).click()
    await expect(dialog).toBeHidden()
    await expect(credit).toHaveCount(0)
  })
})

/** Opens «Vorauszahlung erfassen» on the credits and fills it in, without saving. */
async function fillAdvance(
  page: Page,
  customer: Trade['customer'],
  paid: string,
  payer: string,
): Promise<Locator> {
  await page.goto('/guthaben')
  await page.getByRole('button', { name: 'Vorauszahlung erfassen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Vorauszahlung erfassen' })
  await choose(dialog, 'Kunde', customer.number, literal(customer.name))
  await field(dialog, 'Betrag').fill(paid)
  await field(dialog, 'Name des Zahlers').fill(payer)
  return dialog
}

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
