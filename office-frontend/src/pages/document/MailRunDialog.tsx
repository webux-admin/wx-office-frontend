import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/Button'
import { CheckboxField } from '../../components/CheckboxField'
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
  type InvoiceMailOutcome,
} from '../../lib/invoiceRun'
import { OUTBOX_PATH } from '../../lib/outbox'
import type { InvoiceMailOutlook, InvoiceMailPreview } from '../../lib/types'
import { InvoiceLink, RunLeftList, RunSection } from './InvoiceRunParts'

/**
 * «Versenden»: many issued invoices by mail in one step, one message each (backend ADR-0179,
 * frontend ADR-0099).
 *
 * <p>First the preview: who gets a mail and to which address, each with a box to take it out — a
 * wrong address is seen here and not after the mail went —, and who has none and is printed. Then
 * the lists of what happened. The mail is the one the send dialog of an invoice proposes, with the
 * covering text in the language of the invoice; no run queues an invoice that lies in the outbox
 * already.
 *
 * @param documentIds the issued invoices
 * @param onSent told the outcome once the run is done
 * @param onLeft told the preview that was seen when the box closes without a run
 */
export function MailRunDialog({
  tenantId,
  open,
  documentIds,
  onClose,
  onSent,
  onLeft,
}: {
  tenantId: number
  open: boolean
  documentIds: number[]
  onClose: () => void
  onSent: (outcome: InvoiceMailOutcome) => void
  onLeft: (preview: InvoiceMailPreview) => void
}) {
  const queryClient = useQueryClient()
  const [outcome, setOutcome] = useState<InvoiceMailOutcome | null>(null)
  const [deselected, setDeselected] = useState<ReadonlySet<number>>(new Set())
  const [answered, setAnswered] = useState(0)
  const afterwards = useRef<HTMLButtonElement>(null)

  const preview = useQuery({
    queryKey: ['invoice-mail-preview', tenantId, documentIds],
    queryFn: () => fetchMailPreview(tenantId, documentIds),
    enabled: open && outcome === null,
    staleTime: 0,
    gcTime: 0,
  })

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['outbox-messages', tenantId] })
    void queryClient.invalidateQueries({ queryKey: ['document-mail-messages', tenantId] })
  }

  const run = useMutation({
    mutationFn: (confirmed: InvoiceMailPreview) =>
      runMail(tenantId, confirmed, deselected, setAnswered),
    onMutate: () => setAnswered(0),
    onSuccess: (done) => {
      setOutcome(done)
      refreshAll()
      onSent(done)
    },
    onError: () => {
      refreshAll()
      void preview.refetch()
    },
  })

  useEffect(() => {
    if (outcome !== null) afterwards.current?.focus()
  }, [outcome])

  const data = preview.data
  const count = data === undefined ? 0 : mailableCount(data, deselected)
  const leave = () => {
    if (outcome === null && data !== undefined) onLeft(data)
    onClose()
  }
  const announcement =
    outcome !== null
      ? mailResultText(outcome)
      : run.isPending
        ? `${answered} von ${count} bearbeitet`
        : ''

  return (
    <Dialog
      open={open}
      onClose={run.isPending ? () => {} : leave}
      title={outcome === null ? 'Rechnungen versenden' : 'In den Postausgang gelegt'}
      description={
        outcome === null
          ? 'Je Rechnung eine E-Mail an die Adresse auf der Rechnung, mit der Textvorlage in ihrer Sprache.'
          : undefined
      }
      dirty={false}
      large
      footer={
        outcome === null ? (
          <>
            <DialogCancelButton />
            <Button
              onClick={() => {
                if (data !== undefined) run.mutate(data)
              }}
              busy={run.isPending}
              disabled={count === 0 || preview.isFetching || preview.isError}
            >
              {data === undefined ? 'Senden' : mailActionText(count)}
            </Button>
          </>
        ) : (
          <Button ref={afterwards} onClick={onClose}>
            Schliessen
          </Button>
        )
      }
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {outcome !== null ? (
        <MailResult outcome={outcome} />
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
              Was schon im Postausgang liegt, zeigt die Vorschau; sie ist neu geladen.
            </ErrorNotice>
          )}
          {run.isPending && (
            <p className="text-small text-text-secondary">
              {answered} von {count} bearbeitet …
            </p>
          )}
          <MailPreview
            preview={data}
            deselected={deselected}
            disabled={run.isPending}
            onToggle={(documentId, taken) => {
              const next = new Set(deselected)
              if (taken) next.delete(documentId)
              else next.add(documentId)
              setDeselected(next)
            }}
          />
        </div>
      )}
    </Dialog>
  )
}

