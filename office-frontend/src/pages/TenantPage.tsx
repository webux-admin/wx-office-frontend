import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { CheckboxField } from '../components/CheckboxField'
import { FormMask } from '../components/FormMask'
import { ErrorNotice, LoadingBlock } from '../components/Notice'
import { Panel } from '../components/Panel'
import { SelectField } from '../components/SelectField'
import { TextAreaField } from '../components/TextAreaField'
import { TextField } from '../components/TextField'
import { useChangeTracker } from '../components/useChangeTracker'
import { useFieldErrors } from '../components/useFieldErrors'
import { useAuth } from '../auth/useAuth'
import { RequirePermission } from '../layout/RequireTenant'
import { api } from '../lib/api'
import { parseDecimal } from '../lib/format'
import {
  MONTHLY_INVOICE_DETAILS,
  monthlyInvoiceDetailLabel,
  toMonthlyInvoiceDetail,
} from '../lib/monthlyInvoiceDetail'
import { originOf, type Origin } from '../lib/origin'
import type {
  MonthlyInvoiceDetail,
  ReferenceType,
  Tenant,
  VatAccountingBasis,
  VatExchangeRateMethod,
  VatMethod,
} from '../lib/types'
import { CatalogueSelect } from '../masterdata/CatalogueSelect'
import { MasterDataSelect } from '../masterdata/MasterDataSelect'
import { PaymentTermSelect } from '../masterdata/PaymentTermSelect'

/** The company the books belong to: address, VAT, bank and the defaults for its documents. */
export function TenantPage() {
  return (
    <RequirePermission permission="TENANT_READ">
      <TenantLoader />
    </RequirePermission>
  )
}

function TenantLoader() {
  const { id } = useParams()
  const creating = id === 'neu'

  const tenant = useQuery({
    queryKey: ['tenant', id],
    queryFn: () => api.get<Tenant>(`/api/tenants/${id}`),
    enabled: !creating,
  })

  if (creating) return <TenantMask tenant={null} />
  if (tenant.isPending) return <LoadingBlock label="Mandant wird geladen" />
  if (tenant.error) {
    return (
      <div className="p-8">
        <ErrorNotice error={tenant.error} />
      </div>
    )
  }
  return <TenantMask key={tenant.data.id} tenant={tenant.data} />
}

type TenantForm = {
  code: string
  name: string
  legalForm: string
  uid: string
  commercialRegisterName: string
  vatLiable: boolean
  vatMethod: VatMethod
  vatSaldoRate: string
  vatLiableFrom: string
  vatAccountingBasis: VatAccountingBasis
  vatAccountingBasisFrom: string
  vatExchangeRateMethod: VatExchangeRateMethod
  vatExchangeRateMethodFrom: string
  vatPeriodsLockedUntil: string
  street: string
  buildingNumber: string
  postalCode: string
  town: string
  country: string
  email: string
  phone: string
  website: string
  iban: string
  qrIban: string
  bankName: string
  referenceType: ReferenceType
  qrCustomerId: string
  baseCurrency: string
  fiscalYearStartMonth: string
  defaultLanguage: string
  defaultPaymentTerm: string
  cashRoundingEnabled: boolean
  cashRoundingIncrement: string
  overpaymentRoundingLimit: string
  overpaymentKeepLimit: string
  overpaymentKeepMaximum: string
  invoiceFooterText: string
  monthlyInvoiceDetail: MonthlyInvoiceDetail
}

