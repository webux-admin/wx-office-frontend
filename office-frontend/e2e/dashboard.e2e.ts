import { expect, test, type Locator, type Page } from '@playwright/test'
import { field } from './support/ui'
import { sessionFile } from './support/world'

/**
 * G. Übersicht — docs/e2e-testszenarien.md. Signed in as the administrator of the second tenant,
 * whose modules no other scenario needs.
 */
test.use({ storageState: sessionFile('untaxed') })

test('G1 Ein Modul liegt als Kachel auf der Übersicht und verschwindet mit seinem Schalter', async ({
  page,
}) => {
  const tile = tileOf(page, 'Projekte')
  const customers = tileOf(page, 'Kunden')
  const dialog = page.getByRole('dialog', { name: 'Widget hinzufügen' })

  await test.step('Ein abgeschaltetes Modul wird nicht angeboten', async () => {
    await searchWidget(page, 'Projekte')
    await expect(dialog).toContainText('Nichts gefunden zu «Projekte».')
    await dialog.getByRole('button', { name: 'Schliessen' }).last().click()
    await page.getByRole('button', { name: 'Abbrechen' }).click()
  })

  await test.step('Eingeschaltet lässt es sich auf die Übersicht legen', async () => {
    await switchProjects(page, true)
    await searchWidget(page, 'Projekte')
    const sale = dialog.getByRole('region', { name: 'Verkauf' })
    await sale.getByRole('button', { name: 'Projekte' }).click()
    await expect(dialog).toBeHidden()
    await page.getByRole('button', { name: 'Fertig' }).click()
    await expect(page.getByRole('button', { name: 'Anpassen' })).toBeVisible()
    await tile.click()
    await expect(page).toHaveURL(/\/projekte$/)
  })

  await page.goto('/')
  await expect(tile).toBeVisible()
  const places = { tile: await placeOf(tile), customers: await placeOf(customers) }

  await test.step('Abgeschaltet ist die Kachel weg, und der Rest steht, wo er stand', async () => {

    await switchProjects(page, false)
    await page.goto('/')
    await expect(customers).toBeVisible()
    await expect(tile).toHaveCount(0)
    expect(await placeOf(customers)).toEqual(places.customers)
  })

  await test.step('Wieder eingeschaltet liegt sie da wie vorher', async () => {
    await switchProjects(page, true)
    await page.goto('/')
    await expect(tile).toBeVisible()
    expect(await placeOf(tile)).toEqual(places.tile)
  })
})

/** A tile of the overview. Its name is a heading, unlike that of the menu entry beside it. */
function tileOf(page: Page, name: string): Locator {
  const heading = page.getByRole('heading', { level: 2, name, exact: true })
  return page.getByRole('link').filter({ has: heading })
}

/** Where a tile lies, without the movement the tiles come in with. */
function placeOf(tile: Locator): Promise<{ left: number; top: number }> {
  return tile.evaluate((link) => {
    const frame = link.closest<HTMLElement>('[data-widget]')
    if (frame === null) throw new Error('The tile lies on no widget')
    return { left: frame.offsetLeft, top: frame.offsetTop }
  })
}

/** Opens the dialog that adds a widget and searches in it. */
async function searchWidget(page: Page, term: string): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Anpassen' }).click()
  await page.getByRole('button', { name: 'Widget hinzufügen' }).click()
  await field(page.getByRole('dialog', { name: 'Widget hinzufügen' }), 'Suchen').fill(term)
}

/** Switches the project module of the tenant on or off, on its screen. */
async function switchProjects(page: Page, on: boolean): Promise<void> {
  await page.goto('/module')
  await field(page, 'Projekte verwenden').setChecked(on)
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Keine Änderungen')).toBeVisible()
}
