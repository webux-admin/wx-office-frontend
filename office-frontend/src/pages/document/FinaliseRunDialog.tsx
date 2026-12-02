import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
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
  invoiceLabel,
  issuableCount,
  issuedNumbersText,
  runFinalise,
  totalsText,
} from '../../lib/invoiceRun'
import { monthlyInvoicesKey } from '../../lib/monthlyInvoices'
import { openItemTotalKey, openItemsKey } from '../../lib/openItem'
import type { OriginState } from '../../lib/origin'
import {
  INVOICE_KIND,
  salesDocumentKey,
  salesDocumentListKey,
  salesDocumentTrailKey,
} from '../../lib/salesDocument'
import { invoicePathOf, timeBillingKey } from '../../lib/timeBilling'
import { timeEntriesKey } from '../../lib/timetracking'
import type { InvoiceFinalisePreview, InvoiceFinaliseResult } from '../../lib/types'
import { RunLeftList, RunSection } from './InvoiceRunParts'

/**
 * «Entwürfe ausstellen»: many invoice drafts in one step, one transaction per draft (backend
 * ADR-0179, frontend ADR-0099).
 *
 * <p>First the preview in the order the numbers follow, with the count, the sum per currency and
 * the warning that an issued invoice is immutable; a draft the issuing would refuse says why and
 * stays out, one in a foreign currency shows its rate. Then the three lists of what happened.
 *
 * <p>No keyboard shortcut on purpose: Ctrl+Enter out of habit must not issue a hundred invoices.
 *
 * @param documentIds the drafts, in the order their numbers follow
 * @param origin where a document opened from here leads back to
 * @param onIssued told the result once the run is done
 * @param onSend opens the sending of the issued invoices; left out where the session may not send
 */
export function FinaliseRunDialog({
  tenantId,
  documentIds,
  origin,
  onClose,
  onIssued,
  onSend,
}: {
  tenantId: number
  documentIds: number[]
  origin: OriginState
  onClose: () => void
  onIssued?: (result: InvoiceFinaliseResult) => void
  onSend?: (documentIds: number[]) => void
}) {
  const queryClient = useQueryClient()
  const [result, setResult] = useState<InvoiceFinaliseResult | null>(null)
  const [answered, setAnswered] = useState(0)

  const preview = useQuery({
    queryKey: ['invoice-finalise-preview', tenantId, documentIds],
    queryFn: () => fetchFinalisePreview(tenantId, documentIds),
    enabled: result === null,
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
      setResult(done)
      refreshAll()
      onIssued?.(done)
    },
    // A request that broke may have issued all the same, so the preview is asked for again.
    onError: () => {
      refreshAll()
      void preview.refetch()
    },
  })

  const data = preview.data
  const count = data === undefined ? 0 : issuableCount(data)
  const issuedIds = result?.issued.map((issued) => issued.documentId) ?? []

  return (
    <Dialog
      open
      // A run under way is not stopped by closing its box, so the box stays until it answers.
      onClose={run.isPending ? () => {} : onClose}
      title={result === null ? 'Entwürfe ausstellen' : 'Ausgestellt'}
      description={
        result === null
          ? 'Die Nummern folgen dieser Reihenfolge. Je Rechnung eine eigene Transaktion: scheitert eine, bleiben die anderen ausgestellt und es entsteht keine Lücke.'
          : undefined
      }
      dirty={false}
      large
      footer={
        result === null ? (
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
          <>
            {onSend !== undefined && issuedIds.length > 0 && (
              <Button variant="secondary" onClick={() => onSend(issuedIds)}>
                Versenden …
              </Button>
            )}
            <Button onClick={onClose}>Schliessen</Button>
          </>
        )
      }
    >
      {result !== null ? (
        <FinaliseResult result={result} origin={origin} />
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
          <p className="text-small text-text-secondary" aria-live="polite">
            {run.isPending && `${answered} von ${count} bearbeitet …`}
          </p>
          <PreviewTable preview={data} origin={origin} />
        </div>
      )}
    </Dialog>
  )
}

/** The drafts in the order their numbers follow, each with what is to be looked at. */
function PreviewTable({
  preview,
  origin,
}: {
  preview: InvoiceFinalisePreview
  origin: OriginState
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
                  <Link
                    to={invoicePathOf(line.documentId)}
                    state={origin}
                    className="font-mono text-small text-accent-text hover:underline"
                  >
                    {invoiceLabel(line)}
                  </Link>
                </span>
              </td>
              <td className="py-2 pr-4 tabular-nums">{formatDate(line.documentDate)}</td>
              <td className="py-2 pr-4 text-right font-mono tabular-nums">
                {line.outlook === 'ISSUE'
                  ? `${formatAmount(line.totalGross)} ${line.currency ?? ''}`
                  : '–'}
              </td>
              <td className="py-2 text-small text-text-secondary">
                <span className="grid gap-0.5">
                  {line.outlook === 'REFUSE' && (
                    <span className="text-danger">Wird nicht ausgestellt: {line.reason}</span>
                  )}
                  {line.outlook === 'SKIP' && <span>Wird übersprungen: {line.reason}</span>}
                  {line.notices.map((notice) => (
                    <span key={notice}>{notice}</span>
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** What the run did: the sentence with the numbers, then the three lists. */
function FinaliseResult({
  result,
  origin,
}: {
  result: InvoiceFinaliseResult
  origin: OriginState
}) {
  const numbers = issuedNumbersText(result)
  return (
    <div className="grid gap-4">
      <p className="flex items-center gap-2 text-body" aria-live="polite">
        {result.issued.length > 0 && <Check size={15} className="text-accent-text" aria-hidden />}
        {finaliseResultText(result)}
        {numbers !== null && <span className="font-mono tabular-nums">{numbers}</span>}
      </p>

      <RunSection title="Ausgestellt" count={result.issued.length}>
        <ul className="grid gap-1 text-body">
          {result.issued.map((issued) => (
            <li key={issued.documentId} className="flex flex-wrap items-baseline gap-x-2">
              <Link
                to={invoicePathOf(issued.documentId)}
                state={origin}
                className="font-mono text-small text-accent-text hover:underline"
              >
                {issued.documentNumber}
              </Link>
              <span>{issued.recipientName ?? `Kunde ${issued.partnerId}`}</span>
              <span className="font-mono tabular-nums text-text-secondary">
                {formatAmount(issued.totalGross)} {issued.currency}
              </span>
            </li>
          ))}
        </ul>
      </RunSection>

      <RunSection title="Übersprungen" count={result.skipped.length}>
        <RunLeftList rows={result.skipped} origin={origin} />
      </RunSection>

      <RunSection title="Fehlgeschlagen" count={result.failed.length}>
        <p className="text-small text-text-secondary">
          Eine abgewiesene Rechnung verbraucht keine Nummer. Den Entwurf öffnen, beheben und erneut
          ausstellen.
        </p>
        <RunLeftList rows={result.failed} origin={origin} />
      </RunSection>
    </div>
  )
}