function initial(tenant: Tenant | null): TenantForm {
  return {
    code: tenant?.code ?? '',
    name: tenant?.name ?? '',
    legalForm: tenant?.legalForm ?? '',
    uid: tenant?.uid ?? '',
    commercialRegisterName: tenant?.commercialRegisterName ?? '',
    vatLiable: tenant?.vat?.vatLiable === true,
    vatMethod: tenant?.vat?.vatMethod ?? 'EFFECTIVE',
    vatSaldoRate: tenant?.vat?.vatSaldoRate?.toString() ?? '',
    vatLiableFrom: tenant?.vat?.vatLiableFrom ?? '',
    // «Vereinbarte Entgelte» is the statutory default of MWSTG Art. 39 Abs. 1 — settling by
    // collected considerations needs the tax authority's approval. So the pre-selection is the
    // law and not a guess, and the field is compulsory anyway once the tenant is liable.
    vatAccountingBasis: tenant?.vat?.vatAccountingBasis ?? 'AGREED_CONSIDERATION',
    vatAccountingBasisFrom: tenant?.vat?.vatAccountingBasisFrom ?? '',
    // MWSTV Art. 45 Abs. 3 leaves the choice to the tenant, so the law has no default here. The
    // daily rate is the one the backend gives a tenant on creation and gave every liable tenant
    // with V164 — the rate of the invoice date, which is what drafts carried before (ADR-0189).
    vatExchangeRateMethod: tenant?.vat?.vatExchangeRateMethod ?? 'DAILY_RATE',
    vatExchangeRateMethodFrom: tenant?.vat?.vatExchangeRateMethodFrom ?? '',
    vatPeriodsLockedUntil: tenant?.vatPeriodsLockedUntil ?? '',
    street: tenant?.address?.street ?? '',
    buildingNumber: tenant?.address?.buildingNumber ?? '',
    postalCode: tenant?.address?.postalCode ?? '',
    town: tenant?.address?.town ?? '',
    country: tenant?.address?.country ?? '',
    email: tenant?.contact?.email ?? '',
    phone: tenant?.contact?.phone ?? '',
    website: tenant?.contact?.website ?? '',
    iban: tenant?.bank?.iban ?? '',
    qrIban: tenant?.bank?.qrIban ?? '',
    bankName: tenant?.bank?.bankName ?? '',
    referenceType: tenant?.bank?.referenceType ?? 'NON',
    qrCustomerId: tenant?.bank?.qrCustomerId ?? '',
    baseCurrency: tenant?.baseCurrency ?? '',
    fiscalYearStartMonth: `${tenant?.fiscalYearStartMonth ?? 1}`,
    defaultLanguage: tenant?.defaultLanguage ?? '',
    defaultPaymentTerm: tenant?.defaultPaymentTerm ?? '',
    cashRoundingEnabled: tenant?.cashRoundingEnabled === true,
    cashRoundingIncrement: tenant?.cashRoundingIncrement?.toString() ?? '0.05',
    overpaymentRoundingLimit: tenant?.overpaymentRoundingLimit?.toString() ?? '0.05',
    overpaymentKeepLimit: tenant?.overpaymentKeepLimit?.toString() ?? '1.00',
    overpaymentKeepMaximum: tenant?.overpaymentKeepMaximum?.toString() ?? '5.00',
    invoiceFooterText: tenant?.invoiceFooterText ?? '',
    monthlyInvoiceDetail: tenant?.monthlyInvoiceDetail ?? 'DETAILED',
  }
}

/** Why the selection lists are out of reach while the tenant is being created. */
const AFTER_CREATION =
  'Wählbar, sobald der Mandant angelegt ist: seine Auswahllisten entstehen mit ihm.'

/** Where a tenant mask goes when it was opened without naming a screen to return to. */
const LIST: Origin = { from: '/mandanten', label: 'Mandanten' }

