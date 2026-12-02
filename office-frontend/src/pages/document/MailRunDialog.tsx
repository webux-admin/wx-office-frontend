import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import {
  fetchMailPreview,
  invoiceLabel,
  mailActionText,
  mailResultText,
  mailableCount,
  runMail,
} from '../../lib/invoiceRun'
import type { OriginState } from '../../lib/origin'
import { OUTBOX_PATH } from '../../lib/outbox'
import { invoicePathOf } from '../../lib/timeBilling'
import type { InvoiceMailOutlook, InvoiceMailPreview, InvoiceMailResult } from '../../lib/types'
import { RunLeftList, RunSection } from './InvoiceRunParts'

/**
 * «Versenden»: many issued invoices by mail in one step, one message each (backend ADR-0179,
 * frontend ADR-0099).
 *
 * <p>First the preview: who gets a mail and to which address, and who has none and is printed.
 * Then the lists of what happened. The mail is the one the send dialog of an invoice proposes,
 * with the covering text in the language of the invoice; an invoice that lies in the outbox
 * already is never queued twice.
 *
 * @param documentIds the issued invoices
 * @param origin where an invoice opened from here leads back to
 * @param onSent told the result once the run is done
 */
export function MailRunDialog({
  tenantId,
  documentIds,
  origin,
  onClose,
  onSent,
}: {
  tenantId: number
  documentIds: number[]
  origin: OriginState
  onClose: () => void
  onSent?: (result: InvoiceMailResult) => void
}) {
  const queryClient = useQueryClient()
  const [result, setResult] = useState<InvoiceMailResult | null>(null)
  const [answered, setAnswered] = useState(0)

  const preview = useQuery({
    queryKey: ['invoice-mail-preview', tenantId, documentIds],
    queryFn: () => fetchMailPreview(tenantId, documentIds),
    enabled: result === null,
    staleTime: 0,
    gcTime: 0,
  })

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['outbox-messages', tenantId] })
    void queryClient.invalidateQueries({ queryKey: ['document-mail-messages', tenantId] })
  }

  const run = useMutation({
    mutationFn: () => runMail(tenantId, documentIds, setAnswered),
    onMutate: () => setAnswered(0),
    onSuccess: (done) => {
      setResult(done)
      refreshAll()
      onSent?.(done)
    },
    onError: () => {
      refreshAll()
      void preview.refetch()
    },
  })

  const data = preview.data
  const count = data === undefined ? 0 : mailableCount(data)

  return (
    <Dialog
      open
      onClose={run.isPending ? () => {} : onClose}
      title={result === null ? 'Rechnungen versenden' : 'In den Postausgang gelegt'}
      description={
        result === null
          ? 'Je Rechnung eine E-Mail an die Adresse auf der Rechnung, mit der Textvorlage in ihrer Sprache.'
          : undefined
      }
      dirty={false}
      large
      footer={
        result === null ? (
          <>
            <DialogCancelButton />
            <Button
              onClick={() => run.mutate()}
              busy={run.isPending}
              disabled={count === 0 || preview.isFetching || preview.isError}
            >
              {data === undefined ? 'Senden' : mailActionText(data)}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Schliessen</Button>
        )
      }
    >
      {result !== null ? (
        <MailResult result={result} origin={origin} />
      ) : preview.isError ? (
        <ErrorNotice error={preview.error} />
      ) : data === undefined ? (
        <p className="flex items-center gap-2 text-body text-text-secondary">
          <Spinner size={14} label="Vorschau wird berechnet" />
          Vorschau wird berechnet …
        </p>
      ) : (
        <div className="grid gap-4">
          {run.error !== null && <ErrorNotice error={run.error} />}
          <p className="text-small text-text-secondary" aria-live="polite">
            {run.isPending && `${answered} von ${documentIds.length} bearbeitet …`}
          </p>
          <MailPreview preview={data} origin={origin} />
        </div>
      )}
    </Dialog>
  )
}

/** Who goes by mail, who is printed, and what stays where it is. */
function MailPreview({ preview, origin }: { preview: InvoiceMailPreview; origin: OriginState }) {
  const linesOf = (outlook: InvoiceMailOutlook) =>
    preview.lines.filter((line) => line.outlook === outlook)
  const byMail = linesOf('MAIL')
  const left = (outlook: InvoiceMailOutlook) =>
    linesOf(outlook).map((line) => ({ ...line, message: line.reason }))
  return (
    <>
      <RunSection title="Per E-Mail" count={byMail.length}>
        <ul className="grid gap-1 text-body">
          {byMail.map((line) => (
            <li key={line.documentId} className="flex flex-wrap items-baseline gap-x-2">
              <Link
                to={invoicePathOf(line.documentId)}
                state={origin}
                className="font-mono text-small text-accent-text hover:underline"
              >
                {invoiceLabel(line)}
              </Link>
              <span>{line.recipientName}</span>
              <span className="text-small text-text-secondary">
                {line.recipientEmail}
                {line.language != null && ` · ${line.language}`}
              </span>
            </li>
          ))}
        </ul>
      </RunSection>
      <RunSection title="Ohne E-Mail-Adresse, zum Drucken" count={linesOf('NO_ADDRESS').length}>
        <RunLeftList rows={left('NO_ADDRESS')} origin={origin} />
      </RunSection>
      <RunSection title="Wird übersprungen" count={linesOf('SKIP').length}>
        <RunLeftList rows={left('SKIP')} origin={origin} />
      </RunSection>
      <RunSection title="Lässt sich nicht versenden" count={linesOf('REFUSE').length}>
        <RunLeftList rows={left('REFUSE')} origin={origin} />
      </RunSection>
    </>
  )
}

/** What the run did: the sentence, then the four lists. */
function MailResult({ result, origin }: { result: InvoiceMailResult; origin: OriginState }) {
  return (
    <div className="grid gap-4">
      <p className="flex items-center gap-2 text-body" aria-live="polite">
        {result.queued.length > 0 && <Check size={15} className="text-accent-text" aria-hidden />}
        {mailResultText(result)}
        <Link to={OUTBOX_PATH} className="text-accent-text hover:underline">
          Postausgang öffnen
        </Link>
      </p>
      <RunSection title="Eingereiht" count={result.queued.length}>
        <RunLeftList
          rows={result.queued.map((queued) => ({ ...queued, message: queued.recipient }))}
          origin={origin}
        />
      </RunSection>
      <RunSection title="Ohne E-Mail-Adresse, zum Drucken" count={result.withoutAddress.length}>
        <RunLeftList rows={result.withoutAddress} origin={origin} />
      </RunSection>
      <RunSection title="Übersprungen" count={result.skipped.length}>
        <RunLeftList rows={result.skipped} origin={origin} />
      </RunSection>
      <RunSection title="Fehlgeschlagen" count={result.failed.length}>
        <RunLeftList rows={result.failed} origin={origin} />
      </RunSection>
    </div>
  )
}
