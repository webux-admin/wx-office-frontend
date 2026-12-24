import { describe, expect, it } from 'vitest'
import {
  TICKET_ATTACHMENT_MAX_BYTES,
  isTicketPicture,
  namedPastedFiles,
  ticketAttachmentComplaint,
  ticketAttachmentCountText,
  ticketAttachmentsKey,
  ticketAttachmentsUrl,
  ticketFileQuery,
  ticketPreviews,
} from './ticketAttachments'
import { ticketsKey } from './ticket'
import type { TicketAttachment } from './types'

const MB = 1024 * 1024

const picture = (id: number, sizeBytes: number): TicketAttachment => ({
  id,
  fileName: 'bild.png',
  mediaType: 'image/png',
  sizeBytes,
  uploadedByUserId: 1,
  uploadedAt: '2026-12-24T09:00:00Z',
})

describe('addresses', () => {
  it('ticketAttachmentsUrlTest', () => {
    expect(ticketAttachmentsUrl(4, 7)).toBe('/api/tenants/4/tickets/7/attachments')
    expect(ticketAttachmentsUrl(4, 7, 9)).toBe('/api/tenants/4/tickets/7/attachments/9')
  })

  it('ticketAttachmentsKeyTest', () => {
    expect(ticketAttachmentsKey(4, 7).slice(0, 2)).toEqual(ticketsKey(4))
  })

  /** Every step on a ticket refreshes what is below `ticketsKey`; megabytes must not be. */
  it('ticketFileQueryTest', () => {
    const { queryKey, staleTime } = ticketFileQuery(4, 7, 9)
    expect(queryKey[0]).not.toBe(ticketsKey(4)[0])
    expect(staleTime).toBe(Infinity)
  })
})

describe('ticketAttachmentComplaint', () => {
  it('ticketAttachmentComplaintTest', () => {
    for (const name of ['bild.png', 'Foto.JPG', 'a.b.pdf', 'liste.xlsx', 'liste.csv']) {
      expect(ticketAttachmentComplaint({ name, size: 131_072 }, 3)).toBeNull()
    }
  })

  it('ticketAttachmentComplaintOfAnotherKindTest', () => {
    for (const name of ['seite.html', 'logo.svg', 'makro.docm', 'bild.png.exe', 'png', 'bild.']) {
      expect(ticketAttachmentComplaint({ name, size: 100 }, 0)).toContain('Erlaubt sind PNG')
    }
  })

  /** The same limit as the backend, to the byte. */
  it('ticketAttachmentComplaintOfTheSizeTest', () => {
    const of = (size: number) => ticketAttachmentComplaint({ name: 'bild.png', size }, 0)
    expect(TICKET_ATTACHMENT_MAX_BYTES).toBe(10_485_760)
    expect(of(0)).toBe('Die Datei ist leer.')
    expect(of(1)).toBeNull()
    expect(of(TICKET_ATTACHMENT_MAX_BYTES)).toBeNull()
    expect(of(TICKET_ATTACHMENT_MAX_BYTES + 1)).toBe('Die Datei ist grösser als 10 MB.')
  })

  it('ticketAttachmentComplaintOfAFullTicketTest', () => {
    const file = { name: 'bild.png', size: 100 }
    expect(ticketAttachmentComplaint(file, 19)).toBeNull()
    expect(ticketAttachmentComplaint(file, 20)).toContain('höchstens 20 Dateien')
  })
})

describe('pictures', () => {
  it('isTicketPictureTest', () => {
    expect(isTicketPicture({ mediaType: 'image/webp' })).toBe(true)
    expect(isTicketPicture({ mediaType: 'application/pdf' })).toBe(false)
  })

  it('ticketPreviewsTest', () => {
    expect([...ticketPreviews([picture(1, 200_000), picture(2, 3 * MB)])]).toEqual([1, 2])
    expect([...ticketPreviews([])]).toEqual([])
  })

  /** Twenty photos of 10 MB: the first is loaded, not all of them. */
  it('ticketPreviewsOfALotTest', () => {
    const photos = Array.from({ length: 20 }, (_, id) => picture(id, 10 * MB))
    expect([...ticketPreviews(photos)]).toEqual([0])
    // What does not fit does not keep out the small one behind it.
    expect([...ticketPreviews([picture(1, 6 * MB), picture(2, 5 * MB), picture(3, MB)])]).toEqual([1, 3])
  })
})

describe('ticketAttachmentCountText', () => {
  it('ticketAttachmentCountTextTest', () => {
    expect(ticketAttachmentCountText(1)).toBe('1 Anhang')
    expect(ticketAttachmentCountText(12)).toBe('12 Anhänge')
  })
})

describe('namedPastedFiles', () => {
  const NOW = new Date('2026-12-24T13:05:33Z')
  const names = (files: File[], taken: string[] = []) =>
    namedPastedFiles(files, NOW, taken).map(({ name }) => name)

  it('namedPastedFilesTest', async () => {
    const [named] = namedPastedFiles([new File(['x'], 'image.png', { type: 'image/png' })], NOW, [])
    expect(named.name).toBe('Screenshot 2026-12-24 14-05-33.png')
    expect(named.type).toBe('image/png')
    expect(await named.text()).toBe('x')
  })

  it('namedPastedFilesTwiceTest', () => {
    const shot = () => new File(['x'], 'image.png')
    expect(names([shot(), shot()], ['Screenshot 2026-12-24 14-05-33.png'])).toEqual([
      'Screenshot 2026-12-24 14-05-33 (2).png',
      'Screenshot 2026-12-24 14-05-33 (3).png',
    ])
  })

  /** A file copied in the file manager has a name, and it says something. */
  it('namedPastedFilesOfAFileTest', () => {
    expect(names([new File(['x'], 'Offerte.pdf'), new File(['x'], 'image-2.png')])).toEqual([
      'Offerte.pdf',
      'image-2.png',
    ])
  })
})
