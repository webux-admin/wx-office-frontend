import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice, WarningNotice } from '../../components/Notice'
import { Spinner } from '../../components/Spinner'
import { TextField } from '../../components/TextField'
import { useDebouncedValue } from '../../components/useDebouncedValue'
import { formatAmount, formatDate } from '../../lib/format'
import {
  formatRate,
  groupCountText,
  rateError,
  rateKeyOf,
  rateKindText,
  ratesOf,
  type TypedRate,
} from '../../lib/issueRate'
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
  InvoiceFinaliseRate,
  InvoiceFinaliseRateGroup,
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
 * <p>Drafts in a foreign currency stand in the block «Kurse», one row per currency, kind and day
 * of the rate of the ESTV their dates ask for. A rate typed there asks for the preview again and
 * is the rate the run issues all drafts of the row at (backend ADR-0189, frontend ADR-0101).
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
  // What is typed in the block «Kurse», by group, and the rates it gives once the typing has
  // stopped: the preview is asked for those, and the run issues at exactly them.
  const [typed, setTyped] = useState<Readonly<Record<string, TypedRate>>>({})
  const settled = useDebouncedValue(typed, RATE_DELAY)
  const rates = ratesOf(Object.values(settled))

  const preview = useQuery({
    queryKey: ['invoice-finalise-preview', tenantId, documentIds, rates],
    queryFn: () => fetchFinalisePreview(tenantId, documentIds, rates),
    enabled: open && outcome === null,
    // Always worked out afresh: the box asks for a decision on what it shows.
    staleTime: 0,
    gcTime: 0,
    // Asked again for a rate, the preview before stays on screen, so the block does not vanish
    // under the cursor; the button waits for the new one.
    placeholderData: keepPreviousData,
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
    mutationFn: ({
      confirmed,
      at,
    }: {
      confirmed: InvoiceFinalisePreview
      at: InvoiceFinaliseRate[]
    }) => runFinalise(tenantId, confirmed, at, setAnswered),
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
  // A rate still being typed is not in the preview yet: issuing waits for it.
  const typing = typed !== settled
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
                  if (data !== undefined) run.mutate({ confirmed: data, at: rates })
                }}
                busy={run.isPending}
                disabled={count === 0 || preview.isFetching || preview.isError || typing}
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
          {data.rates.length > 0 && (
            <RateBlock
              groups={data.rates}
              typed={typed}
              disabled={run.isPending}
              onType={(group, input) =>
                setTyped((before) => ({
                  ...before,
                  [rateKeyOf(group)]: {
                    currency: group.currency,
                    exchangeRateKind: group.exchangeRateKind,
                    rateDate: group.rateDate,
                    input,
                  },
                }))
              }
            />
          )}
          <PreviewTable preview={data} heldBack={heldBack} />
        </div>
      )}
    </Dialog>
  )
}

/** How long a typed rate has to stand still before the preview is asked for it, in milliseconds. */
const RATE_DELAY = 400

/**
 * The block «Kurse»: per currency, kind and day of rate the drafts it holds, the rate they carry
 * and a field for the rate of the ESTV that issues all of them (backend ADR-0189).
 *
 * <p>The field starts empty, and the suggestion stands under it, one click away. A draft that
 * carries a rate of another day is not issued without a rate here — its row in the list says
 * so —, because a rate filled in beforehand would be issued by a click nobody reads.
 */
function RateBlock({
  groups,
  typed,
  disabled,
  onType,
}: {
  groups: readonly InvoiceFinaliseRateGroup[]
  typed: Readonly<Record<string, TypedRate>>
  disabled: boolean
  onType: (group: InvoiceFinaliseRateGroup, input: string) => void
}) {
  return (
    <section aria-label="Kurse" className="grid gap-2">
      <h3 className="text-overline font-medium text-text-tertiary">Kurse</h3>
      <table className="w-full border-collapse text-body">
        <thead>
          <tr className="border-b border-line-subtle text-left">
            <th scope="col" className="text-overline py-2 pr-4 font-medium text-text-tertiary">
              Währung und Kurs der ESTV
            </th>
            <th scope="col" className="text-overline py-2 pr-4 font-medium text-text-tertiary">
              Entwürfe
            </th>
            <th
              scope="col"
              className="text-overline w-column-md py-2 font-medium text-text-tertiary"
            >
              Kurs
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const key = rateKeyOf(group)
            return (
              <RateRow
                key={key}
                group={group}
                input={typed[key]?.input ?? ''}
                disabled={disabled}
                onType={(input) => onType(group, input)}
              />
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

/** One group of the block «Kurse». */
function RateRow({
  group,
  input,
  disabled,
  onType,
}: {
  group: InvoiceFinaliseRateGroup
  input: string
  disabled: boolean
  onType: (input: string) => void
}) {
  const kind = rateKindText(group.exchangeRateKind, group.rateDate)
  const error = input.trim() === '' ? null : rateError(input)
  const suggestion = group.suggestedRate == null ? null : formatRate(group.suggestedRate)
  const missing = group.needingRate > 0 && (input.trim() === '' || error !== null)
  return (
    <tr className="border-b border-line-subtle last:border-b-0 align-top">
      <td className="py-2 pr-4">
        <span className="grid">
          <span className="font-medium">{group.currency}</span>
          <span className="text-small text-text-secondary">{kind}</span>
        </span>
      </td>
      <td className="py-2 pr-4">
        <span className="grid">
          <span>{groupCountText(group)}</span>
          <span className="text-small text-text-secondary">
            {group.draftRate == null
              ? 'In den Entwürfen verschiedene Kurse'
              : `In den Entwürfen ${formatRate(group.draftRate)}`}
          </span>
        </span>
      </td>
      <td className="py-2">
        <span className="grid gap-1">
          <TextField
            label={`Kurs ${group.currency}, ${kind}`}
            labelHidden
            value={input}
            onChange={(event) => onType(event.target.value)}
            inputMode="decimal"
            numeric
            disabled={disabled}
            error={error ?? undefined}
          />
          {suggestion !== null && input.trim() !== suggestion && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onType(suggestion)}
              className={
                'text-left text-small text-text-secondary underline underline-offset-2 ' +
                'hover:text-text-primary'
              }
            >
              Vorschlag {suggestion} übernehmen
              {group.suggestionOrigin ? ` (${group.suggestionOrigin})` : ''}
            </button>
          )}
          {missing && (
            <span className="text-small font-medium text-warning">
              Ohne Kurs{' '}
              {group.needingRate === 1
                ? 'wird 1 Entwurf'
                : `werden ${group.needingRate} Entwürfe`}{' '}
              nicht ausgestellt.
            </span>
          )}
        </span>
      </td>
    </tr>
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
