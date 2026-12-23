import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/useAuth'
import { api } from '../../lib/api'
import { useRunsModule } from '../../lib/modules'
import {
  TIMETRACKING_MODULE,
  TIMETRACKING_RIGHTS,
  fetchSuggestedService,
  projectTargetOfTicket,
  startedText,
  timeEntriesKey,
  timerKey,
  timerUrl,
  toTicketTimerRequest,
} from '../../lib/timetracking'
import type { TicketRow, TimerStart } from '../../lib/types'
import { useRunningTimer } from '../../timetracking/useRunningTimer'
import { useTimerField } from '../../timetracking/useTimerField'

/** What the hook needs to know of a ticket. */
type ClockedTicket = Pick<TicketRow, 'id' | 'projectId'>

/**
 * The stopwatch of the signed-in user where tickets are: on which one it runs, and the ways to
 * start it on another and to stop it (#194, frontend ADR-0130).
 *
 * <p>One request for the whole screen, the one the button in the sidebar makes anyway; no ticket is
 * asked about on its own. Without the time tracking or without `TIME_TRACK` nothing is asked and
 * nothing is offered.
 *
 * <p>A start is one press: the server settles project, customer and «verrechenbar», and the service
 * is the one it suggests on that project. A stopwatch that runs elsewhere is stopped by it and
 * becomes an entry, as everywhere. Stopping opens the field, where the text can be read first.
 *
 * @param tenantId the tenant
 * @param say receives what a step came to, and whether it was refused
 */
export function useTicketClock(tenantId: number, say: (text: string, refused?: boolean) => void) {
  const { can } = useAuth()
  const runs = useRunsModule()
  const queryClient = useQueryClient()
  const mayTrack = runs(TIMETRACKING_MODULE) && can(TIMETRACKING_RIGHTS.track)
  const timer = useRunningTimer(tenantId, mayTrack)
  const field = useTimerField(tenantId, timer, say)

  const starting = useMutation({
    mutationFn: async (ticket: ClockedTicket) => {
      // Without a suggestion the stopwatch runs all the same, and the stop asks for the service.
      const service = await fetchSuggestedService(tenantId, projectTargetOfTicket(ticket)).catch(
        () => null,
      )
      return api.post<TimerStart>(timerUrl(tenantId), toTicketTimerRequest(ticket, service))
    },
    onSuccess: (answer) => {
      queryClient.setQueryData(timerKey(tenantId), answer.timer)
      void queryClient.invalidateQueries({ queryKey: timeEntriesKey(tenantId) })
      say(startedText(answer))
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
     * right, and none on a ticket that can only be read, because its project takes no time. */
    menuItems: (ticket: ClockedTicket & Pick<TicketRow, 'editable'>) =>
      !mayTrack || !ticket.editable
        ? []
        : runsOn(ticket)
          ? [{ label: 'Zeit anhalten …', onSelect: field.open }]
          : [{ label: 'Zeit starten', onSelect: () => start(ticket) }],
    /** To be rendered once on the screen. */
    dialog: mayTrack ? field.dialog : null,
  }
}
