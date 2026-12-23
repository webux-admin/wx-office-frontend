import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { ChoiceField } from '../components/ChoiceField'
import { Dialog } from '../components/Dialog'
import { ErrorNotice, LoadingBlock } from '../components/Notice'
import { FormMask } from '../components/FormMask'
import { Panel } from '../components/Panel'
import { SegmentedControl } from '../components/SegmentedControl'
import type { TabItem } from '../components/Tabs'
import { TextAreaField } from '../components/TextAreaField'
import { TextField } from '../components/TextField'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { api } from '../lib/api'
import type { Choice } from '../lib/choices'
import { formatDateTime } from '../lib/format'
import { useRunsModule } from '../lib/modules'
import { originOf } from '../lib/origin'
import {
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_MODULE,
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_PATH,
  PROJECT_REGISTER_PARAM,
  PROJECT_RIGHTS,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TONES,
  PROJECT_STEP_LABELS,
  emptyProjectForm,
  isProjectDeletable,
  isProjectEditable,
  projectComplaint,
  projectContactsUrl,
  projectCustomersUrl,
  projectResponsiblesUrl,
  projectStepUrl,
  projectStepsFrom,
  projectUrl,
  projectsKey,
  projectsUrl,
  toProjectForm,
  toProjectRequest,
  type ProjectForm,
  type ProjectRegister,
  type ProjectStep,
} from '../lib/project'
import { NO_PHASE_DRAFTS, hasPhaseDrafts, type PhaseDrafts } from '../lib/projectPhase'
import { TICKET_MODULE, TICKET_RIGHTS, ticketsKey, withTicketView } from '../lib/ticket'
import { TIMETRACKING_MODULE, TIMETRACKING_RIGHTS } from '../lib/timetracking'
import type { Project, ProjectContact, ProjectCustomer, ProjectResponsible } from '../lib/types'
import { PartnerQuickSearch } from './document/PartnerQuickSearch'
import { partnerLabel, type CustomerHit, type CustomerSource } from './document/partnerSearch'
import { ProjectPhases } from './project/ProjectPhases'
import { ProjectTickets } from './project/ProjectTickets'
import { ProjectTimes } from './project/ProjectTimes'
import { useProjectPhases } from './project/usePhaseWrites'
import { focusDraft } from './ticket/draftFocus'

/** The choice «Kundenprojekt / Internes Projekt» (backend ADR-0211). */
type ProjectKind = 'customer' | 'internal'

const PROJECT_KINDS: readonly { value: ProjectKind; label: string }[] = [
  { value: 'customer', label: 'Kundenprojekt' },
  { value: 'internal', label: 'Internes Projekt' },
]

/**
 * One project, new or stored: its customer, the people on it, its period.
 *
 * <p>A stored project gets the register «Zeiten» when the tenant runs the time tracking and the
 * session holds `TIME_READ` (#126), and the register «Tickets» with the ticket module and
 * `TICKET_READ` (#189) — each on its own. With neither it has no register strip at all.
 *
 * <p>«Kundenprojekt / Internes Projekt» decides whether customer and contact person are asked
 * for. An internal project may get a customer at any time; a customer project turns internal
 * only while it is open, so the choice is locked on one that has started. Times on it still
 * refuse it with 409, in the words of the time tracking (backend ADR-0211).
 *
 * <p>A stored project shows its «Phasen» above the fields of «Stammdaten» (#193). They are saved
 * one by one and not with «Speichern»; what is typed into one belongs to the mask all the same, so
 * leaving asks one question, and «Speichern» keeps the mask open while a phase is still typed.
 */
export function ProjectPage() {
  return (
    <RequireTenant permission={PROJECT_RIGHTS.read} module={PROJECT_MODULE}>
      {(tenantId) => <ProjectLoader tenantId={tenantId} />}
    </RequireTenant>
  )
}

function ProjectLoader({ tenantId }: { tenantId: number }) {
  const { id } = useParams()
  const creating = id === 'neu'

  const project = useQuery({
    queryKey: [...projectsKey(tenantId), 'one', id],
    queryFn: () => api.get<Project>(projectUrl(tenantId, id ?? '')),
    enabled: !creating && id !== undefined,
  })

  if (creating) return <ProjectMask tenantId={tenantId} project={null} />
  if (project.isPending) return <LoadingBlock label="Projekt wird geladen" />
  if (project.error) {
    return (
      <div className="p-8">
        <ErrorNotice error={project.error} />
      </div>
    )
  }
  // Keyed by the record, so opening another project resets the mask instead of carrying
  // values over.
  return <ProjectMask key={project.data.id} tenantId={tenantId} project={project.data} />
}

