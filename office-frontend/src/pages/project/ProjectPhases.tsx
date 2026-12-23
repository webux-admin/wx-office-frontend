import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Circle, CircleCheck, CircleDot, ListOrdered, Pencil, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/useAuth'
import { ActionMenu } from '../../components/ActionMenu'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorNotice, WarningNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { RowOrderButtons } from '../../components/RowOrderButtons'
import { TextField } from '../../components/TextField'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import { isToldByFields, type FieldErrors } from '../../lib/fieldErrors'
import { useRunsModule } from '../../lib/modules'
import {
  EMPTY_PHASE_FORM,
  PHASE_FORM_FIELDS,
  PHASE_NAME_MAX_LENGTH,
  PROJECT_PHASES_MAX,
  isPhaseFormChanged,
  openTicketsNote,
  phaseComplaints,
  phasePeriodText,
  phaseStateText,
  phaseTicketsText,
  phasesSummaryText,
  projectTicketsText,
  toPhaseEdit,
  type PhaseDrafts,
  type PhaseForm,
} from '../../lib/projectPhase'
import { isCancelShortcut } from '../../lib/shortcuts'
import {
  TICKET_MODULE,
  TICKET_RIGHTS,
  ticketCountText,
  ticketPhaseBoardPath,
  ticketPhaseTotalsUrl,
  ticketsKey,
} from '../../lib/ticket'
import type { Project, ProjectPhase, TicketPhaseTotal } from '../../lib/types'
import { focusText, useEditingFocus } from '../ticket/draftFocus'
import { usePhaseWrites, useProjectPhases } from './usePhaseWrites'

/**
 * «Phasen»: where a project stands, from left to right, and the place they are kept (#193,
 * frontend ADR-0129, backend ADR-0217).
 *
 * <p>Read as a bar: completed ones ticked, the current one set off, an overdue one marked — each
 * with a word as well, so nothing hangs on its colour. A narrow window and many phases wrap the
 * bar into rows, down to one phase a row, which is then a list.
 *
 * <p>With the ticket module and `TICKET_READ` each phase says how far its tickets are and leads to
 * the board of them. Without, nothing about tickets is asked.
 *
 * <p>«Bearbeiten» turns the bar into a list where phases are added, renamed, given dates, put in
 * order, completed and deleted; each of these is saved at once. What is typed into a name or a date
 * belongs to the mask, so leaving it asks one question for the project and its phases.
 *
 * <p>A project without phases shows nothing to a reader; whoever may change it gets one quiet way
 * to the first phase.
 *
 * @param editable whether the project can be changed: the right to and a project not archived
 * @param editing whether the list for changing the phases is open
 * @param drafts what is typed and not saved
 * @param reminder said at a field that still holds something after somebody wanted to go on
 */
export function ProjectPhases({
  tenantId,
  project,
  editable,
  editing,
  onEditing,
  drafts,
  onDrafts,
  reminder,
  onFinish,
}: {
  tenantId: number
  project: Project
  editable: boolean
  editing: boolean
  onEditing: (editing: boolean) => void
  drafts: PhaseDrafts
  onDrafts: (change: (drafts: PhaseDrafts) => PhaseDrafts) => void
  reminder?: string
  /** «Fertig»: closes the list, or keeps it open and points at what is typed. */
  onFinish: () => void
}) {
  const { can } = useAuth()
  const runs = useRunsModule()
  const phases = useProjectPhases(tenantId, project.id)
  const list = phases.data ?? []
  // The tickets belong to their module: without its switch and TICKET_READ nothing is asked.
  const countsTickets = runs(TICKET_MODULE) && can(TICKET_RIGHTS.read)
  const totals = useQuery({
    queryKey: [...ticketsKey(tenantId), 'phase-totals', project.id],
    queryFn: () => api.get<TicketPhaseTotal[]>(ticketPhaseTotalsUrl(tenantId, project.id)),
    enabled: countsTickets && list.length > 0,
  })
  const counted = countsTickets ? totals.data : undefined
  const open = editable && editing

  // The button that opens or closes the list is a new one each time: the focus goes along, into
  // the first field where there are no phases yet.
  const box = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(open)
  const empty = list.length === 0
  useEffect(() => {
    if (wasOpen.current === open) return
    wasOpen.current = open
    if (open && empty) return focusText(box.current)
    box.current?.querySelector<HTMLElement>('[data-phases-toggle]')?.focus()
  }, [open, empty])

  if (phases.isPending) return null
  if (phases.error) {
    return (
      <div className="mb-6">
        <ErrorNotice error={phases.error} />
      </div>
    )
  }
  if (list.length === 0 && !open) {
    return editable ? (
      <div ref={box} className="mb-4">
        <Button variant="ghost" className="-ml-2" onClick={() => onEditing(true)} data-phases-toggle>
          <ListOrdered size={15} aria-hidden />
          Phasen einteilen
        </Button>
      </div>
    ) : null
  }

  return (
    <div ref={box}>
      <Panel
        title="Phasen"
        description={
          list.length === 0
            ? 'Abschnitte des Projekts, etwa Konzept, Umsetzung, Einführung.'
            : phasesSummaryText(list)
        }
        action={
          editable &&
          (open ? (
            <Button variant="secondary" onClick={onFinish} data-phases-toggle>
              Fertig
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => onEditing(true)} data-phases-toggle>
              <Pencil size={14} aria-hidden />
              Bearbeiten
            </Button>
          ))
        }
        className="mb-6"
      >
        {open ? (
          <PhaseEditor
            tenantId={tenantId}
            projectId={project.id}
            phases={list}
            totals={counted}
            drafts={drafts}
            onDrafts={onDrafts}
            reminder={reminder}
          />
        ) : (
          <PhaseBar projectId={project.id} phases={list} totals={counted} linked={countsTickets} />
        )}
      </Panel>
    </div>
  )
}

