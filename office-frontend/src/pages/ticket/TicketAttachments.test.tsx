// @vitest-environment jsdom
import { act } from 'react'
import { Link, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TICKET_ATTACHMENT_MAX_BYTES } from '../../lib/ticketAttachments'
import { TicketPage } from '../TicketPage'
import { ANNA, LOGO, ME, OLD, READ, WRITE, attachmentOf, ticketOf, ticketStage } from './ticketTesting'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = ticketStage()

const PICTURE = attachmentOf(1, ANNA, 'bild.png')
const OFFER = attachmentOf(2, ANNA, 'Offerte.pdf', { sizeBytes: 1_572_864 })

let made: string[] = []
let released: string[] = []

beforeEach(() => {
  made = []
  released = []
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: () => {
      made.push(`blob:${made.length + 1}`)
      return made[made.length - 1]
    },
    revokeObjectURL: (url: string) => released.push(url),
  }))
  stage.holds([LOGO])
})

afterEach(() => void vi.restoreAllMocks())

const render = (permissions = WRITE, path = '/tickets/7') =>
  stage.render(
    <>
      <Link to="/tickets">Alle</Link>
      <Routes>
        <Route path="/tickets" element={<p>Liste</p>} />
        <Route path="/tickets/:id" element={<TicketPage />} />
      </Routes>
    </>,
    path,
    permissions,
  )

/** The panel, or undefined where there is none. */
const panel = () =>
  [...document.querySelectorAll('section')].find(
    (section) => section.querySelector('h2')?.textContent === 'Anhänge',
  )

const names = (label: string) =>
  [...(panel()?.querySelectorAll(`[aria-label="${label}"] li p > span:first-child, [aria-label="${label}"] li p.truncate`) ?? [])].map(
    (name) => name.textContent,
  )

const alerts = () =>
  [...(panel()?.querySelectorAll('[role="alert"]') ?? [])].map((alert) => alert.textContent)

const file = (name: string, content = 'x', type = '') => new File([content], name, { type })

/** A drag event; jsdom knows neither it nor what it carries. */
async function drag(kind: string, target: Element, files: File[], types = ['Files']) {
  const event = new Event(kind, { bubbles: true, cancelable: true })
  const dataTransfer = { files, types, dropEffect: 'copy' }
  Object.assign(event, { dataTransfer })
  await act(async () => void target.dispatchEvent(event))
  await stage.settle()
  return { prevented: event.defaultPrevented, dropEffect: dataTransfer.dropEffect }
}

const dropped = (...files: File[]) => drag('drop', panel() as Element, files)

async function pasted(files: File[], text = '', target: Element = document.body) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.assign(event, {
    clipboardData: { files, getData: (kind: string) => (kind === 'text/plain' ? text : '') },
  })
  await act(async () => void target.dispatchEvent(event))
  await stage.settle()
  return event.defaultPrevented
}

const screenshot = () => file('image.png', 'x', 'image/png')

