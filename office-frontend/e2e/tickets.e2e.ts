import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { Api } from './support/api'
import { BACKEND_URL, FRONTEND_URL } from './support/environment.mjs'
import { choose, field, literal, panel, unique } from './support/ui'
import { sessionFile, world } from './support/world'

/**
 * I. Tickets — docs/e2e-testszenarien.md. Dragging needs what jsdom has not: columns that lie
 * somewhere, a pointer that is captured, and a click the browser sends after the release.
 */

test('I1 Ein Ticket entsteht auf dem Board und wandert durch die Spalten bis «Erledigt»', async ({
  page,
  browser,
}) => {
  const project = unique('Webauftritt')
  const title = unique('Kontaktformular prüfen')
  let board = ''

  await test.step('Projekte und Tickets einschalten, ein internes Projekt anlegen', async () => {
    await page.goto('/module')
    await field(page, 'Projekte verwenden').setChecked(true)
    await field(page, 'Tickets verwenden').setChecked(true)
    await page.getByRole('button', { name: 'Speichern' }).click()
    await expect(page.getByText('Keine Änderungen')).toBeVisible()

    await page.goto('/projekte/neu')
    await field(page, 'Name').fill(project)
    await page.getByText('Internes Projekt', { exact: true }).click()
    await page.getByRole('button', { name: 'Speichern' }).click()
    // Saving returns to the list, which links the project.
    const address = await page.getByRole('link', { name: project }).getAttribute('href')
    expect(address).toMatch(/^\/projekte\/\d+$/)
    board = `${address}?register=tickets&ansicht=board`
  })

  await test.step('Im Kopf von «Offen» genügen ein Titel und Enter', async () => {
    await page.goto(board)
    await expect(column(page, 'Offen')).toContainText('Keine Tickets')

    await column(page, 'Offen').getByRole('button', { name: 'Ticket direkt erfassen' }).click()
    await expect(field(page, 'Titel')).toBeFocused()
    await field(page, 'Titel').fill(title)
    await field(page, 'Titel').press('Enter')

    await expect(card(page, 'Offen', title)).toBeVisible()
    await expect(page.getByText(`«${title}» ist erfasst.`)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(field(page, 'Titel')).toHaveCount(0)
  })

  await test.step('Escape gibt das Ziehen auf', async () => {
    await hold(page, 'Offen', title, 'Zu prüfen')
    await expect(column(page, 'Offen')).toContainText('Keine Tickets')
    await page.keyboard.press('Escape')
    await page.mouse.up()

    await expect(card(page, 'Offen', title)).toBeVisible()
    // The click after the release opened nothing.
    await expect(page).toHaveURL(new RegExp('ansicht=board$'))
  })

  await test.step('Nach «In Arbeit» ziehen, und nach dem Neuladen liegt es dort', async () => {
    await drag(page, 'Offen', title, 'In Arbeit')
    await expect(card(page, 'In Arbeit', title)).toBeVisible()

    await page.reload()
    await expect(card(page, 'In Arbeit', title)).toBeVisible()
    await expect(column(page, 'Offen')).toContainText('Keine Tickets')
  })

  await test.step('Nach «Erledigt» ziehen, und nach dem Neuladen liegt es dort', async () => {
    await drag(page, 'In Arbeit', title, 'Erledigt')
    await expect(card(page, 'Erledigt', title)).toBeVisible()

    await page.reload()
    await expect(card(page, 'Erledigt', title)).toBeVisible()
  })

  await test.step('Nur mit der Tastatur zurück nach «Zu prüfen»', async () => {
    await card(page, 'Erledigt', title).getByRole('link').focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Offen' })).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('menuitem', { name: 'Zu prüfen' })).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(card(page, 'Zu prüfen', title).getByRole('link')).toBeFocused()
    await expect(page.getByRole('status').filter({ hasText: 'steht jetzt auf «Zu prüfen»' })).toHaveCount(1)
  })

  await test.step('Wer nur lesen darf, sieht es über alle Projekte und bewegt nichts', async () => {
    const context = await browser.newContext({
      baseURL: FRONTEND_URL,
      storageState: sessionFile('reader'),
      locale: 'de-CH',
      timezoneId: 'Europe/Zurich',
    })
    const colleague = await context.newPage()
    await colleague.goto('/tickets')

    const seen = card(colleague, 'Zu prüfen', title)
    await expect(seen).toContainText(project)
    await expect(seen.getByRole('button')).toHaveCount(0)
    await seen.getByRole('link').press('Enter')
    await expect(colleague.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await context.close()
  })
})

test('I2 Ein zugewiesenes Ticket ist für die Kollegin neu, bis sie es öffnet, und sonst merkt es niemand', async ({
  page,
  browser,
}) => {
  const { tenant, users } = world()
  const title = unique('Offerte nachrechnen')
  const api = await Api.signIn(BACKEND_URL, users.admin.username, users.admin.password)
  const ticket = await writeTicket(api, title)
  const colleague = await (
    await browser.newContext({
      baseURL: FRONTEND_URL,
      storageState: sessionFile('colleague'),
      locale: 'de-CH',
      timezoneId: 'Europe/Zurich',
    })
  ).newPage()
  const menu = colleague.getByRole('navigation')
  const widget = colleague.locator('[data-widget="myTickets"]')

  await test.step('Ohne Ticket steht nichts davon auf der Übersicht und keine Zahl im Menü', async () => {
    await colleague.goto('/')
    await expect(colleague.getByRole('heading', { level: 2, name: 'Kunden' })).toBeVisible()
    await expect(widget).toHaveCount(0)
    await expect(menu.getByRole('link', { name: 'Tickets' })).toHaveText('Tickets')
  })

  await test.step('Die Administratorin weist es ihr zu', async () => {
    await page.goto(`/tickets/${ticket}`)
    await choose(page, 'Zugewiesen', users.colleague.displayName)
    await page.getByRole('button', { name: 'Speichern' }).click()
    await expect(page).toHaveURL(/\/tickets$/)
  })

  await page.goto(`/tickets/${ticket}`)
  const history = page.getByText(/^Erfasst /)
  const before = {
    screen: await history.textContent(),
    answer: await api.get(`/api/tenants/${tenant.id}/tickets/${ticket}`),
  }

  await test.step('Sie sieht eine 1 im Menü und das Ticket als neu auf der Übersicht', async () => {
    await colleague.reload()
    await expect(menu.getByRole('link', { name: 'Tickets' })).toHaveText('Tickets1')
    await expect(widget.getByRole('listitem')).toHaveCount(1)
    await expect(widget.getByRole('link', { name: `Neu: ${title}` })).toBeVisible()
  })

  await test.step('Geöffnet ist die Zahl weg, ohne neu zu laden', async () => {
    await widget.getByRole('link', { name: title }).click()
    await expect(colleague.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Meine Tickets' })).toHaveText('Meine Tickets')

    await colleague.getByRole('link', { name: 'Übersicht' }).last().click()
    await expect(widget.getByRole('link', { name: title })).toBeVisible()
    await expect(widget).not.toContainText('Neu: ')
  })

  await test.step('Die Administratorin sieht keinen Unterschied', async () => {
    await page.reload()
    await expect(history).toHaveText(before.screen ?? '')
    expect(await api.get(`/api/tenants/${tenant.id}/tickets/${ticket}`)).toEqual(before.answer)
  })

  await test.step('In der Zeile erledigt, verlässt es «Meine Tickets»', async () => {
    await widget.getByRole('link', { name: 'Meine Tickets' }).click()
    await expect(colleague.getByRole('row', { name: title })).toContainText('Offen')
    await colleague.getByRole('button', { name: /^Status von T-\d+: Offen$/ }).click()
    await colleague.getByRole('menuitem', { name: 'Erledigt' }).click()

    await expect(colleague.getByRole('heading', { name: 'Nichts zu tun' })).toBeVisible()
    await expect(colleague.getByRole('status').filter({ hasText: 'steht jetzt auf «Erledigt»' })).toHaveCount(1)
    await expect(colleague.locator('section').getByRole('link', { name: 'Alle Tickets' })).toBeFocused()
  })
  await colleague.context().close()
  await api.dispose()
})

test('I3 Ein Kommentar, ein abgehakter Punkt und ein neuer Status stehen nach dem Neuladen im Ticket', async ({
  page,
}) => {
  const { users } = world()
  const title = unique('Schaufenster beschriften')
  const api = await Api.signIn(BACKEND_URL, users.admin.username, users.admin.password)
  const ticket = await writeTicket(api, title)
  await api.dispose()
  const name = users.admin.displayName
  const checklist = page.getByRole('list', { name: 'Checkliste' })
  const timeline = page.getByRole('list', { name: 'Kommentare und Verlauf' })
  const comment = page.getByRole('textbox', { name: 'Neuer Kommentar' })

  await test.step('Zwei Punkte mit Enter anfügen, den ersten abhaken', async () => {
    await page.goto(`/tickets/${ticket}`)
    await field(page, 'Neuer Punkt').fill('Folie bestellen')
    await field(page, 'Neuer Punkt').press('Enter')
    await expect(checklist.getByRole('listitem')).toHaveCount(1)
    await expect(field(page, 'Neuer Punkt')).toBeFocused()
    await expect(field(page, 'Neuer Punkt')).toHaveValue('')
    await field(page, 'Neuer Punkt').fill('Scheibe reinigen')
    await field(page, 'Neuer Punkt').press('Enter')
    await expect(checklist.getByRole('listitem')).toHaveCount(2)

    const ticked = page.waitForResponse((answer) => /\/checklist\/\d+\/done$/.test(answer.url()))
    await page.getByText('Folie bestellen', { exact: true }).click()
    expect((await ticked).status()).toBe(200)
    await expect(page.getByText('1 von 2')).toBeVisible()
  })

  await test.step('Einen Kommentar mit Strg+Enter senden', async () => {
    await comment.click()
    await page.keyboard.press('Control+B')
    await page.keyboard.type('Freitag')
    await page.keyboard.press('Control+B')
    await page.keyboard.type(' passt.')
    await page.keyboard.press('Control+Enter')

    await expect(timeline.getByRole('listitem').last()).toContainText('Freitag passt.')
    await expect(comment).toHaveText('')
    // The mask, which saves with the same keys, is still there.
    await expect(page).toHaveURL(new RegExp(`/tickets/${ticket}$`))
  })

  await test.step('«Speichern» hält die Maske offen, solange ein Kommentar angefangen ist', async () => {
    await comment.click()
    await page.keyboard.type('Und danach')
    await field(page, 'Status').selectOption({ label: 'In Arbeit' })
    await page.getByRole('button', { name: 'Speichern' }).click()

    await expect(page.getByText('Das Ticket ist gespeichert, dieser Text noch nicht.')).toBeVisible()
    await expect(comment).toBeFocused()
    await expect(comment).toHaveText('Und danach')
    await page.keyboard.type(' die Rechnung.')
    await page.getByRole('button', { name: 'Senden' }).click()
    await expect(timeline.getByRole('listitem').last()).toContainText('Und danach die Rechnung.')
  })

  await test.step('Nach dem Neuladen steht alles da, in seiner Reihenfolge', async () => {
    await page.reload()

    await expect(checklist.getByRole('checkbox', { name: 'Folie bestellen' })).toBeChecked()
    await expect(checklist.getByRole('checkbox', { name: 'Scheibe reinigen' })).not.toBeChecked()
    await expect(timeline.getByRole('listitem')).toHaveText([
      new RegExp(`^${name} hat das Ticket erfasst, `),
      /Freitag passt\.$/,
      new RegExp(`^${name} hat den Status auf «In Arbeit» gesetzt, `),
      /Und danach die Rechnung\.$/,
    ])
    await expect(timeline.locator('strong')).toHaveText('Freitag')
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0)
  })

  await test.step('Auf dem Board sagt die Karte, wie weit es ist', async () => {
    await page.goto('/tickets?ansicht=board')
    await expect(card(page, 'In Arbeit', title)).toContainText('Checkliste: 1 von 2 erledigt')
    await expect(card(page, 'In Arbeit', title)).toContainText('2 Kommentare')
  })
})

test('I4 Ein Projekt bekommt drei Phasen, ein Ticket kommt in eine, und nach «Konzept» steht «Umsetzung» in der Liste', async ({
  page,
}) => {
  const { tenant, users } = world()
  const api = await Api.signIn(BACKEND_URL, users.admin.username, users.admin.password)
  await writeTicket(api, unique('Vorher'))
  const name = unique('Relaunch')
  const project = await api.post<{ id: number }>(`/api/tenants/${tenant.id}/projects`, {
    name,
    partnerId: null,
  })
  await api.dispose()
  const title = unique('Startseite umsetzen')
  const phases = page.getByRole('list', { name: 'Phasen' })
  const step = (phase: string) => phases.getByRole('listitem').filter({ hasText: phase })

  await test.step('Ohne Phasen steht nur «Phasen einteilen» da', async () => {
    await page.goto(`/projekte/${project.id}`)
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(phases).toHaveCount(0)
    await page.getByRole('button', { name: 'Phasen einteilen' }).click()
    await expect(field(page, 'Neue Phase')).toBeFocused()
  })

  await test.step('Drei Phasen, jede mit Enter', async () => {
    for (const phase of ['Konzept', 'Umsetzung', 'Einführung']) {
      const added = page.waitForResponse((answer) => /\/phases$/.test(answer.url()))
      await field(page, 'Neue Phase').fill(phase)
      await field(page, 'Neue Phase').press('Enter')
      expect((await added).status()).toBe(201)
      await expect(field(page, 'Neue Phase')).toHaveValue('')
    }
    await page.getByRole('button', { name: 'Fertig' }).click()

    await expect(phases.getByRole('listitem')).toHaveText([/^Konzept/, /^Umsetzung/, /^Einführung/])
    await expect(step('Konzept')).toHaveAttribute('aria-current', 'step')
    await expect(page.getByText('Aktuell: Konzept · 0 von 3 abgeschlossen')).toBeVisible()
  })

  await test.step('«Neues Ticket» beginnt in der aktuellen Phase; es kommt in «Umsetzung»', async () => {
    await page.getByRole('tab', { name: 'Tickets' }).click()
    await page.getByRole('button', { name: 'Neues Ticket' }).click()
    const dialog = page.getByRole('dialog', { name: 'Neues Ticket' })
    await expect(field(dialog, 'Phase')).toHaveValue('Konzept (aktuell)')
    await field(dialog, 'Titel').fill(title)
    // The list of a choice floats over the page, outside of the dialog; the filter «Phase» of the
    // register behind it has the same label.
    await field(dialog, 'Phase').fill('Umsetzung')
    await page.getByRole('option', { name: 'Umsetzung', exact: true }).click()
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(dialog).toBeHidden()
  })

  await test.step('«Konzept» abschliessen: «Umsetzung» ist die aktuelle Phase', async () => {
    await page.getByRole('tab', { name: 'Stammdaten' }).click()
    await expect(step('Umsetzung')).toContainText('0 von 1 erledigt')
    await page.getByRole('button', { name: 'Bearbeiten' }).click()
    const completed = page.waitForResponse((answer) => /\/phases\/\d+\/complete$/.test(answer.url()))
    await page.getByRole('button', { name: '«Konzept» abschliessen' }).click()
    expect((await completed).status()).toBe(200)
    await page.getByRole('button', { name: 'Fertig' }).click()

    await expect(step('Konzept')).toContainText('Abgeschlossen')
    await expect(step('Umsetzung')).toHaveAttribute('aria-current', 'step')
  })

  await test.step('Die Projektliste nennt «Umsetzung»', async () => {
    await page.goto('/projekte')
    await field(page, 'Suchen').fill(name)
    const row = page.getByRole('row').filter({ hasText: name })
    await expect(row).toContainText('Umsetzung')
    await expect(row).toContainText('1/3')
  })

  await test.step('Die Phase führt zum Board, auf sie eingeschränkt', async () => {
    await page.goto(`/projekte/${project.id}`)
    await step('Umsetzung').getByRole('link', { name: 'Umsetzung' }).click()

    await expect(page).toHaveURL(new RegExp(`/tickets\\?projekt=${project.id}&phase=\\d+&ansicht=board$`))
    await expect(field(page, 'Phase')).toHaveValue('Umsetzung (aktuell)')
    await expect(card(page, 'Offen', title)).toBeVisible()
    await expect(column(page, 'Offen').getByRole('listitem')).toHaveCount(1)
  })
})

test('I5 Zeit auf ein Ticket: erfassen, Stoppuhr starten und anhalten, und alles steht auf seinem Projekt', async ({
  page,
}) => {
  const { tenant, users, customer } = world()
  const api = await Api.signIn(BACKEND_URL, users.admin.username, users.admin.password)
  const home = `/api/tenants/${tenant.id}`
  const title = unique('Startseite bauen')
  const service = unique('Konzeption')
  const project = await customerProject(api, unique('Website'), customer.id)
  await switchOn(api, ['TIMETRACKING'])
  await api.post(`${home}/products`, {
    productType: 'SERVICE',
    name: service,
    unit: 'HOUR',
    vatCategory: 'STANDARD',
  })
  const ticket = await api.post<{ id: number; ticketNumber: string }>(`${home}/tickets`, {
    projectId: project,
    title,
    type: 'TASK',
    priority: 'HIGH',
  })
  const time = panel(page, 'Zeit')
  const dialog = page.getByRole('dialog')
  const open = (suffix: string) =>
    page.waitForResponse((answer) => answer.url().endsWith(suffix) && answer.request().method() !== 'GET')

  await test.step('«Zeit erfassen» schlägt den Titel vor und lässt die Maske stehen', async () => {
    await page.goto(`/tickets/${ticket.id}`)
    await expect(time).toContainText('0:00 Std.')
    await expect(time).toContainText('Erfasst von allen')

    await time.getByRole('button', { name: 'Zeit erfassen' }).click()
    await expect(field(dialog, 'Dauer')).toBeFocused()
    await expect(field(dialog, 'Text')).toHaveText(title)
    await expect(dialog).toContainText('So steht er auf der Rechnung.')
    await field(dialog, 'Dauer').pressSequentially('1:30')
    // Its hits float over the dialog, in the page.
    await choose(page, 'Leistung', service, literal(service))
    await field(dialog, 'Text').fill('Kopfbereich und Menü')
    await expect(dialog).not.toContainText('So steht er auf der Rechnung.')

    const saved = open('/time-entries/mine')
    await dialog.getByRole('button', { name: 'Speichern' }).click()
    expect((await saved).status()).toBe(201)
    await expect(dialog).toHaveCount(0)
    await expect(time).toContainText('1:30 Std.')
    await expect(page).toHaveURL(new RegExp(`/tickets/${ticket.id}$`))
  })

  await test.step('«Zeit starten» mit einem Klick, und das Board zeigt, wo die eigene Uhr läuft', async () => {
    const started = open('/mine/timer')
    await time.getByRole('button', { name: 'Zeit starten' }).click()
    expect((await started).status()).toBe(201)
    await expect(time.getByRole('button', { name: 'Zeit anhalten' })).toBeVisible()
    await expect(page.getByTitle(`Stoppuhr läuft: 0:00 · ${ticket.ticketNumber} ${title}`, { exact: false })).toBeVisible()

    await page.goto(`/projekte/${project}?register=tickets&ansicht=board`)
    await expect(card(page, 'Offen', title)).toContainText('Ihre Stoppuhr läuft auf diesem Ticket')
  })

  await test.step('Vom Ticket aus anhalten: der Titel steht als Text da, bevor er gespeichert ist', async () => {
    await page.goto(`/tickets/${ticket.id}`)
    await time.getByRole('button', { name: 'Zeit anhalten' }).click()
    await expect(field(dialog, 'Text')).toHaveText(title)
    await expect(field(dialog, 'Leistung')).toHaveValue(service)

    const stopped = open('/timer/stop')
    await dialog.getByRole('button', { name: 'Stopp' }).click()
    expect((await stopped).status()).toBe(200)
    // At least one minute, however short it ran.
    await expect(time).toContainText('1:31 Std.')
    await expect(time.getByRole('button', { name: 'Zeit starten' })).toBeVisible()
  })

  await test.step('Ein geleerter Titel kommt nach dem Speichern und Neuladen nicht zurück', async () => {
    await time.getByRole('button', { name: 'Zeit starten' }).click()
    await time.getByRole('button', { name: 'Zeit anhalten' }).click()
    await expect(field(dialog, 'Text')).toHaveText(title)
    await field(dialog, 'Text').fill('')
    await dialog.getByRole('button', { name: 'Speichern' }).click()
    await expect(dialog).toHaveCount(0)

    await page.reload()
    await time.getByRole('button', { name: 'Zeit anhalten' }).click()
    await expect(field(dialog, 'Leistung')).toHaveValue(service)
    await expect(field(dialog, 'Text')).toHaveText('')
    await dialog.getByRole('button', { name: 'Verwerfen' }).click()
    await dialog.getByRole('button', { name: 'Verwerfen' }).last().click()
    await expect(time.getByRole('button', { name: 'Zeit starten' })).toBeVisible()
  })

  await test.step('Beide Zeiten stehen auf dem Projekt des Tickets und führen zum Ticket zurück', async () => {
    await page.goto(`/projekte/${project}`)
    await page.getByRole('tab', { name: 'Zeiten' }).click()
    const rows = page.getByRole('row').filter({ hasText: `${ticket.ticketNumber} ${title}` })
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: 'Kopfbereich und Menü' })).toContainText('1:30')
    await rows.first().getByRole('link', { name: `${ticket.ticketNumber} ${title}` }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  })

  await test.step('Mit Zeit wechselt das Ticket das Projekt nicht und wird nicht gelöscht', async () => {
    await page.getByRole('button', { name: 'Löschen' }).click()
    await dialog.getByRole('button', { name: 'Löschen' }).click()
    await expect(dialog).toContainText('nicht gelöscht, sondern verworfen')
  })
})

