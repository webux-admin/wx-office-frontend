import { Plus } from 'lucide-react'
import type { Ref } from 'react'
import { Button } from '../../components/Button'
import { useLeaveGuard } from '../../components/useLeaveGuard'
import { useSubmitShortcut } from '../../components/useSubmitShortcut'

/**
 * What can be done in the page head while the overview is adjusted.
 *
 * <p>Only on screen in that state, and so is the rule for Escape that comes with it: outside of it
 * there is nothing to leave.
 */
export function AdjustingActions({
  changed,
  busy,
  addButton,
  onAdd,
  onReset,
  onAbandon,
  onDone,
}: {
  /** Whether leaving would throw something away. */
  changed: boolean
  /** Whether the arrangement is being stored. */
  busy: boolean
  addButton: Ref<HTMLButtonElement>
  onAdd: () => void
  onReset: () => void
  onAbandon: () => void
  onDone: () => void
}) {
  const { leave, question } = useLeaveGuard(changed, onAbandon)
  useSubmitShortcut(busy ? undefined : onDone)

  return (
    <>
      <span className="contents max-lg:hidden">
        <Button variant="ghost" onClick={onReset} disabled={busy}>
          Auf Standard zurücksetzen
        </Button>
        <Button variant="secondary" onClick={onAdd} disabled={busy} ref={addButton}>
          <Plus size={15} aria-hidden />
          Widget hinzufügen
        </Button>
      </span>
      <Button variant="secondary" onClick={leave} disabled={busy}>
        Abbrechen
      </Button>
      <Button onClick={onDone} busy={busy} shortcut>
        Fertig
      </Button>
      {question}
    </>
  )
}
