import { RotateCw, X } from 'lucide-react'
import { IconButton } from '../../components/IconButton'
import { formatByteCount } from '../../lib/format'
import type { TicketUpload } from './useTicketUploads'

/**
 * A file that is not on the ticket yet: how far it is, or why it did not get there. Its own reason
 * stands at its own name, whatever becomes of the others.
 */
export function TicketUploadRow({
  upload,
  onRetry,
  onRemove,
}: {
  upload: TicketUpload
  onRetry: () => void
  onRemove: () => void
}) {
  const { file, state, share, reason, again } = upload
  const percent = Math.round(share * 100)
  const lost = state === 'FAILED' || state === 'REFUSED'
  return (
    <li className="flex items-start gap-2 py-2">
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="flex items-baseline gap-2 text-body">
          <span className="min-w-0 truncate" title={file.name}>
            {file.name}
          </span>
          <span className="shrink-0 text-small tabular-nums text-text-secondary">
            {formatByteCount(file.size)}
          </span>
        </p>
        {lost ? (
          <p role="alert" className="text-small text-danger">
            {/* The backend names the file in its sentence. */}
            {!reason?.includes(file.name) && <span className="sr-only">{file.name}: </span>}
            {reason}
          </p>
        ) : (
          <div className="flex items-center gap-2 text-small text-text-secondary">
            <div
              role="progressbar"
              aria-label={`${file.name} hochladen`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-1.5 flex-1 overflow-hidden rounded-[var(--radius-full)] bg-sunken"
            >
              <div
                className="h-full rounded-[var(--radius-full)] bg-accent transition-[width] duration-150"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span className="w-20 shrink-0 text-right tabular-nums">
              {state === 'WAITING' && 'wartet'}
              {state === 'SENDING' && percent < 100 && `${percent} %`}
              {state === 'SENDING' && percent === 100 && 'wird geprüft'}
            </span>
          </div>
        )}
      </div>
      {again && (
        <IconButton label={`«${file.name}» noch einmal senden`} onClick={onRetry}>
          <RotateCw size={14} aria-hidden />
        </IconButton>
      )}
      <IconButton
        label={lost ? `Meldung zu «${file.name}» schliessen` : `«${file.name}» nicht hochladen`}
        onClick={onRemove}
      >
        <X size={15} aria-hidden />
      </IconButton>
    </li>
  )
}