// --- the bar ---------------------------------------------------------------------------------

/**
 * The phases from left to right. A real ordered list, so a screen reader counts them; the current
 * one carries `aria-current`.
 */
function PhaseBar({
  projectId,
  phases,
  totals,
  linked,
}: {
  projectId: number
  phases: readonly ProjectPhase[]
  totals: readonly TicketPhaseTotal[] | undefined
  /** Whether the tickets may be looked at, so a phase leads to them. */
  linked: boolean
}) {
  const without = totals?.find((total) => total.phaseId == null)
  const overall = totals === undefined ? null : projectTicketsText(totals)
  // A project without any ticket says nothing about tickets, and not eight times «Keine Tickets».
  const counted = overall === null ? undefined : totals
  return (
    <>
      <ol
        aria-label="Phasen"
        className="grid gap-x-2 gap-y-1 sm:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] sm:gap-y-4"
      >
        {phases.map((phase) => (
          <PhaseStep
            key={phase.id}
            phase={phase}
            total={counted?.find((total) => total.phaseId === phase.id)}
            to={linked ? ticketPhaseBoardPath(projectId, phase.id) : undefined}
          />
        ))}
      </ol>
      {overall !== null && (
        <p className="mt-5 flex flex-wrap gap-x-3 gap-y-1 border-t border-line-subtle pt-3 text-small text-text-secondary">
          <span className="tabular-nums">{overall}</span>
          {without !== undefined && without.tickets > 0 && (
            <Link
              to={ticketPhaseBoardPath(projectId, 'NONE')}
              className="text-accent-text underline-offset-2 hover:underline"
            >
              {ticketCountText(without.tickets)} ohne Phase
            </Link>
          )}
        </p>
      )}
    </>
  )
}

/** The colour of the line above a phase; the icon and the word beside it say the same. */
function trackOf(phase: ProjectPhase): string {
  if (phase.completedAt) return 'bg-success'
  if (phase.current) return 'bg-accent'
  return phase.overdue ? 'bg-danger' : 'bg-line'
}

/** One phase of the bar: its line, its sign, its name, where it stands and its tickets. */
function PhaseStep({
  phase,
  total,
  to,
}: {
  phase: ProjectPhase
  total: TicketPhaseTotal | undefined
  /** The board of its tickets; absent where they cannot be looked at. */
  to?: string
}) {
  const period = phasePeriodText(phase.startDate, phase.endDate)
  const state = phaseStateText(phase)
  const done = phase.completedAt != null
  return (
    <li
      aria-current={phase.current ? 'step' : undefined}
      className={`min-w-0 rounded-[var(--radius-md)] px-2 py-1.5 sm:pt-1 sm:pb-2 ${
        phase.current ? 'bg-accent/8' : ''
      }`}
    >
      {/* Where one phase stands on a line, the line is the order: it goes with the row. */}
      <span
        aria-hidden
        className={`hidden h-1 rounded-[var(--radius-full)] sm:block ${trackOf(phase)}`}
      />
      <div className="flex items-start gap-2 sm:mt-2.5">
        <PhaseSign phase={phase} />
        <div className="min-w-0 flex-1">
          <p
            className={`text-body leading-snug break-words ${
              phase.current
                ? 'font-semibold text-text-primary'
                : done
                  ? 'text-text-secondary'
                  : 'font-medium text-text-primary'
            }`}
          >
            {to === undefined ? (
              phase.name
            ) : (
              <Link
                to={to}
                className="underline-offset-2 transition-colors hover:text-accent-text hover:underline"
              >
                {phase.name}
              </Link>
            )}
          </p>
          <p className="mt-0.5 text-small text-text-secondary">
            {/* «Offen» is what most phases are; it is said, not shown. */}
            <span className={state === 'Offen' ? 'sr-only' : stateTone(phase)}>{state}</span>
            {period !== '' && (
              <span className="tabular-nums">
                {state === 'Offen' ? '' : ' · '}
                {period}
              </span>
            )}
          </p>
          {total !== undefined && <TicketProgress total={total} />}
        </div>
      </div>
    </li>
  )
}

