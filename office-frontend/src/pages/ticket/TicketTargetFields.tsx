import { useState, type Ref } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { FieldErrors } from '../../lib/fieldErrors'
import { useRunsModule } from '../../lib/modules'
import { PROJECT_MODULE } from '../../lib/project'
import { ticketProjectLabel, type TicketForm } from '../../lib/ticket'
import type { TicketRow } from '../../lib/types'
import { TicketCustomerField } from './TicketCustomerField'
import { TicketProjectField } from './TicketProjectField'
import { ticketProjectQuery } from './ticketProjectQuery'

/** What a stored ticket says about its customer and its project. */
type NamedTarget = Pick<
  TicketRow,
  'partnerId' | 'customerName' | 'projectId' | 'projectNumber' | 'projectName'
>

/**
 * «Kunde» and «Projekt» of a ticket: whom it is for, and where that work is a project, which one
 * (backend ADR-0222, frontend ADR-0132).
 *
 * <p><b>With a project the customer is the one of the project.</b> The form then holds the project
 * only, and «Kunde» shows whose it is: taking a project fills the customer in, taking another
 * customer gives the project up, and emptying the project keeps the customer. On an internal
 * project there is none, and the field says so instead of asking for one.
 *
 * <p>Once there is a customer, «Projekt» offers the projects of that customer only.
 *
 * @param known what the stored ticket says, so nothing has to be asked to show it
 * @param onChange takes customer, project and phase together: a phase belongs to its project
 */
export function TicketTargetFields({
  tenantId,
  form,
  known,
  onChange,
  errors,
  disabled,
  customerRef,
}: {
  tenantId: number
  form: Pick<TicketForm, 'partnerId' | 'projectId'>
  known?: NamedTarget
  onChange: (change: Pick<TicketForm, 'partnerId' | 'projectId' | 'phaseId'>) => void
  errors: FieldErrors
  disabled?: boolean
  customerRef?: Ref<HTMLInputElement>
}) {
  const runsProjects = useRunsModule()(PROJECT_MODULE)
  const { projectId } = form
  // The field goes away with the module, but never under the hand that empties it.
  const [hadProject] = useState(projectId !== null)
  const isKnown = known !== undefined && projectId !== null && known.projectId === projectId
  const project = useQuery({
    ...ticketProjectQuery(tenantId, projectId),
    enabled: projectId !== null && !isKnown,
  })
  const customer = isKnown ? known : project.data
  const partnerId = projectId === null ? form.partnerId : (customer?.partnerId ?? null)
  const internal = projectId !== null && customer !== undefined && partnerId === null
  const names = [known, project.data].flatMap((named) =>
    named?.partnerId != null && named.customerName
      ? [{ partnerId: named.partnerId, label: named.customerName }]
      : [],
  )

  return (
    <>
      <TicketCustomerField
        tenantId={tenantId}
        partnerId={partnerId}
        known={names.find((named) => named.partnerId === partnerId)}
        onChange={(chosen) => {
          if (chosen === partnerId) return
          onChange({ partnerId: chosen, projectId: null, phaseId: null })
        }}
        placeholder={internal ? 'Internes Projekt, kein Kunde' : undefined}
        required={!internal}
        disabled={disabled}
        error={errors.partnerId}
        inputRef={customerRef}
      />
      {(runsProjects || hadProject || projectId !== null) && (
        <TicketProjectField
          tenantId={tenantId}
          projectId={projectId}
          known={
            isKnown
              ? {
                  projectId,
                  label: ticketProjectLabel({
                    projectNumber: known.projectNumber,
                    name: known.projectName,
                  }),
                }
              : undefined
          }
          partnerId={partnerId}
          takingNew
          onChange={(chosen) =>
            onChange({ partnerId: chosen === null ? partnerId : null, projectId: chosen, phaseId: null })
          }
          placeholder="Ohne Projekt"
          error={errors.projectId}
          disabled={disabled}
        />
      )}
    </>
  )
}
