import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/useAuth'
import {
  NO_INVOICE_RUN_MEMORY,
  invoiceRunMemoryKey,
  type InvoiceRunMemory,
} from '../../lib/invoiceRun'

/**
 * What this session issued in runs and has not sent yet, and which drafts the monthly invoices hold
 * back — over the screens, per tenant and user.
 *
 * <p>In the cache of the queries and not in the state of a screen: a link out of a result unmounts
 * the screen, and what it had issued would be gone with it. Nothing is asked of the server; a
 * reload starts with nothing.
 *
 * @param tenantId the tenant
 * @returns the memory, and how to change it
 */
export function useInvoiceRunMemory(tenantId: number): {
  memory: InvoiceRunMemory
  remember: (change: (memory: InvoiceRunMemory) => InvoiceRunMemory) => void
} {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const queryKey = invoiceRunMemoryKey(tenantId, user?.userId)
  const { data } = useQuery({
    queryKey,
    queryFn: () =>
      queryClient.getQueryData<InvoiceRunMemory>(queryKey) ?? NO_INVOICE_RUN_MEMORY,
    initialData: NO_INVOICE_RUN_MEMORY,
    staleTime: Infinity,
    gcTime: Infinity,
  })
  return {
    memory: data,
    remember: (change) =>
      queryClient.setQueryData<InvoiceRunMemory>(queryKey, (before) =>
        change(before ?? NO_INVOICE_RUN_MEMORY),
      ),
  }
}
