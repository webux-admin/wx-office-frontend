import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { Button } from '../../components/Button'
import { CheckboxField } from '../../components/CheckboxField'
import { Dialog } from '../../components/Dialog'
import { ErrorNotice } from '../../components/Notice'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import { api } from '../../lib/api'
import { parseDecimal } from '../../lib/format'
import type { CopyPriceMode, Partner, SalesDocument } from '../../lib/types'
import { freeLineWarning, type UpdateHeaderRequest } from './headerForm'
import { PartnerQuickSearch } from './PartnerQuickSearch'
import { partnerCustomerSource, partnerLabel } from './partnerSearch'

type ChangePartnerDialogProps = {
  tenantId: number
  /** Path of the document, without a trailing slash, for example `/api/tenants/1/orders/42`. */
  base: string
  open: boolean
  onClose: () => void
  document: SalesDocument
  /** Called with the document the backend answered with, so the mask shows the new head. */
  onChanged: (document: SalesDocument) => void
}

/**
 * Moves a draft to another customer.
 *
 * <p>Two things follow from that and are decided here, not silently: what happens to the
 * prices, and which currency the document is written in.
 *
 * <p>Prices start on "re-price". Another customer means another price list, and a draft that
 * quietly keeps the prices of the previous one is the kind of mistake nobody finds before the
 * document is out. Keeping them stays available for the case where the amounts were agreed;
 * the amounts are converted into the new currency either way, because converting is
 * arithmetic and not a price (ADR-0037).
 *
 * <p>A document in a foreign currency needs an exchange rate, so the rate is asked for right
 * here rather than left to a refusal from the backend and a second visit to the head data.
 *
 * <p>Positions written by hand cannot be re-priced: there is no catalogue entry behind them.
 * They are named by their line number before the change is sent, because after it nothing on
 * screen says which lines were left alone.
 *
 * <p>The customer is searched on the server, like on a new document: a list of the first two
 * hundred would not hold the one being looked for (frontend ADR-0097).
 */
export function ChangePartnerDialog({
  tenantId,
  base,
  open,
  onClose,
  document,
  onChanged,
}: ChangePartnerDialogProps) {
  const [partnerTerm, setPartnerTerm] = useState('')
  const [chosen, setChosen] = useState<Partner | undefined>(undefined)
  const [priceMode, setPriceMode] = useState<CopyPriceMode>('RECALCULATE')
  const [takeCurrency, setTakeCurrency] = useState(true)
  const [exchangeRate, setExchangeRate] = useState('')
  const [exchangeRateDate, setExchangeRateDate] = useState('')

  const otherCurrency =
    chosen?.currency !== undefined && chosen.currency !== document.currency
      ? chosen.currency
      : undefined
  const currencyChanges = otherCurrency !== undefined && takeCurrency
  const warning = freeLineWarning(document.lines, priceMode)

  // Into the bookkeeping currency, so the tenant currency needs none: there the rate is 1.
  const rate = parseDecimal(exchangeRate)
  const needsRate = currencyChanges && otherCurrency !== document.baseCurrency
  const rateMissing = needsRate && (rate === null || rate <= 0)

  const defaults = () => {
    setPriceMode('RECALCULATE')
    setTakeCurrency(true)
    setExchangeRate('')
    setExchangeRateDate('')
  }

  const reset = () => {
    setPartnerTerm('')
    setChosen(undefined)
    defaults()
  }

  // Every decision below belongs to the customer it was taken for. Picking another one
  // starts them over rather than carrying "keep the amounts" across to somebody else.
  const chooseCustomer = (partner: Partner) => {
    setChosen(partner)
    setPartnerTerm(partnerLabel(partner))
    defaults()
  }

  const change = useMutation({
    mutationFn: (partner: Partner) => {
      const payload: UpdateHeaderRequest = {
        partnerId: partner.id,
        currencyCode: currencyChanges ? otherCurrency : undefined,
        exchangeRate: needsRate && rate !== null ? rate : undefined,
        exchangeRateDate: needsRate && exchangeRateDate !== '' ? exchangeRateDate : undefined,
        priceMode,
      }
      return api.put<SalesDocument>(`${base}/header`, payload)
    },
    onSuccess: (answer) => {
      onChanged(answer)
      reset()
      onClose()
    },
  })

  // Closing throws the choice away; a refusal keeps it, so the message can be read next to
  // what caused it.
  const close = () => {
    reset()
    change.reset()
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      wide
      title="Kunde wechseln"
      description="Adresse, Sprache und Zahlungskondition werden vom neuen Kunden übernommen. Positionen und Texte bleiben."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Abbrechen
          </Button>
          <Button
            onClick={() => {
              if (chosen !== undefined) change.mutate(chosen)
            }}
            busy={change.isPending}
            disabled={chosen === undefined || rateMissing}
          >
            Wechseln
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <PartnerQuickSearch
          source={partnerCustomerSource(tenantId)}
          term={partnerTerm}
          onTerm={(term) => {
            setPartnerTerm(term)
            // Typing gives up the customer that was taken over, and the decisions with them.
            setChosen(undefined)
          }}
          chosen={chosen !== undefined}
          onChoose={chooseCustomer}
          chosenHint="Tippen sucht einen anderen Kunden."
          emptyHint="Es gibt keinen aktiven Kunden, auf den gewechselt werden könnte."
        />

        {otherCurrency !== undefined && (
          <CheckboxField
            label={`Beleg in ${otherCurrency} führen`}
            hint={`Dieser Kunde wird in ${otherCurrency} fakturiert, der Beleg steht in ${document.currency}. Abwählen lässt den Beleg in ${document.currency}.`}
            checked={takeCurrency}
            onChange={(event) => setTakeCurrency(event.target.checked)}
          />
        )}

        {needsRate && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Umrechnungskurs"
              value={exchangeRate}
              onChange={(event) => setExchangeRate(event.target.value)}
              inputMode="decimal"
              numeric
              hint={`Wie viel ${document.baseCurrency ?? document.currency} ein ${otherCurrency} wert ist. Ohne Kurs lässt sich der Beleg nicht in einer Fremdwährung führen.`}
            />
            <TextField
              label="Kursdatum"
              type="date"
              value={exchangeRateDate}
              onChange={(event) => setExchangeRateDate(event.target.value)}
              tooltip="Leer lassen, dann gilt das Belegdatum."
            />
          </div>
        )}

        <SelectField
          label="Preise"
          value={priceMode}
          onChange={(event) => setPriceMode(event.target.value as CopyPriceMode)}
          hint={
            currencyChanges
              ? `Neu bepreisen holt jede Katalogposition aus der Preisliste des neuen Kunden. Beträge behalten lässt sie stehen — in ${otherCurrency} umgerechnet werden sie so oder so.`
              : 'Neu bepreisen holt jede Katalogposition aus der Preisliste des neuen Kunden. Menge, Rabatt und Leistungsdaten bleiben.'
          }
        >
          <option value="RECALCULATE">Neu bepreisen</option>
          <option value="COPY">Beträge behalten</option>
        </SelectField>

        {/* Always in the document, never only when it has something to say: a live region
            that appears together with its text is inserted rather than changed, and most
            screen readers stay silent about that. */}
        <p aria-live="polite" className="flex items-start gap-2 text-small text-text-secondary">
          {warning !== undefined && (
            <>
              <AlertTriangle size={14} className="mt-px shrink-0 text-text-tertiary" aria-hidden />
              {warning}
            </>
          )}
        </p>

        {change.error !== null && <ErrorNotice error={change.error} />}
      </div>
    </Dialog>
  )
}
