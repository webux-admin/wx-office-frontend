import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { TimerDialog } from './TimerDialog'
import { useMinutesRunning, useRunningTimer } from './useRunningTimer'

/**
 * The field of the stopwatch, to be opened from wherever its state is shown: the button on every
 * page and the ticket it runs on.
 *
 * <p>It is the one place where a stopwatch is stopped by hand, because there its text can be read
 * and changed before it becomes an entry (frontend ADR-0130).
 *
 * @param tenantId the tenant
 * @param timer the running stopwatch, as its query answered
 * @param onDone receives what a step did, in a sentence
 * @returns how to open it, whether it is about to open, and the dialog to render
 */
export function useTimerField(
  tenantId: number,
  timer: ReturnType<typeof useRunningTimer>,
  onDone: (sentence: string) => void,
): { open: () => void; opening: boolean; dialog: ReactNode } {
  const running = timer.data ?? null
  const minutes = useMinutesRunning(running?.startedAt ?? null)
  const [open, setOpen] = useState(false)
  const [opening, setOpening] = useState(false)
  // Each opening is a new field, filled from the stopwatch as it stands then.
  const [session, setSession] = useState(0)

  // The field opens on the stopwatch read anew: the notice of a long one is only as fresh as
  // the last answer, and another device may have stopped it since. A failed reading opens on
  // what was read before.
  const openField = () => {
    if (opening) return
    setOpening(true)
    void timer.refetch().finally(() => {
      setSession((count) => count + 1)
      setOpen(true)
      setOpening(false)
    })
  }

  return {
    open: openField,
    opening,
    // Into the body: the sidebar and the bar of the phone are layers of their own, and a dialog
    // inside them would sit under whatever the page puts above them.
    dialog: createPortal(
      <TimerDialog
        key={session}
        tenantId={tenantId}
        open={open}
        onClose={() => setOpen(false)}
        timer={running}
        minutes={minutes ?? 0}
        onDone={onDone}
      />,
      document.body,
    ),
  }
}