test('I6 Ein Screenshot kommt mit Strg+V aufs Ticket, die Kollegin sieht und lädt ihn', async ({
  page,
  context,
  browser,
}) => {
  const title = unique('Knopf verschoben')
  const { users } = world()
  const id = await writeTicket(
    await Api.signIn(BACKEND_URL, users.admin.username, users.admin.password),
    title,
  )
  const files = panel(page, 'Anhänge')
  const pictures = files.getByRole('list', { name: 'Bilder' })
  let size = 0
  let name = ''

  await test.step('Strg+V in der Beschreibung hängt das Bild an und lässt den Text stehen', async () => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: FRONTEND_URL })
    await page.goto(`/tickets/${id}`)
    await expect(files).toContainText('Rechnungen und Verträge gehören nicht hierher')
    await field(page, 'Beschreibung').click()
    await page.keyboard.type('Siehe Bild.')
    size = await copyPicture(page)
    await page.keyboard.press('ControlOrMeta+V')

    await expect(pictures.getByRole('listitem')).toHaveCount(1)
    await expect(field(page, 'Beschreibung')).toHaveText('Siehe Bild.')
    name = (await pictures.locator('span[title]').textContent()) ?? ''
    expect(name).toMatch(/^Screenshot \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.png$/)
    await expect.poll(() => drawnWidth(pictures)).toBe(320)
  })

  await test.step('Kopierter Text landet weiterhin im Feld', async () => {
    await page.evaluate(() => navigator.clipboard.writeText(' Und Text.'))
    await page.keyboard.press('ControlOrMeta+V')
    await expect(field(page, 'Beschreibung')).toHaveText('Siehe Bild. Und Text.')
    await expect(pictures.getByRole('listitem')).toHaveCount(1)
  })

  await test.step('Eine HTML-Datei namens bild.png wird abgewiesen, die Datei daneben nicht', async () => {
    await files.locator('input[type="file"]').setInputFiles([
      { name: 'bild.png', mimeType: 'image/png', buffer: Buffer.from('<html><script>1</script></html>') },
      { name: 'Notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('Grüsse') },
    ])
    await expect(files.getByRole('alert')).toContainText('«bild.png» ist kein PNG-Bild')
    await expect(files.getByRole('list', { name: 'Dateien' }).getByRole('listitem')).toHaveCount(1)
    await expect(pictures.getByRole('listitem')).toHaveCount(1)
  })

  await test.step('Speichern, und die Karte zählt zwei Anhänge', async () => {
    await files.getByRole('button', { name: 'Meldung zu «bild.png» schliessen' }).click()
    await page.getByRole('button', { name: 'Speichern' }).click()
    await page.goto(`/tickets?ansicht=board&suche=${encodeURIComponent(title)}`)
    await expect(card(page, 'Offen', title)).toContainText('2 Anhänge')
  })

  await test.step('Die Kollegin mit Leserecht sieht, vergrössert und lädt das Bild', async () => {
    const other = await browser.newContext({
      baseURL: FRONTEND_URL,
      storageState: sessionFile('reader'),
      locale: 'de-CH',
      timezoneId: 'Europe/Zurich',
    })
    const colleague = await other.newPage()
    await colleague.goto(`/tickets/${id}`)
    const seen = panel(colleague, 'Anhänge')
    await expect(seen.locator('input[type="file"]')).toHaveCount(0)
    await expect(panel(colleague, 'Kommentare und Verlauf')).toContainText(`hat «${name}» angehängt`)

    await seen.getByRole('button', { name: `«${name}» vergrössern` }).press('Enter')
    const dialog = colleague.getByRole('dialog', { name })
    await expect.poll(() => drawnWidth(dialog)).toBe(320)
    const download = colleague.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Herunterladen' }).click()
    const saved = await download
    expect(saved.suggestedFilename()).toBe(name)
    expect((await readFile(await saved.path())).length).toBe(size)
    await other.close()
  })
})

