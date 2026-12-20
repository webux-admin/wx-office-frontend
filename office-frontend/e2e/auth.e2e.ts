import { expect, test, type Page } from '@playwright/test'
import { field } from './support/ui'
import { world, type SeededUser } from './support/world'

/**
 * A. Anmeldung und Sitzung — docs/e2e-testszenarien.md.
 *
 * <p>Without a stored session: each scenario starts signed out. They sign in as a user of
 * their own, because a wrong password counts towards the lock after five attempts.
 */
test.use({ storageState: { cookies: [], origins: [] } })

async function signIn(page: Page, user: SeededUser, password = user.password): Promise<void> {
  await page.goto('/anmelden')
  await field(page, 'Benutzername').fill(user.username)
  await field(page, 'Passwort').fill(password)
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
}

test('A1 Anmelden führt auf die Übersicht des eigenen Mandanten', async ({ page }) => {
  const { users, tenant } = world()

  await signIn(page, users.signIn)

  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()
  await expect(page.getByRole('complementary')).toContainText(`Mandant · ${tenant.name}`)
  await expect(page.getByRole('link', { name: users.signIn.username })).toBeVisible()
})

test('A2 Ein falsches Passwort wird abgewiesen, ohne zu verraten, was falsch war', async ({ page }) => {
  const { users } = world()

  await signIn(page, users.signIn, 'falsches-passwort-2026')

  await expect(page.getByRole('alert')).toContainText('Benutzername oder Passwort stimmt nicht.')
  await expect(page).toHaveURL('/anmelden')
  await expect(field(page, 'Passwort')).toHaveValue('')
  await expect(field(page, 'Benutzername')).toHaveValue(users.signIn.username)
})

test('A3 Ohne Sitzung führt eine geschützte Adresse auf die Anmeldung', async ({ page }) => {
  await page.goto('/kunden')

  await expect(page).toHaveURL('/anmelden')
  await expect(page.getByRole('button', { name: 'Anmelden', exact: true })).toBeVisible()
})

test('A4 Abmelden beendet die Sitzung auch auf dem Server', async ({ page }) => {
  const { users } = world()
  await signIn(page, users.signIn)
  await expect(page.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeVisible()

  await page.getByRole('button', { name: 'Abmelden' }).click()

  await expect(page).toHaveURL('/anmelden')
  // The cookie alone proves nothing: the server must have dropped the session.
  const me = await page.request.get('/api/auth/me')
  expect(me.status()).toBe(401)
  await page.goto('/kunden')
  await expect(page).toHaveURL('/anmelden')
})

test('A5 Der hinterlegte Standardmandant bestimmt, wo die nächste Anmeldung startet', async ({ page }) => {
  const { users, tenant, untaxed } = world()
  const sidebar = page.getByRole('complementary')
  const star = page.getByRole('button', { name: `${untaxed.tenant.name} als Standardmandant`, exact: true })
  await signIn(page, users.twoTenants)
  await expect(sidebar).toContainText(`Mandant · ${tenant.name}`)

  await page.getByRole('button', { name: `Mandant · ${tenant.name}` }).click()
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await star.click()

  await expect(star).toHaveAttribute('aria-pressed', 'true')
  // Storing the default is not a switch: the running session stays where it is.
  await expect(sidebar).toContainText(`Mandant · ${tenant.name}`)

  await page.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page).toHaveURL('/anmelden')
  await signIn(page, users.twoTenants)

  await expect(page).toHaveURL('/')
  await expect(sidebar).toContainText(`Mandant · ${untaxed.tenant.name}`)
})
