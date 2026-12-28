import { useState, type Ref } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LookupField, MarkedText } from '../../components/LookupField'
import { api } from '../../lib/api'
import {
  ticketProjectKey,
  ticketProjectLabel,
  ticketProjectsUrl,
  ticketsKey,
} from '../../lib/ticket'
import type { TicketProjectChoice } from '../../lib/types'
import { ticketProjectQuery } from './ticketProjectQuery'

/** A project a screen knows by name already. */
export type NamedProject = { projectId: number; label: string }

/**
 * The project of a ticket, or of the filter: a field that searches number, name and customer as
 * it is typed into.
 *
 * <p>The chosen project holds until another one is taken or the field is emptied. Leaving the
 * field gives the typing up, so it never shows a word the form does not mean.
 *
 * @param projectId the chosen project, `null` for none
 * @param known what the chosen project is called, where the ticket says it already; otherwise the
 *   field asks for it, as for a filter that came with the address
 * @param partnerId offer only the projects of this customer, `null` for those of everybody
 * @param takingNew offer only projects that take a new ticket
 */
export function TicketProjectField({
  tenantId,
  projectId,
  known,
  partnerId = null,
  takingNew,
  onChange,
  required,
  disabled,
  error,
  placeholder = 'Nummer, Name oder Kunde',
  inputRef,
}: {
  tenantId: number
  projectId: number | null
  known?: NamedProject
  partnerId?: number | null
  takingNew: boolean
  onChange: (projectId: number | null) => void
  required?: boolean
  disabled?: boolean
  error?: string
  placeholder?: string
  inputRef?: Ref<HTMLInputElement>
}) {
  const queryClient = useQueryClient()
  // What was typed since a project was taken; null while the field shows the chosen one.
  const [typed, setTyped] = useState<string | null>(null)
  const isKnown = known !== undefined && known.projectId === projectId

  const chosen = useQuery({
    ...ticketProjectQuery(tenantId, projectId),
    enabled: projectId !== null && !isKnown,
  })

  const nameOf = () => {
    if (projectId === null) return ''
    if (isKnown) return known.label
    if (chosen.data !== undefined) return ticketProjectLabel(chosen.data)
    // Gone since, or not to be read: the filter still holds it, so the field must not look empty.
    return chosen.isError ? `Projekt ${projectId}` : ''
  }

  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setTyped(null)
      }}
    >
      <LookupField<TicketProjectChoice>
        label="Projekt"
        term={typed ?? nameOf()}
        onTerm={(next) => {
          setTyped(next)
          if (next === '' && projectId !== null) onChange(null)
        }}
        chosen={typed === null && projectId !== null}
        onChoose={(hit) => {
          queryClient.setQueryData(ticketProjectKey(tenantId, hit.projectId), hit)
          setTyped(null)
          onChange(hit.projectId)
        }}
        queryKey={[...ticketsKey(tenantId), 'projects', takingNew, partnerId]}
        load={(term) =>
          api.get<TicketProjectChoice[]>(ticketProjectsUrl(tenantId, term, takingNew, partnerId))
        }
        keyOf={(hit) => hit.projectId}
        renderHit={(hit, term) => (
          <>
            <span className="shrink-0 font-mono text-small text-text-tertiary">
              <MarkedText text={hit.projectNumber} term={term} />
            </span>
            <span className="min-w-0 truncate text-body text-text-primary">
              <MarkedText text={hit.name} term={term} />
              {partnerId === null && (
                <span className="text-text-tertiary">{` · ${hit.customerName ?? 'intern'}`}</span>
              )}
            </span>
          </>
        )}
        listLabel="Projekte"
        emptyText={
          partnerId !== null
            ? `Dieser Kunde hat kein ${takingNew ? 'offenes oder aktives ' : ''}Projekt.`
            : takingNew
              ? 'Es gibt kein offenes oder aktives Projekt.'
              : 'Es gibt noch keine Projekte.'
        }
        failureText="Die Projekte konnten nicht geladen werden."
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        error={error}
        inputRef={inputRef}
      />
    </div>
  )
}
