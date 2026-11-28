import type { ComponentProps } from 'react'
import { CodeChoiceField } from './CodeChoiceField'
import { usePaymentTerms } from './useMasterData'

type PaymentTermSelectProps = Omit<ComponentProps<typeof CodeChoiceField>, 'entries'> & {
  /** The tenant whose terms are meant; null while none exists yet, which offers nothing. */
  tenantId: number | null
}

/**
 * A search field over the payment terms of the tenant (frontend ADR-0097).
 *
 * <p>The terms live in tables of their own rather than in the generic selection lists,
 * because a term is more than a name: it carries a period, a basis and up to three discount
 * stages. For choosing one none of that matters, so this shares {@link CodeChoiceField} with
 * the other lists.
 */
export function PaymentTermSelect({ tenantId, ...rest }: PaymentTermSelectProps) {
  return <CodeChoiceField entries={usePaymentTerms(tenantId).data ?? []} {...rest} />
}
