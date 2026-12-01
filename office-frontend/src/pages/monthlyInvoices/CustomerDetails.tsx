import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/Badge'
import { CheckboxField } from '../../components/CheckboxField'
import { MarkdownLine } from '../../components/MarkdownLine'
import { CONTRACT_PATH } from '../../lib/contract'
import { formatAmount, formatDate } from '../../lib/format'
import {
  MONTHLY_INVOICES_ORIGIN,
  skippedPeriodText,
  timeHoursText,
  type MonthlyCustomer,
} from '../../lib/monthlyInvoices'
import { includedTimeUseText, includedTimePeriodText } from '../../lib/timeBilling'

/**
 * What a customer row holds once it is opened: per part the contracts, Lieferscheine and rows of
 * time as their previews sent them, and every notice in full.
 *
 * <p>A Lieferschein can be taken off here, as ADR-0175 of the backend has it ready: the run then
 * names only the others. Nothing is worked out anew; every figure is a figure of a preview.
 *
 * @param customer the row
 * @param deselectedNotes the Lieferscheine taken off by hand
 * @param onNoteToggle takes a Lieferschein off or puts it back
 * @param notices what to read, in full
 */
export function CustomerDetails({
  customer,
  deselectedNotes,
  onNoteToggle,
  notices,
}: {
  customer: MonthlyCustomer
  deselectedNotes: ReadonlySet<number>
  onNoteToggle: (deliveryNoteId: number, taken: boolean) => void
  notices: string[]
}) {
  return (
    <div className="grid gap-4 py-2 text-small text-text-secondary">
      {customer.subscription !== null && (
        <Part title="Abo">
          <ul className="grid gap-1">
            {customer.subscription.contracts.map((contract) => (
              <li key={contract.contractId} className="flex flex-wrap items-baseline gap-x-3">
                <Link
                  to={`${CONTRACT_PATH}/${contract.contractId}`}
                  state={MONTHLY_INVOICES_ORIGIN}
                  className="font-mono text-text-secondary hover:text-accent-text"
                >
                  {contract.contractNumber}
                </Link>
                <span className="text-text-primary">{contract.title}</span>
                {contract.versionNo != null && <span>V{contract.versionNo}</span>}
                <span>
                  {contract.lines.length === 1 ? '1 Position' : `${contract.lines.length} Positionen`}
                </span>
                <span className="ml-auto font-mono tabular-nums">
                  {formatAmount(contract.total)} {contract.currency ?? ''}
                </span>
              </li>
            ))}
            {customer.subscription.skipped.map((period) => (
              <li key={`${period.contractId}-${period.positionKey}-${period.periodStart}`}>
                {skippedPeriodText(period)}. {period.message}
              </li>
            ))}
          </ul>
        </Part>
      )}

      {customer.deliveryNotes !== null && (
        <Part title="Lieferscheine">
          <ul className="grid gap-1">
            {customer.deliveryNotes.map((line) => (
              <li key={line.deliveryNoteId} className="flex flex-wrap items-start gap-x-3">
                {line.refusal == null ? (
                  <CheckboxField
                    label={`${line.deliveryNoteNumber} vom ${formatDate(line.deliveryDate)}`}
                    checked={!deselectedNotes.has(line.deliveryNoteId)}
                    onChange={(event) => onNoteToggle(line.deliveryNoteId, event.target.checked)}
                  />
                ) : (
                  <span>
                    {line.deliveryNoteNumber} vom {formatDate(line.deliveryDate)}{' '}
                    <Badge tone="muted">übersprungen</Badge>
                  </span>
                )}
                {line.refusal == null ? (
                  <span className="ml-auto font-mono tabular-nums">
                    {formatAmount(line.totalNet)} {line.currency}
                  </span>
                ) : (
                  <span className="basis-full">{line.refusal}</span>
                )}
              </li>
            ))}
          </ul>
        </Part>
      )}

      {customer.times !== null && (
        <Part title="Zeiten">
          <ul className="grid gap-2">
            {customer.times.map((line) => (
              <li key={`${line.partnerId}-${line.projectId ?? 'ohne'}`} className="grid gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-3">
                  <MarkdownLine
                    className="text-text-primary"
                    text={line.sectionTitle ?? ([line.projectNumber, line.projectName].filter(Boolean).join(' ') || 'Weitere Leistungen')}
                  />
                  {line.refusal == null && (
                    <>
                      <span>{line.entries === 1 ? '1 Eintrag' : `${line.entries} Einträge`}</span>
                      <span className="tabular-nums">
                        {timeHoursText(line.billedMinutes, line.includedMinutes)}
                      </span>
                      <span className="ml-auto font-mono tabular-nums">
                        {formatAmount(line.totalNet)} {line.currency ?? ''}
                      </span>
                    </>
                  )}
                </span>
                {line.refusal != null && <span>Wird übersprungen: {line.refusal}</span>}
                {line.includedTime.map((use) => (
                  <span key={`${use.positionKey}-${use.periodStart}`} title={includedTimePeriodText(use)}>
                    {includedTimeUseText(use)}
                  </span>
                ))}
                {line.skipped.length > 0 && (
                  <span>
                    {line.skipped.length === 1
                      ? '1 Eintrag bleibt offen'
                      : `${line.skipped.length} Einträge bleiben offen`}
                    : {[...new Set(line.skipped.map((entry) => entry.message))].join(' ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Part>
      )}

      {notices.length > 0 && (
        <Part title="Hinweise">
          <ul className="grid gap-1">
            {notices.map((notice) => (
              <li key={notice}>{notice}</li>
            ))}
          </ul>
        </Part>
      )}
    </div>
  )
}

/** One part of an opened row, under its name. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-1">
      <h3 className="text-overline font-medium text-text-tertiary">{title}</h3>
      {children}
    </section>
  )
}
