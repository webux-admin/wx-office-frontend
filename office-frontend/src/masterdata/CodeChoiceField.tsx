import { useEffect, type ReactNode } from 'react'
import { ChoiceField } from '../components/ChoiceField'
import type { FieldExtras } from '../components/Field'
import { codeChoices, defaultCodeOf, type SelectableEntry } from '../lib/masterData'

type CodeChoiceFieldProps = FieldExtras & {
  label: string
  /** The values as the API returned them, in the order the tenant put them in. */
  entries: readonly SelectableEntry[]
  /** The code the record carries, an empty string when nothing is chosen. */
  value: string
  onChange: (code: string) => void
  /** Label of a stored value the list no longer offers, taken from the record. */
  storedLabel?: string | null
  /**
   * Text of the choice standing for «nothing chosen». Leaving it out makes the field one that
   * always carries a value, and lets the tenant default fill an empty one.
   */
  emptyLabel?: string
  disabled?: boolean
  hint?: ReactNode
  invalid?: boolean
  className?: string
}

/**
 * A field that searches the values a tenant maintains — countries, currencies, units, payment
 * terms — and takes one. It replaces the dropdown over such a list, because a list the tenant
 * adds to has no upper bound (frontend ADR-0097).
 *
 * <p>Where the field must carry a value, an empty one is filled with what the tenant marked as
 * its default, as the dropdown did. Nothing is filled in where the field may stay empty, or where
 * the mask is read-only: a value nobody chose must not appear on a record somebody only reads.
 *
 * <p>A stored value the list no longer offers stays chosen and is offered last, so saving the
 * record unchanged does not move it (see `selectOptions`).
 *
 * <p>A required field with an `emptyLabel` — «Bitte wählen» where no default may be filled in —
 * shows it in the empty field but does not offer it: there is no way back to nothing.
 */
export function CodeChoiceField({
  label,
  entries,
  value,
  onChange,
  storedLabel,
  emptyLabel,
  disabled = false,
  required,
  className,
  ...extras
}: CodeChoiceFieldProps) {
  const fallback = emptyLabel === undefined ? defaultCodeOf(entries) : ''

  useEffect(() => {
    if (disabled || value !== '' || fallback === '') return
    onChange(fallback)
  }, [disabled, fallback, onChange, value])

  return (
    <ChoiceField
      label={label}
      // A required field offers no way back to empty: its empty label only stands in the field
      // until a value is chosen.
      choices={codeChoices(entries, value, storedLabel, required ? undefined : emptyLabel)}
      value={value}
      onChoose={onChange}
      placeholder={emptyLabel ?? 'Bitte wählen'}
      disabled={disabled}
      required={required}
      className={className}
      {...extras}
    />
  )
}