test('I7 Ein Ticket nur für einen Kunden, danach auf einem seiner Projekte', async ({ page }) => {
  const { users, customer } = world()
  const title = unique('Rückruf wegen Lieferung')
  const name = unique('Umbau')
  const api = await Api.signIn(BACKEND_URL, users.admin.username, users.admin.password)
  await customerProject(api, name, customer.id)
  await api.dispose()
  const dialog = page.getByRole('dialog', { name: 'Neues Ticket' })
  const row = page.getByRole('row').filter({ hasText: title })
  const ofCustomer = `/tickets?ansicht=liste&kunde=${customer.id}`

  await test.step('Ohne Kunde geht es nicht, das Projekt darf fehlen', async () => {
    await page.goto(ofCustomer)
    await page.getByRole('button', { name: 'Neues Ticket' }).first().click()
    await field(dialog, 'Titel').fill(title)
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(dialog).toContainText('Ein Ticket braucht einen Kunden oder ein internes Projekt.')

    // The hits float over the dialog, in the page; the filter behind it has the same label.
    await field(dialog, 'Kunde').fill(customer.name)
    await page.getByRole('option', { name: literal(customer.name) }).click()
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click()
    await expect(dialog).toBeHidden()
  })

  await test.step('Die Liste des Kunden zeigt es mit seinem Namen', async () => {
    await expect(field(page, 'Kunde')).toHaveValue(customer.name)
    await expect(row).toContainText(customer.name)
  })

  await test.step('In der Maske kommt es auf ein Projekt dieses Kunden', async () => {
    await row.getByRole('link', { name: /^T-\d+$/ }).click()
    // The filter of the list has the same two fields: wait for the mask.
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(field(page, 'Kunde')).toHaveValue(customer.name)
    await expect(field(page, 'Projekt')).toHaveValue('')
    await choose(page, 'Projekt', name, literal(name))
    await page.getByRole('button', { name: 'Speichern' }).click()

    await expect(row).toContainText(name)
    await expect(row).toContainText(customer.name)
  })
})

