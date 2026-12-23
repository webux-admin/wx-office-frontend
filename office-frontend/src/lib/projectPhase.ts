import type { FieldErrors } from './fieldErrors'
import { formatCount, formatDate } from './format'
import { projectsKey, projectUrl } from './project'
import type { ProjectPhase, ProjectPhaseProgress, ProjectPhaseRequest, TicketPhaseTotal } from './types'

/**
 * The phases of a project: their addresses, the form of one phase, what is typed and not saved,
 * and the words the bar says (#193, backend ADR-0217, frontend ADR-0129).
 *
 * <p>Which phase is current and which one is overdue is the backend's answer; nothing here looks
 * at a date to decide it.
 */

/** Most phases one project has. */
export const PROJECT_PHASES_MAX = 30

/** Longest name of a phase the backend takes. */
export const PHASE_NAME_MAX_LENGTH = 80

// --- addresses of the backend --------------------------------------------------------

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @returns address of its phases, and of adding one
 */
export function projectPhasesUrl(tenantId: number, projectId: number): string {
  return `${projectUrl(tenantId, projectId)}/phases`
}

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @param phaseId the phase
 * @returns address of one phase, to change and to delete it
 */
export function projectPhaseUrl(tenantId: number, projectId: number, phaseId: number): string {
  return `${projectPhasesUrl(tenantId, projectId)}/${phaseId}`
}

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @param phaseId the phase
 * @param step completing it or opening it again
 * @returns address of the step
 */
export function projectPhaseStepUrl(
  tenantId: number,
  projectId: number,
  phaseId: number,
  step: 'complete' | 'reopen',
): string {
  return `${projectPhaseUrl(tenantId, projectId, phaseId)}/${step}`
}

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @returns address that puts every phase into a new order
 */
export function projectPhaseOrderUrl(tenantId: number, projectId: number): string {
  return `${projectPhasesUrl(tenantId, projectId)}/order`
}

/**
 * @param tenantId the tenant
 * @param projectId the project
 * @returns cache key of its phases; below the projects, so a change of a project reads them anew
 */
export function projectPhasesKey(tenantId: number, projectId: number): readonly unknown[] {
  return [...projectsKey(tenantId), 'phases', projectId]
}

/**
 * The queue of every write on the phases of one project. Each answers with all of them, and the
 * next one is made on that answer: two order steps in a row then move two places, not one.
 *
 * @param projectId the project
 * @returns the scope their mutations share
 */
export function projectPhaseWriteScope(projectId: number): { id: string } {
  return { id: `project-phases-${projectId}` }
}

// --- the form of one phase -------------------------------------------------------------

/** A phase as its fields hold it: every value a string. */
export type PhaseForm = { name: string; startDate: string; endDate: string }

/** The fields of a phase as the backend names them in a refusal. */
export const PHASE_FORM_FIELDS: readonly string[] = ['name', 'startDate', 'endDate']

/** Nothing typed yet. */
export const EMPTY_PHASE_FORM: PhaseForm = { name: '', startDate: '', endDate: '' }

/**
 * @param phase the phase as the backend sent it
 * @returns its fields filled in
 */
export function toPhaseForm(phase: ProjectPhase): PhaseForm {
  return { name: phase.name, startDate: phase.startDate ?? '', endDate: phase.endDate ?? '' }
}

/**
 * What a phase sends.
 *
 * @param form the fields as filled in
 * @param lockVersion the state the change was made to, `null` for a new phase
 * @returns the request body, empty dates as `null`
 */
export function toPhaseRequest(form: PhaseForm, lockVersion: number | null): ProjectPhaseRequest {
  return {
    name: form.name.trim(),
    startDate: form.startDate === '' ? null : form.startDate,
    endDate: form.endDate === '' ? null : form.endDate,
    lockVersion,
  }
}

/**
 * The rules a browser can keep, at their fields. A name that is taken, also in another case, and
 * the limit of thirty are the backend's to say.
 *
 * @param form the fields as filled in
 * @returns the complaints, empty when it can be sent
 */
export function phaseComplaints(form: PhaseForm): FieldErrors {
  const backwards = form.startDate !== '' && form.endDate !== '' && form.endDate < form.startDate
  return {
    ...(form.name.trim() === '' ? { name: 'Eine Phase braucht einen Namen.' } : {}),
    ...(backwards ? { endDate: 'Das Ende liegt vor dem Beginn.' } : {}),
  }
}

/**
 * @param form the fields as they stand
 * @param phase the phase they were filled from, `null` for a new one
 * @returns whether they say something else than the phase, or anything at all for a new one
 */
export function isPhaseFormChanged(form: PhaseForm, phase: ProjectPhase | null): boolean {
  const before = phase === null ? EMPTY_PHASE_FORM : toPhaseForm(phase)
  return (
    form.name.trim() !== before.name ||
    form.startDate !== before.startDate ||
    form.endDate !== before.endDate
  )
}

// --- what is typed and not saved ---------------------------------------------------------

/** A phase being changed: its fields, and the state of the phase they were filled from. */
export type PhaseEdit = PhaseForm & { lockVersion: number }

/**
 * @param phase the phase as the backend sent it
 * @returns its fields to change, on the state that was read
 */
export function toPhaseEdit(phase: ProjectPhase): PhaseEdit {
  return { ...toPhaseForm(phase), lockVersion: phase.lockVersion }
}

/**
 * What is typed into the phases of a project and not saved: the new phase, and the phases being
 * changed. Held by the mask, so leaving it asks one question for the project and its phases.
 */
export type PhaseDrafts = {
  added: PhaseForm
  /** The phases being changed, by their id. */
  edits: Readonly<Record<number, PhaseEdit>>
}

