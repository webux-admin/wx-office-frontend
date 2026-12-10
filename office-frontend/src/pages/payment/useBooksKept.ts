import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import {
  ACCOUNTING_MODULE,
  ACCOUNTING_RIGHTS,
  accountingSettingsKey,
  accountingSettingsUrl,
  fetchSystemKeys,
  systemKeysKey,
} from '../../lib/accounting'
import { useRunsModule } from '../../lib/modules'
import type { AccountingSettings } from '../../lib/types'
import { useAuth } from '../../auth/useAuth'
import type { BooksKept } from './moneyAccount'

/**
 * What a money dialog knows about the books, and how it may ask for the account.
 *
 * <p>Only a session that may read the chart reads the settings — the endpoint runs on
 * `ACCOUNTING_READ` — and only where the module runs; everybody else gets `books` absent, and
 * the server says whether the account was required (backend ADR-0194).
 *
 * @param tenantId the tenant
 * @returns `shown`, whether a money account belongs in the mask at all; `picks`, whether it is
 *   chosen from the chart or typed; `books`, the changeover day and the currency where known
 */
export function useBooksKept(tenantId: number): {
  shown: boolean
  picks: boolean
  books: BooksKept | undefined
} {
  const { can } = useAuth()
  const runs = useRunsModule()
  const shown = runs(ACCOUNTING_MODULE)
  const picks = shown && can(ACCOUNTING_RIGHTS.read)
  const settings = useQuery({
    queryKey: accountingSettingsKey(tenantId),
    queryFn: () => api.get<AccountingSettings>(accountingSettingsUrl(tenantId)),
    enabled: picks,
  })
  return { shown, picks, books: picks ? settings.data : undefined }
}

/** The system key of 2030 «Erhaltene Anzahlungen», as the backend names it. */
const ADVANCES_KEY = 'ERHALTENE_ANZAHLUNGEN'

/**
 * Whether 2030 «Erhaltene Anzahlungen» has an account, which decides whether a refund books.
 *
 * <p>Asked only where it is needed — on a refund, by a session that may read the chart, since
 * the system keys run on `ACCOUNTING_READ` as the settings do.
 *
 * @param tenantId the tenant
 * @param enabled  whether to ask at all, from `useBooksKept`'s `picks` and the kind of use
 * @returns true or false once known; absent while unknown or not asked
 */
export function useAdvancesAssigned(tenantId: number, enabled: boolean): boolean | undefined {
  const keys = useQuery({
    queryKey: systemKeysKey(tenantId),
    queryFn: () => fetchSystemKeys(tenantId),
    enabled,
  })
  if (!enabled || keys.data === undefined) return undefined
  return keys.data.some((key) => key.key === ADVANCES_KEY && key.account !== undefined)
}
