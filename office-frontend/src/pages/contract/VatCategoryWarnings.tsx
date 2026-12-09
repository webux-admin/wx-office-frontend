import { WarningNotice } from '../../components/Notice'
import type { ContractVatCategoryWarning } from '../../lib/types'

/**
 * What a contract lists at 0.00 in another VAT category than the positions that pay for it, one
 * notice each in the words of the backend (backend ADR-0192).
 *
 * <p>A warning stops nothing, so a check that could not run is said quietly and not in red:
 * the step it comes before goes on either way.
 */
export function VatCategoryWarnings({
  warnings,
  pending = false,
  failed = false,
}: {
  warnings: readonly ContractVatCategoryWarning[]
  /** While the check runs. */
  pending?: boolean
  /** When the check could not run. */
  failed?: boolean
}) {
  if (pending) {
    return <p className="mt-4 text-small text-text-secondary">MwSt-Kategorien werden geprüft …</p>
  }
  if (failed) {
    return (
      <p className="mt-4 text-small text-text-secondary">
        Die MwSt-Kategorien liessen sich nicht prüfen.
      </p>
    )
  }
  if (warnings.length === 0) return null
  return (
    <div className="mt-4 flex flex-col gap-2">
      {warnings.map((warning, index) => (
        // Two positions not stored yet may share title and source; the order is fixed.
        <WarningNotice key={index}>{warning.message}</WarningNotice>
      ))}
    </div>
  )
}