/** Who goes by mail, each to be taken out, who is printed, and what stays where it is. */
function MailPreview({
  preview,
  deselected,
  disabled,
  onToggle,
}: {
  preview: InvoiceMailPreview
  deselected: ReadonlySet<number>
  disabled: boolean
  onToggle: (documentId: number, taken: boolean) => void
}) {
  const linesOf = (outlook: InvoiceMailOutlook) =>
    preview.lines.filter((line) => line.outlook === outlook)
  const left = (outlook: InvoiceMailOutlook) =>
    linesOf(outlook).map((line) => ({ ...line, message: line.reason }))
  const byMail = linesOf('MAIL')
  return (
    <>
      <RunSection title="Per E-Mail" count={byMail.length}>
        <ul className="grid gap-1 text-body">
          {byMail.map((line) => (
            <li key={line.documentId} className="flex flex-wrap items-baseline gap-x-2">
              <CheckboxField
                label={`${invoiceLabel(line)} an ${line.recipientEmail ?? ''} senden`}
                labelHidden
                checked={!deselected.has(line.documentId)}
                disabled={disabled}
                onChange={(event) => onToggle(line.documentId, event.target.checked)}
              />
              <InvoiceLink row={line} />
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
        <RunLeftList rows={left('NO_ADDRESS')} />
      </RunSection>
      <RunSection title="Wird übersprungen" count={linesOf('SKIP').length}>
        <RunLeftList rows={left('SKIP')} />
      </RunSection>
      <RunSection title="Lässt sich nicht versenden" count={linesOf('REFUSE').length}>
        <RunLeftList rows={left('REFUSE')} />
      </RunSection>
    </>
  )
}

/** What the run did: the sentence, then the lists. */
function MailResult({ outcome }: { outcome: InvoiceMailOutcome }) {
  return (
    <div className="grid gap-4">
      <p className="flex flex-wrap items-center gap-2 text-body">
        {outcome.queued.length > 0 && <Check size={15} className="text-accent-text" aria-hidden />}
        {mailResultText(outcome)}
        <Link
          to={OUTBOX_PATH}
          target="_blank"
          rel="noreferrer"
          className="text-accent-text hover:underline"
        >
          Postausgang öffnen
          <span className="sr-only"> (öffnet in neuem Tab)</span>
        </Link>
      </p>
      <RunSection title="Eingereiht" count={outcome.queued.length}>
        <RunLeftList
          rows={outcome.queued.map((queued) => ({ ...queued, message: queued.recipient }))}
        />
      </RunSection>
      <RunSection title="Ohne E-Mail-Adresse, zum Drucken" count={outcome.withoutAddress.length}>
        <RunLeftList rows={outcome.withoutAddress} />
      </RunSection>
      <RunSection title="Übersprungen" count={outcome.skipped.length}>
        <RunLeftList rows={outcome.skipped} />
      </RunSection>
      <RunSection title="Fehlgeschlagen" count={outcome.failed.length}>
        <RunLeftList rows={outcome.failed} />
      </RunSection>
      <RunSection
        title="Ohne Antwort des Servers"
        count={outcome.unanswered.length}
        hint="Ob diese Rechnungen im Postausgang liegen, zeigt der Postausgang. Erneut versendet werden sie nur, wenn sie dort fehlen."
      >
        <RunLeftList rows={outcome.unanswered} />
      </RunSection>
      <RunSection title="Nicht gesendet" count={outcome.notAsked.length}>
        <RunLeftList rows={outcome.notAsked} />
      </RunSection>
      <RunSection title="Abgewählt" count={outcome.deselected.length}>
        <RunLeftList rows={outcome.deselected} />
      </RunSection>
    </div>
  )
}