function ProjectMask({ tenantId, project }: { tenantId: number; project: Project | null }) {
  const { can } = useAuth()
  const runs = useRunsModule()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { state: arrival } = useLocation()
  const origin = originOf(arrival, { from: PROJECT_PATH, label: 'Projekte' })

  const stored = project ? toProjectForm(project) : emptyProjectForm()
  const [form, setForm] = useState<ProjectForm>(stored)
  const [complaint, setComplaint] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  // A ticket opened from the register «Tickets» leads back to it. Read once on arrival: the
  // registers do not live in the address.
  const [params, setParams] = useSearchParams()
  const [chosen, setChosen] = useState(() => params.get(PROJECT_REGISTER_PARAM))
  const openRegister = (next: ProjectRegister) => {
    setChosen(next)
    if (!params.has(PROJECT_REGISTER_PARAM)) return
    // The view of the tickets stands beside their register and goes with it.
    const updated = withTicketView(params, null)
    updated.delete(PROJECT_REGISTER_PARAM)
    setParams(updated, { replace: true, state: arrival })
  }
  const mayWrite = can(PROJECT_RIGHTS.write)
  // The times belong to the time tracking: without its switch there is nothing to read, and
  // without TIME_READ the times of everybody are not the session's to see (OR Art. 328b).
  const showsTimes =
    project !== null && runs(TIMETRACKING_MODULE) && can(TIMETRACKING_RIGHTS.read)
  const showsTickets = project !== null && runs(TICKET_MODULE) && can(TICKET_RIGHTS.read)
  const registers: TabItem<ProjectRegister>[] = [{ id: 'stammdaten', label: 'Stammdaten' }]
  if (showsTickets) registers.push({ id: 'tickets', label: 'Tickets' })
  if (showsTimes) registers.push({ id: 'zeiten', label: 'Zeiten' })
  // An address can name a register this session does not get, or none that exists.
  const register = registers.find((entry) => entry.id === chosen)?.id ?? 'stammdaten'
  // An archived project is read only, also for whoever may write: it is taken out of the
  // archive first, and the backend refuses a change before that with 409.
  const editable = mayWrite && (project === null || isProjectEditable(project.status))
  // The backend refuses a started customer project that turns internal; the lock says so first.
  const keepsCustomer = project !== null && project.partnerId != null && project.status !== 'OPEN'
  const set = <K extends keyof ProjectForm>(field: K, value: ProjectForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }))

  // The phases are saved on their own; what is typed into one is kept here, so leaving the mask
  // asks one question for everything on it (frontend ADR-0129).
  const phases = useProjectPhases(tenantId, project?.id ?? null)
  const [phasesEditing, setPhasesEditing] = useState(false)
  const [phaseDrafts, setPhaseDrafts] = useState<PhaseDrafts>(NO_PHASE_DRAFTS)
  const unsentPhases = editable && hasPhaseDrafts(phaseDrafts, phases.data ?? [])
  // Said at the field that kept the mask open, until somebody types on.
  const [reminder, setReminder] = useState<string | undefined>(undefined)
  // The field is on screen only once «Stammdaten» shows again.
  const [pointing, setPointing] = useState(0)
  useEffect(() => {
    if (pointing > 0) focusDraft()
  }, [pointing])
  const changePhaseDrafts = (next: (drafts: PhaseDrafts) => PhaseDrafts) => {
    setReminder(undefined)
    setPhaseDrafts(next)
  }
  /** Keeps the mask where it is and points at the phase that is typed and not saved. */
  const stay = (said: string) => {
    setReminder(said)
    openRegister('stammdaten')
    setPhasesEditing(true)
    setPointing((count) => count + 1)
  }
  const finishPhases = () => {
    if (unsentPhases) return stay('Diese Phase ist noch nicht gespeichert.')
    setPhasesEditing(false)
    setPhaseDrafts(NO_PHASE_DRAFTS)
    setReminder(undefined)
  }

  const save = useMutation({
    mutationFn: () => {
      const body = toProjectRequest(form)
      return project
        ? api.put<Project>(projectUrl(tenantId, project.id), body)
        : api.post<Project>(projectsUrl(tenantId), body)
    },
    // Saving finishes the mask and gives way to the list it came from. Replaced instead of
    // pushed: a saved mask is not a place to return to with the back button. A phase that is
    // typed and not saved is neither saved unasked nor thrown away: it keeps the mask open.
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: projectsKey(tenantId) })
      // Every row of a ticket names its project.
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
      if (unsentPhases) {
        setForm(toProjectForm(saved))
        stay('Das Projekt ist gespeichert, diese Phase noch nicht.')
        return
      }
      void navigate(origin.from, { replace: true })
    },
  })

  // A step changes the status and nothing else: the mask stays open on the same project, and
  // what was typed but not saved stays in the fields.
  const step = useMutation({
    mutationFn: (next: ProjectStep) =>
      api.post<Project>(projectStepUrl(tenantId, project?.id ?? 0, next), {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsKey(tenantId) })
      // Tickets of an archived project can only be read, and the server says so per ticket.
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
    },
  })

  const remove = useMutation({
    mutationFn: () => api.delete<void>(projectUrl(tenantId, project?.id ?? 0)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsKey(tenantId) })
      void navigate(origin.from, { replace: true })
    },
  })

  const dirty = JSON.stringify(form) !== JSON.stringify(stored)

  const submit = () => {
    if (!dirty && unsentPhases) return stay('Diese Phase ist noch nicht gespeichert.')
    const problem = projectComplaint(form)
    setComplaint(problem)
    if (!problem) {
      save.mutate()
      return
    }
    // The complaint is about a field of the project; that register has to be open to fix it.
    openRegister('stammdaten')
  }

  // Stands above the registers, not in one: a step is pressed in the header from either, and
  // its refusal — «12.50 Std. sind noch nicht abgerechnet.» — must be read where it was pressed.
  const failure = save.error ?? step.error ?? (complaint === null ? null : new Error(complaint))

  return (
    <FormMask
      title={project ? project.name : 'Neues Projekt'}
      back={{ to: origin.from, label: origin.label }}
      subtitle={
        project ? (
          <span className="flex items-center gap-2">
            <span className="font-mono text-small">{project.projectNumber}</span>
            <Badge tone={PROJECT_STATUS_TONES[project.status]}>
              {PROJECT_STATUS_LABELS[project.status]}
            </Badge>
          </span>
        ) : (
          'Die Projektnummer wird beim Speichern vergeben.'
        )
      }
      actions={
        <>
          {project && mayWrite && isProjectDeletable(project.status) && (
            <Button variant="secondary" onClick={() => setDeleting(true)}>
              Löschen
            </Button>
          )}
          {project &&
            mayWrite &&
            projectStepsFrom(project.status).map((next) => (
              <Button
                key={next}
                variant="secondary"
                onClick={() => step.mutate(next)}
                busy={step.isPending && step.variables === next}
                disabled={step.isPending}
              >
                {PROJECT_STEP_LABELS[next]}
              </Button>
            ))}
          {editable && (
            <Button onClick={submit} busy={save.isPending} shortcut>
              Speichern
            </Button>
          )}
        </>
      }
      dirty={dirty || unsentPhases}
      onSubmit={editable && !save.isPending ? submit : undefined}
      tabs={
        registers.length > 1
          ? { items: registers, active: register, onChange: openRegister }
          : undefined
      }
    >
      <>
        {failure !== null && (
          <div className="mb-6" aria-live="polite">
            <ErrorNotice error={failure} />
          </div>
        )}

        {project && !isProjectEditable(project.status) && (
          <p className="mb-6 rounded-[var(--radius-md)] border border-line-subtle bg-surface px-4 py-3 text-body text-text-secondary">
            Dieses Projekt ist archiviert und lässt sich nur noch lesen.
            {mayWrite ? ' Zum Bearbeiten zuerst aus dem Archiv holen.' : ''}
          </p>
        )}

        {project !== null && register === 'tickets' ? (
          <ProjectTickets tenantId={tenantId} project={project} />
        ) : project !== null && register === 'zeiten' ? (
          <ProjectTimes tenantId={tenantId} project={project} />
        ) : (
          <>
            {project !== null && (
              <ProjectPhases
                tenantId={tenantId}
                project={project}
                editable={editable}
                editing={phasesEditing}
                onEditing={setPhasesEditing}
                drafts={phaseDrafts}
                onDrafts={changePhaseDrafts}
                reminder={reminder}
                onFinish={finishPhases}
              />
            )}
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="Projekt">
                <div className="grid gap-4">
                  <TextField
                    label="Name"
                    value={form.name}
                    onChange={(event) => set('name', event.target.value)}
                    maxLength={PROJECT_NAME_MAX_LENGTH}
                    disabled={!editable}
                    required
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      label="Start"
                      type="date"
                      value={form.startDate}
                      onChange={(event) => set('startDate', event.target.value)}
                      disabled={!editable}
                    />
                    <TextField
                      label="Ende"
                      type="date"
                      value={form.endDate}
                      onChange={(event) => set('endDate', event.target.value)}
                      disabled={!editable}
                      tooltip="Leer lassen, solange das Ende offen ist."
                    />
                  </div>
                  <TextAreaField
                    label="Beschreibung"
                    value={form.description}
                    onChange={(event) => set('description', event.target.value)}
                    maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
                    rows={5}
                    disabled={!editable}
                  />
                </div>
              </Panel>

              <Panel title="Beteiligte">
                <div className="grid gap-4">
                  <div>
                    <SegmentedControl
                      label="Art"
                      options={PROJECT_KINDS}
                      value={form.internal ? 'internal' : 'customer'}
                      // An internal project has nobody to talk to at a customer: both go along.
                      // Back to a customer project, the stored customer comes back with them.
                      onChange={(kind) =>
                        setForm((current) => ({
                          ...current,
                          internal: kind === 'internal',
                          partnerId: kind === 'internal' ? '' : stored.partnerId,
                          contactPersonId: kind === 'internal' ? '' : stored.contactPersonId,
                        }))
                      }
                      disabled={!editable || keepsCustomer}
                    />
                    {(form.internal || (editable && keepsCustomer)) && (
                      <p className="mt-1.5 text-small text-text-secondary">
                        {form.internal
                          ? 'Ohne Kunde und ohne Kontaktperson. Zeit darauf ist nie verrechenbar.'
                          : 'Intern wird nur ein offenes Projekt.'}
                      </p>
                    )}
                  </div>
                  {!form.internal && (
                    <>
                      <CustomerChoice
                        tenantId={tenantId}
                        partnerId={form.partnerId}
                        knownName={project?.customerName ?? null}
                        disabled={!editable}
                        // Another customer has other people: a contact chosen for the last one
                        // would be refused by the backend, so it goes with the customer.
                        onChange={(partnerId) =>
                          setForm((current) => ({ ...current, partnerId, contactPersonId: '' }))
                        }
                      />
                      <ContactChoice
                        tenantId={tenantId}
                        partnerId={form.partnerId}
                        contactPersonId={form.contactPersonId}
                        disabled={!editable}
                        onChange={(contactPersonId) => set('contactPersonId', contactPersonId)}
                      />
                    </>
                  )}
                  <ResponsibleChoice
                    tenantId={tenantId}
                    responsibleUserId={form.responsibleUserId}
                    storedUserId={project?.responsibleUserId ?? null}
                    disabled={!editable}
                    onChange={(responsibleUserId) => set('responsibleUserId', responsibleUserId)}
                  />
                </div>
              </Panel>
            </div>

            {project && (
              <p className="mt-6 text-small text-text-tertiary">
                Angelegt {formatDateTime(project.createdAt)}
                {project.createdBy ? ` von ${project.createdBy}` : ''}
                {project.changedAt ? ` · geändert ${formatDateTime(project.changedAt)}` : ''}
                {project.changedBy ? ` von ${project.changedBy}` : ''}
              </p>
            )}
          </>
        )}
      </>

      {project && (
        <Dialog
          open={deleting}
          onClose={() => setDeleting(false)}
          title={`${project.projectNumber} löschen?`}
          description="Das Projekt verschwindet ganz. Seine Nummer wird nicht wieder vergeben."
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeleting(false)}>
                Abbrechen
              </Button>
              <Button variant="danger" onClick={() => remove.mutate()} busy={remove.isPending}>
                Löschen
              </Button>
            </>
          }
        >
          {remove.error !== null && <ErrorNotice error={remove.error} />}
        </Dialog>
      )}
    </FormMask>
  )
}