describe('what hangs on a ticket', () => {
  /** A picture from its bytes, everything else with its name, size and who added it. */
  it('ticketAttachmentsTest', async () => {
    stage.holdsAttachments([PICTURE, OFFER])
    await render()

    expect(names('Bilder')).toEqual(['bild.png'])
    expect(names('Dateien')).toEqual(['Offerte.pdf'])
    expect(panel()?.textContent).toContain('1.5 MB · Anna Meier · 21.11.2026, 10:00')
    expect(panel()?.querySelector('img')?.src).toBe('blob:1')
    // Only the picture was loaded on its own.
    const loaded = stage.requests().filter(({ url }) => /attachments\/\d+$/.test(url))
    expect(loaded.map(({ url }) => url)).toEqual(['/api/tenants/1/tickets/7/attachments/1'])
  })

  it('ticketAttachmentsReleaseTheirPicturesTest', async () => {
    stage.holdsAttachments([PICTURE])
    await render()
    await act(async () => [...document.querySelectorAll('a')].find((a) => a.textContent === 'Alle')?.click())
    await stage.settle()

    expect(stage.text()).toContain('Liste')
    expect(released).toEqual(made)
  })

  /** Another step on the ticket does not load the pictures again. */
  it('ticketAttachmentsLoadAPictureOnceTest', async () => {
    stage.holdsAttachments([PICTURE])
    await render()
    await stage.press('Mir zuweisen')

    const loaded = stage.requests().filter(({ url }) => url.endsWith('/attachments/1'))
    expect(loaded).toHaveLength(1)
  })

  it('ticketAttachmentsOfBigPicturesTest', async () => {
    const big = { sizeBytes: TICKET_ATTACHMENT_MAX_BYTES }
    stage.holdsAttachments([attachmentOf(1, ANNA, 'a.png', big), attachmentOf(2, ANNA, 'b.png', big)])
    await render()

    expect(panel()?.querySelectorAll('img')).toHaveLength(1)
    // Whoever opens the other one gets it.
    await stage.pressSign('«b.png» vergrössern')
    expect(stage.dialog()?.querySelector('img')?.alt).toBe('b.png')
  })

  it('ticketAttachmentsEnlargeTest', async () => {
    stage.holdsAttachments([PICTURE])
    await render()
    await stage.pressSign('«bild.png» vergrössern')

    expect(stage.dialog()?.querySelector('h2')?.textContent).toBe('bild.png')
    expect(stage.dialog()?.querySelector('img')?.alt).toBe('bild.png')
    await stage.key('Escape')
    await stage.settle(300)
    expect(stage.dialog()).toBeUndefined()
    expect(stage.text()).not.toContain('Liste')
  })

  /** Bytes the browser cannot draw leave a sign, not a torn picture. */
  it('ticketAttachmentsWithABrokenPictureTest', async () => {
    stage.holdsAttachments([PICTURE])
    await render()
    await act(async () => void panel()?.querySelector('img')?.dispatchEvent(new Event('error')))

    expect(panel()?.querySelector('img')).toBeNull()
    expect(names('Bilder')).toEqual(['bild.png'])
  })

  it('ticketAttachmentsDownloadTest', async () => {
    const clicked: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download)
    })
    stage.holdsAttachments([OFFER])
    await render(READ)
    await stage.pressSign('«Offerte.pdf» herunterladen')

    expect(clicked).toEqual(['Offerte.pdf'])
  })
})

