import { useQuery } from '@tanstack/react-query'
import { ErrorNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { Spinner } from '../../components/Spinner'
import { api } from '../../lib/api'
import {
  includedTimeStandingKey,
  includedTimeStandingText,
  includedTimeStandingUrl,
} from '../../lib/contract'
import type { Contract, ContractIncludedTimeStanding } from '../../lib/types'

/**
 * Where the time the positions of a contract include stands in the period running today: what
 * billings used and what open time is not billed yet. Text only, no traffic light, the way the
 * service level values are shown (backend ADR-0146, ADR-0176).
 *
 * <p>The time tracking answers, because the contract module does not know the times; the page
 * shows this only while the tenant runs the time tracking.
 */
export function ContractIncludedTime({
  tenantId,
  contract,
}: {
  tenantId: number
  contract: Contract
}) {
  const standings = useQuery({
    queryKey: includedTimeStandingKey(tenantId, contract.partnerId),
    queryFn: () =>
      api.get<ContractIncludedTimeStanding[]>(
        includedTimeStandingUrl(tenantId, contract.partnerId),
      ),
  })
  const own = (standings.data ?? []).filter((standing) => standing.contractId === contract.id)

  return (
    <Panel
      title="Enthaltene Zeit"
      description="Was die Positionen in der laufenden Periode enthalten, wie die Zeiterfassung es abgerechnet hat."
    >
      {standings.isPending ? (
        <Spinner label="Enthaltene Zeit wird geladen" showLabel />
      ) : standings.error ? (
        <ErrorNotice error={standings.error} />
      ) : own.length === 0 ? (
        <p className="text-body text-text-secondary">
          Heute läuft keine Periode mit enthaltener Zeit.
        </p>
      ) : (
        <ul className="grid gap-2 text-body" aria-label="Enthaltene Zeit der laufenden Periode">
          {own.map((standing) => (
            <li key={`${standing.positionKey}-${standing.periodStart}`} className="grid gap-0.5">
              <span className="font-medium">{standing.positionTitle}</span>
              <span className="text-text-secondary">{includedTimeStandingText(standing)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
