import type { Choice } from '../lib/choices'
import type { PrintLayout } from '../lib/types'

/**
 * One form as a field over forms offers it: by name, and a retired one marked and quiet, so
 * nobody takes it for one that still prints new documents.
 *
 * @param form the form, as the API returned it
 * @returns the choice; its value is the id, which is what a payload carries
 */
export function layoutChoice(form: PrintLayout): Choice {
  return form.active
    ? { value: `${form.id}`, label: form.name }
    : { value: `${form.id}`, label: `${form.name} (deaktiviert)`, quiet: true }
}

/**
 * The forms a copy of a document may print on: «as the document» first, then the active
 * forms, and a retired one only while the copy still carries it — hiding it would show the
 * copy as if it printed like the document.
 *
 * @param forms the forms of the tenant, as the API returned them
 * @param value the id the copy carries, as a string; empty for «as the document»
 * @param emptyLabel what «as the document» reads, for example «Wie der Beleg»
 * @returns the choices in that order
 */
export function copyLayoutChoices(
  forms: readonly PrintLayout[],
  value: string,
  emptyLabel: string,
): Choice[] {
  return [
    { value: '', label: emptyLabel, quiet: true },
    ...forms.filter((form) => form.active || `${form.id}` === value).map(layoutChoice),
  ]
}
