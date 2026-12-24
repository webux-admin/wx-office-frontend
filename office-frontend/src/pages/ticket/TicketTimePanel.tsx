import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Play, Square } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/Button'
import { ErrorNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { api } from '../../lib/api'
import { formatDurationShort } from '../../lib/duration'
import { useRunsModule } from '../../lib/modules'
import {
  TIMETRACKING_MODULE,
  TIMETRACKING_RIGHTS,
  hoursText,
  ticketTimeKey,
  ticketTimeOwnerText,
  ticketTimeUrl,
} from '../../lib/timetracking'
import type { Ticket, TicketTimeSum } from '../../lib/types'
import { useMinutesRunning } from '../../timetracking/useRunningTimer'
import { TicketTimeDialog } from './TicketTimeDialog'
import { useTicketClock } from './useTicketClock'
import type { MoveNotice } from './useTicketMoves'

/**
 * «Zeit» on the mask of a ticket: how much was recorded on it, and the two ways to add more (#194,
 * backend ADR-0218, frontend ADR-0130).
 *
 * <p>The sum is everybody's with `TIME_READ` and otherwise one's own, and the words beside it say
 * which. Who worked on the ticket is told to nobody here, and neither is that somebody's stopwatch
 * runs — only one's own.
 *
 * <p>Both ways leave the mask where it is, with everything typed on it: the stopwatch starts beside
 * it, and «Zeit erfassen» is a dialog. Where the project takes no time, the buttons stand still and
 * the sentence of the backend says why.
 *
 * <p>Nothing at all without the time tracking or without a right to it.
 */
export function TicketTimePanel({ tenantId, ticket }: { tenantId: number; ticket: Ticket }) {
  const { can } = useAuth()
  const runs = useRunsModule()
  const mayTrack = can(TIMETRACKING_RIGHTS.track)
  if (!runs(TIMETRACKING_MODULE) || (!mayTrack && !can(TIMETRACKING_RIGHTS.read))) return null
  return <TimeOnTicket tenantId={tenantId} ticket={ticket} />
}

function TimeOnTicket({ tenantId, ticket }: { tenantId: number; ticket: Ticket }) {
  const [last, setTold] = useState<MoveNotice | null>(null)
  const clock = useTicketClock(tenantId, (text, refused = false, timerId) =>
    setTold({ text, refused, timerId }),
  )
  const told = clock.stillTrue(last)
  // Each opening is a new form; closing keeps it for the fade.
  const [recording, setRecording] = useState({ open: false, session: 0 })
  const reason = useId()

  const time = useQuery({
    queryKey: ticketTimeKey(tenantId, ticket.id, ticket.projectId),
    queryFn: () => api.get<TicketTimeSum>(ticketTimeUrl(tenantId, ticket.id)),
  })
  const runsHere = clock.runsOn(ticket)
  const refusal = time.data?.takesTime === false ? (time.data.refusal ?? null) : null
  // The title as the ticket has it now; the time was perhaps read before it was renamed.
  const target =
    time.data?.target == null ? null : { ...time.data.target, ticketTitle: ticket.title }
  const blocked = time.data === undefined || !time.data.takesTime

  return (
    <Panel title="Zeit">
      <div className="grid gap-4">
        {time.isError && time.data === undefined ? (
          <ErrorNotice error={time.error} />
        ) : (
          <p className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="font-mono text-title font-semibold tabular-nums">
              {time.data === undefined ? '–' : hoursText(time.data.minutes)}
            </span>
            {time.data !== undefined && (
              <span className="text-small text-text-secondary">
                {ticketTimeOwnerText(time.data.everybody)}
              </span>
            )}
          </p>
        )}

        {clock.mayTrack && (
          <div className="flex flex-wrap gap-2">
            {runsHere ? (
              <Button onClick={clock.openField} busy={clock.opening}>
                <Square size={12} fill="currentColor" aria-hidden />
                <RunningLabel startedAt={clock.timer?.startedAt ?? null} />
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => {
                  setTold(null)
                  clock.start(ticket)
                }}
                busy={clock.starting}
                disabled={blocked}
                title={refusal ?? undefined}
                aria-describedby={refusal === null ? undefined : reason}
              >
                <Play size={14} aria-hidden />
                Zeit starten
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => setRecording(({ session }) => ({ open: true, session: session + 1 }))}
              disabled={blocked || target === null}
              title={refusal ?? undefined}
              aria-describedby={refusal === null ? undefined : reason}
            >
              Zeit erfassen
            </Button>
          </div>
        )}
        {clock.mayTrack && refusal !== null && (
          <p id={reason} className="text-small text-text-secondary">
            {refusal}
          </p>
        )}
        {told?.refused === true && <ErrorNotice error={new Error(told.text)} />}
        <p
          role="status"
          aria-live="polite"
          className="text-small text-text-secondary empty:hidden"
        >
          {told?.refused === false ? told.text : ''}
        </p>
      </div>

      {clock.dialog}
      {target !== null && (
        <TicketTimeDialog
          key={recording.session}
          tenantId={tenantId}
          target={target}
          open={recording.open}
          onClose={() => setRecording(({ session }) => ({ open: false, session }))}
          onRecorded={(text) => setTold({ text, refused: false })}
        />
      )}
    </Panel>
  )
}

/** «Zeit anhalten · 0:42», counting on by itself so nothing around it is drawn anew. */
function RunningLabel({ startedAt }: { startedAt: string | null }) {
  const minutes = useMinutesRunning(startedAt)
  return (
    <>
      Zeit anhalten
      <span className="font-mono tabular-nums">{formatDurationShort(minutes ?? 0)}</span>
    </>
  )
}
