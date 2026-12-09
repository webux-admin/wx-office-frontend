import { useState } from 'react'
import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { ErrorNotice } from '../../components/Notice'
import { TextField } from '../../components/TextField'
import { fieldErrorsOf, isToldByFields } from '../../lib/fieldErrors'
import { parseDecimal } from '../../lib/format'
import {
  draftRateText,
  formatRate,
  issueRateBodyOf,
  rateError,
  rateKindText,
} from '../../lib/issueRate'
import type { IssueRateBody, IssueRateChoice, IssueRateOutlook } from '../../lib/types'

/**
 * The fields of the dialog a refusal of the backend can stand at. The kind is one only where it is
 * chosen: with a known method, a refusal of the kind — the method changed meanwhile — stands above
 * the buttons instead.
 */
function shownFieldsOf(choosesKind: boolean): string[] {
  return choosesKind ? ['exchangeRate', 'exchangeRateKind'] : ['exchangeRate']
}

/**
 * «Kurs bestätigen»: the rate of the ESTV an invoice in a foreign currency is issued at, asked
 * for where the rate in the draft is of another day than its date asks for — MWSTV Art. 45
 * (backend ADR-0189, frontend ADR-0101).
 *
 * <p>Above the field stands which rate it has to be, «Tageskurs der ESTV (Devisen Verkauf) vom
 * 30.11.2026». The field starts with the suggestion of the backend and says where it comes from;
 * nothing is fetched. Where the tenant names no method for the date of the invoice — before a
 * change of method — whoever issues chooses the kind first, and the field takes its suggestion.
 *
 * <p>Confirming issues: the rate goes with the request, and the backend sets it before the seal.
 *
 * @param outlook what issuing asked
 * @param baseCurrency the bookkeeping currency the rate converts into
 * @param busy whether the issuing is under way
 * @param error what the last attempt to issue threw, `null` without one
 * @param onConfirm issues at the rate confirmed
 */
export function IssueRateDialog({
  open,
  outlook,
  baseCurrency,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean
  outlook: IssueRateOutlook
  baseCurrency: string
  busy: boolean
  error: unknown
  onClose: () => void
  onConfirm: (rate: IssueRateBody) => void
}) {
  const choosesKind = outlook.method == null
  const [choice, setChoice] = useState<IssueRateChoice | null>(
    choosesKind ? null : (outlook.choices[0] ?? null),
  )
  const [rate, setRate] = useState(() => suggestionOf(choosesKind ? null : outlook.choices[0]))
  const [attempted, setAttempted] = useState(false)

  const fromServer = fieldErrorsOf(error)
  const ownRateError = attempted ? rateError(rate) : null
  const kindError =
    attempted && choice === null ? 'Die Kursart wählen.' : fromServer.exchangeRateKind
  const confirm = () => {
    setAttempted(true)
    const value = parseDecimal(rate)
    if (choice === null || rateError(rate) !== null || value === null) return
    onConfirm(issueRateBodyOf(choice, value))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Kurs bestätigen"
      description={
        `Die Rechnung in ${outlook.currency} wird zum Kurs der ESTV ihres ` +
        'Rechnungsdatums ausgestellt.'
      }
      onSubmit={busy ? undefined : confirm}
      footer={
        <>
          <DialogCancelButton />
          <Button onClick={confirm} busy={busy}>
            Ausstellen
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {choosesKind ? (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-body font-medium text-text-primary">Kursart</legend>
            <p className="text-small text-text-secondary">
              Für dieses Rechnungsdatum ist die Umrechnungsmethode nicht gespeichert.
            </p>
            {outlook.choices.map((entry) => (
              <label key={entry.exchangeRateKind} className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="issue-rate-kind"
                  className="mt-1"
                  checked={choice?.exchangeRateKind === entry.exchangeRateKind}
                  onChange={() => {
                    setChoice(entry)
                    setRate(suggestionOf(entry))
                  }}
                />
                <span>{rateKindText(entry.exchangeRateKind, entry.rateDate)}</span>
              </label>
            ))}
            {kindError !== undefined && <p className="text-small text-danger">{kindError}</p>}
          </fieldset>
        ) : (
          choice !== null && (
            <p className="text-body font-medium text-text-primary">
              {rateKindText(choice.exchangeRateKind, choice.rateDate)}
            </p>
          )
        )}

        <TextField
          label="Kurs"
          value={rate}
          onChange={(event) => setRate(event.target.value)}
          inputMode="decimal"
          numeric
          required
          error={ownRateError ?? fromServer.exchangeRate}
          hint={hintOf(choice, outlook.currency, baseCurrency)}
        />

        <p className="text-small text-text-secondary">{draftRateText(outlook)}</p>

        {error !== null &&
          error !== undefined &&
          !isToldByFields(error, shownFieldsOf(choosesKind)) && (
          <ErrorNotice error={error} />
        )}
      </div>
    </Dialog>
  )
}

/** What the field starts with: the suggestion, or nothing before a kind is chosen. */
function suggestionOf(choice: IssueRateChoice | null | undefined): string {
  return choice?.suggestedRate == null ? '' : formatRate(choice.suggestedRate)
}

/** What a rate means, and where the suggestion comes from. */
function hintOf(choice: IssueRateChoice | null, currency: string, baseCurrency: string): string {
  const meaning = `Wie viel ${baseCurrency} ein ${currency} wert ist.`
  if (choice?.suggestedRate == null) return meaning
  const origin = choice.suggestionOrigin ? `, ${choice.suggestionOrigin}` : ''
  return `${meaning} Vorschlag ${formatRate(choice.suggestedRate)}${origin}.`
}
