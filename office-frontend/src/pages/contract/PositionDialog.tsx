import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Button } from '../../components/Button'
import { CheckboxField } from '../../components/CheckboxField'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { LookupField, MarkedText } from '../../components/LookupField'
import { SelectField } from '../../components/SelectField'
import { TextAreaField } from '../../components/TextAreaField'
import { TextField } from '../../components/TextField'
import { useFieldErrors } from '../../components/useFieldErrors'
import { api } from '../../lib/api'
import {
  BILLING_INTERVAL_LABELS,
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_PRODUCT_NUMBER_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  contractServicesUrl,
  contractsKey,
  emptyPositionForm,
  includableService,
  isBillingInterval,
  positionComplaints,
  positionIncludedText,
  positionTerms,
  resolvedPriceUrl,
  withInclusive,
  withIncludedService,
  withoutIncludedTime,
  type PositionForm,
  type PositionTerms,
} from '../../lib/contract'
import { parseDecimal } from '../../lib/format'
import type { ContractService, Product, ResolvedPrice } from '../../lib/types'
import { CatalogueSelect } from '../../masterdata/CatalogueSelect'
import { MasterDataSelect } from '../../masterdata/MasterDataSelect'
import { ProductQuickSearch } from '../document/ProductQuickSearch'
import { useVatText } from '../document/productInfo'

/**
 * Adds a position to a contract, or changes one it already has.
 *
 * <p>Nothing is sent from here: the position goes into the form of the contract and is saved
 * with it. A product taken from the catalogue only fills the fields — what is stored are the
 * values, and every one of them stays free to change (backend ADR-0144).
 *
 * <p>An «Inklusivposition» has no price: the invoice lists it, the other positions pay for it.
 * The one exception to values only is its service in hours, named by id: the quantity is then the
 * time each period includes, and the time tracking bills only what goes beyond it. A service taken
 * from the catalogue is that service without choosing it a second time (backend ADR-0176,
 * ADR-0180). Time beside a price was agreed before; it is shown and can only be taken off.
 */
