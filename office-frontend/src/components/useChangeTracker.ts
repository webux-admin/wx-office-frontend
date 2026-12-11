import { useCallback, useState, type SyntheticEvent } from 'react'

/**
 * Notices whether the user has changed anything in a part of a mask.
 *
 * <p>Spread `track` onto the element around the fields. Every value the user types, ticks or
 * picks in there marks the mask as changed. Values the code fills in by itself — a default
 * language, a country the tenant prefers — do not, because no input event fires for them, and
 * that is the point: the question «Änderungen verwerfen?» is about what the user did.
 *
 * <p>Fields inside a dialog over the mask are left out: a dialog saves on its own, and what was
 * typed there says nothing about the mask behind it.
 *
 * <p>The handlers listen as the event bubbles, never in the capture phase. A browser runs
 * pending microtasks between the capture and the bubble listener of a real keystroke, and
 * React renders the state set in the capture phase right there — before the field's own
 * `onChange` has seen the key. The controlled field is reset to its old value, the change is
 * gone, and the first key typed into a mask was lost. jsdom runs no microtasks between the
 * listeners, so only the end-to-end tests could see it.
 *
 * @returns `changed`, the handlers to spread as `track`, and `reset` for after a save
 */
export function useChangeTracker(): {
  changed: boolean
  track: {
    onInput: (event: SyntheticEvent) => void
    onChange: (event: SyntheticEvent) => void
  }
  reset: () => void
} {
  const [changed, setChanged] = useState(false)

  const note = useCallback((event: SyntheticEvent) => {
    const target = event.target as HTMLElement
    if (target.closest('[role="dialog"]') !== null) return
    setChanged(true)
  }, [])

  return {
    changed,
    track: { onInput: note, onChange: note },
    reset: () => setChanged(false),
  }
}