/**
 * Puts a picture on the clipboard, as a screenshot tool does.
 *
 * @returns its size in bytes, as the browser hands it out again
 */
async function copyPicture(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 200
    const pen = canvas.getContext('2d')
    if (pen === null) throw new Error('no canvas')
    pen.fillStyle = 'teal'
    pen.fillRect(40, 40, 240, 120)
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made as Blob)))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    const [item] = await navigator.clipboard.read()
    return (await item.getType('image/png')).size
  })
}

/** How wide the picture really is that the browser draws; 0 while it draws none. */
async function drawnWidth(within: Locator): Promise<number> {
  return within.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)
}

/** Switches projects, tickets and what else is named on, where they are not. */
async function switchOn(api: Api, more: string[] = []): Promise<void> {
  const home = `/api/tenants/${world().tenant.id}`
  const wanted = ['PROJECT', 'TICKET', ...more]
  const modules = await api.get<{ code: string; active: boolean }[]>(`${home}/modules`)
  await api.put(`${home}/modules`, {
    modules: modules.map(({ code, active }) => ({ code, active: active || wanted.includes(code) })),
  })
}

/**
 * An active project of a customer: only on one can time be billed.
 *
 * @returns its id
 */
async function customerProject(api: Api, name: string, partnerId: number): Promise<number> {
  await switchOn(api)
  const home = `/api/tenants/${world().tenant.id}`
  const project = await api.post<{ id: number }>(`${home}/projects`, { name, partnerId })
  await api.post(`${home}/projects/${project.id}/start`)
  return project.id
}

