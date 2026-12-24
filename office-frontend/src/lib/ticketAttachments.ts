import { api } from './api'
import { formatCount } from './format'
import { ticketKey, ticketUrl } from './ticket'
import type { TicketAttachment } from './types'

/**
 * The files on a ticket: their addresses and what can be said about a file before it is sent
 * (#195, backend ADR-0219, frontend ADR-0131).
 *
 * <p>The backend looks into the file and decides. What is refused here would be refused there as
 * well, in the same words, only after it has travelled.
 */

/** Biggest file the backend takes: 10 MB of 1024 × 1024 bytes each. */
export const TICKET_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024

/** How many files a ticket holds. */
export const TICKET_ATTACHMENT_MAX_COUNT = 20

/** The extensions of the kinds the backend takes. SVG and HTML are none, they can carry scripts. */
const EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'txt', 'csv', 'docx', 'xlsx']

/** What the file picker offers. */
export const TICKET_ATTACHMENT_ACCEPT = EXTENSIONS.map((extension) => `.${extension}`).join(',')

/** The kinds in words, as every sentence about them names them. */
export const TICKET_ATTACHMENT_KINDS = 'PNG, JPEG, GIF, WebP, PDF, TXT, CSV, DOCX und XLSX'

/** How many bytes of pictures the mask loads on its own, one ordinary photo or many screenshots. */
export const TICKET_PREVIEW_MAX_BYTES = TICKET_ATTACHMENT_MAX_BYTES

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @param attachmentId a file, nothing for the list and for adding one
 * @returns address of the files of the ticket, or of that one
 */
export function ticketAttachmentsUrl(
  tenantId: number,
  ticketId: number,
  attachmentId?: number,
): string {
  const attachments = `${ticketUrl(tenantId, ticketId)}/attachments`
  return attachmentId === undefined ? attachments : `${attachments}/${attachmentId}`
}

/**
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @returns cache key of the list of its files
 */
export function ticketAttachmentsKey(tenantId: number, ticketId: number): readonly unknown[] {
  return [...ticketKey(tenantId, ticketId), 'attachments']
}

/**
 * How the bytes of a file are read, for a preview, the enlarged picture and the download: once, and
 * then from memory while the mask is open.
 *
 * <p>Its key is deliberately not below `ticketsKey`: a file never changes, and every step on a
 * ticket would load all its pictures again.
 *
 * @param tenantId the tenant
 * @param ticketId the ticket
 * @param attachmentId the file
 * @returns the query of its bytes
 */
export function ticketFileQuery(tenantId: number, ticketId: number, attachmentId: number) {
  return {
    queryKey: ['ticket-files', tenantId, attachmentId],
    queryFn: async () =>
      (await api.file(ticketAttachmentsUrl(tenantId, ticketId, attachmentId))).blob,
    staleTime: Infinity,
  }
}

/**
 * What is wrong with a file, as far as it shows without looking into it.
 *
 * @param file the file
 * @param taken how many files the ticket has or is about to get
 * @returns the sentence for the user, or `null` when it can be sent
 */
export function ticketAttachmentComplaint(
  file: Pick<File, 'name' | 'size'>,
  taken: number,
): string | null {
  const extension = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase()
  if (!file.name.includes('.') || !EXTENSIONS.includes(extension)) {
    return `Diese Art lässt sich nicht anhängen. Erlaubt sind ${TICKET_ATTACHMENT_KINDS}.`
  }
  if (file.size === 0) return 'Die Datei ist leer.'
  if (file.size > TICKET_ATTACHMENT_MAX_BYTES) return 'Die Datei ist grösser als 10 MB.'
  if (taken >= TICKET_ATTACHMENT_MAX_COUNT) {
    return `Kein Platz mehr: Ein Ticket nimmt höchstens ${TICKET_ATTACHMENT_MAX_COUNT} Dateien.`
  }
  return null
}

/**
 * @param attachment a file
 * @returns whether it is a picture and can be shown on the mask
 */
export function isTicketPicture(attachment: Pick<TicketAttachment, 'mediaType'>): boolean {
  return attachment.mediaType.startsWith('image/')
}

/**
 * The pictures the mask loads on its own, in their order and as long as they fit into
 * {@link TICKET_PREVIEW_MAX_BYTES} together. The others show a sign until somebody opens them, so
 * twenty photos of 10 MB are not 200 MB with every look at the ticket.
 *
 * @param pictures the pictures of the ticket
 * @returns the ids of those to load
 */
export function ticketPreviews(pictures: readonly TicketAttachment[]): ReadonlySet<number> {
  let left = TICKET_PREVIEW_MAX_BYTES
  const loaded = new Set<number>()
  for (const { id, sizeBytes } of pictures) {
    if (sizeBytes > left) continue
    left -= sizeBytes
    loaded.add(id)
  }
  return loaded
}

/**
 * @param count how many files
 * @returns «1 Anhang» or «12 Anhänge»
 */
export function ticketAttachmentCountText(count: number): string {
  return count === 1 ? '1 Anhang' : `${formatCount(count)} Anhänge`
}

// --- the clipboard ------------------------------------------------------------------------

/** What every browser calls a picture that has no name of its own. */
const NAMELESS = /^image\.(png|jpe?g|gif|webp)$/i

/** Day and time in Zurich, sortable: «2026-12-24 14:05:33». */
const MOMENT = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Europe/Zurich',
})

/**
 * The files of a paste, a screenshot with a name of its own: every browser calls each of them
 * `image.png`, and nobody finds the right one among five of those.
 *
 * @param files what lies on the clipboard
 * @param now the moment of the paste
 * @param taken names that are in use on the ticket
 * @returns the files to attach
 */
export function namedPastedFiles(
  files: readonly File[],
  now: Date,
  taken: readonly string[],
): File[] {
  const used = new Set(taken)
  return files.map((file) => {
    const extension = NAMELESS.exec(file.name)?.[1]
    if (extension === undefined) return file
    const base = `Screenshot ${MOMENT.format(now).replaceAll(':', '-')}`
    let name = `${base}.${extension}`
    for (let copy = 2; used.has(name); copy += 1) name = `${base} (${copy}).${extension}`
    used.add(name)
    return new File([file], name, { type: file.type })
  })
}
