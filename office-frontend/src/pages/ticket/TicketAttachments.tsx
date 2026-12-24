import { useRef, useState, type DragEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet, FileText, Trash2 } from 'lucide-react'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { IconButton } from '../../components/IconButton'
import { ErrorNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { api } from '../../lib/api'
import { downloadFile } from '../../lib/files'
import { formatByteCount, formatZurichDateTime } from '../../lib/format'
import { onMac } from '../../lib/shortcuts'
import { ticketPersonName, ticketsKey } from '../../lib/ticket'
import {
  TICKET_ATTACHMENT_ACCEPT,
  TICKET_ATTACHMENT_KINDS,
  TICKET_ATTACHMENT_MAX_COUNT,
  isTicketPicture,
  namedPastedFiles,
  ticketAttachmentsKey,
  ticketAttachmentsUrl,
  ticketFileQuery,
  ticketPreviews,
} from '../../lib/ticketAttachments'
import type { TicketAttachment } from '../../lib/types'
import { LargeTicketPicture, TicketPicture } from './TicketPicture'
import { TicketUploadRow } from './TicketUploadRow'
import { useDropGuard, useFilePaste } from './useFilePaste'
import type { TicketUploads } from './useTicketUploads'

/**
 * The files of a ticket: pictures as small previews, everything else with its sign, name and size
 * (#195, backend ADR-0219, frontend ADR-0131).
 *
 * <p>Files are dropped here, chosen, or pasted anywhere on the mask, and are saved at once. Nothing
 * is ever opened in a page of this application: a picture is drawn from its bytes, and every other
 * file is only downloaded.
 *
 * <p>Whoever may only read sees and downloads, and without files sees no panel at all.
 *
 * @param attachments the files, `undefined` while they are not there
 * @param failure why they could not be read
 * @param reminder said while a file is still on its way after the ticket was saved
 */
export function TicketAttachments({
  tenantId,
  ticketId,
  attachments,
  failure,
  uploads,
  editable,
  reminder,
  className,
}: {
  tenantId: number
  ticketId: number
  attachments: readonly TicketAttachment[] | undefined
  failure: Error | null
  uploads: TicketUploads
  editable: boolean
  reminder?: string
  className?: string
}) {
  const queryClient = useQueryClient()
  const picker = useRef<HTMLInputElement>(null)
  const choose = useRef<HTMLButtonElement>(null)
  const [over, setOver] = useState(false)
  // Kept while a dialog fades out, so it does not lose its words on the way.
  const [enlarged, setEnlarged] = useState<{ picture: TicketAttachment; open: boolean }>()
  const [deleting, setDeleting] = useState<{ file: TicketAttachment; open: boolean }>()

  const present = attachments ?? []
  const full = present.length >= TICKET_ATTACHMENT_MAX_COUNT
  useDropGuard()
  useFilePaste(
    editable
      ? (files) =>
          uploads.add(
            namedPastedFiles(files, new Date(), [
              ...present.map(({ fileName }) => fileName),
              ...uploads.names,
            ]),
          )
      : null,
  )

  const download = useMutation({
    mutationFn: async (file: TicketAttachment) => ({
      blob: await queryClient.fetchQuery(ticketFileQuery(tenantId, ticketId, file.id)),
      fileName: file.fileName,
    }),
    onSuccess: downloadFile,
  })
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
  const remove = useMutation({
    mutationFn: ({ id }: TicketAttachment) =>
      api.delete<void>(ticketAttachmentsUrl(tenantId, ticketId, id)),
    onSuccess: (_, { id }) => {
      setDeleting((current) => current && { ...current, open: false })
      queryClient.setQueryData<TicketAttachment[]>(
        ticketAttachmentsKey(tenantId, ticketId),
        (list) => list?.filter((file) => file.id !== id),
      )
      refresh()
      // The button that opened the question is gone with its file.
      setTimeout(() => choose.current?.focus())
    },
    // Perhaps a colleague deleted it a moment ago.
    onError: refresh,
  })

  if (!editable && present.length === 0 && failure === null) return null

  const pictures = present.filter(isTicketPicture)
  const others = present.filter((file) => !isTicketPicture(file))
  const previews = ticketPreviews(pictures)
  const dropping = {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setOver(true)
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
    },
    onDrop: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      setOver(false)
      uploads.add([...event.dataTransfer.files])
    },
  }
  const deleteButton = (file: TicketAttachment) =>
    editable && (
      <IconButton
        label={`«${file.fileName}» löschen`}
        tone="danger"
        onClick={() => {
          remove.reset()
          setDeleting({ file, open: true })
        }}
      >
        <Trash2 size={14} aria-hidden />
      </IconButton>
    )

  return (
    <div className={className} {...(editable ? dropping : undefined)}>
      <Panel title="Anhänge">
        <div className="grid gap-4">
          {failure !== null && attachments === undefined && <ErrorNotice error={failure} />}
          {download.error !== null && <ErrorNotice error={download.error} />}

          {pictures.length > 0 && (
            <ul
              aria-label="Bilder"
              className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-4"
            >
              {pictures.map((picture) => (
                <TicketPicture
                  key={picture.id}
                  tenantId={tenantId}
                  ticketId={ticketId}
                  picture={picture}
                  loaded={previews.has(picture.id)}
                  onOpen={() => setEnlarged({ picture, open: true })}
                >
                  {deleteButton(picture)}
                </TicketPicture>
              ))}
            </ul>
          )}

          {others.length > 0 && (
            <ul aria-label="Dateien" className="divide-y divide-line-subtle">
              {others.map((file) => (
                <li key={file.id} className="flex items-center gap-3 py-2">
                  <FileSign mediaType={file.mediaType} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body" title={file.fileName}>
                      {file.fileName}
                    </p>
                    <p className="text-small tabular-nums text-text-secondary">{originOf(file)}</p>
                  </div>
                  <IconButton
                    label={`«${file.fileName}» herunterladen`}
                    onClick={() => download.mutate(file)}
                    disabled={download.isPending}
                  >
                    <Download size={15} aria-hidden />
                  </IconButton>
                  {deleteButton(file)}
                </li>
              ))}
            </ul>
          )}

          {uploads.uploads.length > 0 && (
            <div data-uploads tabIndex={-1} className="outline-none">
              {reminder !== undefined && uploads.open && (
                <p role="alert" className="text-small text-warning">
                  {reminder}
                </p>
              )}
              <ul aria-label="Unterwegs" className="divide-y divide-line-subtle">
                {uploads.uploads.map((upload) => (
                  <TicketUploadRow
                    key={upload.key}
                    upload={upload}
                    onRetry={() => uploads.retry(upload)}
                    onRemove={() => uploads.remove(upload)}
                  />
                ))}
              </ul>
            </div>
          )}
          <p role="status" aria-live="polite" className="sr-only">
            {uploads.done}
          </p>

          {editable && (
            <div className="grid gap-2">
              <div
                className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-md)] border border-dashed px-4 py-3 transition-colors ${
                  over ? 'border-accent bg-accent/8' : 'border-line'
                }`}
              >
                <Button
                  ref={choose}
                  variant="secondary"
                  onClick={() => picker.current?.click()}
                  disabled={full}
                >
                  Dateien wählen
                </Button>
                {full ? (
                  <span className="text-small text-text-secondary">
                    Mehr als {TICKET_ATTACHMENT_MAX_COUNT} Dateien nimmt ein Ticket nicht.
                  </span>
                ) : (
                  <span className="text-small text-text-secondary pointer-coarse:hidden">
                    oder hierher ziehen. Einen Screenshot irgendwo auf dieser Seite mit{' '}
                    {onMac() ? '⌘V' : 'Strg+V'} einfügen.
                  </span>
                )}
                <input
                  ref={picker}
                  type="file"
                  multiple
                  hidden
                  accept={TICKET_ATTACHMENT_ACCEPT}
                  onChange={(event) => {
                    uploads.add([...(event.target.files ?? [])])
                    // Or the same file, chosen again, would be no change.
                    event.target.value = ''
                  }}
                />
              </div>
              <p className="text-small text-text-secondary">
                {TICKET_ATTACHMENT_KINDS}, je höchstens 10 MB. Rechnungen und Verträge gehören nicht
                hierher: Ein Ticket bewahrt nichts zehn Jahre auf.
              </p>
            </div>
          )}
        </div>
      </Panel>

      {enlarged !== undefined && (
        <Dialog
          open={enlarged.open}
          onClose={() => setEnlarged({ ...enlarged, open: false })}
          title={enlarged.picture.fileName}
          description={originOf(enlarged.picture)}
          large
          dirty={false}
          footer={
            <>
              <DialogCancelButton label="Schliessen" />
              <Button
                variant="secondary"
                onClick={() => download.mutate(enlarged.picture)}
                busy={download.isPending}
              >
                Herunterladen
              </Button>
            </>
          }
        >
          <LargeTicketPicture tenantId={tenantId} ticketId={ticketId} picture={enlarged.picture} />
        </Dialog>
      )}
      {deleting !== undefined && (
        <ConfirmDialog
          open={deleting.open}
          title="Anhang löschen?"
          confirmLabel="Löschen"
          tone="danger"
          onConfirm={() => remove.mutate(deleting.file)}
          onCancel={() => setDeleting({ ...deleting, open: false })}
          busy={remove.isPending}
          error={remove.error}
        >
          «{deleting.file.fileName}» von {uploaderOf(deleting.file)} verschwindet ganz und lässt sich
          nicht zurückholen. Im Verlauf steht, wer die Datei gelöscht hat.
        </ConfirmDialog>
      )}
    </div>
  )
}

function uploaderOf({ uploadedByUserId: userId, uploadedByName: name }: TicketAttachment): string {
  return ticketPersonName({ userId, name, active: true })
}

/** «1.2 MB · Anna Meier · 24.12.2026, 14:05». */
function originOf(file: TicketAttachment): string {
  return [
    formatByteCount(file.sizeBytes),
    uploaderOf(file),
    formatZurichDateTime(file.uploadedAt),
  ].join(' · ')
}

/** A table for what Excel opens, a sheet of text for the rest. */
function FileSign({ mediaType }: { mediaType: string }) {
  const Sign = mediaType === 'text/csv' || mediaType.endsWith('.sheet') ? FileSpreadsheet : FileText
  return <Sign size={18} aria-hidden className="shrink-0 text-text-tertiary" />
}
