import type { ReactNode } from 'react'
import { TextField } from '../../components/TextField'
import { AccountField } from '../accounting/AccountField'

/**
 * «Geldkonto»: the account of the chart money landed on or left from (backend ADR-0194).
 *
 * <p><b>Chosen from the chart where the session may read it, typed where it may not.</b>
 * Recording a payment does not need the accounting rights, but where the money books it needs
 * its account all the same — so whoever records without seeing the chart types the number, and
 * the server says whether it exists.
 *
 * <p>An empty field reads «– nicht buchen –» only where nothing would be booked: where the
 * money books, the field is required and has no empty choice.
 *
 * @param picks    whether the session may read the chart, from `useBooksKept`
 * @param required whether the money books, from `moneyAccountRequired`
 * @param locked   why the account cannot be changed any more, for one stored with the receipt;
 *                 the field is then disabled and no longer marked required, as elsewhere
 */
export function MoneyAccountField({
  tenantId,
  picks,
  value,
  onChange,
  required,
  error,
  tooltip,
  locked,
}: {
  tenantId: number
  picks: boolean
  value: string
  onChange: (accountNumber: string) => void
  required: boolean
  error?: string
  tooltip: ReactNode
  locked?: string
}) {
  const fixed = locked !== undefined
  if (picks) {
    return (
      <AccountField
        label="Geldkonto"
        tenantId={tenantId}
        accountType="ASSET"
        value={value}
        onChange={onChange}
        emptyLabel={required ? undefined : '– nicht buchen –'}
        required={required && !fixed}
        disabled={fixed}
        error={error}
        tooltip={tooltip}
        locked={locked}
      />
    )
  }
  return (
    <TextField
      label="Geldkonto"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      maxLength={20}
      placeholder="zum Beispiel 1020"
      required={required && !fixed}
      disabled={fixed}
      error={error}
      tooltip={tooltip}
      locked={locked}
    />
  )
}