describe('adding files', () => {
  it('ticketAttachmentsDropTest', async () => {
    await render()
    await drag('dragover', panel() as Element, [])
    await dropped(file('Offerte.pdf'), file('bild.png'))

    // One after the other, in the order they were given.
    expect(stage.uploads().map((upload) => upload.file.name)).toEqual(['Offerte.pdf'])
    expect(stage.uploads()[0].url).toBe('/api/tenants/1/tickets/7/attachments')
    await stage.uploads()[0].progress(0.42)
    expect(panel()?.textContent).toContain('42 %')
    expect(panel()?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('42')
    expect(panel()?.textContent).toContain('wartet')

    await stage.uploads()[0].answer()
    await stage.uploads()[1].answer()
    expect(names('Dateien')).toEqual(['Offerte.pdf'])
    expect(names('Bilder')).toEqual(['bild.png'])
    expect(panel()?.querySelector('[role="status"]')?.textContent).toBe('«bild.png» ist angehängt.')
    expect(panel()?.querySelector('[aria-label="Unterwegs"]')).toBeNull()
  })

  it('ticketAttachmentsChooseTest', async () => {
    await render()
    const picker = panel()?.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement
    expect(picker.accept).toContain('.png')
    expect(picker.multiple).toBe(true)
    Object.defineProperty(picker, 'files', { value: [file('bild.png')] })
    await act(async () => void picker.dispatchEvent(new Event('change', { bubbles: true })))
    await stage.settle()

    expect(stage.uploads().map((upload) => upload.file.name)).toEqual(['bild.png'])
  })

  /** Said before anything is sent, at each file, and the good one goes its way. */
  it('ticketAttachmentsRefuseBeforeSendingTest', async () => {
    const big = file('gross.png')
    Object.defineProperty(big, 'size', { value: TICKET_ATTACHMENT_MAX_BYTES + 1 })
    await render()
    await dropped(file('seite.html'), big, file('leer.txt', ''), file('bild.png'))

    expect(stage.uploads().map((upload) => upload.file.name)).toEqual(['bild.png'])
    expect(alerts()).toEqual([
      'seite.html: Diese Art lässt sich nicht anhängen. Erlaubt sind PNG, JPEG, GIF, WebP, PDF, TXT, CSV, DOCX und XLSX.',
      'gross.png: Die Datei ist grösser als 10 MB.',
      'leer.txt: Die Datei ist leer.',
    ])
    await stage.pressSign('Meldung zu «leer.txt» schliessen')
    expect(alerts()).toHaveLength(2)
  })

  it('ticketAttachmentsOnAFullTicketTest', async () => {
    stage.holdsAttachments(Array.from({ length: 19 }, (_, id) => attachmentOf(id + 1, ME, `${id}.pdf`)))
    await render()
    await dropped(file('a.png'), file('b.png'))

    expect(stage.uploads()).toHaveLength(1)
    expect(alerts()).toEqual(['b.png: Kein Platz mehr: Ein Ticket nimmt höchstens 20 Dateien.'])
    await stage.uploads()[0].answer()
    expect(panel()?.textContent).toContain('Mehr als 20 Dateien nimmt ein Ticket nicht.')
  })

  /** The sentence of the backend stands at its file, and the next one is not held up. */
  it('ticketAttachmentsRefusedByTheBackendTest', async () => {
    await render()
    await dropped(file('bild.png'), file('Offerte.pdf'))
    const detail = '«bild.png» ist kein PNG-Bild, auch wenn die Endung das sagt.'
    await stage.uploads()[0].answer(400, { detail })
    await stage.uploads()[1].answer()

    expect(alerts()).toEqual([detail])
    // The same file would be refused again.
    expect(document.querySelector('[aria-label="«bild.png» noch einmal senden"]')).toBeNull()
    expect(names('Dateien')).toEqual(['Offerte.pdf'])
  })

  it('ticketAttachmentsAgainAfterACutConnectionTest', async () => {
    await render()
    await dropped(file('bild.png'))
    await stage.uploads()[0].cut()
    expect(alerts()[0]).toContain('Die Verbindung ist abgebrochen')

    await stage.pressSign('«bild.png» noch einmal senden')
    await stage.uploads()[1].answer()
    expect(names('Bilder')).toEqual(['bild.png'])
    expect(alerts()).toEqual([])
  })

  it('ticketAttachmentsStopTest', async () => {
    await render()
    await dropped(file('a.png'), file('b.png'))
    await stage.pressSign('«b.png» nicht hochladen')
    await stage.pressSign('«a.png» nicht hochladen')

    expect(stage.uploads()).toHaveLength(1)
    expect(stage.uploads()[0].aborted).toBe(true)
    expect(alerts()).toEqual([])
  })

  /** A browser would open the file and throw away everything typed. */
  it('ticketAttachmentsDropBesideTest', async () => {
    await render()
    const beside = document.querySelector('h1') as Element
    expect(await drag('dragover', beside, [])).toEqual({ prevented: true, dropEffect: 'none' })
    expect((await drag('drop', beside, [file('bild.png')])).prevented).toBe(true)
    expect(stage.uploads()).toHaveLength(0)

    // Dragged text belongs to the fields.
    expect((await drag('drop', beside, [], ['text/plain'])).prevented).toBe(false)
  })
})

describe('pasting', () => {
  it('useFilePasteTest', async () => {
    await render()
    expect(await pasted([screenshot()])).toBe(true)

    expect(stage.uploads()[0].file.name).toMatch(/^Screenshot \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.png$/)
  })

  /** Two in one second are two files with two names. */
  it('useFilePasteTwiceTest', async () => {
    await render()
    await pasted([screenshot()])
    await pasted([screenshot()])
    await stage.uploads()[0].answer()

    expect(new Set(stage.uploads().map((upload) => upload.file.name)).size).toBe(2)
  })

  it('useFilePasteOfTextTest', async () => {
    await render()
    const title = stage.field('Titel')
    const description = stage.field('Beschreibung')

    expect(await pasted([], 'Text', title)).toBe(false)
    // Excel and Word put a picture of the text beside it.
    expect(await pasted([screenshot()], 'A1\tB1', title)).toBe(false)
    await pasted([screenshot()], 'Aus Word', description)
    expect(stage.uploads()).toHaveLength(0)
    expect(description.textContent).toContain('Aus Word')

    // A screenshot alone is nothing a field could take.
    expect(await pasted([screenshot()], '', description)).toBe(true)
    expect(stage.uploads()).toHaveLength(1)
  })

  it('useFilePasteBehindADialogTest', async () => {
    await render()
    await stage.press('Löschen')
    expect(await pasted([screenshot()])).toBe(false)
    expect(stage.uploads()).toHaveLength(0)
  })
})

describe('leaving while a file is on its way', () => {
  const closesTab = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('ticketPageAsksWhileAFileIsOnItsWayTest', async () => {
    await render()
    await dropped(file('a.png'), file('b.png'))
    expect(closesTab()).toBe(true)
    await stage.key('Escape')
    expect(stage.text()).toContain('Änderungen verwerfen?')

    await stage.press('Verwerfen')
    expect(stage.text()).toContain('Liste')
    expect(stage.uploads()).toHaveLength(1)
    expect(stage.uploads()[0].aborted).toBe(true)
    expect(closesTab()).toBe(false)
  })

  /** The menu does not ask. What was given to the ticket still gets there. */
  it('ticketPageLeftByTheMenuTest', async () => {
    await render()
    await dropped(file('a.png'), file('b.png'))
    await act(async () => [...document.querySelectorAll('a')].find((a) => a.textContent === 'Alle')?.click())
    await stage.settle()
    expect(stage.text()).toContain('Liste')

    await stage.uploads()[0].answer()
    expect(stage.uploads()[0].aborted).toBe(false)
    expect(stage.uploads()).toHaveLength(2)
  })

  it('ticketPageSavedWhileAFileIsOnItsWayTest', async () => {
    await render()
    await dropped(file('a.png'))
    await stage.type('Titel', 'Neuer Titel')
    await stage.press('Speichern')

    expect(stage.tickets()[0].title).toBe('Neuer Titel')
    expect(stage.text()).not.toContain('Liste')
    expect(alerts()).toEqual(['Das Ticket ist gespeichert, diese Datei noch nicht.'])

    await stage.uploads()[0].answer()
    await stage.press('Speichern')
    expect(stage.text()).toContain('Liste')
  })

  /** What was refused was read about; what failed is still missing on the ticket. */
  it('ticketPageLeftWithARefusedFileTest', async () => {
    await render()
    await dropped(file('seite.html'))
    await stage.key('Escape')
    expect(stage.text()).toContain('Liste')
  })

  it('ticketPageLeftWithAFileThatFailedTest', async () => {
    await render()
    await dropped(file('bild.png'))
    await stage.uploads()[0].cut()
    await stage.key('Escape')
    expect(stage.text()).toContain('Änderungen verwerfen?')
  })
})

describe('deleting', () => {
  it('ticketAttachmentsDeleteTest', async () => {
    stage.holdsAttachments([PICTURE, OFFER])
    await render()
    await stage.pressSign('«Offerte.pdf» löschen')
    expect(stage.dialog()?.textContent).toContain('«Offerte.pdf» von Anna Meier verschwindet ganz')
    expect(stage.written()).toEqual([])

    await stage.press('Löschen')
    expect(stage.written().map(({ method, url }) => `${method} ${url}`)).toEqual([
      'DELETE /api/tenants/1/tickets/7/attachments/2',
    ])
    expect(names('Dateien')).toEqual([])
    expect(document.activeElement?.textContent).toBe('Dateien wählen')
  })

  /** A file of somebody else keeps the ticket, and the button would only be refused. */
  it('ticketPageWithFilesOfOnesOwnTest', async () => {
    stage.holdsAttachments([attachmentOf(1, ME, 'a.pdf')])
    await render()
    expect(stage.buttons()).toContain('Löschen')
  })

  it('ticketPageWithFilesOfOthersAsWellTest', async () => {
    stage.holdsAttachments([attachmentOf(1, ME, 'a.pdf'), OFFER])
    await render()
    expect(stage.buttons()).not.toContain('Löschen')
  })
})

describe('only reading', () => {
  it('ticketAttachmentsOfAReaderTest', async () => {
    stage.holdsAttachments([PICTURE, OFFER])
    await render(READ)
    await pasted([screenshot()])
    await dropped(file('bild.png'))

    expect(stage.uploads()).toHaveLength(0)
    expect(panel()?.querySelector('input')).toBeNull()
    expect([...(panel()?.querySelectorAll('button') ?? [])].map((b) => b.getAttribute('aria-label'))).toEqual([
      '«bild.png» vergrössern',
      '«Offerte.pdf» herunterladen',
    ])
  })

  it('ticketAttachmentsOfNoneTest', async () => {
    await render(READ)
    expect(panel()).toBeUndefined()
  })

  it('ticketAttachmentsOfNoneYetTest', async () => {
    await render(WRITE)
    expect(panel()?.textContent).toContain('Rechnungen und Verträge gehören nicht hierher')
  })

  it('ticketAttachmentsOnAnArchivedProjectTest', async () => {
    stage.holds([ticketOf(OLD, { readOnlyReason: 'Das Projekt P-00003 ist archiviert.' })])
    stage.holdsAttachments([PICTURE])
    await render(WRITE, '/tickets/9')

    expect(names('Bilder')).toEqual(['bild.png'])
    expect(panel()?.querySelector('input')).toBeNull()
  })
})
