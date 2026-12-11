import { expect, test } from '@playwright/test'
import { field, literal } from './support/ui'
import { sessionFile, world } from './support/world'

/**
 * E. Rechte — docs/e2e-testszenarien.md.
 *
 * <p>Signed in as the user with the role «Nur lesen». The screens hide what would fail anyway;
 * the protection is the backend, and E3 checks it past the screens.
 */
test.use({ storageState: sessionFile('reader') })

test('E1 «Nur lesen» sieht die Kunden, aber nichts zum Erfassen', async ({ page }) => {
  const { customer } = world()

  await page.goto('/kunden')

  await expect(page.getByRole('row', { name: literal(customer.name) })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Kunde erfassen' })).toHaveCount(0)
})

test('E2 «Nur lesen» öffnet einen Kunden nur zum Lesen', async ({ page }) => {
  const { customer } = world()

  await page.goto(`/kunden/${customer.id}`)

  await expect(page.getByRole('heading', { level: 1, name: customer.name })).toBeVisible()
  await expect(field(page, 'Firmenname')).toBeDisabled()
  await expect(field(page, 'Firmenname')).toHaveValue(customer.name)
  await expect(page.getByRole('button', { name: 'Speichern' })).toHaveCount(0)
})

test('E3 Das Backend weist das Schreiben ohne Recht ab, auch an der Maske vorbei', async ({ page }) => {
  const { tenant } = world()
  // Load a screen first: its requests hand out the CSRF cookie. With the token in place a 403
  // can only come from the missing right, not from a missing token.
  await page.goto('/kunden')
  await expect(page.getByRole('heading', { level: 1, name: 'Kunden' })).toBeVisible()
  const cookies = await page.context().cookies()
  const token = cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')?.value
  expect(token, 'CSRF cookie of the session').toBeDefined()

  const response = await page.request.post(`/api/tenants/${tenant.id}/partners`, {
    headers: { 'X-XSRF-TOKEN': decodeURIComponent(token ?? '') },
    data: {
      partnerType: 'ORGANISATION',
      isCustomer: true,
      isSupplier: false,
      name: 'Am Recht vorbei AG',
      legalForm: 'AG',
      language: 'de',
    },
  })

  expect(response.status()).toBe(403)
  await field(page, 'Suchen').fill('Am Recht vorbei AG')
  await expect(page.getByRole('heading', { name: 'Nichts gefunden' })).toBeVisible()
})