/**
 * The customers the project form may choose from: the lookup of the project module, so
 * maintaining projects needs no partner right (backend ADR-0130).
 *
 * @param tenantId the tenant
 * @returns at most twenty active customers per term, by name
 */
function projectCustomerSource(tenantId: number): CustomerSource<CustomerHit> {
  return {
    key: [...projectsKey(tenantId), 'customers'],
    load: async (term) => {
      const found = await api.get<ProjectCustomer[]>(projectCustomersUrl(tenantId, term))
      return found.map((customer) => ({
        id: customer.partnerId,
        partnerNumber: customer.partnerNumber,
        name: customer.name,
      }))
    },
  }
}

/**
 * The customer of the project: one field that searches as it is typed into and takes a hit
 * over, the same type-ahead the documents use.
 *
 * <p>Typing gives the chosen customer up, so the field never shows one name while the
 * project holds another. A customer deactivated since stays on the project until somebody
 * types another.
 */
function CustomerChoice({
  tenantId,
  partnerId,
  knownName,
  disabled,
  onChange,
}: {
  tenantId: number
  partnerId: string
  knownName: string | null
  disabled: boolean
  onChange: (partnerId: string) => void
}) {
  const [term, setTerm] = useState(
    partnerId === '' ? '' : (knownName ?? `Kunde ${partnerId}`),
  )

  return (
    <PartnerQuickSearch
      source={projectCustomerSource(tenantId)}
      term={term}
      onTerm={(next) => {
        setTerm(next)
        if (partnerId !== '') onChange('')
      }}
      chosen={partnerId !== ''}
      onChoose={(customer) => {
        setTerm(partnerLabel(customer))
        onChange(String(customer.id))
      }}
      chosenHint="Tippen sucht einen anderen Kunden."
      emptyHint="Es gibt noch keinen aktiven Kunden. Ein Kundenprojekt braucht einen."
      disabled={disabled}
    />
  )
}

