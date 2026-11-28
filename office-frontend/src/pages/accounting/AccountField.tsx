import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode, type Ref } from 'react'
import { LookupField, MarkedText } from '../../components/LookupField'
import {
  ACCOUNT_HITS,
  accountLabel,
  accountSearchQuery,
  accountsKey,
  fetchAccounts,
} from '../../lib/accounting'
import { listQuery } from '../../lib/paging'
import type { Account, AccountType } from '../../lib/types'

/**
 * A field that searches the chart of accounts of the tenant on the server and takes one account.
 * It replaces the dropdown over the first 200 accounts: a chart grows past that, and a dropdown
 * cut off there could not offer the rest (frontend ADR-0097).
 *
 * <p>Stores the **account number**, not the id: that is what a product and a document line
 * carry, and a number survives a chart being rebuilt. A stored number reads with its name, also
 * where the account is switched off by now; until the name arrives, the stored label or the
 * number stands in the field.
 *
 * <p>Where the field may stay empty — it has an `emptyLabel` — emptying it chooses none at once;
 * the empty field says what that means. Where it must carry an account, leaving it after typing
 * goes back to the account chosen.
 *
 * <p><b>Whoever renders it has already checked that the session may read the chart.</b> The
 * endpoint behind it runs on `ACCOUNTING_READ`; without it the field finds nothing, and the field
 * belongs hidden there.
 *
 * @param accountType the kind of account offered: revenue accounts by default, because that is
 *   what a product and a dunning fee are booked to; `ALL` offers every postable account, which is
 *   what a bank movement needs — rent is an expense, a refund a revenue
 * @param value the account number the record carries, empty for none
 * @param emptyLabel what an empty field means, for example «– kein Konto –»; absent where the
 *   field must carry an account
 * @param storedLabel how the record names its account, shown until the chart answers
 */
export function AccountField({
  tenantId,
  accountType = 'REVENUE',
  label,
  value,
  onChange,
  emptyLabel,
  storedLabel,
  disabled = false,
  required,
  error,
  tooltip,
  locked,
  labelHidden,
  hint,
  className,
  inputRef,
}: {
  tenantId: number
  accountType?: AccountType | 'ALL'
  label: string
  value: string
  onChange: (accountNumber: string) => void
  emptyLabel?: string
  storedLabel?: string | null
  disabled?: boolean
  required?: boolean
  error?: string
  tooltip?: ReactNode
  locked?: string
  labelHidden?: boolean
  hint?: ReactNode
  className?: string
  inputRef?: Ref<HTMLInputElement>
}) {
  const queryClient = useQueryClient()
  // What was typed since the last choice; null while the field shows the chosen account.
  const [term, setTerm] = useState<string | null>(null)
  const storedKey = (accountNumber: string) => accountsKey(tenantId, `number=${accountNumber}`)

  const stored = useQuery({
    queryKey: storedKey(value),
    // The term matches part of a number, so 320 finds 3200 as well; only the exact one counts.
    queryFn: () =>
      fetchAccounts(tenantId, listQuery({ q: value, size: ACCOUNT_HITS, sort: 'accountNumber,asc' })).then(
        (page) => page.content.find((account) => account.accountNumber === value) ?? null,
      ),
    enabled: value !== '',
  })
  const chosenLabel =
    value === ''
      ? ''
      : stored.data
        ? accountLabel(stored.data)
        : (storedLabel ?? value)

  const leave = () => {
    if (term !== null) setTerm(null)
  }

  return (
    <div
      className={className}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) leave()
      }}
    >
      <LookupField<Account>
        label={label}
        term={term ?? chosenLabel}
        onTerm={(typed) => {
          setTerm(typed)
          // Emptied is «none» at once, as the empty entry of the dropdown was: a shortcut that
          // saves before the field is left must not send the old account.
          if (typed.trim() === '' && emptyLabel !== undefined && value !== '') onChange('')
        }}
        chosen={term === null && value !== ''}
        onChoose={(account) => {
          setTerm(null)
          // The account that stands already is no change, as the dropdown fired none.
          if (account.accountNumber === value) return
          // The hit is the account; asking the chart for its name again would show the bare
          // number for a moment.
          queryClient.setQueryData(storedKey(account.accountNumber), account)
          onChange(account.accountNumber)
        }}
        queryKey={['account-search', tenantId, accountType]}
        load={(typed) =>
          fetchAccounts(tenantId, accountSearchQuery(typed, accountType)).then((page) => page.content)
        }
        keyOf={(account) => account.id}
        renderHit={(account, typed) => (
          <>
            <span className="w-16 shrink-0 font-mono text-body tabular-nums text-text-primary">
              <MarkedText text={account.accountNumber} term={typed} />
            </span>
            <span className="min-w-0 flex-1 truncate text-body text-text-primary" title={account.name}>
              <MarkedText text={account.name} term={typed} />
            </span>
          </>
        )}
        listLabel="Konten"
        emptyText="Der Kontenplan hat kein passendes Konto."
        failureText="Die Konten konnten nicht geladen werden."
        placeholder={emptyLabel ?? 'Nummer oder Name'}
        disabled={disabled}
        required={required}
        error={error}
        tooltip={tooltip}
        locked={locked}
        labelHidden={labelHidden}
        hint={hint}
        inputRef={inputRef}
        maxLength={100}
      />
    </div>
  )
}
