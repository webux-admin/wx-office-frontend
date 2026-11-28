import type { ComponentProps } from 'react'
import type { MasterDataList } from '../lib/types'
import { CodeChoiceField } from './CodeChoiceField'
import { useMasterDataEntries } from './useMasterData'

type MasterDataSelectProps = Omit<ComponentProps<typeof CodeChoiceField>, 'entries'> & {
  /** The tenant whose list is meant; null while none exists yet, which offers nothing. */
  tenantId: number | null
  /** The list, by the path segment it is served under. */
  list: MasterDataList
}

/**
 * A search field over one of the lists the tenant maintains (frontend ADR-0097).
 *
 * <p>Fetches the list itself so a mask only names which one it wants. Several fields over the
 * same list share one request, because they share the query key.
 */
export function MasterDataSelect({ tenantId, list, ...rest }: MasterDataSelectProps) {
  return <CodeChoiceField entries={useMasterDataEntries(tenantId, list)} {...rest} />
}