/** Nothing typed. */
export const NO_PHASE_DRAFTS: PhaseDrafts = { added: EMPTY_PHASE_FORM, edits: {} }

/**
 * Whether anything is typed that would be lost with the mask. A phase that is gone meanwhile has
 * no fields any more, and what was typed for it counts no longer.
 *
 * @param drafts what is typed
 * @param phases the phases as they stand
 * @returns true when something differs from what is stored
 */
export function hasPhaseDrafts(drafts: PhaseDrafts, phases: readonly ProjectPhase[]): boolean {
  return (
    isPhaseFormChanged(drafts.added, null) ||
    phases.some((phase) => {
      const edit = drafts.edits[phase.id]
      return edit !== undefined && isPhaseFormChanged(edit, phase)
    })
  )
}

/**
 * The order after one phase moved one place.
 *
 * @param phases the phases in their order
 * @param phaseId the phase that moves
 * @param step `-1` one place to the front, `1` one place to the back
 * @returns every id in the new order; the same order where the phase cannot move that way
 */
export function phaseIdsMoved(
  phases: readonly ProjectPhase[],
  phaseId: number,
  step: -1 | 1,
): number[] {
  const ids = phases.map((phase) => phase.id)
  const from = ids.indexOf(phaseId)
  const to = from + step
  if (from < 0 || to < 0 || to >= ids.length) return ids
  return ids.with(from, ids[to]).with(to, phaseId)
}

// --- wording ---------------------------------------------------------------------------

/**
 * When a phase runs, short enough for the narrow column of the bar: the year once where both days
 * share it.
 *
 * @param startDate first day, ISO, absent if not known
 * @param endDate last day, ISO, absent if open
 * @returns «08.11. – 03.12.2026», «23.12.2026 – 12.01.2027», «ab 14.11.2026», «bis 13.12.2026»,
 *   one day alone, or `''` without either
 */
export function phasePeriodText(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): string {
  if (startDate && endDate) {
    if (startDate === endDate) return formatDate(startDate)
    const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4)
    const start = sameYear ? formatDate(startDate).slice(0, 6) : formatDate(startDate)
    return `${start} – ${formatDate(endDate)}`
  }
  if (startDate) return `ab ${formatDate(startDate)}`
  if (endDate) return `bis ${formatDate(endDate)}`
  return ''
}

/**
 * Where a phase stands, in a word that does not need its colour.
 *
 * @param phase the phase
 * @returns «Abgeschlossen», «Aktuell, überfällig», «Aktuell», «Überfällig» or «Offen»
 */
export function phaseStateText(phase: Pick<ProjectPhase, 'completedAt' | 'current' | 'overdue'>): string {
  if (phase.completedAt) return 'Abgeschlossen'
  if (phase.current) return phase.overdue ? 'Aktuell, überfällig' : 'Aktuell'
  return phase.overdue ? 'Überfällig' : 'Offen'
}

/**
 * Where a project stands among its phases, for the head of the bar.
 *
 * @param phases the phases in their order
 * @returns «Aktuell: Umsetzung · 1 von 3 abgeschlossen», or «Alle 3 Phasen abgeschlossen»
 */
export function phasesSummaryText(phases: readonly ProjectPhase[]): string {
  const completed = phases.filter((phase) => phase.completedAt).length
  const current = phases.find((phase) => phase.current)
  if (current === undefined) {
    return phases.length === 1 ? 'Die Phase ist abgeschlossen' : `Alle ${phases.length} Phasen abgeschlossen`
  }
  return `Aktuell: ${current.name} · ${completed} von ${phases.length} abgeschlossen`
}

/**
 * The phase of a project as its list shows it.
 *
 * @param progress how far the project is, from the backend
 * @returns the current phase, or «Alle abgeschlossen»
 */
export function projectPhaseText(progress: ProjectPhaseProgress): string {
  return progress.currentName ?? 'Alle abgeschlossen'
}

/**
 * @param total the tickets of a phase, as the backend counts them
 * @returns «3 von 5 erledigt», or «Keine Tickets»
 */
export function phaseTicketsText(total: Pick<TicketPhaseTotal, 'tickets' | 'done'>): string {
  if (total.tickets === 0) return 'Keine Tickets'
  return `${formatCount(total.done)} von ${formatCount(total.tickets)} erledigt`
}

/**
 * How far the tickets of the whole project are, those without a phase included.
 *
 * @param totals every row of the answer
 * @returns «7 von 12 Tickets erledigt», `null` for a project without tickets
 */
export function projectTicketsText(totals: readonly TicketPhaseTotal[]): string | null {
  const tickets = totals.reduce((sum, total) => sum + total.tickets, 0)
  if (tickets === 0) return null
  const done = totals.reduce((sum, total) => sum + total.done, 0)
  return `${formatCount(done)} von ${tickets === 1 ? '1 Ticket' : `${formatCount(tickets)} Tickets`} erledigt`
}

/**
 * The note after a phase with open tickets was completed. It holds nothing up: the tickets stay in
 * the phase and can be finished there.
 *
 * @param name the phase
 * @param total its tickets as they were counted before, `undefined` where they are not known
 * @returns ««Konzept» ist abgeschlossen. 2 Tickets darin sind noch nicht erledigt.», or `null`
 *   where none is open or nobody may know
 */
export function openTicketsNote(name: string, total: TicketPhaseTotal | undefined): string | null {
  const open = total === undefined ? 0 : total.tickets - total.done
  if (open <= 0) return null
  const tickets = open === 1 ? '1 Ticket darin ist' : `${formatCount(open)} Tickets darin sind`
  return `«${name}» ist abgeschlossen. ${tickets} noch nicht erledigt.`
}
