import { useState, type Ref } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LookupField, MarkedText } from '../../components/LookupField'
import { api } from '../../lib/api'
import {
  ticketCustomerKey,
  ticketCustomerUrl,
  ticketCustomersUrl,
  ticketsKey,
} from '../../lib/ticket'
import type { TicketCustomerChoice } from '../../lib/types'

/**
 * The customer of a ticket, or of the filter: a field that searches number and name as it is typed
 * into, like {@link TicketProjectField}.
 *
 * @param partnerId the chosen customer, `null` for none
 * @param known what the chosen customer is called, where the ticket or its project says it
 *   already; otherwise the field asks for it
 */
export function TicketCustomerField({
  tenantId,
  partnerId,
  known,
  onChange,
  required,
  disabled,
  error,
  placeholder = 'Nummer oder Name',
  inputRef,
}: {
  tenantId: number
  partnerId: number | null
  known?: { partnerId: number; label: string }
  onChange: (partnerId: number | null) => void
  required?: boolean
  disabled?: boolean
  error?: string
  placeholder?: string
  inputRef?: Ref<HTMLInputElement>
}) {
  const queryClient = useQueryClient()
  // What was typed since a customer was taken; null while the field shows the chosen one.
  const [typed, setTyped] = useState<string | null>(null)
  const isKnown = known !== undefined && known.partnerId === partnerId

  const chosen = useQuery({
    queryKey: ticketCustomerKey(tenantId, partnerId),
    queryFn: () => api.get<TicketCustomerChoice>(ticketCustomerUrl(tenantId, partnerId ?? 0)),
    enabled: partnerId !== null && !isKnown,
  })

  const nameOf = () => {
    if (partnerId === null) return ''
    if (isKnown) return known.label
    if (chosen.data !== undefined) return chosen.data.name
    // Gone since: the filter still holds it, so the field must not look empty.
    return chosen.isError ? `Kunde ${partnerId}` : ''
  }

  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setTyped(null)
      }}
    >
      <LookupField<TicketCustomerChoice>
        label="Kunde"
        term={typed ?? nameOf()}
        onTerm={(next) => {
          setTyped(next)
          if (next === '' && partnerId !== null) onChange(null)
        }}
        chosen={typed === null && partnerId !== null}
        onChoose={(hit) => {
          queryClient.setQueryData(ticketCustomerKey(tenantId, hit.partnerId), hit)
          setTyped(null)
          onChange(hit.partnerId)
        }}
        queryKey={[...ticketsKey(tenantId), 'customers']}
        load={(term) => api.get<TicketCustomerChoice[]>(ticketCustomersUrl(tenantId, term))}
        keyOf={(hit) => hit.partnerId}
        renderHit={(hit, term) => (
          <>
            <span className="shrink-0 font-mono text-small text-text-tertiary">
              <MarkedText text={hit.partnerNumber} term={term} />
            </span>
            <span className="min-w-0 truncate text-body text-text-primary">
              <MarkedText text={hit.name} term={term} />
            </span>
          </>
        )}
        listLabel="Kunden"
        emptyText="Es gibt noch keine aktiven Kunden."
        failureText="Die Kunden konnten nicht geladen werden."
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        error={error}
        inputRef={inputRef}
      />
    </div>
  )
}
