import { useQuery } from '@tanstack/react-query'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import { api } from '../../lib/api'
import type { FieldErrors } from '../../lib/fieldErrors'
import { MONTHLY_INVOICE_DETAILS, monthlyInvoiceDetailLabel } from '../../lib/monthlyInvoiceDetail'
import type { Partner, PartnerDefaults } from '../../lib/types'
import { MasterDataSelect } from '../../masterdata/MasterDataSelect'
import { PaymentTermSelect } from '../../masterdata/PaymentTermSelect'
import { usePaymentTerms } from '../../masterdata/useMasterData'
import type { PartnerForm } from './partnerForm'

/**
 * The terms a customer or supplier is written to: payment term, currency, language, credit
 * limit, for a customer how its monthly invoices are printed and, for a supplier, our reference
 * with them.
 *
 * <p>The same fields on the create mask and on the stored record. Currency and language always
 * carry a value and start from the tenant's default. The payment term and the detail of monthly
 * invoices may stay empty: then the record follows the tenant's default, and the empty choice
 * names which one that is.
 */
export function PartnerConditionFields({
  tenantId,
  form,
  set,
  disabled,
  errors,
  stored,
}: {
  tenantId: number
  form: PartnerForm
  set: <K extends keyof PartnerForm>(field: K, value: PartnerForm[K]) => void
  disabled: boolean
  errors: FieldErrors
  /** The stored record, for the labels of values its lists no longer offer. */
  stored?: Partner
}) {
  const terms = usePaymentTerms(tenantId).data ?? []
  const tenantTerm = terms.find((term) => term.isDefault === true)?.name
  const defaults = useQuery({
    queryKey: ['partner-defaults', tenantId],
    queryFn: () => api.get<PartnerDefaults>(`/api/tenants/${tenantId}/partners/defaults`),
  })
  const tenantDetail = defaults.data?.monthlyInvoiceDetail

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PaymentTermSelect
        label="Zahlungskondition"
        tenantId={tenantId}
        value={form.paymentTerm}
        onChange={(code) => set('paymentTerm', code)}
        storedLabel={stored?.paymentTermLabel}
        emptyLabel={tenantTerm ? `Vorgabe des Mandanten: ${tenantTerm}` : 'Vorgabe des Mandanten'}
        disabled={disabled}
        error={errors.paymentTerm}
        tooltip="Bestimmt Fälligkeit und Skonto auf neuen Belegen. Ohne eigene Wahl gilt die Vorgabe des Mandanten, auch wenn sie später ändert."
      />
      <MasterDataSelect
        label="Währung"
        tenantId={tenantId}
        list="currencies"
        value={form.currency}
        storedLabel={stored?.currencyLabel}
        onChange={(code) => set('currency', code)}
        disabled={disabled}
        error={errors.currency}
        tooltip="Neue Belege werden in dieser Währung geschrieben."
      />
      <MasterDataSelect
        label="Sprache"
        tenantId={tenantId}
        list="languages"
        value={form.language}
        storedLabel={stored?.languageLabel}
        onChange={(code) => set('language', code)}
        disabled={disabled}
        required
        error={errors.language}
        tooltip="Sprache der Belege und Mails, sofern der Hauptkontakt keine eigene hat."
      />
      <TextField
        label="Kreditlimite"
        value={form.creditLimit}
        onChange={(event) => set('creditLimit', event.target.value)}
        disabled={disabled}
        inputMode="decimal"
        numeric
        error={errors.creditLimit}
        tooltip="In der Buchführungswährung des Mandanten, nicht in der Währung dieses Eintrags."
      />
      {/* Only a customer gets an invoice. The choice is copied onto each section of a monthly
          invoice when it is written, so changing it leaves invoices already written as they
          are (backend ADR-0177). */}
      {form.isCustomer && (
        <SelectField
          label="Monatsrechnung"
          value={form.monthlyInvoiceDetail}
          onChange={(event) => set('monthlyInvoiceDetail', event.target.value)}
          disabled={disabled}
          error={errors.monthlyInvoiceDetail}
          tooltip="Detailliert druckt jeden Teil der Monatsrechnung mit allen Positionen, zusammengefasst nur den Zwischentitel mit dem Betrag je MWST-Satz. Am Entwurf lässt es sich je Teil ändern."
        >
          <option value="">
            {tenantDetail
              ? `Vorgabe des Mandanten (${monthlyInvoiceDetailLabel(tenantDetail)})`
              : 'Vorgabe des Mandanten'}
          </option>
          {MONTHLY_INVOICE_DETAILS.map((detail) => (
            <option key={detail} value={detail}>
              {monthlyInvoiceDetailLabel(detail)}
            </option>
          ))}
        </SelectField>
      )}
      {form.isSupplier && (
        <TextField
          label="Kreditorenreferenz"
          value={form.creditorReference}
          onChange={(event) => set('creditorReference', event.target.value)}
          disabled={disabled}
          maxLength={40}
          error={errors.creditorReference}
          tooltip="Unsere Kundennummer bei diesem Lieferanten. Steht auf unseren Zahlungen."
          className="sm:col-span-2"
        />
      )}
    </div>
  )
}
