import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Link } from 'react-router'
import type { OriginState } from '../../lib/origin'
import { TICKET_PATH, ticketName } from '../../lib/ticket'
import type { Ticket } from '../../lib/types'
import { NewTicketDialog } from './NewTicketDialog'
import type { NamedProject } from './TicketProjectField'

/**
 * «Neues Ticket» for a screen that shows tickets: the dialog, the way to open it and the line that
 * says what was written down.
 *
 * <p>The dialog belongs to the screen and not to the button. An empty list offers the button as
 * well, and it is gone as soon as the first ticket stands there — while the dialog is still open
 * for the next one.
 *
 * @param tenantId the tenant
 * @param origin what a ticket opened from the line returns to
 * @param project the project of the screen, for one that shows a single project
 * @returns `open` for the buttons, `note` and `dialog` to render, and `noteCreated` for a ticket the
 *   screen wrote down without the dialog
 */
export function useNewTicket(
  tenantId: number,
  origin: OriginState,
  project?: NamedProject,
): {
  open: () => void
  note: ReactNode
  dialog: ReactNode
  noteCreated: (ticket: Ticket) => void
} {
  const [opened, setOpened] = useState(false)
  // Counts the openings, so each one starts with an empty form; closing keeps the dialog mounted
  // for its fade.
  const [openings, setOpenings] = useState(0)
  const [created, setCreated] = useState<Ticket | null>(null)

  return {
    open: () => {
      setCreated(null)
      setOpenings((count) => count + 1)
      setOpened(true)
    },
    noteCreated: setCreated,
    // The new ticket may stand on another page or outside of the filter, so it is said and linked.
    note: (
      // Out of the row while it has nothing to say, or its gap would push the buttons aside.
      <p
        role="status"
        aria-live="polite"
        className="text-small text-text-secondary empty:absolute"
      >
        {created !== null && (
          <span className="inline-flex items-center gap-1.5">
            <Check size={13} className="shrink-0 text-accent-text" aria-hidden />
            <span>
              <Link
                to={`${TICKET_PATH}/${created.id}`}
                state={origin}
                className="text-accent-text underline-offset-2 hover:underline"
              >
                {ticketName(created)}
              </Link>{' '}
              ist erfasst.
            </span>
          </span>
        )}
      </p>
    ),
    dialog: (
      <NewTicketDialog
        key={openings}
        tenantId={tenantId}
        project={project}
        open={opened}
        onClose={() => setOpened(false)}
        onCreated={(ticket, finished) => {
          setCreated(ticket)
          if (finished) setOpened(false)
        }}
      />
    ),
  }
}
