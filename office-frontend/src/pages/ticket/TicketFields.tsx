import type { Ref } from 'react'
import { ChoiceField } from '../../components/ChoiceField'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import type { FieldErrors } from '../../lib/fieldErrors'
import {
  TICKET_PRIORITY_LABELS,
  TICKET_TITLE_MAX_LENGTH,
  TICKET_TYPE_LABELS,
  isTicketPriority,
  isTicketType,
  ticketAssigneeChoices,
  type TicketForm,
} from '../../lib/ticket'
import { useTicketAssignees } from './useTicketAssignees'

/**
 * What every field of a ticket form needs. A new and a stored ticket share the fields below; both
 * forms place them on their own.
 */
type TicketFieldProps = {
  form: TicketForm
  /** Takes the fields that changed. */
  onChange: (change: Partial<TicketForm>) => void
  errors: FieldErrors
  disabled?: boolean
}

/** What is to be done, in one line. */
export function TicketTitleField({
  form,
  onChange,
  errors,
  disabled,
  inputRef,
}: TicketFieldProps & { inputRef?: Ref<HTMLInputElement> }) {
  return (
    <TextField
      ref={inputRef}
      label="Titel"
      value={form.title}
      onChange={(event) => onChange({ title: event.target.value })}
      maxLength={TICKET_TITLE_MAX_LENGTH}
      error={errors.title}
      disabled={disabled}
      required
    />
  )
}

/**
 * Who takes care of the ticket: one person or nobody.
 *
 * @param keptUserId who has it now; stays on offer although deactivated since
 */
export function TicketAssigneeField({
  tenantId,
  keptUserId,
  form,
  onChange,
  errors,
  disabled,
  className,
}: TicketFieldProps & { tenantId: number; keptUserId: number | null; className?: string }) {
  const people = useTicketAssignees(tenantId)
  return (
    <ChoiceField
      label="Zugewiesen"
      choices={ticketAssigneeChoices(people, keptUserId)}
      value={form.assigneeUserId}
      onChoose={(assigneeUserId) => onChange({ assigneeUserId })}
      placeholder="Niemand"
      error={errors.assigneeUserId}
      disabled={disabled}
      className={className}
    />
  )
}

/** How urgent it is. */
export function TicketPriorityField({ form, onChange, errors, disabled }: TicketFieldProps) {
  return (
    <SelectField
      label="Priorität"
      value={form.priority}
      onChange={(event) => {
        const priority = event.target.value
        if (isTicketPriority(priority)) onChange({ priority })
      }}
      error={errors.priority}
      disabled={disabled}
    >
      {Object.entries(TICKET_PRIORITY_LABELS).map(([code, label]) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </SelectField>
  )
}

/** Until when it should be done; a date gone by is allowed and shows as overdue. */
export function TicketDueDateField({ form, onChange, errors, disabled }: TicketFieldProps) {
  return (
    <TextField
      label="Termin"
      type="date"
      value={form.dueDate}
      onChange={(event) => onChange({ dueDate: event.target.value })}
      error={errors.dueDate}
      disabled={disabled}
    />
  )
}

/** What kind of work it is. */
export function TicketTypeField({ form, onChange, errors, disabled }: TicketFieldProps) {
  return (
    <SelectField
      label="Art"
      value={form.type}
      onChange={(event) => {
        const type = event.target.value
        if (isTicketType(type)) onChange({ type })
      }}
      error={errors.type}
      disabled={disabled}
    >
      {Object.entries(TICKET_TYPE_LABELS).map(([code, label]) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </SelectField>
  )
}
