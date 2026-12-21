import type { KeyboardEvent, ReactNode } from 'react'
import { RichTextField } from '../../components/RichTextField'
import { isSubmitShortcut } from '../../lib/shortcuts'
import { TICKET_COMMENT_MAX_LENGTH } from '../../lib/ticketTimeline'

/**
 * The field a comment is written in, new or edited, with its buttons below.
 *
 * <p>Ctrl+Enter sends the comment. The mask around it saves the ticket with the same keys, so the
 * press ends here; Ctrl+S is left to the mask.
 *
 * @param onSubmit sends the comment
 * @param onCancel what Escape does; without it Escape is left to the mask
 * @param unsent whether the field holds something that is not stored
 * @param reminder said under the field while it does
 * @param children the buttons
 */
export function CommentField({
  label,
  value,
  onChange,
  onSubmit,
  onCancel,
  error,
  unsent,
  reminder,
  children,
}: {
  label: string
  value: string
  onChange: (text: string) => void
  onSubmit: () => void
  onCancel?: () => void
  error?: string
  unsent: boolean
  reminder?: string
  children: ReactNode
}) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && onCancel !== undefined) {
      event.preventDefault()
      onCancel()
    } else if (event.key !== 's' && event.key !== 'S' && isSubmitShortcut(event)) {
      event.preventDefault()
      event.stopPropagation()
      onSubmit()
    }
  }
  return (
    <div data-draft={unsent || undefined} onKeyDown={onKeyDown}>
      <RichTextField
        label={label}
        value={value}
        onChange={onChange}
        maxLength={TICKET_COMMENT_MAX_LENGTH}
        error={error}
        hint={unsent ? reminder : undefined}
      />
      <div className="mt-3 flex justify-end gap-2">{children}</div>
    </div>
  )
}