function TenantMask({ tenant }: { tenant: Tenant | null }) {
  const { can } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const origin = originOf(useLocation().state, LIST)
  const mayWrite = can('TENANT_WRITE')
  const creating = tenant === null
  // A tenant that does not exist yet has no lists to read; see the hint on those fields.
  const tenantId = tenant?.id ?? null

  const [form, setForm] = useState<TenantForm>(initial(tenant))
  const { changed, track } = useChangeTracker()

  const set = <K extends keyof TenantForm>(field: K, value: TenantForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }))

  const payload = (): Partial<Tenant> => ({
    code: form.code.trim(),
    name: form.name.trim(),
    legalForm: form.legalForm || undefined,
    uid: form.uid.trim() || undefined,
    commercialRegisterName: form.commercialRegisterName.trim() || undefined,
    // The whole block is replaced on every save, never merged — a field left out here is a
    // field cleared over there. That is why the accounting basis travels: without it the
    // backend refuses every liable tenant with «Ein steuerpflichtiger Mandant braucht eine
    // Abrechnungsart», and this mask could not save one at all (backend ADR-0100). The method of
    // converting a foreign currency is required the same way (backend ADR-0189).
    vat: {
      vatLiable: form.vatLiable,
      vatMethod: form.vatLiable ? form.vatMethod : undefined,
      vatSaldoRate:
        form.vatLiable && form.vatMethod === 'SALDO'
          ? (parseDecimal(form.vatSaldoRate) ?? undefined)
          : undefined,
      vatLiableFrom: form.vatLiable ? form.vatLiableFrom || undefined : undefined,
      vatAccountingBasis: form.vatLiable ? form.vatAccountingBasis : undefined,
      vatAccountingBasisFrom: form.vatLiable
        ? form.vatAccountingBasisFrom || undefined
        : undefined,
      vatExchangeRateMethod: form.vatLiable ? form.vatExchangeRateMethod : undefined,
      vatExchangeRateMethodFrom: form.vatLiable
        ? form.vatExchangeRateMethodFrom || undefined
        : undefined,
    },
    // On the top level and not in the block above, exactly as the backend carries it. An empty
    // field sends nothing, and nothing keeps what is stored: resetting to «gar nichts
    // abgerechnet» is an intervention and not a day-to-day step (backend ADR-0113).
    vatPeriodsLockedUntil: form.vatPeriodsLockedUntil || undefined,
    address: {
      street: form.street.trim() || undefined,
      buildingNumber: form.buildingNumber.trim() || undefined,
      postalCode: form.postalCode.trim(),
      town: form.town.trim(),
      country: form.country || undefined,
    },
    contact: {
      email: form.email.trim() || undefined,
      phone: form.phone.trim() || undefined,
      website: form.website.trim() || undefined,
    },
    bank: {
      iban: form.iban.replace(/\s/g, '') || undefined,
      qrIban: form.qrIban.replace(/\s/g, '') || undefined,
      bankName: form.bankName.trim() || undefined,
      referenceType: form.referenceType,
      qrCustomerId: form.qrCustomerId || undefined,
    },
    baseCurrency: form.baseCurrency || undefined,
    fiscalYearStartMonth: parseDecimal(form.fiscalYearStartMonth) ?? undefined,
    defaultLanguage: form.defaultLanguage || undefined,
    defaultPaymentTerm: form.defaultPaymentTerm || undefined,
    cashRoundingEnabled: form.cashRoundingEnabled,
    cashRoundingIncrement: form.cashRoundingEnabled
      ? (parseDecimal(form.cashRoundingIncrement) ?? undefined)
      : undefined,
    overpaymentRoundingLimit: parseDecimal(form.overpaymentRoundingLimit) ?? undefined,
    overpaymentKeepLimit: parseDecimal(form.overpaymentKeepLimit) ?? undefined,
    overpaymentKeepMaximum: parseDecimal(form.overpaymentKeepMaximum) ?? undefined,
    invoiceFooterText: form.invoiceFooterText.trim() || undefined,
    monthlyInvoiceDetail: form.monthlyInvoiceDetail,
    // Neither the module switch nor the two count thresholds are sent any more. They live on
    // «Systemeinstellungen → Module», and a payload that leaves a field out changes nothing
    // about it — which is what keeps every save of this form from switching the store off
    // (backend ADR-0078 and ADR-0079).
  })

  const save = useMutation({
    mutationFn: () =>
      tenant
        ? api.put<Tenant>(`/api/tenants/${tenant.id}`, payload())
        : api.post<Tenant>('/api/tenants', payload()),
    // Saving finishes the mask, so it closes and gives way to the screen it was opened from.
    // The entry is replaced instead of pushed: a mask that has been saved is not a place to
    // return to with the back button.
    // Creating is the exception this mask makes for itself. VAT, bank and the document
    // defaults are out of reach until the tenant exists, and the panel above promises them
    // for afterwards; without a payment account there is no QR bill. So the new record opens
    // instead of closing, and the origin travels with it.
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ['tenant'] })
      void queryClient.invalidateQueries({ queryKey: ['tenants'] })
      if (tenant) {
        void navigate(origin.from, { replace: true })
        return
      }
      void navigate(`/mandanten/${saved.id}`, { replace: true, state: { origin } })
    },
  })

  // The sender address needs a postal code and a town, or every document goes out without one.
  const fields = useFieldErrors(
    () => ({
      ...(form.code.trim() === '' ? { code: 'Der Code ist erforderlich.' } : {}),
      ...(form.name.trim() === '' ? { name: 'Der Name ist erforderlich.' } : {}),
      ...(form.postalCode.trim() === ''
        ? { postalCode: 'Ohne Postleitzahl fehlt die Absenderadresse auf jedem Beleg.' }
        : {}),
      ...(form.town.trim() === ''
        ? { town: 'Ohne Ort fehlt die Absenderadresse auf jedem Beleg.' }
        : {}),
    }),
    save.error,
  )

  const submit = () => {
    if (fields.check()) save.mutate()
  }

  return (
    <FormMask
      title={tenant ? tenant.name : 'Neuer Mandant'}
      back={{ to: origin.from, label: origin.label }}
      subtitle={
        tenant ? (
          <span className="flex items-center gap-2">
            <span className="font-mono text-small">{tenant.code}</span>
            {tenant.active === false && <Badge tone="muted">Deaktiviert</Badge>}
          </span>
        ) : (
          'Der Mandant ist der Absender jedes Belegs.'
        )
      }
      actions={
        mayWrite && (
          <Button onClick={submit} busy={save.isPending} shortcut>
            Speichern
          </Button>
        )
      }
      dirty={changed}
      onSubmit={mayWrite && !save.isPending ? submit : undefined}
    >
      <div {...track} className="grid gap-6 lg:grid-cols-2">
        {save.error !== null && (
          <div className="lg:col-span-2">
            <ErrorNotice error={save.error} />
          </div>
        )}

        <Panel title="Firma">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Code"
              error={fields.errors.code}
              value={form.code}
              onChange={(event) => set('code', event.target.value)}
              disabled={!mayWrite}
              maxLength={20}
            />
            <MasterDataSelect
              label="Rechtsform"
              tenantId={tenantId}
              list="legal-forms"
              value={form.legalForm}
              storedLabel={tenant?.legalFormLabel}
              onChange={(code) => set('legalForm', code)}
              disabled={!mayWrite || creating}
              emptyLabel="Bitte wählen"
              hint={creating ? AFTER_CREATION : undefined}
            />
            <TextField
              label="Name"
              error={fields.errors.name}
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              disabled={!mayWrite}
              maxLength={70}
              className="sm:col-span-2"
            />
            <TextField
              label="UID"
              value={form.uid}
              onChange={(event) => set('uid', event.target.value)}
              disabled={!mayWrite}
              placeholder="CHE-123.456.789"
              tooltip="Die Prüfziffer kontrolliert das Backend."
            />
            <TextField
              label="Handelsregistername"
              value={form.commercialRegisterName}
              onChange={(event) => set('commercialRegisterName', event.target.value)}
              disabled={!mayWrite}
              maxLength={140}
            />
          </div>
        </Panel>

        <Panel title="Adresse und Kontakt">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Strasse"
              value={form.street}
              onChange={(event) => set('street', event.target.value)}
              disabled={!mayWrite}
            />
            <TextField
              label="Nummer"
              value={form.buildingNumber}
              onChange={(event) => set('buildingNumber', event.target.value)}
              disabled={!mayWrite}
            />
            <TextField
              label="PLZ"
              error={fields.errors.postalCode}
              value={form.postalCode}
              onChange={(event) => set('postalCode', event.target.value)}
              disabled={!mayWrite}
            />
            <TextField
              label="Ort"
              error={fields.errors.town}
              value={form.town}
              onChange={(event) => set('town', event.target.value)}
              disabled={!mayWrite}
            />
            <MasterDataSelect
              label="Land"
              tenantId={tenantId}
              list="countries"
              value={form.country}
              storedLabel={tenant?.address?.countryLabel}
              onChange={(code) => set('country', code)}
              disabled={!mayWrite || creating}
              hint={creating ? AFTER_CREATION : undefined}
            />
            <TextField
              label="E-Mail"
              type="email"
              value={form.email}
              onChange={(event) => set('email', event.target.value)}
              disabled={!mayWrite}
            />
            <TextField
              label="Telefon"
              value={form.phone}
              onChange={(event) => set('phone', event.target.value)}
              disabled={!mayWrite}
            />
            <TextField
              label="Website"
              value={form.website}
              onChange={(event) => set('website', event.target.value)}
              disabled={!mayWrite}
            />
          </div>
        </Panel>

        {creating && (
          <Panel title="Nach dem Anlegen" className="lg:col-span-2">
            <p className="text-body text-text-secondary">
              Mehrwertsteuer, Bank und die Vorgaben für Belege werden eingestellt, sobald der
              Mandant angelegt ist. Er bekommt dabei seine eigenen Auswahllisten mit den
              ausgelieferten Werten — Währung, Sprache und Land stehen dann zur Wahl.
            </p>
          </Panel>
        )}

        {!creating && (
          <Panel title="Mehrwertsteuer">
            <div className="grid gap-4">
              <CheckboxField
                label="Mehrwertsteuerpflichtig"
                tooltip="Ohne Pflicht steht auf keinem Beleg ein Steuersatz."
                checked={form.vatLiable}
                onChange={(event) => set('vatLiable', event.target.checked)}
                disabled={!mayWrite}
              />

              {form.vatLiable && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <CatalogueSelect
                    label="Abrechnungsmethode"
                    tenantId={tenantId}
                    catalogue="vat-method"
                    value={form.vatMethod}
                    onChange={(code) => set('vatMethod', code as VatMethod)}
                    disabled={!mayWrite}
                  />

                  <TextField
                    label="Steuerpflichtig ab"
                    type="date"
                    value={form.vatLiableFrom}
                    onChange={(event) => set('vatLiableFrom', event.target.value)}
                    disabled={!mayWrite}
                  />

                  {/* «Abrechnungsart» and not «Abrechnungsmethode»: this one says when the tax
                      claim arises (MWSTG Art. 39), the one above says how the tax is worked
                      out. Two fields using the same word for the two would be the confusion
                      this one exists to end. */}
                  <CatalogueSelect
                    label="Abrechnungsart"
                    tenantId={tenantId}
                    catalogue="vat-accounting-basis"
                    value={form.vatAccountingBasis}
                    onChange={(code) => set('vatAccountingBasis', code as VatAccountingBasis)}
                    disabled={!mayWrite}
                  />

                  <TextField
                    label="Abrechnungsart gilt ab"
                    type="date"
                    value={form.vatAccountingBasisFrom}
                    onChange={(event) => set('vatAccountingBasisFrom', event.target.value)}
                    disabled={!mayWrite}
                    tooltip="Ein Wechsel gilt ab dem 1. Januar."
                  />

                  {/* Which rate of the ESTV an invoice in a foreign currency is issued at — MWSTV
                      Art. 45 Abs. 3. Issuing checks the rate against it (backend ADR-0189). */}
                  <CatalogueSelect
                    label="Umrechnung Fremdwährung"
                    tenantId={tenantId}
                    catalogue="vat-exchange-rate-method"
                    value={form.vatExchangeRateMethod}
                    onChange={(code) =>
                      set('vatExchangeRateMethod', code as VatExchangeRateMethod)
                    }
                    disabled={!mayWrite}
                    error={fields.errors['vat.vatExchangeRateMethod']}
                  />

                  <TextField
                    label="Umrechnung gilt ab"
                    type="date"
                    value={form.vatExchangeRateMethodFrom}
                    onChange={(event) => set('vatExchangeRateMethodFrom', event.target.value)}
                    disabled={!mayWrite}
                    error={fields.errors['vat.vatExchangeRateMethodFrom']}
                    tooltip="Ein Wechsel gilt ab einem 1. Januar und bleibt mindestens ein Jahr. Erst eintragen, wenn die Rechnungen des alten Jahres ausgestellt sind — sonst fragt jedes Ausstellen mit älterem Datum nach der Kursart."
                  />

                  <TextField
                    label="MWST abgerechnet bis"
                    type="date"
                    value={form.vatPeriodsLockedUntil}
                    onChange={(event) => set('vatPeriodsLockedUntil', event.target.value)}
                    disabled={!mayWrite}
                    tooltip="Bis zu diesem Tag ist die Mehrwertsteuer abgerechnet; Buchungen bis und mit diesem Tag sind gesperrt. Ein leeres Feld lässt den gespeicherten Tag stehen."
                    className="sm:col-span-2"
                  />

                  {form.vatMethod === 'SALDO' && (
                    <TextField
                      label="Saldosteuersatz in Prozent"
                      value={form.vatSaldoRate}
                      onChange={(event) => set('vatSaldoRate', event.target.value)}
                      disabled={!mayWrite}
                      inputMode="decimal"
                      numeric
                      tooltip="Der mit der Steuerverwaltung vereinbarte Satz."
                      className="sm:col-span-2"
                    />
                  )}
                </div>
              )}
            </div>
          </Panel>
        )}

        {!creating && (
          <Panel title="Bank">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="IBAN"
                value={form.iban}
                onChange={(event) => set('iban', event.target.value)}
                disabled={!mayWrite}
                className="sm:col-span-2"
              />
              <TextField
                label="QR-IBAN"
                value={form.qrIban}
                onChange={(event) => set('qrIban', event.target.value)}
                disabled={!mayWrite}
                tooltip="Nur nötig für Einzahlungsscheine mit QR-Referenz."
              />
              <TextField
                label="Kundenidentifikation der Bank"
                value={form.qrCustomerId}
                onChange={(event) => set('qrCustomerId', event.target.value)}
                disabled={!mayWrite}
                inputMode="numeric"
                tooltip="Sechs Ziffern. Ohne sie lässt sich keine QR-Referenz bilden."
              />
              <CatalogueSelect
                label="Referenzart"
                tenantId={tenantId}
                catalogue="reference-type"
                value={form.referenceType}
                onChange={(code) => set('referenceType', code as ReferenceType)}
                disabled={!mayWrite}
              />
              <TextField
                label="Bank"
                value={form.bankName}
                onChange={(event) => set('bankName', event.target.value)}
                disabled={!mayWrite}
                className="sm:col-span-2"
              />
            </div>
          </Panel>
        )}

        {!creating && (
          <Panel title="Vorgaben für Belege" className="lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MasterDataSelect
                label="Währung"
                tenantId={tenantId}
                list="currencies"
                value={form.baseCurrency}
                storedLabel={tenant?.baseCurrencyLabel}
                onChange={(code) => set('baseCurrency', code)}
                disabled={!mayWrite || creating}
                hint={creating ? AFTER_CREATION : undefined}
              />
              <TextField
                label="Erster Monat des Geschäftsjahrs"
                value={form.fiscalYearStartMonth}
                onChange={(event) => set('fiscalYearStartMonth', event.target.value)}
                disabled={!mayWrite}
                inputMode="numeric"
                numeric
                tooltip="1 bis 12."
              />
              <MasterDataSelect
                label="Sprache"
                tenantId={tenantId}
                list="languages"
                value={form.defaultLanguage}
                storedLabel={tenant?.defaultLanguageLabel}
                onChange={(code) => set('defaultLanguage', code)}
                disabled={!mayWrite || creating}
                hint={creating ? AFTER_CREATION : undefined}
              />
              <PaymentTermSelect
                label="Zahlungskondition"
                tenantId={tenant?.id ?? null}
                value={form.defaultPaymentTerm}
                onChange={(code) => set('defaultPaymentTerm', code)}
                storedLabel={tenant?.defaultPaymentTermLabel}
                disabled={!mayWrite || creating}
                tooltip={creating ? AFTER_CREATION : 'Vorgabe für neue Belege.'}
              />
              {/* A matter of print: the positions always stay on the invoice, and each section
                  copies this when it is written, so an invoice already written keeps its print
                  (backend ADR-0177). */}
              <SelectField
                label="Monatsrechnung"
                value={form.monthlyInvoiceDetail}
                onChange={(event) =>
                  set(
                    'monthlyInvoiceDetail',
                    toMonthlyInvoiceDetail(event.target.value) ?? 'DETAILED',
                  )
                }
                disabled={!mayWrite}
                tooltip="Detailliert druckt jeden Teil mit allen Positionen, zusammengefasst nur den Zwischentitel mit dem Betrag je MWST-Satz. Gilt für Kunden ohne eigene Wahl."
              >
                {MONTHLY_INVOICE_DETAILS.map((detail) => (
                  <option key={detail} value={detail}>
                    {monthlyInvoiceDetailLabel(detail)}
                  </option>
                ))}
              </SelectField>
              {/* The revenue account is gone from here. It is a number out of the chart of
                  accounts now, not a value of a maintained list, and it is set under
                  «Buchhaltung → Einstellungen». The backend stopped taking it from this payload
                  in the same step, so a control left standing here would swallow what somebody
                  typed into it (backend ADR-0127). */}
              <CheckboxField
                label="Rappenrundung"
                tooltip="Rundet den Endbetrag auf das eingestellte Vielfache."
                checked={form.cashRoundingEnabled}
                onChange={(event) => set('cashRoundingEnabled', event.target.checked)}
                disabled={!mayWrite}
                className="items-center"
              />
              {form.cashRoundingEnabled && (
                <TextField
                  label="Rundungsschritt"
                  value={form.cashRoundingIncrement}
                  onChange={(event) => set('cashRoundingIncrement', event.target.value)}
                  disabled={!mayWrite}
                  inputMode="decimal"
                  numeric
                  tooltip="In der Schweiz 0.05."
                />
              )}
            </div>

            {/* Beside the cash rounding because it is the same family, and a field of its
                own because it answers a different question: cash rounding applies to a cash
                total, this one to a bank transfer — 12.33 can be transferred exactly
                (backend ADR-0105). */}
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <TextField
                label="Überzahlung: Rundung bis"
                value={form.overpaymentRoundingLimit}
                onChange={(event) => set('overpaymentRoundingLimit', event.target.value)}
                disabled={!mayWrite}
                inputMode="decimal"
                numeric
                tooltip="Bis hierher gilt zu viel Geld als Rundung. 0 heisst: nie."
              />
              <TextField
                label="Einbehalt vorschlagen bis"
                value={form.overpaymentKeepLimit}
                onChange={(event) => set('overpaymentKeepLimit', event.target.value)}
                disabled={!mayWrite}
                inputMode="decimal"
                numeric
                tooltip="Darüber verlangt ein Einbehalt eine Bemerkung."
              />
              <TextField
                label="Einbehalt höchstens"
                value={form.overpaymentKeepMaximum}
                onChange={(event) => set('overpaymentKeepMaximum', event.target.value)}
                disabled={!mayWrite}
                inputMode="decimal"
                numeric
                tooltip="Darüber gar nicht mehr wählbar: der Überschuss bleibt ein Guthaben des Kunden."
              />
            </div>

            <p className="mt-2 text-small text-text-secondary">
              Absolute Beträge, kein Prozentsatz — ein Tippfehler wächst nicht mit der
              Rechnungshöhe. Die drei müssen aufsteigend sein. Verglichen wird in der Währung
              des Belegs, ohne Umrechnung.
            </p>

            <TextAreaField
              label="Fusstext auf Rechnungen"
              value={form.invoiceFooterText}
              onChange={(event) => set('invoiceFooterText', event.target.value)}
              disabled={!mayWrite}
              maxLength={500}
              className="mt-4"
            />

            {/* «Lager verwenden» stood here, with the two count thresholds under it. Both
                moved to «Systemeinstellungen → Module»: a switch that decides whether a whole
                part of the application exists is not a field beside the invoice footer, and
                the thresholds belong beside the switch they were put next to (ADR-0074,
                backend ADR-0079). This form does not send either of them any more, and a
                payload that leaves a field out changes nothing about it. */}
          </Panel>
        )}
      </div>
    </FormMask>
  )
}