/** The colour of the word, which says it already. */
function stateTone(phase: ProjectPhase): string {
  if (phase.overdue) return 'font-medium text-danger'
  return phase.current ? 'font-medium text-accent-text' : ''
}

/** A tick, a dot, a warning or a ring: a shape of its own for each state, not only a colour. */
function PhaseSign({ phase }: { phase: ProjectPhase }) {
  const props = { size: 16, 'aria-hidden': true, className: 'mt-0.5 shrink-0' } as const
  if (phase.completedAt) return <CircleCheck {...props} className={`${props.className} text-success`} />
  if (phase.overdue) return <AlertTriangle {...props} className={`${props.className} text-danger`} />
  if (phase.current) return <CircleDot {...props} className={`${props.className} text-accent-text`} />
  return <Circle {...props} className={`${props.className} text-text-tertiary`} />
}

/** How many tickets of a phase are done, as a line and in words. */
function TicketProgress({ total }: { total: TicketPhaseTotal }) {
  const share = total.tickets === 0 ? 0 : Math.round((total.done / total.tickets) * 100)
  return (
    <div className="mt-2">
      {total.tickets > 0 && (
        <span aria-hidden className="block h-1 overflow-hidden rounded-[var(--radius-full)] bg-sunken">
          <span className="block h-full bg-success" style={{ width: `${share}%` }} />
        </span>
      )}
      <p className="mt-1 text-small text-text-tertiary tabular-nums">{phaseTicketsText(total)}</p>
    </div>
  )
}

// --- the list that changes them ------------------------------------------------------------

/**
 * The phases to change: each row moves, completes and opens again at once, «Bearbeiten» turns it
 * into its fields, and the fields at the end add a phase.
 */
