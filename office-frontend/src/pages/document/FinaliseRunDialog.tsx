import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice, WarningNotice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { formatAmount, formatDate } from '../../lib/format'
import {
  IMMUTABLE_WARNING,
  fetchFinalisePreview,
  finaliseActionText,
  finaliseResultText,
  invoiceCountText,
  issuableCount,
  issuedNumbersText,
  runFinalise,
  sendableOf,
  totalsText,
  type InvoiceFinaliseOutcome,
} from '../../lib/invoiceRun'
import { monthlyInvoicesKey } from '../../lib/monthlyInvoices'
import { openItemTotalKey, openItemsKey } from '../../lib/openItem'
import {
  INVOICE_KIND,
  salesDocumentKey,
  salesDocumentListKey,
  salesDocumentTrailKey,
} from '../../lib/salesDocument'
import { timeBillingKey } from '../../lib/timeBilling'
import { timeEntriesKey } from '../../lib/timetracking'
import type {
  InvoiceFinaliseLeft,
  InvoiceFinalisePreview,
  InvoiceFinalisePreviewLine,
} from '../../lib/types'
import { InvoiceLink, RunLeftList, RunSection } from './InvoiceRunParts'

/**
 * «Entwürfe ausstellen»: many invoice drafts in one step, one transaction per draft (backend
 * ADR-0179, frontend ADR-0099).
 *
 * <p>First the preview in the order the numbers follow, with the count, the sum per currency and
 * the warning that an issued invoice is immutable; a draft the issuing would refuse says why and
 * stays out, one in a foreign currency shows its rate, and one with positions of a reversed
 * document warns. Then the lists of what happened.
 *
 * <p>No keyboard shortcut on purpose: Ctrl+Enter out of habit must not issue a hundred invoices.
 *
 * @param documentIds the drafts, in the order their numbers follow
 * @param warnings what the screen knows about the selection, one sentence each
 * @param heldBack drafts the monthly invoices hold back, because a part still waits for them
 * @param onIssued told the outcome once the run is done
 * @param onSend opens the sending of the issued invoices; left out where the session may not send
 */