/**
 * Switches projects and tickets on, where they are not, and writes a ticket nobody has.
 *
 * @returns its id
 */
async function writeTicket(api: Api, title: string): Promise<number> {
  const home = `/api/tenants/${world().tenant.id}`
  await switchOn(api)
  const project = await api.post<{ id: number }>(`${home}/projects`, { name: unique('Büro'), partnerId: null })
  const ticket = await api.post<{ id: number }>(`${home}/tickets`, {
    projectId: project.id,
    title,
    type: 'TASK',
    priority: 'HIGH',
  })
  return ticket.id
}

/** A column of the board by its name. */
function column(page: Page, name: string): Locator {
  return page.getByRole('region', { name, exact: true })
}

/** The card of a ticket in a column. */
function card(page: Page, name: string, title: string): Locator {
  return column(page, name).getByRole('listitem').filter({ hasText: title })
}

/** Takes a card and pulls it over another column, without letting go. */
async function hold(page: Page, from: string, title: string, to: string): Promise<void> {
  await card(page, from, title).hover()
  await page.mouse.down()
  const target = await column(page, to).boundingBox()
  if (target === null) throw new Error(`The column «${to}» is not on screen`)
  await page.mouse.move(target.x + target.width / 2, target.y + 100, { steps: 10 })
}

/** Drags a card to another column and waits until the backend has it there. */
async function drag(page: Page, from: string, title: string, to: string): Promise<void> {
  await hold(page, from, title, to)
  const moved = page.waitForResponse((answer) => /\/tickets\/\d+\/status$/.test(answer.url()))
  await page.mouse.up()
  expect((await moved).status()).toBe(200)
}
