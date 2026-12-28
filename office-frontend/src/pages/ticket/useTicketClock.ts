import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/useAuth'
import { api } from '../../lib/api'
import { useRunsModule } from '../../lib/modules'
import { PROJECT_MODULE } from '../../lib/project'
import {
  TIMETRACKING_MODULE,
  TIMETRACKING_RIGHTS,
  fetchSuggestedService,
  rememberUntitledStart,
  startedText,
  targetOfTicket,
  timeEntriesKey,
  timerKey,
  timerUrl,
  toTicketTimerRequest,
} from '../../lib/timetracking'
import type { TicketRow, TimerStart } from '../../lib/types'
import { useRunningTimer } from '../../timetracking/useRunningTimer'
import { useTimerField } from '../../timetracking/useTimerField'
import type { MoveNotice } from './useTicketMoves'

/** What the hook needs to know of a ticket. */
type ClockedTicket = Pick<TicketRow, 'id' | 'projectId' | 'partnerId'>

/**
 * The stopwatch of the signed-in user where tickets are: on which one it runs, and the ways to
 * start it on another and to stop it (#194, frontend ADR-0130).
 *
 * <p>One request for the whole screen, the one the button in the sidebar makes anyway; no ticket is
 * asked about on its own. Without the time tracking or without `TIME_TRACK` nothing is asked and
 * nothing is offered.
 *
 * <p>A start is one press: the server settles project, customer and «verrechenbar», and the service
 * is the one it suggests on that project or for that customer. A stopwatch that runs elsewhere is stopped by it and
 * becomes an entry, as everywhere. Stopping opens the field, where the text can be read first.
 *
 * @param tenantId the tenant
 * @param say receives what a step came to, whether it was refused, and after a start the stopwatch
 *   it tells of, for `stillTrue`
 */
export function useTicketClock(
  tenantId: number,
  say: (text: string, refused?: boolean, timerId?: number) => void,
) {
  const { can } = useAuth()
  const runs = useRunsModule()
  const queryClient = useQueryClient()
  const mayTrack = runs(TIMETRACKING_MODULE) && can(TIMETRACKING_RIGHTS.track)
  // With the projects off the backend takes no time on a project, and so none on a ticket of one.
  const takesTime = (ticket: ClockedTicket) => ticket.projectId == null || runs(PROJECT_MODULE)
  const timer = useRunningTimer(tenantId, mayTrack)
  const field = useTimerField(tenantId, timer, say)

  const starting = useMutation({
    mutationFn: async (ticket: ClockedTicket) => {
      // Without a suggestion the stopwatch runs all the same, and the stop asks for the service.
      const service = await fetchSuggestedService(tenantId, targetOfTicket(ticket)).catch(
        () => null,
      )
      return api.post<TimerStart>(timerUrl(tenantId), toTicketTimerRequest(ticket, service))
    },
    onSuccess: (answer) => {
      if (answer.started) rememberUntitledStart(tenantId, answer.timer)
      queryClient.setQueryData(timerKey(tenantId), answer.timer)
      void queryClient.invalidateQueries({ queryKey: timeEntriesKey(tenantId) })
      say(startedText(answer), false, answer.timer.id)
    },
    onError: (error) => {
      // Refused perhaps because the one that runs could not be stopped: read it anew.
      void queryClient.invalidateQueries({ queryKey: timerKey(tenantId) })
      say(error.message, true)
    },
  })

  const runsOn = (ticket: Pick<ClockedTicket, 'id'>) => timer.data?.ticketId === ticket.id
  const start = (ticket: ClockedTicket) => {
    if (!starting.isPending) starting.mutate(ticket)
  }
  return {
    mayTrack,
    /** The running stopwatch, null while none runs, undefined while not known. */
    timer: timer.data,
    /** Whether the stopwatch of the signed-in user runs on a ticket. */
    runsOn,
    start,
    starting: starting.isPending,
    /** Opens the field of the running stopwatch, to stop it there. */
    openField: field.open,
    opening: field.opening,
    /** The entry for the menu of a ticket: start on it, or open the field to stop. None without the
     * right, and none on a ticket that can only be read, because its project takes no time. Without
     * the projects there is nothing to start on a ticket of one, but what runs can still be stopped. */
    menuItems: (ticket: ClockedTicket & Pick<TicketRow, 'editable'>) =>
      !mayTrack || !ticket.editable
        ? []
        : runsOn(ticket)
          ? [{ label: 'Zeit anhalten …', onSelect: field.open }]
          : takesTime(ticket)
            ? [{ label: 'Zeit starten', onSelect: () => start(ticket) }]
            : [],
    /** A notice, or `null` once the stopwatch it says is running was stopped, here or elsewhere. */
    stillTrue: (notice: MoveNotice | null) =>
      notice?.timerId !== undefined && notice.timerId !== timer.data?.id ? null : notice,
    /** To be rendered once on the screen. */
    dialog: mayTrack ? field.dialog : null,
  }
}