export function FinaliseRunDialog({
  tenantId,
  open,
  documentIds,
  warnings,
  heldBack,
  onClose,
  onIssued,
  onSend,
}: {
  tenantId: number
  open: boolean
  documentIds: number[]
  warnings: string[]
  heldBack: ReadonlySet<number>
  onClose: () => void
  onIssued: (outcome: Pick<InvoiceFinaliseOutcome, 'issued' | 'skipped'>) => void
  onSend?: (documentIds: number[]) => void
}) {
  const queryClient = useQueryClient()
  const [outcome, setOutcome] = useState<InvoiceFinaliseOutcome | null>(null)
  const [answered, setAnswered] = useState(0)
  const afterwards = useRef<HTMLButtonElement>(null)

  const preview = useQuery({
    queryKey: ['invoice-finalise-preview', tenantId, documentIds],
    queryFn: () => fetchFinalisePreview(tenantId, documentIds),
    enabled: open && outcome === null,
    // Always worked out afresh: the box asks for a decision on what it shows.
    staleTime: 0,
    gcTime: 0,
  })

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: salesDocumentKey(INVOICE_KIND, tenantId) })
    void queryClient.invalidateQueries({ queryKey: salesDocumentListKey(INVOICE_KIND, tenantId) })
    void queryClient.invalidateQueries({ queryKey: salesDocumentTrailKey(INVOICE_KIND, tenantId) })
    void queryClient.invalidateQueries({ queryKey: openItemsKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: openItemTotalKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: monthlyInvoicesKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: timeBillingKey(tenantId) })
    void queryClient.invalidateQueries({ queryKey: timeEntriesKey(tenantId) })
  }

  const run = useMutation({
    mutationFn: (confirmed: InvoiceFinalisePreview) =>
      runFinalise(tenantId, confirmed, setAnswered),
    onMutate: () => setAnswered(0),
    onSuccess: (done) => {
      setOutcome(done)
      refreshAll()
      onIssued(done)
    },
    // A request that broke may have issued all the same, so the preview is asked for again: what
    // it finds issued is skipped, and can be sent from here.
    onError: () => {
      refreshAll()
      void preview.refetch()
    },
  })

  // The button that issued is gone with the preview, and the focus with it.
  useEffect(() => {
    if (outcome !== null) afterwards.current?.focus()
  }, [outcome])

  const data = preview.data
  const count = data === undefined ? 0 : issuableCount(data)
  // After a request that broke: what the fresh preview finds issued, by that request as far as
  // anybody can tell. Told to the screen on the way out of the box, sending or not.
  const found: Pick<InvoiceFinaliseOutcome, 'issued' | 'skipped'> = {
    issued: [],
    skipped: outcome === null && run.isError && data !== undefined ? foundIssued(data) : [],
  }
  const sendable = sendableOf(outcome ?? found)
  const leave = () => {
    if (found.skipped.length > 0) onIssued(found)
    onClose()
  }
  const announcement =
    outcome !== null
      ? finaliseResultText(outcome)
      : run.isPending
        ? `${answered} von ${count} bearbeitet`
        : ''

  return (
    <Dialog
      open={open}
      // A run under way is not stopped by closing its box, so the box stays until it answers.
      onClose={run.isPending ? () => {} : leave}
      title={outcome === null ? 'Entwürfe ausstellen' : 'Ausgestellt'}
      description={
        outcome === null
          ? 'Die Nummern folgen dieser Reihenfolge. Je Rechnung eine eigene Transaktion: scheitert eine, bleiben die anderen ausgestellt und es entsteht keine Lücke.'
          : undefined
      }
      dirty={false}
      large
      footer={
        <>
          {onSend !== undefined && sendable.length > 0 && !run.isPending && (
            <Button
              ref={outcome !== null ? afterwards : undefined}
              variant="secondary"
              onClick={() => {
                if (found.skipped.length > 0) onIssued(found)
                onSend(sendable)
              }}
            >
              Versenden …
            </Button>
          )}
          {outcome === null ? (
            <>
              <DialogCancelButton />
              <Button
                onClick={() => {
                  if (data !== undefined) run.mutate(data)
                }}
                busy={run.isPending}
                disabled={count === 0 || preview.isFetching || preview.isError}
              >
                {data === undefined ? 'Ausstellen' : finaliseActionText(data)}
              </Button>
            </>
          ) : (
            <Button
              ref={onSend !== undefined && sendable.length > 0 ? undefined : afterwards}
              onClick={onClose}
            >
              Schliessen
            </Button>
          )}
        </>
      }
    >
      {/* There before anything happens, so what happens is announced. */}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {outcome !== null ? (
        <FinaliseResult outcome={outcome} />
      ) : preview.isError ? (
        <ErrorNotice error={preview.error} />
      ) : data === undefined ? (
        <p className="flex items-center gap-2 text-body text-text-secondary">
          <Spinner size={14} label="Vorschau wird berechnet" />
          Vorschau wird berechnet …
        </p>
      ) : (
        <div className="grid gap-4">
          {run.error !== null && (
            <ErrorNotice error={run.error}>
              Ob etwas ausgestellt ist, zeigt die Vorschau; sie ist neu geladen.
            </ErrorNotice>
          )}
          {count > 0 && (
            <>
              <p className="text-body">
                <strong className="text-text-primary">{invoiceCountText(count)}</strong>, zusammen{' '}
                <strong className="font-mono tabular-nums">{totalsText(data.totals)}</strong> mit MWST.
              </p>
              <WarningNotice>
                {IMMUTABLE_WARNING} Korrigiert wird mit Storno oder Gutschrift.
              </WarningNotice>
            </>
          )}
          {selectionWarnings(data, warnings, heldBack).map((warning) => (
            <WarningNotice key={warning}>{warning}</WarningNotice>
          ))}
          {run.isPending && (
            <p className="text-small text-text-secondary">
              {answered} von {count} bearbeitet …
            </p>
          )}
          <PreviewTable preview={data} heldBack={heldBack} />
        </div>
      )}
    </Dialog>
  )
}

/** The invoices a preview found issued already. */
function foundIssued(preview: InvoiceFinalisePreview): InvoiceFinaliseLeft[] {
  return preview.lines
    .filter((line) => line.outlook === 'SKIP' && line.documentNumber != null)
    .map((line) => ({
      documentId: line.documentId,
      documentNumber: line.documentNumber,
      recipientName: line.recipientName,
      message: line.reason ?? '',
      cancelled: line.cancelled,
    }))
}

/** What stands above the table: what the screen says, and how many drafts carry a warning. */
function selectionWarnings(
  preview: InvoiceFinalisePreview,
  warnings: readonly string[],
  heldBack: ReadonlySet<number>,
): string[] {
  const issuable = preview.lines.filter((line) => line.outlook === 'ISSUE')
  const reversed = issuable.filter((line) => line.warnings.length > 0).length
  const waiting = issuable.filter((line) => heldBack.has(line.documentId)).length
  return [
    ...warnings,
    ...(reversed > 0
      ? [
          `${reversed === 1 ? '1 Entwurf enthält' : `${reversed} Entwürfe enthalten`} Positionen eines stornierten Belegs. Ausgestellt werden sie verrechnet, und Ware geht noch einmal vom Lager.`,
        ]
      : []),
    ...(waiting > 0
      ? [
          `${waiting === 1 ? '1 Entwurf wartet' : `${waiting} Entwürfe warten`} in den Monatsrechnungen noch auf einen Teil. Ausgestellt kommt er nicht mehr auf diese Rechnung.`,
        ]
      : []),
  ]
}