function PhaseEditor({
  tenantId,
  projectId,
  phases,
  totals,
  drafts,
  onDrafts,
  reminder,
}: {
  tenantId: number
  projectId: number
  phases: readonly ProjectPhase[]
  totals: readonly TicketPhaseTotal[] | undefined
  drafts: PhaseDrafts
  onDrafts: (change: (drafts: PhaseDrafts) => PhaseDrafts) => void
  reminder?: string
}) {
  const writes = usePhaseWrites(tenantId, projectId)
  const addition = useRef<HTMLDivElement>(null)
  const [deleting, setDeleting] = useState<ProjectPhase | null>(null)
  // What completing a phase with open tickets says; gone with the next step.
  const [note, setNote] = useState<string | null>(null)

  const setEdit = (phaseId: number, edit: PhaseDrafts['edits'][number] | null) =>
    onDrafts((current) => {
      const edits = { ...current.edits }
      if (edit === null) delete edits[phaseId]
      else edits[phaseId] = edit
      return { ...current, edits }
    })

  const stepTo = (phase: ProjectPhase, to: 'complete' | 'reopen') => {
    setNote(null)
    writes.step.mutate(
      { phaseId: phase.id, to },
      {
        onSuccess: () => {
          if (to !== 'complete') return
          setNote(openTicketsNote(phase.name, totals?.find((total) => total.phaseId === phase.id)))
        },
      },
    )
  }

  // A refusal of a step stands above the list; one of the fields stands at the field.
  const failure = writes.step.error ?? writes.move.error

  return (
    <div className="grid gap-4">
      {failure !== null && <ErrorNotice error={failure} />}
      {note !== null && <WarningNotice>{note}</WarningNotice>}
      {phases.length > 0 && (
        <ol aria-label="Phasen" className="-my-2 divide-y divide-line-subtle">
          {phases.map((phase, index) => (
            <PhaseRow
              key={phase.id}
              tenantId={tenantId}
              projectId={projectId}
              phase={phase}
              first={index === 0}
              last={index === phases.length - 1}
              edit={drafts.edits[phase.id] ?? null}
              onEdit={(edit) => setEdit(phase.id, edit)}
              onMove={(by) => {
                setNote(null)
                writes.move.mutate({ phaseId: phase.id, by })
              }}
              onStep={(to) => stepTo(phase, to)}
              stepping={writes.step.isPending && writes.step.variables?.phaseId === phase.id}
              onDelete={() => {
                writes.remove.reset()
                setDeleting(phase)
              }}
              reminder={reminder}
            />
          ))}
        </ol>
      )}
      {phases.length < PROJECT_PHASES_MAX ? (
        <div ref={addition} className={phases.length > 0 ? 'border-t border-line-subtle pt-4' : ''}>
          <NewPhase
            tenantId={tenantId}
            projectId={projectId}
            form={drafts.added}
            onForm={(added) => onDrafts((current) => ({ ...current, added }))}
            reminder={reminder}
          />
        </div>
      ) : (
        <p className="text-small text-text-secondary">
          Ein Projekt hat höchstens {PROJECT_PHASES_MAX} Phasen.
        </p>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={`Phase «${deleting?.name ?? ''}» löschen?`}
        confirmLabel="Löschen"
        tone="danger"
        onConfirm={() => {
          if (deleting === null) return
          writes.remove.mutate(deleting.id, {
            onSuccess: () => {
              setEdit(deleting.id, null)
              setDeleting(null)
              focusText(addition.current)
            },
          })
        }}
        onCancel={() => setDeleting(null)}
        busy={writes.remove.isPending}
        error={writes.remove.error}
      >
        Die Phase verschwindet aus dem Projekt. Hängen Tickets daran, bleibt sie, bis sie verschoben
        sind.
      </ConfirmDialog>
    </div>
  )
}

/** One phase in the list that changes them: as a line, or as its fields while it is changed. */
function PhaseRow({
  tenantId,
  projectId,
  phase,
  first,
  last,
  edit,
  onEdit,
  onMove,
  onStep,
  stepping,
  onDelete,
  reminder,
}: {
  tenantId: number
  projectId: number
  phase: ProjectPhase
  first: boolean
  last: boolean
  /** Its fields while it is changed, `null` while it is not. */
  edit: PhaseDrafts['edits'][number] | null
  onEdit: (edit: PhaseDrafts['edits'][number] | null) => void
  onMove: (by: -1 | 1) => void
  onStep: (to: 'complete' | 'reopen') => void
  stepping: boolean
  onDelete: () => void
  reminder?: string
}) {
  const line = useRef<HTMLLIElement>(null)
  const writes = usePhaseWrites(tenantId, projectId)
  const editing = edit !== null
  useEditingFocus(line, editing)
  const checks = useFieldErrors(() => (edit === null ? {} : phaseComplaints(edit)), writes.change.error)
  const done = phase.completedAt != null

  if (editing) {
    const changed = isPhaseFormChanged(edit, phase)
    const close = () => {
      writes.change.reset()
      checks.reset()
      onEdit(null)
    }
    const save = () => {
      if (writes.change.isPending) return
      if (!changed) return close()
      writes.change.reset()
      if (!checks.check()) return
      writes.change.mutate({ phaseId: phase.id, edit }, { onSuccess: close })
    }
    return (
      <li ref={line} data-draft={changed || undefined} className="py-3">
        {writes.change.error !== null && !isToldByFields(writes.change.error, PHASE_FORM_FIELDS) && (
          <div className="mb-3">
            <ErrorNotice error={writes.change.error} />
          </div>
        )}
        <PhaseFields
          nameLabel={`Name der Phase «${phase.name}»`}
          form={edit}
          onForm={(form) => onEdit({ ...edit, ...form })}
          errors={checks.errors}
          busy={writes.change.isPending}
          hint={changed ? reminder : undefined}
          onSubmit={save}
          onCancel={close}
        />
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="secondary" onClick={close} disabled={writes.change.isPending}>
            Abbrechen
          </Button>
          <Button onClick={save} busy={writes.change.isPending}>
            Übernehmen
          </Button>
        </div>
      </li>
    )
  }

  const period = phasePeriodText(phase.startDate, phase.endDate)
  return (
    <li ref={line} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <RowOrderButtons
        name={phase.name}
        upDisabled={first}
        downDisabled={last}
        onUp={() => onMove(-1)}
        onDown={() => onMove(1)}
      />
      <PhaseSign phase={phase} />
      <div className="min-w-0 flex-1 basis-40">
        <p className={`text-body break-words ${done ? 'text-text-secondary' : 'font-medium'}`}>
          {phase.name}
        </p>
        <p className="text-small text-text-secondary">
          <span className={stateTone(phase)}>{phaseStateText(phase)}</span>
          {period !== '' && <span className="tabular-nums"> · {period}</span>}
        </p>
      </div>
      <span className="flex shrink-0 items-center gap-1">
        <Button
          variant="secondary"
          onClick={() => onStep(done ? 'reopen' : 'complete')}
          busy={stepping}
          aria-label={done ? `«${phase.name}» wieder öffnen` : `«${phase.name}» abschliessen`}
        >
          {done ? 'Wieder öffnen' : 'Abschliessen'}
        </Button>
        <ActionMenu
          label={`Aktionen zu «${phase.name}»`}
          groups={[
            {
              items: [
                { label: 'Bearbeiten', onSelect: () => onEdit(toPhaseEdit(phase)) },
                { label: 'Löschen', onSelect: onDelete },
              ],
            },
          ]}
        />
      </span>
    </li>
  )
}

/** The fields at the end of the list, for the next phase. Enter in the name adds it. */
function NewPhase({
  tenantId,
  projectId,
  form,
  onForm,
  reminder,
}: {
  tenantId: number
  projectId: number
  form: PhaseForm
  onForm: (form: PhaseForm) => void
  reminder?: string
}) {
  const { add } = usePhaseWrites(tenantId, projectId)
  const checks = useFieldErrors(() => phaseComplaints(form), add.error)
  const typed = isPhaseFormChanged(form, null)
  const field = useRef<HTMLDivElement>(null)

  const submit = () => {
    if (add.isPending) return
    add.reset()
    if (!checks.check()) return
    add.mutate(form, {
      onSuccess: () => {
        checks.reset()
        onForm(EMPTY_PHASE_FORM)
        focusText(field.current)
      },
    })
  }

  return (
    <div ref={field} data-draft={typed || undefined} className="grid gap-3">
      {add.error !== null && !isToldByFields(add.error, PHASE_FORM_FIELDS) && (
        <ErrorNotice error={add.error} />
      )}
      <PhaseFields
        nameLabel="Neue Phase"
        form={form}
        onForm={onForm}
        errors={checks.errors}
        busy={add.isPending}
        hint={typed ? reminder : undefined}
        onSubmit={submit}
        action={
          <Button variant="secondary" onClick={submit} busy={add.isPending}>
            <Plus size={15} aria-hidden />
            Hinzufügen
          </Button>
        }
      />
    </div>
  )
}

/** Name, beginning and end of a phase, in one row where there is room for it. */
function PhaseFields({
  nameLabel,
  form,
  onForm,
  errors,
  busy,
  hint,
  onSubmit,
  onCancel,
  action,
}: {
  nameLabel: string
  form: PhaseForm
  onForm: (form: PhaseForm) => void
  errors: FieldErrors
  busy: boolean
  hint?: string
  onSubmit: () => void
  onCancel?: () => void
  /** A button at the end of the row. */
  action?: ReactNode
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (onCancel !== undefined && isCancelShortcut(event)) {
      // Taken here, so Escape ends the change and does not leave the mask as well.
      event.preventDefault()
      onCancel()
      return
    }
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) {
      return
    }
    event.preventDefault()
    onSubmit()
  }
  return (
    <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
      <TextField
        label={nameLabel}
        value={form.name}
        onChange={(event) => onForm({ ...form, name: event.target.value })}
        onKeyDown={onKeyDown}
        readOnly={busy}
        maxLength={PHASE_NAME_MAX_LENGTH}
        error={errors.name}
        hint={hint}
        required
      />
      <TextField
        label="Beginn"
        type="date"
        value={form.startDate}
        onChange={(event) => onForm({ ...form, startDate: event.target.value })}
        onKeyDown={onKeyDown}
        readOnly={busy}
        error={errors.startDate}
      />
      <TextField
        label="Ende"
        type="date"
        value={form.endDate}
        onChange={(event) => onForm({ ...form, endDate: event.target.value })}
        onKeyDown={onKeyDown}
        readOnly={busy}
        error={errors.endDate}
        tooltip="Ein Datum schliesst die Phase nicht ab. Nach dem Ende gilt sie als überfällig."
      />
      {action !== undefined && <div className="sm:col-span-3 lg:col-span-1 lg:pt-6">{action}</div>}
    </div>
  )
}
