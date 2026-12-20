import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { withHidden } from '../../dashboard/arrangement'
import { changeText, placeText } from '../../dashboard/describe'
import {
  addWidget,
  isChanged,
  removeWidget,
  resetDraft,
  startDraft,
  takeStep,
  widgetOf,
  type Draft,
  type Step,
} from '../../dashboard/draft'
import { MAX_WIDGETS, type Placement } from '../../dashboard/grid'
import { dashboardKey, resetDashboard, saveDashboard } from '../../dashboard/storage'
import type { DashboardAnswer, DashboardLayout } from '../../lib/types'
import type { Widget } from './catalogue'
import type { FocusTarget } from './useFocusTarget'

/** The overview as it is stored, and what it is adjusted from. */
type Overview = {
  tenantId: number
  /** The widgets this user may see, by their key. */
  widgets: ReadonlyMap<string, Widget>
  /** The user's own arrangement, undefined while they see the standard. */
  own: DashboardLayout | undefined
  /** What of it is on screen. */
  shown: readonly Placement[]
  /** What of it is kept aside, because its right or module is gone. */
  hidden: readonly Placement[]
  /** The standard, with the lists that are empty at the moment. */
  standard: readonly Placement[]
}

/** The state «Anpassen» and everything that can be done in it. */
export type AdjustingState = {
  /** The arrangement being worked on, null while the overview is only looked at. */
  draft: Draft | null
  /** Whether leaving would throw something away. */
  changed: boolean
  /** Whether it holds as many widgets as it can, those nobody sees included. */
  full: boolean
  saving: boolean
  /** What the last attempt to store it threw. */
  error: unknown
  /** What to say to somebody who does not see the grid. */
  announcement: string
  /** Where the keyboard goes on, null before the first change. */
  focus: FocusTarget | null
  /** The widget that took the last step, null before the first; a new object with each step. */
  stepped: { key: string } | null
  start: () => void
  canStep: (key: string, step: Step) => boolean
  step: (key: string, step: Step) => void
  drop: (key: string, changed: Draft) => void
  remove: (key: string) => void
  add: (widget: Widget) => void
  reset: () => void
  abandon: () => void
  done: () => void
}

/**
 * Adjusting an overview: from «Anpassen» to «Fertig» or «Abbrechen».
 *
 * <p>Everything happens on a draft, and only «Fertig» stores it, as one request. Each change is
 * announced and leaves the focus somewhere sensible, so the whole thing works without seeing the
 * grid and without a mouse.
 *
 * @param overview what is stored and what may be shown
 * @returns the state and its actions
 */
export function useAdjusting({
  tenantId,
  widgets,
  own,
  shown,
  hidden,
  standard,
}: Overview): AdjustingState {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [focus, setFocus] = useState<FocusTarget | null>(null)
  const [stepped, setStepped] = useState<{ key: string } | null>(null)

  const finish = (said: string) => {
    setDraft(null)
    setAnnouncement(said)
    setFocus({ on: 'adjust' })
  }

  const save = useMutation({
    mutationFn: async (finished: Draft): Promise<DashboardLayout | undefined> => {
      if (!finished.reset) {
        return saveDashboard(tenantId, withHidden(finished.placements, hidden), own?.lockVersion)
      }
      await resetDashboard(tenantId)
      return undefined
    },
    onSuccess: (layout) => {
      queryClient.setQueryData<DashboardAnswer>(dashboardKey(tenantId), { layout })
      finish('Die Übersicht ist gespeichert.')
    },
    // The draft stays. The stored state is read again, so the next «Fertig» is saved on it
    // rather than running into the same 409.
    onError: () => void queryClient.invalidateQueries({ queryKey: dashboardKey(tenantId) }),
  })

  const changed = draft !== null && isChanged(draft, own !== undefined)
  const full = draft !== null && draft.placements.length + hidden.length >= MAX_WIDGETS

  const start = () => {
    const begun = startDraft(own === undefined ? standard : shown)
    save.reset()
    setDraft(begun)
    setAnnouncement('Die Übersicht wird angepasst.')
    setFocus(widgetOrAdd(begun.placements[0]))
  }

  const nameOf = (key: string) => widgets.get(key)?.name ?? key
  const after = (from: Draft, key: string, step: Step): Draft => {
    const widget = widgets.get(key)
    return widget === undefined ? from : takeStep(from, key, step, widget.limits)
  }

  const step = (key: string, taken: Step) => {
    if (draft === null) return
    const next = after(draft, key, taken)
    setDraft(next)
    setStepped({ key })
    setAnnouncement(changeText(nameOf(key), draft, next, key))
  }

  const drop = (key: string, changedDraft: Draft) => {
    if (draft === null) return
    setDraft(changedDraft)
    setAnnouncement(changeText(nameOf(key), draft, changedDraft, key))
  }

  const remove = (key: string) => {
    if (draft === null) return
    const next = removeWidget(draft, key)
    const index = draft.placements.findIndex((widget) => widget.key === key)
    setDraft(next)
    setAnnouncement(changeText(nameOf(key), draft, next, key))
    setFocus(widgetOrAdd(next.placements[index] ?? next.placements.at(-1)))
  }

  const add = (widget: Widget) => {
    if (draft === null || full) return
    const next = addWidget(draft, widget.key, widget.size)
    const placed = widgetOf(next, widget.key)
    setDraft(next)
    setAnnouncement(
      placed === undefined
        ? `Für ${widget.name} ist kein Platz mehr frei.`
        : `${widget.name} hinzugefügt: ${placeText(placed)}.`,
    )
    setFocus(widgetOrAdd(placed))
  }

  const reset = () => {
    if (draft === null) return
    setDraft(resetDraft(draft, standard))
    setAnnouncement('Der Standard ist wiederhergestellt. «Fertig» speichert ihn.')
  }

  const abandon = () => finish('Die Übersicht ist unverändert.')

  const done = () => {
    if (draft === null) return
    // Nothing changed, nothing stored: a first save without a change would freeze the standard.
    if (changed) save.mutate(draft)
    else abandon()
  }

  return {
    draft,
    changed,
    full,
    saving: save.isPending,
    error: save.error,
    announcement,
    focus,
    stepped,
    start,
    canStep: (key, taken) => draft !== null && after(draft, key, taken) !== draft,
    step,
    drop,
    remove,
    add,
    reset,
    abandon,
    done,
  }
}

/** The widget to go on with, or the button that adds one where there is none. */
function widgetOrAdd(widget: Placement | undefined): FocusTarget {
  return widget === undefined ? { on: 'add' } : { on: 'widget', key: widget.key }
}