export function PositionDialog({
  tenantId,
  open,
  onClose,
  onSubmit,
  position,
  currency,
  partnerId,
  dateOfSupply,
  mayReadProducts,
}: {
  tenantId: number
  open: boolean
  onClose: () => void
  onSubmit: (position: PositionForm) => void
  /** The position being changed; absent while a new one is added. */
  position?: PositionForm
  /** The currency the other positions are in, empty while there are none. */
  currency: string
  /** The customer of the contract, empty while none is chosen. */
  partnerId: string
  /** The first day of the contract, which decides the price period; empty for today. */
  dateOfSupply: string
  /** Whether the catalogue may be read; without the right the position is free text only. */
  mayReadProducts: boolean
}) {
  const [form, setForm] = useState(() => position ?? emptyPositionForm(currency))
  // The service of the product taken from the catalogue, for when the position turns inclusive.
  const [takenService, setTakenService] = useState<ContractService | null>(null)
  // What the position said before «Inklusivposition» was switched, so a slip of the box loses
  // nothing. Of one product only: another one brings terms of its own.
  const [aside, setAside] = useState<PositionTerms | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  const { errors, check, reset } = useFieldErrors(() => positionComplaints(form), null)

  // It stays mounted, so it has to forget what was typed the last time it was open.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm(position ?? emptyPositionForm(currency))
      setTakenService(null)
      setAside(null)
      reset()
    }
  }

  const set = <K extends keyof PositionForm>(field: K, value: PositionForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }))

  const submit = () => {
    if (check()) onSubmit(form)
  }

  const takeProduct = (product: Product) => {
    const service = includableService(product)
    setTakenService(service)
    setAside(null)
    setForm((current) => {
      const taken = {
        ...current,
        title: product.name,
        productNumber: product.productNumber ?? '',
        vatCategory: product.vatCategory ?? 'STANDARD',
      }
      if (!current.inclusive) return taken
      return service === null ? withoutIncludedTime(taken) : withIncludedService(taken, service)
    })
  }

  const countsTime = form.inclusive && form.includedProductId !== null
  const timeBesideThePrice = form.inclusive ? null : positionIncludedText(form)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={position ? 'Position bearbeiten' : 'Position hinzufügen'}
      onSubmit={submit}
      wide
      footer={
        <>
          <DialogCancelButton />
          <Button onClick={submit} shortcut>
            {position ? 'Übernehmen' : 'Hinzufügen'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {mayReadProducts && open && (
          <CatalogueChoice
            tenantId={tenantId}
            partnerId={partnerId}
            dateOfSupply={dateOfSupply}
            quantity={parseDecimal(form.quantity) ?? 1}
            priced={!form.inclusive}
            onTake={takeProduct}
            onPrice={(price) => setForm((current) => ({ ...current, ...price }))}
          />
        )}

        <CheckboxField
          label="Inklusivposition"
          hint="Ohne eigenen Preis: die Rechnung führt sie ohne Preis auf, bezahlt ist sie mit den anderen Positionen."
          checked={form.inclusive}
          onChange={(event) => {
            setAside(positionTerms(form))
            setForm(withInclusive(form, event.target.checked, aside, takenService))
          }}
        />

        <TextField
          label="Bezeichnung"
          value={form.title}
          onChange={(event) => set('title', event.target.value)}
          maxLength={POSITION_TITLE_MAX_LENGTH}
          required
          error={errors.title}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Produktnummer"
            value={form.productNumber}
            onChange={(event) => set('productNumber', event.target.value)}
            maxLength={POSITION_PRODUCT_NUMBER_MAX_LENGTH}
            error={errors.productNumber}
            tooltip="Ein Wert, kein Verweis: der Vertrag bleibt, wie er ist, wenn das Produkt sich ändert."
          />
          <SelectField
            label="Intervall"
            value={form.interval}
            onChange={(event) => {
              const value = event.target.value
              set('interval', isBillingInterval(value) ? value : '')
            }}
            required
            error={errors.interval}
          >
            {Object.entries(BILLING_INTERVAL_LABELS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </SelectField>
        </div>
        <TextAreaField
          label="Text"
          value={form.description}
          onChange={(event) => set('description', event.target.value)}
          maxLength={POSITION_DESCRIPTION_MAX_LENGTH}
          rows={3}
          error={errors.description}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label={countsTime ? 'Dauer' : 'Menge'}
            value={form.quantity}
            onChange={(event) => set('quantity', event.target.value)}
            inputMode="decimal"
            numeric
            required
            error={errors.quantity}
            tooltip={countsTime ? 'Stunden je Intervall: 6, 1.5 oder 0:30.' : 'Je Intervall.'}
          />
          {form.inclusive && (
            <div className="sm:col-span-2">
              <IncludedServiceField
                tenantId={tenantId}
                term={form.includedServiceTerm}
                chosen={form.includedProductId !== null}
                onTerm={(term) =>
                  setForm((current) => ({
                    ...current,
                    includedServiceTerm: term,
                    includedProductId: null,
                    includedServiceName: '',
                  }))
                }
                onChoose={(service) =>
                  setForm((current) => withIncludedService(current, service))
                }
                error={errors.includedProductId}
              />
            </div>
          )}
          {!form.inclusive && (
            <TextField
              label="Einzelpreis"
              value={form.unitPrice}
              onChange={(event) => set('unitPrice', event.target.value)}
              inputMode="decimal"
              numeric
              required
              error={errors.unitPrice}
              tooltip="0.00 ist eine Gratisleistung. Ein Rabatt ist ein tieferer Preis, kein negativer."
            />
          )}
          {/* Stays mounted on an inclusive position: it picks the currency of the tenant, and the
              position goes out in the one of the contract. */}
          <div className={form.inclusive && errors.currency === undefined ? 'hidden' : undefined}>
            <MasterDataSelect
              label="Währung"
              tenantId={tenantId}
              list="currencies"
              value={form.currency}
              onChange={(code) => set('currency', code)}
              required
              error={errors.currency}
              tooltip="Alle Positionen eines Vertrags lauten auf dieselbe Währung. Ein Preis aus dem Katalog lautet auf die Währung des Mandanten."
            />
          </div>
        </div>
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <CatalogueSelect
            label="MwSt-Kategorie"
            tenantId={tenantId}
            catalogue="vat-category"
            value={form.vatCategory}
            onChange={(code) => set('vatCategory', code)}
            required
            error={errors.vatCategory}
            tooltip="Den Satz bestimmt die Rechnung, nach dem Leistungsdatum."
          />
          {!form.inclusive && (
            <CheckboxField
              label="Preis inkl. MWST"
              checked={form.priceIncludesVat}
              onChange={(event) => set('priceIncludesVat', event.target.checked)}
            />
          )}
        </div>
        {timeBesideThePrice !== null && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line-subtle px-4 py-3">
            <p className="text-small text-text-secondary">
              Diese Position {timeBesideThePrice}. Neu ist enthaltene Zeit eine eigene
              Inklusivposition; diese hier bleibt, bis sie entfernt wird.
            </p>
            <Button variant="secondary" onClick={() => setForm(withoutIncludedTime)}>
              Enthaltene Zeit entfernen
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}

/**
 * The service an inclusive position includes time of: a search over the active services in hours,
 * from the lookup of the contract module, so no product right is needed (backend ADR-0176).
 * Empty, the position is only listed.
 */
function IncludedServiceField({
  tenantId,
  term,
  chosen,
  onTerm,
  onChoose,
  error,
}: {
  tenantId: number
  term: string
  chosen: boolean
  onTerm: (term: string) => void
  onChoose: (service: ContractService) => void
  error?: string
}) {
  return (
    <LookupField<ContractService>
      label="Leistung"
      term={term}
      onTerm={onTerm}
      chosen={chosen}
      onChoose={onChoose}
      queryKey={[...contractsKey(tenantId), 'services']}
      load={(search) => api.get<ContractService[]>(contractServicesUrl(tenantId, search))}
      keyOf={(service) => service.productId}
      renderHit={(service, search) => (
        <>
          <span className="w-[5.375rem] shrink-0 truncate font-mono text-small text-text-tertiary">
            <MarkedText text={service.productNumber ?? '–'} term={search} />
          </span>
          <span className="truncate text-body text-text-primary" title={service.name}>
            <MarkedText text={service.name} term={search} />
          </span>
        </>
      )}
      listLabel="Leistungen"
      emptyText="Es gibt keine aktive Leistung in Stunden. Enthalten sein kann nur Zeit einer Leistung in Stunden."
      failureText="Die Leistungen konnten nicht gelesen werden."
      tooltip="Erfasste Zeit dieser Leistung ist bis zur Dauer je Intervall inklusive; was darüber hinausgeht, wird zum Preis der Leistung verrechnet, was übrig bleibt, verfällt. Leer: die Position wird nur aufgeführt."
      error={error}
    />
  )
}

/**
 * The catalogue as a source of suggestions: taking a product fills name, number, VAT category
 * and the price this customer pays, and nothing else. A position without a price asks for none.
 *
 * <p>The price is the one the product module resolves for the customer — customer price,
 * price group, base price — on the first day of the contract. Without a customer there is no
 * price to resolve, so the field waits for one.
 */
function CatalogueChoice({
  tenantId,
  partnerId,
  dateOfSupply,
  quantity,
  priced,
  onTake,
  onPrice,
}: {
  tenantId: number
  partnerId: string
  dateOfSupply: string
  quantity: number
  /** Whether the position has a price, so the one of the customer is asked for. */
  priced: boolean
  onTake: (product: Product) => void
  onPrice: (price: Pick<PositionForm, 'unitPrice' | 'priceIncludesVat'>) => void
}) {
  const location = useLocation()
  const [term, setTerm] = useState('')
  const [taken, setTaken] = useState(false)
  const [priceMissing, setPriceMissing] = useState(false)
  const { vatOf } = useVatText(tenantId, dateOfSupply)

  if (partnerId === '') {
    return (
      <TextField
        label="Produkt"
        value=""
        onChange={() => {}}
        disabled
        hint="Zuerst den Kunden wählen: sein Preis wird vorgeschlagen."
      />
    )
  }

  const take = async (product: Product) => {
    setTerm(product.productNumber ? `${product.productNumber} · ${product.name}` : product.name)
    setTaken(true)
    setPriceMissing(false)
    onTake(product)
    if (!priced) return
    try {
      const price = await api.get<ResolvedPrice>(
        resolvedPriceUrl(tenantId, Number(partnerId), product.id, quantity, dateOfSupply),
      )
      onPrice({ unitPrice: String(price.price), priceIncludesVat: price.includesVat })
    } catch {
      setPriceMissing(true)
    }
  }

  return (
    <div className="grid gap-1">
      <ProductQuickSearch
        tenantId={tenantId}
        term={term}
        onTerm={(typed) => {
          setTerm(typed)
          setTaken(false)
        }}
        chosen={taken}
        onChoose={(product) => void take(product)}
        vatOf={vatOf}
        back={{ origin: { from: location.pathname, label: 'Vertrag' } }}
      />
      {priced && priceMissing && (
        <p role="status" className="text-small text-warning">
          Für diesen Kunden ist kein Preis hinterlegt. Den Einzelpreis bitte selbst eintragen.
        </p>
      )}
    </div>
  )
}
