import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { useRunsModule } from '../lib/modules'
import type { OriginState } from '../lib/origin'
import { TICKET_MODULE, TICKET_PATH, TICKET_RIGHTS } from '../lib/ticket'
import { ticketText } from '../lib/timetracking'
import type { TimeEntry } from '../lib/types'

/**
 * The ticket an entry was recorded on, under its project: number and title, quiet.
 *
 * <p>Whoever sees the entry sees what it was for, the way they see the name of its project. The
 * link to the ticket itself needs `TICKET_READ` and the module; without them the same words stand
 * there and lead nowhere (backend ADR-0218).
 *
 * @param origin what the ticket returns to
 */
export function EntryTicket({
  entry,
  origin,
  className = '',
}: {
  entry: TimeEntry
  origin?: OriginState
  className?: string
}) {
  const { can } = useAuth()
  const runs = useRunsModule()
  if (entry.ticketId == null) return null
  const text = ticketText(entry)
  const look = `block min-w-0 text-small text-text-secondary ${className}`
  return runs(TICKET_MODULE) && can(TICKET_RIGHTS.read) && entry.ticketNumber ? (
    <span className={look}>
      <Link
        to={`${TICKET_PATH}/${entry.ticketId}`}
        state={origin}
        title={text}
        className="underline-offset-2 transition-colors hover:text-accent-text hover:underline"
      >
        {text}
      </Link>
    </span>
  ) : (
    <span className={look} title={text}>
      {text}
    </span>
  )
}
