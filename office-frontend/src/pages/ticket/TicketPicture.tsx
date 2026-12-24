import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ImageIcon } from 'lucide-react'
import { ErrorNotice, LoadingBlock } from '../../components/Notice'
import { formatByteCount } from '../../lib/format'
import { ticketFileQuery } from '../../lib/ticketAttachments'
import type { TicketAttachment } from '../../lib/types'

/**
 * A picture of a ticket as a small preview; a press enlarges it.
 *
 * @param loaded whether the mask loads it on its own; without, a sign stands for it
 * @param children what stands beside the name, such as the way to delete it
 */
export function TicketPicture({
  tenantId,
  ticketId,
  picture,
  loaded,
  onOpen,
  children,
}: {
  tenantId: number
  ticketId: number
  picture: TicketAttachment
  loaded: boolean
  onOpen: () => void
  children?: ReactNode
}) {
  // The address of a file on the server is never given to an <img>: it only ever answers with a
  // download, and an expired session would leave a broken picture.
  const bytes = useQuery({ ...ticketFileQuery(tenantId, ticketId, picture.id), enabled: loaded })
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`«${picture.fileName}» vergrössern`}
        className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-[var(--radius-md)] border border-line-subtle bg-sunken text-text-tertiary transition-colors hover:border-line"
      >
        {bytes.data === undefined ? (
          <ImageIcon size={22} aria-hidden />
        ) : (
          <BlobPicture
            blob={bytes.data}
            alt=""
            className="size-full object-cover"
            instead={<ImageIcon size={22} aria-hidden />}
          />
        )}
      </button>
      <div className="mt-1 flex items-start gap-1">
        <p className="min-w-0 flex-1 text-small">
          <span className="block truncate" title={picture.fileName}>
            {picture.fileName}
          </span>
          <span className="tabular-nums text-text-secondary">
            {formatByteCount(picture.sizeBytes)}
          </span>
        </p>
        {children}
      </div>
    </li>
  )
}

/** The picture as large as the dialog around it allows. */
export function LargeTicketPicture({
  tenantId,
  ticketId,
  picture,
}: {
  tenantId: number
  ticketId: number
  picture: TicketAttachment
}) {
  const bytes = useQuery(ticketFileQuery(tenantId, ticketId, picture.id))
  if (bytes.isPending) return <LoadingBlock label="Bild wird geladen" />
  if (bytes.data === undefined) return <ErrorNotice error={bytes.error} />
  return (
    <div className="grid place-items-center rounded-[var(--radius-md)] bg-sunken">
      <BlobPicture
        blob={bytes.data}
        alt={picture.fileName}
        className="max-h-[62vh] max-w-full object-contain"
        instead={
          <p className="px-6 py-16 text-body text-text-secondary">
            Dieses Bild lässt sich nicht anzeigen. Herunterladen geht trotzdem.
          </p>
        }
      />
    </div>
  )
}

/**
 * A picture out of bytes. Only ever an `<img>`, which runs no scripts whatever the bytes hold, and
 * its address is released with it.
 *
 * @param instead what stands there when the browser cannot read it
 */
function BlobPicture({
  blob,
  alt,
  className,
  instead,
}: {
  blob: Blob
  alt: string
  className: string
  instead: ReactNode
}) {
  const image = useRef<HTMLImageElement>(null)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    if (image.current === null) return
    const url = URL.createObjectURL(blob)
    image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  if (broken) return instead
  return (
    <img
      ref={image}
      alt={alt}
      // Dragged, it would count as a file and could be dropped on its own ticket.
      draggable={false}
      onError={() => setBroken(true)}
      className={className}
    />
  )
}