/** The drafts in the order their numbers follow, each with what is to be looked at. */
function PreviewTable({
  preview,
  heldBack,
}: {
  preview: InvoiceFinalisePreview
  heldBack: ReadonlySet<number>
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-body">
        <thead>
          <tr className="border-b border-line-subtle text-left">
            <th scope="col" className="text-overline py-2 pr-4 font-medium text-text-tertiary">
              Kunde und Beleg
            </th>
            <th scope="col" className="text-overline w-column-sm py-2 pr-4 font-medium text-text-tertiary">
              Datum
            </th>
            <th scope="col" className="text-overline w-column-md py-2 pr-4 text-right font-medium text-text-tertiary">
              Brutto
            </th>
            <th scope="col" className="text-overline py-2 font-medium text-text-tertiary">
              Hinweis
            </th>
          </tr>
        </thead>
        <tbody>
          {preview.lines.map((line) => (
            <tr key={line.documentId} className="border-b border-line-subtle last:border-b-0 align-top">
              <td className="py-2 pr-4">
                <span className="grid">
                  <span>{line.recipientName ?? '–'}</span>
                  <InvoiceLink row={line} />
                </span>
              </td>
              <td className="py-2 pr-4 tabular-nums">{formatDate(line.documentDate)}</td>
              <td className="py-2 pr-4 text-right font-mono tabular-nums">
                {line.outlook === 'ISSUE'
                  ? `${formatAmount(line.totalGross)} ${line.currency ?? ''}`
                  : '–'}
              </td>
              <td className="py-2 text-small text-text-secondary">
                <LineNotes line={line} waiting={heldBack.has(line.documentId)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Why a draft stays out, what is probably wrong with it, and what to look at. */
function LineNotes({ line, waiting }: { line: InvoiceFinalisePreviewLine; waiting: boolean }) {
  return (
    <span className="grid gap-0.5">
      {line.outlook === 'REFUSE' && (
        <span className="text-danger">Wird nicht ausgestellt: {line.reason}</span>
      )}
      {line.outlook === 'SKIP' && <span>Wird übersprungen: {line.reason}</span>}
      {line.warnings.map((warning) => (
        <span key={warning} className="font-medium text-warning">
          {warning}
        </span>
      ))}
      {waiting && line.outlook === 'ISSUE' && (
        <span className="font-medium text-warning">
          Wartet in den Monatsrechnungen noch auf einen Teil.
        </span>
      )}
      {line.notices.map((notice) => (
        <span key={notice}>{notice}</span>
      ))}
    </span>
  )
}

/** What the run did: the sentence with the numbers, then the lists. */
function FinaliseResult({ outcome }: { outcome: InvoiceFinaliseOutcome }) {
  const numbers = issuedNumbersText(outcome)
  return (
    <div className="grid gap-4">
      <p className="flex flex-wrap items-center gap-2 text-body">
        {outcome.issued.length > 0 && <Check size={15} className="text-accent-text" aria-hidden />}
        {finaliseResultText(outcome)}
        {numbers !== null && <span className="font-mono tabular-nums">{numbers}</span>}
      </p>

      <RunSection title="Ausgestellt" count={outcome.issued.length}>
        <ul className="grid gap-1 text-body">
          {outcome.issued.map((issued) => {
            const before = outcome.changed.get(issued.documentId)
            return (
              <li key={issued.documentId} className="flex flex-wrap items-baseline gap-x-2">
                <InvoiceLink row={issued} />
                <span>{issued.recipientName ?? `Kunde ${issued.partnerId}`}</span>
                <span className="font-mono tabular-nums text-text-secondary">
                  {formatAmount(issued.totalGross)} {issued.currency}
                </span>
                {before !== undefined && (
                  <span className="text-small font-medium text-warning">
                    Seit der Vorschau geändert, bestätigt waren {before}.
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </RunSection>

      <RunSection title="Übersprungen" count={outcome.skipped.length}>
        <RunLeftList rows={outcome.skipped} />
      </RunSection>

      <RunSection
        title="Fehlgeschlagen"
        count={outcome.failed.length}
        hint="Eine abgewiesene Rechnung verbraucht keine Nummer. Den Entwurf öffnen, beheben und erneut ausstellen."
      >
        <RunLeftList rows={outcome.failed} />
      </RunSection>

      <RunSection
        title="Ohne Antwort des Servers"
        count={outcome.unanswered.length}
        hint="Ob diese Rechnungen ausgestellt sind, ist hier nicht bekannt. Jede öffnen und prüfen."
      >
        <RunLeftList rows={outcome.unanswered} />
      </RunSection>

      <RunSection
        title="Nicht gesendet"
        count={outcome.notAsked.length}
        hint="Diese Entwürfe sind unverändert und lassen sich erneut ausstellen."
      >
        <RunLeftList rows={outcome.notAsked} />
      </RunSection>
    </div>
  )
}