/** Whom to talk to at the customer; the people of the chosen customer only. */
function ContactChoice({
  tenantId,
  partnerId,
  contactPersonId,
  disabled,
  onChange,
}: {
  tenantId: number
  partnerId: string
  contactPersonId: string
  disabled: boolean
  onChange: (contactPersonId: string) => void
}) {
  const chosenId = partnerId === '' ? null : Number(partnerId)
  const contacts = useQuery({
    queryKey: [...projectsKey(tenantId), 'contacts', chosenId],
    queryFn: () => api.get<ProjectContact[]>(projectContactsUrl(tenantId, chosenId ?? 0)),
    enabled: chosenId !== null,
  })
  const people = contacts.data ?? []
  const choices: Choice[] = [
    { value: '', label: 'Keine', quiet: true },
    ...people.map((person) => ({ value: String(person.contactId), label: person.name })),
  ]

  return (
    <ChoiceField
      label="Kontaktperson"
      choices={choices}
      value={contactPersonId}
      onChoose={onChange}
      placeholder="Keine"
      disabled={disabled || chosenId === null}
      hint={
        chosenId === null
          ? 'Zuerst einen Kunden wählen.'
          : contacts.isSuccess && people.length === 0
            ? 'Bei diesem Kunden ist keine Kontaktperson erfasst.'
            : undefined
      }
    />
  )
}

/**
 * Who runs the project here.
 *
 * <p>Deactivated users are not offered — except the one the project already names, who
 * stays chosen until somebody picks another.
 */
function ResponsibleChoice({
  tenantId,
  responsibleUserId,
  storedUserId,
  disabled,
  onChange,
}: {
  tenantId: number
  responsibleUserId: string
  storedUserId: number | null
  disabled: boolean
  onChange: (responsibleUserId: string) => void
}) {
  const users = useQuery({
    queryKey: [...projectsKey(tenantId), 'responsibles'],
    queryFn: () => api.get<ProjectResponsible[]>(projectResponsiblesUrl(tenantId)),
  })
  const offered = (users.data ?? []).filter(
    (user) => user.active || user.userId === storedUserId,
  )
  const choices: Choice[] = [
    { value: '', label: 'Noch niemand', quiet: true },
    ...offered.map((user) => ({
      value: String(user.userId),
      label: user.active ? user.name : `${user.name} (deaktiviert)`,
      quiet: !user.active,
    })),
  ]

  return (
    <ChoiceField
      label="Verantwortlich"
      choices={choices}
      value={responsibleUserId}
      onChoose={onChange}
      placeholder="Noch niemand"
      disabled={disabled}
    />
  )
}
