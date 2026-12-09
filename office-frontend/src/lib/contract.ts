import type { BadgeTone } from '../components/Badge'
import { formatDurationShort } from './duration'
import type { FieldErrors } from './fieldErrors'
import { formatDate, formatQuantity, parseDecimal } from './format'
import { listQuery } from './paging'
import type {
  BillingInterval,
  Contract,
  ContractEndReason,
  ContractIncludedTimeStanding,
  ContractPosition,
  ContractPositionRequest,
  ContractRequest,
  ContractService,
  ContractSlaValue,
  ContractSlaValueRequest,
  ContractStatus,
  NoticePeriodUnit,
  Product,
  SlaMetric,
  SlaUnit,
} from './types'

/**
 * The contract module: its addresses, its rights and the rules of its form.
 *
 * <p>Its own building block, like `project.ts`: the list, the mask and the sidebar read the
 * same addresses, and a query key written twice is a cache that goes stale in one of them.
 */

/** Name of the backend `LicensedModule` value. */
export const CONTRACT_MODULE = 'CONTRACT'

/** Path of the contract list within the application. */
export const CONTRACT_PATH = '/vertraege'

/** The two rights of the module (backend ADR-0143). */
export const CONTRACT_RIGHTS = {
  read: 'CONTRACT_READ',
  write: 'CONTRACT_WRITE',
} as const

/** What each status is called on screen, in the order a contract runs through them. */
export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  DRAFT: 'Entwurf',
  ACTIVE: 'Aktiv',
  ENDED: 'Beendet',
}

/** How loudly each status shows in the list and in the mask. */
export const CONTRACT_STATUS_TONES: Record<ContractStatus, BadgeTone> = {
  DRAFT: 'muted',
  ACTIVE: 'success',
  ENDED: 'neutral',
}

/**
 * The catalogue of reasons a contract ends, in the order of the select. The same five codes as
 * `ContractEndReason` of the backend; no free text (backend ADR-0145).
 */
export const CONTRACT_END_REASON_LABELS: Record<ContractEndReason, string> = {
  TERMINATED_BY_CUSTOMER: 'Kündigung durch den Kunden',
  TERMINATED_BY_TENANT: 'Kündigung durch uns',
  MUTUAL_AGREEMENT: 'Aufhebung im gegenseitigen Einvernehmen',
  TERM_EXPIRED: 'Laufzeit abgelaufen',
  REPLACED: 'Durch einen neuen Vertrag ersetzt',
}

/**
 * @param value what a select holds
 * @returns true for one of the five reason codes
 */
export function isContractEndReason(value: string): value is ContractEndReason {
  return Object.hasOwn(CONTRACT_END_REASON_LABELS, value)
}

/**
 * Whether what was agreed may still be changed. An ended contract takes no new version; only
 * its note stays open.
 *
 * @param status where the contract stands
 * @returns false for an ended contract
 */
export function isAgreementEditable(status: ContractStatus): boolean {
  return status !== 'ENDED'
}

/** What each interval is called in a select. */
export const BILLING_INTERVAL_LABELS: Record<BillingInterval, string> = {
  MONTHLY: 'Monatlich',
  QUARTERLY: 'Quartalsweise',
  YEARLY: 'Jährlich',
}

/** What an amount of an interval is followed by: «1’000.00 CHF pro Monat». */
export const BILLING_INTERVAL_PER: Record<BillingInterval, string> = {
  MONTHLY: 'pro Monat',
  QUARTERLY: 'pro Quartal',
  YEARLY: 'pro Jahr',
}

/** How a position says the period its included time counts in: «enthält je Monat 0:30 Support». */
const INCLUDED_PER: Record<BillingInterval, string> = {
  MONTHLY: 'je Monat',
  QUARTERLY: 'je Quartal',
  YEARLY: 'je Jahr',
}

/** The most minutes one period includes, as the backend takes them: every minute of a leap year. */
export const INCLUDED_MINUTES_MAX = 527_040

/** The unit of a notice period, singular and plural. */
const NOTICE_UNIT_WORDS: Record<NoticePeriodUnit, [string, string]> = {
  DAYS: ['Tag', 'Tage'],
  WEEKS: ['Woche', 'Wochen'],
  MONTHS: ['Monat', 'Monate'],
}

/** What each unit is called in a select. */
export const NOTICE_UNIT_LABELS: Record<NoticePeriodUnit, string> = {
  DAYS: 'Tage',
  WEEKS: 'Wochen',
  MONTHS: 'Monate',
}

/**
 * The catalogue of service level metrics, in the order of the select. The same six codes as
 * `SlaMetric` of the backend; no free text (backend ADR-0146).
 */
export const SLA_METRIC_LABELS: Record<SlaMetric, string> = {
  AVAILABILITY: 'Verfügbarkeit',
  RESPONSE_TIME: 'Reaktionszeit',
  RESOLUTION_TIME: 'Lösungszeit',
  SERVICE_HOURS: 'Servicezeit',
  RECOVERY_POINT_OBJECTIVE: 'Maximaler Datenverlust (RPO)',
  RECOVERY_TIME_OBJECTIVE: 'Wiederherstellungszeit (RTO)',
}

/** The units each metric allows, the first one proposed; the same lists as the backend. */
export const SLA_METRIC_UNITS: Record<SlaMetric, readonly SlaUnit[]> = {
  AVAILABILITY: ['PERCENT'],
  RESPONSE_TIME: ['HOURS', 'MINUTES', 'DAYS', 'BUSINESS_DAYS'],
  RESOLUTION_TIME: ['HOURS', 'MINUTES', 'DAYS', 'BUSINESS_DAYS'],
  SERVICE_HOURS: ['HOURS_PER_WEEK'],
  RECOVERY_POINT_OBJECTIVE: ['HOURS', 'MINUTES', 'DAYS'],
  RECOVERY_TIME_OBJECTIVE: ['HOURS', 'MINUTES', 'DAYS'],
}

/** What each unit is called in a select. */
export const SLA_UNIT_LABELS: Record<SlaUnit, string> = {
  PERCENT: 'Prozent',
  MINUTES: 'Minuten',
  HOURS: 'Stunden',
  DAYS: 'Tage',
  BUSINESS_DAYS: 'Arbeitstage',
  HOURS_PER_WEEK: 'Stunden pro Woche',
}

/** What a target is followed by in a text, for one and for many. */
const SLA_UNIT_WORDS: Record<SlaUnit, [string, string]> = {
  PERCENT: ['%', '%'],
  MINUTES: ['Minute', 'Minuten'],
  HOURS: ['Stunde', 'Stunden'],
  DAYS: ['Tag', 'Tage'],
  BUSINESS_DAYS: ['Arbeitstag', 'Arbeitstage'],
  HOURS_PER_WEEK: ['Stunde pro Woche', 'Stunden pro Woche'],
}

/**
 * The range a target may take in each unit, both bounds included; the same as the backend. A
 * duration is at most one year, and zero is a real target: no data lost at all.
 */
export const SLA_UNIT_RANGES: Record<SlaUnit, { min: number; max: number }> = {
  PERCENT: { min: 0, max: 100 },
  MINUTES: { min: 0, max: 525600 },
  HOURS: { min: 0, max: 8760 },
  DAYS: { min: 0, max: 365 },
  BUSINESS_DAYS: { min: 0, max: 260 },
  HOURS_PER_WEEK: { min: 1, max: 168 },
}

/** Decimals a service level target may carry. */
const SLA_MAX_DECIMALS = 3

/** Longest text of a service level value the backend takes. */
export const SLA_DESCRIPTION_MAX_LENGTH = 1000

/** Most service level values one contract takes. */
export const CONTRACT_MAX_SLA_VALUES = 50

/**
 * @param value what a select holds
 * @returns true for one of the six metric codes
 */
export function isSlaMetric(value: string): value is SlaMetric {
  return Object.hasOwn(SLA_METRIC_LABELS, value)
}

/**
 * @param value what a select holds
 * @returns true for one of the six unit codes
 */
export function isSlaUnit(value: string): value is SlaUnit {
  return Object.hasOwn(SLA_UNIT_LABELS, value)
}

/**
 * One service level value as text, the only way it is shown: no traffic light, because the
 * application measures nothing (backend ADR-0136, decision 6).
 *
 * @param value the value as stored
 * @returns «Verfügbarkeit 99.5 %» or «Reaktionszeit 4 Stunden (Priorität 1)»
 */
export function slaValueText(value: ContractSlaValue): string {
  const [one, many] = SLA_UNIT_WORDS[value.unit]
  const target = `${formatQuantity(value.targetValue)} ${value.targetValue === 1 ? one : many}`
  const text = `${SLA_METRIC_LABELS[value.metric]} ${target}`
  return value.description ? `${text} (${value.description})` : text
}

/**
 * The service level values of a contract in one line, for the list.
 *
 * @param values the values as stored
 * @param shown how many are written out before the rest is counted
 * @returns «Verfügbarkeit 99.5 % · Reaktionszeit 4 Stunden · 2 weitere», or an empty string
 */
export function slaValuesLine(values: readonly ContractSlaValue[], shown = 2): string {
  const texts = values.slice(0, shown).map((value) =>
    slaValueText({ ...value, description: null }),
  )
  const rest = values.length - shown
  return rest > 0 ? [...texts, `${rest} weitere`].join(' · ') : texts.join(' · ')
}

/** Longest title of a contract the backend takes. */
export const CONTRACT_TITLE_MAX_LENGTH = 120

/** Longest note the backend takes. */
export const CONTRACT_NOTE_MAX_LENGTH = 4000

/** Longest title of a position the backend takes. */
export const POSITION_TITLE_MAX_LENGTH = 140

/** Longest product number the backend takes, the same as in the catalogue. */
export const POSITION_PRODUCT_NUMBER_MAX_LENGTH = 20

/** Longest text of a position the backend takes. */
export const POSITION_DESCRIPTION_MAX_LENGTH = 4000

/** Most positions one contract takes. */
export const CONTRACT_MAX_POSITIONS = 200

/** Decimals a quantity or a price may carry. */
const MAX_DECIMALS = 4

/**
 * @param value what a select holds
 * @returns true for one of the three interval codes
 */
export function isBillingInterval(value: string): value is BillingInterval {
  return Object.hasOwn(BILLING_INTERVAL_LABELS, value)
}

/**
 * @param value what a select holds
 * @returns true for one of the three unit codes
 */
export function isNoticePeriodUnit(value: string): value is NoticePeriodUnit {
  return Object.hasOwn(NOTICE_UNIT_LABELS, value)
}

/**
 * @param tenantId the tenant
 * @returns address of the contract list and of creating a contract
 */
export function contractsUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/contracts`
}

/**
 * @param tenantId the tenant
 * @param contractId the contract
 * @returns address of one contract
 */
export function contractUrl(tenantId: number, contractId: number | string): string {
  return `${contractsUrl(tenantId)}/${contractId}`
}

/**
 * @param tenantId the tenant
 * @param contractId the contract
 * @param step `activate` for a draft, `end` for an active contract
 * @returns address of the step
 */
export function contractStepUrl(
  tenantId: number,
  contractId: number,
  step: 'activate' | 'end',
): string {
  return `${contractUrl(tenantId, contractId)}/${step}`
}

/**
 * @param tenantId the tenant
 * @returns address of the check that names what a contract lists at 0.00 in another VAT
 *   category than the positions that pay for it (backend ADR-0192)
 */
export function contractVatCategoryCheckUrl(tenantId: number): string {
  return `${contractsUrl(tenantId)}/vat-category-check`
}

/**
 * @param tenantId the tenant
 * @param contractId the contract
 * @returns address of its versions, newest first
 */
export function contractVersionsUrl(tenantId: number, contractId: number): string {
  return `${contractUrl(tenantId, contractId)}/versions`
}

/**
 * @param tenantId the tenant
 * @param contractId the contract
 * @returns address of its status steps, oldest first
 */
export function contractStatusChangesUrl(tenantId: number, contractId: number): string {
  return `${contractUrl(tenantId, contractId)}/status-changes`
}

/**
 * The customers a contract can be made with, narrowed by what was typed.
 *
 * <p>Asks the contract module and not the partner module: whoever maintains contracts needs no
 * partner right to fill in the form.
 *
 * @param tenantId the tenant
 * @param search part of a name or number, empty for the first ones by name
 * @returns address of the customer lookup
 */
export function contractCustomersUrl(tenantId: number, search: string): string {
  const query = listQuery({ search })
  return `${contractsUrl(tenantId)}/customers${query === '' ? '' : `?${query}`}`
}

/**
 * The services a position can include time of: active and sold in hours, at most twenty, under
 * `CONTRACT_READ` and not a product right (backend ADR-0176).
 *
 * @param tenantId the tenant
 * @param search what was typed, empty for the first ones by name
 * @returns the address of the lookup
 */
export function contractServicesUrl(tenantId: number, search: string): string {
  const query = listQuery({ search })
  return `${contractsUrl(tenantId)}/services${query === '' ? '' : `?${query}`}`
}

/**
 * Where the time the contracts of a customer include stands in the period running today. The
 * time tracking answers it, because the contract module does not know the times (backend
 * ADR-0176).
 *
 * @param tenantId the tenant
 * @param partnerId the customer of the contract
 * @returns the address of the standings
 */
export function includedTimeStandingUrl(tenantId: number, partnerId: number): string {
  return `/api/tenants/${tenantId}/time-tracking/included-time?partnerId=${partnerId}`
}

/**
 * @param tenantId the tenant
 * @param partnerId the customer of the contract
 * @returns the query key of the standings, below the one of the contracts
 */
export function includedTimeStandingKey(tenantId: number, partnerId: number): unknown[] {
  return [...contractsKey(tenantId), 'included-time', partnerId]
}

/**
 * @param service a service as the lookup or the contract names it
 * @returns «L-03 · Support», or the name alone without a number
 */
export function contractServiceLabel(
  service: Pick<ContractService, 'productNumber' | 'name'>,
): string {
  return service.productNumber ? `${service.productNumber} · ${service.name}` : service.name
}

/**
 * What the customer pays for a product, as the product module resolves it: customer price,
 * price group, base price.
 *
 * @param tenantId the tenant
 * @param partnerId the customer of the contract
 * @param productId the product taken from the catalogue
 * @param quantity how many, because a price can start at a quantity
 * @param dateOfSupply the day that decides which price period applies, empty for today
 * @returns address of the resolved price
 */
export function resolvedPriceUrl(
  tenantId: number,
  partnerId: number,
  productId: number,
  quantity: number,
  dateOfSupply: string,
): string {
  const query = listQuery({ quantity, dateOfSupply: dateOfSupply === '' ? undefined : dateOfSupply })
  return `/api/tenants/${tenantId}/partners/${partnerId}/products/${productId}/price?${query}`
}

/**
 * @param tenantId the tenant
 * @returns cache key every contract query starts with, so one invalidation refreshes them all
 */
export function contractsKey(tenantId: number): readonly unknown[] {
  return ['contracts', tenantId]
}

/**
 * The term of a contract in one line.
 *
 * @param startDate first day, ISO
 * @param endDate last day, ISO, absent for open ended
 * @param format how one date is written
 * @returns «01.01.2027 – 31.12.2029» or «ab 01.01.2027, unbefristet»
 */
export function contractTerm(
  startDate: string,
  endDate: string | null | undefined,
  format: (value: string) => string,
): string {
  if (!endDate) return `ab ${format(startDate)}, unbefristet`
  return startDate === endDate ? format(startDate) : `${format(startDate)} – ${format(endDate)}`
}

/**
 * @param amount units of notice, absent when none was agreed
 * @param unit the unit, absent when none was agreed
 * @returns «3 Monate», «1 Woche», or «keine» when no notice period was agreed
 */
export function noticePeriodText(
  amount: number | null | undefined,
  unit: NoticePeriodUnit | null | undefined,
): string {
  if (amount == null || unit == null) return 'keine'
  const [one, many] = NOTICE_UNIT_WORDS[unit]
  return `${amount} ${amount === 1 ? one : many}`
}

/** One position as it lives in the form: every input a string, as inputs hold them. */
export type PositionForm = {
  /** The stored position, empty for a new one. */
  positionKey: string
  title: string
  productNumber: string
  description: string
  quantity: string
  unitPrice: string
  currency: string
  priceIncludesVat: boolean
  vatCategory: string
  interval: BillingInterval | ''
  /**
   * What the backend worked out for the stored position; dropped as soon as the position is
   * changed, because the mask does not work it out again.
   */
  amount: number | null
  /**
   * Whether the position has no price of its own because another one pays for it. With a service,
   * its quantity is a duration — «6», «1.5», «0:30» — and the time each period includes
   * (backend ADR-0180).
   */
  inclusive: boolean
  /**
   * The time a priced position includes, the way it was agreed before inclusive positions:
   * «0:30», only kept or taken off; empty for none.
   */
  includedMinutes: string
  /** The service the included time is for, `null` while none is chosen. */
  includedProductId: number | null
  /** Its name as the contract copied it or the lookup gave it, for the list of positions. */
  includedServiceName: string
  /** What stands in the field of the service: its label once chosen, the term while searching. */
  includedServiceTerm: string
}

/** One service level value as it lives in the form: the target as typed. */
export type SlaValueForm = {
  metric: SlaMetric | ''
  targetValue: string
  unit: SlaUnit | ''
  description: string
}

/** The contract form as it lives in the browser. */
export type ContractForm = {
  title: string
  partnerId: string
  startDate: string
  endDate: string
  noticePeriodAmount: string
  noticePeriodUnit: NoticePeriodUnit | ''
  note: string
  positions: PositionForm[]
  slaValues: SlaValueForm[]
  /**
   * The day a change to what an active contract agreed holds from; asked for only then, and
   * empty until the user names it.
   */
  validFrom: string
}

/** A position that includes no time. */
const NO_INCLUDED_TIME = {
  includedMinutes: '',
  includedProductId: null,
  includedServiceName: '',
  includedServiceTerm: '',
} as const

/** The unit a service has to be sold in to be included, as the master data spells it. */
const HOUR_UNIT = 'HOUR'

/** @returns the form of a new contract: nothing chosen yet, no positions */
export function emptyContractForm(): ContractForm {
  return {
    title: '',
    partnerId: '',
    startDate: '',
    endDate: '',
    noticePeriodAmount: '',
    noticePeriodUnit: '',
    note: '',
    positions: [],
    slaValues: [],
    validFrom: '',
  }
}

/**
 * @param currency the currency to start with, empty to let the select pick the tenant default
 * @returns a new position: one per month, normal rate, nothing priced yet
 */
export function emptyPositionForm(currency = ''): PositionForm {
  return {
    positionKey: '',
    title: '',
    productNumber: '',
    description: '',
    quantity: '1',
    unitPrice: '',
    currency,
    priceIncludesVat: false,
    vatCategory: 'STANDARD',
    interval: 'MONTHLY',
    amount: null,
    inclusive: false,
    ...NO_INCLUDED_TIME,
  }
}

/** What a position says about quantity, price and included time: it differs with «Inklusivposition». */
export type PositionTerms = Pick<
  PositionForm,
  | 'quantity'
  | 'unitPrice'
  | 'priceIncludesVat'
  | 'includedMinutes'
  | 'includedProductId'
  | 'includedServiceName'
  | 'includedServiceTerm'
>

/**
 * @param position the position as the dialog holds it
 * @returns its terms, to put aside while the other kind is tried
 */
export function positionTerms(position: PositionForm): PositionTerms {
  return {
    quantity: position.quantity,
    unitPrice: position.unitPrice,
    priceIncludesVat: position.priceIncludesVat,
    includedMinutes: position.includedMinutes,
    includedProductId: position.includedProductId,
    includedServiceName: position.includedServiceName,
    includedServiceTerm: position.includedServiceTerm,
  }
}

/**
 * Turns a position into an inclusive one, or back into one with a price.
 *
 * <p>A slip of the box loses nothing: the terms put aside when it was last switched come back.
 * Without any, an inclusive position has no price, and time agreed beside a price becomes its
 * quantity; a priced one has no included time and a price still to type.
 *
 * @param position the position as the dialog holds it
 * @param inclusive what it should be
 * @param aside the terms it had when it was that kind before, `null` for none
 * @param service the service of the product taken from the catalogue, `null` for none
 * @returns the changed position
 */
export function withInclusive(
  position: PositionForm,
  inclusive: boolean,
  aside: PositionTerms | null = null,
  service: ContractService | null = null,
): PositionForm {
  if (aside !== null) return { ...position, inclusive, ...aside }
  const turned = { ...position, inclusive, unitPrice: '', priceIncludesVat: false }
  if (!inclusive) return { ...turned, ...NO_INCLUDED_TIME }
  const agreed = position.includedMinutes
  const listed = {
    ...turned,
    quantity: agreed === '' ? position.quantity : agreed,
    includedMinutes: '',
  }
  return service !== null && position.includedProductId === null
    ? withIncludedService(listed, service)
    : listed
}

/**
 * @param position an inclusive position
 * @param service the service whose time it includes
 * @returns the position with it; title and number are filled in where they are empty
 */
export function withIncludedService(
  position: PositionForm,
  service: ContractService,
): PositionForm {
  return {
    ...position,
    title: position.title.trim() === '' ? service.name : position.title,
    productNumber:
      position.productNumber.trim() === '' ? (service.productNumber ?? '') : position.productNumber,
    includedProductId: service.productId,
    includedServiceName: service.name,
    includedServiceTerm: contractServiceLabel(service),
  }
}

/**
 * @param position a priced position that includes time, as agreed before inclusive positions
 * @returns the position without it
 */
export function withoutIncludedTime(position: PositionForm): PositionForm {
  return { ...position, ...NO_INCLUDED_TIME }
}

/**
 * The service a product of the catalogue can include time of: active and sold in hours, the same
 * rule the backend keeps.
 *
 * @param product a product of the catalogue
 * @returns the service, or `null` for any other product
 */
export function includableService(product: Product): ContractService | null {
  if (product.productType !== 'SERVICE' || product.active === false) return null
  if (product.unit !== HOUR_UNIT) return null
  return { productId: product.id, productNumber: product.productNumber ?? null, name: product.name }
}

/**
 * The currency a contract is agreed in: the one of the positions with a price. An inclusive
 * position has none of its own and follows them.
 *
 * @param positions the positions of the form
 * @returns the code, empty while there is no position
 */
export function contractCurrency(positions: readonly PositionForm[]): string {
  const priced = positions.find((position) => !position.inclusive)
  return (priced ?? positions[0])?.currency ?? ''
}

/**
 * @param contract the contract as the backend sent it
 * @returns the form filled in with it
 */
export function toContractForm(contract: Contract): ContractForm {
  return {
    title: contract.title,
    partnerId: String(contract.partnerId),
    startDate: contract.startDate,
    endDate: contract.endDate ?? '',
    noticePeriodAmount:
      contract.noticePeriodAmount == null ? '' : String(contract.noticePeriodAmount),
    noticePeriodUnit: contract.noticePeriodUnit ?? '',
    note: contract.note ?? '',
    positions: contract.positions.map(toPositionForm),
    slaValues: contract.slaValues.map(toSlaValueForm),
    validFrom: '',
  }
}

/**
 * Whether the form changes what the contract agreed: everything but the note, the service
 * level values included. The same line the backend draws when it decides whether a change
 * takes a new version; a target is compared by value, so 99.5 and 99.50 agree.
 *
 * @param stored the form as the contract was loaded
 * @param form the form as it is now
 * @returns true when saving an active contract takes a new version
 */
export function agreementChanged(stored: ContractForm, form: ContractForm): boolean {
  const agreed = (value: ContractForm) =>
    JSON.stringify({
      ...value,
      note: '',
      validFrom: '',
      positions: value.positions.map(agreedPart),
      slaValues: value.slaValues.map((entry) => ({
        ...entry,
        targetValue: parseDecimal(entry.targetValue),
        description: entry.description.trim(),
      })),
    })
  return agreed(stored) !== agreed(form)
}

/**
 * A position without what the backend worked out for it, so only what was typed counts: the
 * included time by its minutes and service, not by how it was typed or how the service is named.
 */
function agreedPart(position: PositionForm): PositionForm {
  const minutes = positionMinutes(position)
  return {
    ...position,
    amount: null,
    quantity: position.inclusive && minutes !== null ? `${minutes}m` : position.quantity,
    unitPrice: position.inclusive ? '' : position.unitPrice,
    priceIncludesVat: !position.inclusive && position.priceIncludesVat,
    includedMinutes: minutes === null ? position.includedMinutes : String(minutes),
    includedServiceName: '',
    includedServiceTerm: '',
  }
}

/**
 * The message under «Gültig ab» when an active contract takes a new version.
 *
 * <p>The backend also checks that the day is not before the version it follows.
 *
 * @param form the form as filled in
 * @returns the message, or `null` when the day fits the term
 */
export function validFromComplaint(form: ContractForm): string | null {
  if (form.validFrom === '') return 'Ab welchem Tag gilt die Änderung?'
  if (form.startDate !== '' && form.validFrom < form.startDate) {
    return 'Die Änderung kann nicht vor dem Vertragsbeginn gelten.'
  }
  if (form.endDate !== '' && form.validFrom > form.endDate) {
    return 'Die Änderung kann nicht nach dem Vertragsende gelten.'
  }
  return null
}

/** The end dialog as it lives in the browser. */
export type EndingForm = {
  endedOn: string
  reason: ContractEndReason | ''
}

/**
 * @param contract the contract to end
 * @returns the end dialog, the agreed end proposed as the last day when there is one
 */
export function emptyEndingForm(contract: Contract): EndingForm {
  return { endedOn: contract.endDate ?? '', reason: '' }
}

/**
 * The messages in the end dialog, the same rules the backend keeps.
 *
 * @param contract the contract to end
 * @param form the dialog as filled in
 * @returns message per field, empty when the contract can be ended
 */
export function endingComplaints(contract: Contract, form: EndingForm): FieldErrors {
  const errors: Record<string, string> = {}
  if (form.reason === '') errors.reason = 'Einen Grund aus der Liste wählen.'
  if (form.endedOn === '') {
    errors.endedOn = 'Der letzte Tag, an dem der Vertrag läuft.'
    return errors
  }
  if (form.endedOn < contract.startDate) {
    errors.endedOn = 'Der Vertrag kann nicht vor seinem Beginn enden.'
  } else if (contract.endDate && form.endedOn > contract.endDate) {
    errors.endedOn = 'Später als das vereinbarte Ende kann der Vertrag nicht enden.'
  } else if (form.reason === 'TERM_EXPIRED' && form.endedOn !== contract.endDate) {
    errors.endedOn = contract.endDate
      ? 'Läuft die Laufzeit ab, endet der Vertrag am vereinbarten Ende.'
      : 'Ein unbefristeter Vertrag läuft nicht ab. Einen anderen Grund wählen.'
  }
  return errors
}

/**
 * @param position a stored position
 * @returns the position as the form holds it, its amount included
 */
export function toPositionForm(position: ContractPosition): PositionForm {
  const included = position.includedTime ?? null
  const inclusive = position.inclusive === true
  return {
    positionKey: position.positionKey,
    title: position.title,
    productNumber: position.productNumber ?? '',
    description: position.description ?? '',
    quantity:
      inclusive && included !== null ? hoursInput(included.minutes) : String(position.quantity),
    unitPrice: inclusive ? '' : String(position.unitPrice),
    currency: position.currency,
    priceIncludesVat: position.priceIncludesVat,
    vatCategory: position.vatCategory,
    interval: position.interval,
    amount: position.amount,
    inclusive,
    includedMinutes: included === null || inclusive ? '' : formatDurationShort(included.minutes),
    includedProductId: included === null ? null : included.productId,
    includedServiceName: included === null ? '' : included.productName,
    includedServiceTerm:
      included === null
        ? ''
        : contractServiceLabel({ productNumber: included.productNumber, name: included.productName }),
  }
}

/**
 * Takes a changed position into the list, without the amount it no longer has.
 *
 * @param positions the positions of the form
 * @param index where the changed one stands, or `null` to add it at the end
 * @param position the position as the dialog left it
 * @returns the new list
 */
export function withPosition(
  positions: readonly PositionForm[],
  index: number | null,
  position: PositionForm,
): PositionForm[] {
  const stored = index === null ? undefined : positions[index]
  // Unchanged, the amount the backend sent still holds; changed, nobody knows it yet.
  const unchanged = stored !== undefined && samePosition(stored, position)
  const entry = { ...position, amount: unchanged ? stored.amount : null }
  if (index === null) return [...positions, entry]
  return positions.map((current, at) => (at === index ? entry : current))
}

/**
 * @param positions the positions of the form, or its service level values
 * @param index the one to move
 * @param step -1 to move it up, 1 to move it down
 * @returns the list with the entry moved, unchanged at either end
 */
export function movePosition<T>(positions: readonly T[], index: number, step: -1 | 1): T[] {
  const target = index + step
  if (target < 0 || target >= positions.length) return [...positions]
  const moved = [...positions]
  ;[moved[index], moved[target]] = [moved[target], moved[index]]
  return moved
}

/** Whether two positions agree in everything the user can change. */
function samePosition(left: PositionForm, right: PositionForm): boolean {
  return (
    left.title === right.title &&
    left.productNumber === right.productNumber &&
    left.description === right.description &&
    left.inclusive === right.inclusive &&
    (left.inclusive && left.includedProductId !== null
      ? positionMinutes(left) === positionMinutes(right)
      : parseDecimal(left.quantity) === parseDecimal(right.quantity)) &&
    parseDecimal(left.unitPrice) === parseDecimal(right.unitPrice) &&
    left.currency === right.currency &&
    left.priceIncludesVat === right.priceIncludesVat &&
    left.vatCategory === right.vatCategory &&
    left.interval === right.interval &&
    minutesOf(left.includedMinutes) === minutesOf(right.includedMinutes) &&
    left.includedProductId === right.includedProductId
  )
}

/** The included minutes as read, `null` for none or for what cannot be read. */
function minutesOf(input: string): number | null {
  const reading = readIncludedMinutes(input)
  return reading.state === 'read' ? reading.minutes : null
}

/**
 * The minutes each period of a position includes: the quantity of an inclusive one with a
 * service, the time beside the price of one agreed before. `null` for none.
 */
function positionMinutes(position: PositionForm): number | null {
  if (!position.inclusive) return minutesOf(position.includedMinutes)
  return position.includedProductId === null ? null : minutesOf(position.quantity)
}

/** A stored duration the way it is typed most often: «6», «0.5», and «0:20» where that is shorter. */
function hoursInput(minutes: number): string {
  return minutes % 15 === 0 ? String(minutes / 60) : formatDurationShort(minutes)
}

/**
 * The quantity of a position, for the list of positions.
 *
 * @param position the position as the form holds it
 * @returns «6:00 Std.» for an inclusive position of time, the bare quantity for any other
 */
export function positionQuantityText(position: PositionForm): string {
  const minutes = position.inclusive ? positionMinutes(position) : null
  return minutes === null
    ? formatQuantity(parseDecimal(position.quantity))
    : `${formatDurationShort(minutes)} Std.`
}

/** What a field for included time says: nothing, a number of minutes, or why it is none. */
export type IncludedMinutesReading =
  | { state: 'empty' }
  | { state: 'read'; minutes: number }
  | { state: 'refused'; message: string }

/** «1:30», «40:00», «120:15» — hours, any number of them, and minutes. */
const INCLUDED_CLOCK = /^(\d+):(\d{2})$/

/** «1.5», «1,5», «2» — hours, a fraction allowed. */
const INCLUDED_HOURS = /^(\d+(?:[.,]\d+)?)$/

/** «90m», «90 min» — minutes alone. */
const INCLUDED_MINUTES = /^(\d+)\s*(?:m|min\.?)$/

/**
 * Reads the time a position includes per period.
 *
 * <p>Not the reading of a time entry: a quota may run beyond a day, «40:00» a month or «120:00»
 * a year, and it has no range. A number without a unit is hours, rounded to the minute.
 *
 * @param input what stands in the field
 * @returns `empty` for a blank field, `read` with the minutes, or `refused` with the sentence the
 *          field shows: nothing recognisable, less than a minute, or more than a leap year has
 */
export function readIncludedMinutes(input: string): IncludedMinutesReading {
  const text = input.trim().toLowerCase()
  if (text === '') return { state: 'empty' }
  let minutes: number | null = null
  const clock = INCLUDED_CLOCK.exec(text)
  const hours = INCLUDED_HOURS.exec(text)
  const plain = INCLUDED_MINUTES.exec(text)
  if (clock && Number(clock[2]) < 60) minutes = Number(clock[1]) * 60 + Number(clock[2])
  else if (hours) minutes = Math.round(Number(hours[1].replace(',', '.')) * 60)
  else if (plain) minutes = Number(plain[1])
  if (minutes === null) {
    return { state: 'refused', message: 'Keine Dauer erkannt. Zum Beispiel 0:30, 1.5 oder 90m.' }
  }
  if (minutes < 1) return { state: 'refused', message: 'Mindestens 1 Minute je Periode.' }
  if (minutes > INCLUDED_MINUTES_MAX) {
    return {
      state: 'refused',
      message: `Höchstens ${formatDurationShort(INCLUDED_MINUTES_MAX)} je Periode.`,
    }
  }
  return { state: 'read', minutes }
}

/**
 * What a position includes, as the list of positions says it.
 *
 * @param minutes the minutes per period
 * @param serviceName the name of the service
 * @param interval the interval of the position, which is its period
 * @returns «enthält je Monat 0:30 Support»
 */
export function includedTimeText(
  minutes: number,
  serviceName: string,
  interval: BillingInterval,
): string {
  return `enthält ${INCLUDED_PER[interval]} ${formatDurationShort(minutes)} ${serviceName}`
}

/**
 * What a position of the form includes, for the list of positions.
 *
 * @param position the position as the form holds it
 * @returns «enthält je Monat 0:30 Support», or `null` for a position that includes nothing or
 *          whose time cannot be read
 */
export function positionIncludedText(position: PositionForm): string | null {
  const minutes = positionMinutes(position)
  if (minutes === null || position.includedProductId === null || position.interval === '') {
    return null
  }
  return includedTimeText(minutes, position.includedServiceName, position.interval)
}

/**
 * Where the time of one position stands in the period running today, as a sentence: text, no
 * traffic light (backend ADR-0146, ADR-0176).
 *
 * @param standing what the time tracking answers for the position
 * @returns «Laufende Periode 01.11.2026 – 30.11.2026: 0:20 von 0:30 Support bezogen, 0:45 noch
 *          nicht abgerechnet.»; without open time — none, or not shown to a reader with neither
 *          `TIME_READ` nor `TIME_WRITE` — the sentence ends after «bezogen»
 */
export function includedTimeStandingText(standing: ContractIncludedTimeStanding): string {
  const period = `${formatDate(standing.periodStart)} – ${formatDate(standing.periodEnd)}`
  const used = `${formatDurationShort(standing.usedMinutes)} von ${formatDurationShort(standing.minutes)} ${standing.productName} bezogen`
  const open =
    standing.openMinutes != null && standing.openMinutes > 0
      ? `, ${formatDurationShort(standing.openMinutes)} noch nicht abgerechnet`
      : ''
  return `Laufende Periode ${period}: ${used}${open}.`
}

/**
 * The messages under the fields of the contract head, the same rules the backend keeps.
 *
 * <p>Convenience, not protection: the backend keeps them anyway.
 *
 * @param form the form as filled in
 * @returns message per field, empty when the head can be sent
 */
export function contractComplaints(form: ContractForm): FieldErrors {
  const errors: Record<string, string> = {}
  const title = form.title.trim()
  if (title === '') errors.title = 'Ein Vertrag braucht eine Bezeichnung.'
  else if (title.length > CONTRACT_TITLE_MAX_LENGTH) {
    errors.title = `Höchstens ${CONTRACT_TITLE_MAX_LENGTH} Zeichen.`
  }
  if (form.partnerId === '') errors.partnerId = 'Ein Vertrag braucht einen Kunden.'
  if (form.startDate === '') errors.startDate = 'Ein Vertrag braucht einen Beginn.'
  // ISO dates compare as text, so no Date object and no time zone gets a say.
  else if (form.endDate !== '' && form.endDate < form.startDate) {
    errors.endDate = 'Das Ende liegt vor dem Beginn.'
  }
  Object.assign(errors, noticeComplaints(form))
  if (form.note.trim().length > CONTRACT_NOTE_MAX_LENGTH) {
    errors.note = `Höchstens ${CONTRACT_NOTE_MAX_LENGTH} Zeichen.`
  }
  const positions = positionsComplaint(form.positions)
  if (positions !== null) errors.positions = positions
  if (form.slaValues.length > CONTRACT_MAX_SLA_VALUES) {
    errors.slaValues = `Ein Vertrag hat höchstens ${CONTRACT_MAX_SLA_VALUES} Service-Level-Werte.`
  }
  return errors
}

function noticeComplaints(form: ContractForm): FieldErrors {
  const amountGiven = form.noticePeriodAmount.trim() !== ''
  if (!amountGiven && form.noticePeriodUnit === '') return {}
  if (!amountGiven) return { noticePeriodAmount: 'Zur Einheit fehlt die Dauer.' }
  const amount = Number(form.noticePeriodAmount.trim())
  if (!Number.isInteger(amount) || amount < 1 || amount > 999) {
    return { noticePeriodAmount: 'Eine ganze Zahl von 1 bis 999.' }
  }
  if (form.noticePeriodUnit === '') return { noticePeriodUnit: 'Zur Dauer fehlt die Einheit.' }
  return {}
}

/** The rules over the list as a whole: how many, and one currency for all. */
function positionsComplaint(positions: readonly PositionForm[]): string | null {
  if (positions.length > CONTRACT_MAX_POSITIONS) {
    return `Ein Vertrag hat höchstens ${CONTRACT_MAX_POSITIONS} Positionen.`
  }
  // An inclusive position has no currency of its own; it goes out in the one of the others.
  const currencies = new Set(
    positions.filter((position) => !position.inclusive).map((position) => position.currency),
  )
  if (currencies.size > 1) {
    return 'Alle Positionen eines Vertrags lauten auf dieselbe Währung.'
  }
  return null
}

/**
 * The messages under the fields of one position, the same rules the backend keeps.
 *
 * @param position the position as filled in
 * @returns message per field, empty when the position can be taken
 */
export function positionComplaints(position: PositionForm): FieldErrors {
  const errors: Record<string, string> = {}
  const title = position.title.trim()
  if (title === '') errors.title = 'Eine Position braucht eine Bezeichnung.'
  else if (title.length > POSITION_TITLE_MAX_LENGTH) {
    errors.title = `Höchstens ${POSITION_TITLE_MAX_LENGTH} Zeichen.`
  }
  if (position.productNumber.trim().length > POSITION_PRODUCT_NUMBER_MAX_LENGTH) {
    errors.productNumber = `Höchstens ${POSITION_PRODUCT_NUMBER_MAX_LENGTH} Zeichen.`
  }
  if (position.description.trim().length > POSITION_DESCRIPTION_MAX_LENGTH) {
    errors.description = `Höchstens ${POSITION_DESCRIPTION_MAX_LENGTH} Zeichen.`
  }
  const quantity = quantityComplaint(position)
  if (quantity !== null) errors.quantity = quantity
  if (!position.inclusive) {
    const price = decimalComplaint(position.unitPrice, 'Der Einzelpreis')
    if (price !== null) errors.unitPrice = price
    else if ((parseDecimal(position.unitPrice) ?? 0) < 0) {
      errors.unitPrice = 'Ein Rabatt wird als tieferer Preis vereinbart, nicht negativ.'
    }
  }
  if (!/^[A-Z]{3}$/.test(position.currency)) errors.currency = 'Eine Währung wählen.'
  if (position.vatCategory === '') errors.vatCategory = 'Eine MwSt-Kategorie wählen.'
  if (position.interval === '') errors.interval = 'Ein Intervall wählen.'
  if (
    position.inclusive &&
    position.includedProductId === null &&
    position.includedServiceTerm.trim() !== ''
  ) {
    errors.includedProductId = 'Eine Leistung aus der Liste wählen, oder das Feld leeren.'
  }
  return errors
}

/** A quantity above zero; a duration of at least a minute where it is the time a period includes. */
function quantityComplaint(position: PositionForm): string | null {
  if (position.inclusive && position.includedProductId !== null) {
    const reading = readIncludedMinutes(position.quantity)
    if (reading.state === 'empty') return 'Die Dauer fehlt.'
    return reading.state === 'refused' ? reading.message : null
  }
  const complaint = decimalComplaint(position.quantity, 'Die Menge')
  if (complaint !== null) return complaint
  return (parseDecimal(position.quantity) ?? 0) <= 0
    ? 'Die Menge muss grösser als null sein.'
    : null
}

/** Whether a typed number can be read and fits the decimals given. */
function decimalComplaint(input: string, label: string, maxDecimals = MAX_DECIMALS): string | null {
  const value = parseDecimal(input)
  if (value === null) return `${label} fehlt oder ist keine Zahl.`
  const decimals = input.trim().replace(/[’']/g, '').replace(',', '.').split('.')[1] ?? ''
  if (decimals.replace(/0+$/, '').length > maxDecimals) {
    return `${label} hat höchstens ${maxDecimals} Nachkommastellen.`
  }
  return null
}

/** @returns a new service level value: availability in percent, no target yet */
export function emptySlaValueForm(): SlaValueForm {
  return { metric: 'AVAILABILITY', targetValue: '', unit: 'PERCENT', description: '' }
}

/**
 * @param value a stored service level value
 * @returns the value as the form holds it
 */
export function toSlaValueForm(value: ContractSlaValue): SlaValueForm {
  return {
    metric: value.metric,
    targetValue: String(value.targetValue),
    unit: value.unit,
    description: value.description ?? '',
  }
}

/**
 * A metric chosen anew keeps its unit when it allows it, and takes its first one otherwise.
 *
 * @param form the value as filled in
 * @param metric the metric chosen
 * @returns the value with the metric and a unit that fits it
 */
export function withSlaMetric(form: SlaValueForm, metric: SlaMetric): SlaValueForm {
  const units = SLA_METRIC_UNITS[metric]
  const unit = form.unit !== '' && units.includes(form.unit) ? form.unit : units[0]
  return { ...form, metric, unit }
}

/**
 * Takes a service level value into the list.
 *
 * @param values the values of the form
 * @param index where the changed one stands, or `null` to add it at the end
 * @param value the value as the dialog left it
 * @returns the new list
 */
export function withSlaValue(
  values: readonly SlaValueForm[],
  index: number | null,
  value: SlaValueForm,
): SlaValueForm[] {
  if (index === null) return [...values, value]
  return values.map((current, at) => (at === index ? value : current))
}

/**
 * The messages under the fields of one service level value, the same rules the backend keeps.
 *
 * @param form the value as filled in
 * @returns message per field, empty when the value can be taken
 */
export function slaValueComplaints(form: SlaValueForm): FieldErrors {
  const errors: Record<string, string> = {}
  if (form.metric === '') errors.metric = 'Eine Kennzahl wählen.'
  if (form.unit === '') errors.unit = 'Eine Einheit wählen.'
  else if (form.metric !== '' && !SLA_METRIC_UNITS[form.metric].includes(form.unit)) {
    errors.unit = `${SLA_METRIC_LABELS[form.metric]} wird nicht in ${SLA_UNIT_LABELS[form.unit]} angegeben.`
  }
  const target = decimalComplaint(form.targetValue, 'Der Zielwert', SLA_MAX_DECIMALS)
  if (target !== null) errors.targetValue = target
  else if (form.unit !== '') {
    const value = parseDecimal(form.targetValue) ?? 0
    const { min, max } = SLA_UNIT_RANGES[form.unit]
    if (value < 0) errors.targetValue = 'Der Zielwert darf nicht negativ sein.'
    else if (value < min || value > max) {
      errors.targetValue = `In ${SLA_UNIT_LABELS[form.unit]} liegt ein Zielwert zwischen ${formatQuantity(min)} und ${formatQuantity(max)}.`
    }
  }
  if (form.description.trim().length > SLA_DESCRIPTION_MAX_LENGTH) {
    errors.description = `Höchstens ${SLA_DESCRIPTION_MAX_LENGTH} Zeichen.`
  }
  return errors
}

/**
 * What the form sends.
 *
 * @param form the form as filled in, already free of complaints
 * @param lockVersion on a change, the state of the contract it was made to; `null` on creating
 * @returns the request body, empty fields as `null`
 */
export function toContractRequest(
  form: ContractForm,
  lockVersion: number | null = null,
): ContractRequest {
  const note = form.note.trim()
  const amount = form.noticePeriodAmount.trim()
  return {
    title: form.title.trim(),
    partnerId: Number(form.partnerId),
    startDate: form.startDate,
    endDate: form.endDate === '' ? null : form.endDate,
    noticePeriodAmount: amount === '' ? null : Number(amount),
    noticePeriodUnit: form.noticePeriodUnit === '' ? null : form.noticePeriodUnit,
    note: note === '' ? null : note,
    positions: form.positions.map((position) =>
      toPositionRequest(position, contractCurrency(form.positions)),
    ),
    slaValues: form.slaValues.map(toSlaValueRequest),
    lockVersion,
    validFrom: form.validFrom === '' ? null : form.validFrom,
  }
}

/** @param currency the currency of the contract, which an inclusive position follows */
function toPositionRequest(position: PositionForm, currency: string): ContractPositionRequest {
  const productNumber = position.productNumber.trim()
  const description = position.description.trim()
  const included = positionMinutes(position)
  const { inclusive } = position
  return {
    positionKey: position.positionKey === '' ? null : position.positionKey,
    title: position.title.trim(),
    productNumber: productNumber === '' ? null : productNumber,
    description: description === '' ? null : description,
    quantity:
      inclusive && included !== null ? hoursOf(included) : (parseDecimal(position.quantity) ?? 0),
    unitPrice: inclusive ? 0 : (parseDecimal(position.unitPrice) ?? 0),
    currency: inclusive ? currency : position.currency,
    priceIncludesVat: !inclusive && position.priceIncludesVat,
    vatCategory: position.vatCategory,
    // Already free of complaints, so the interval is one of the three.
    interval: position.interval === '' ? 'MONTHLY' : position.interval,
    // Left out for a position that includes nothing, the request the backend has always taken.
    ...(included === null || position.includedProductId === null
      ? {}
      : { includedTime: { minutes: included, productId: position.includedProductId } }),
    ...(inclusive ? { inclusive: true as const } : {}),
  }
}

/** Minutes as the hours a quantity holds, four decimals: 20 minutes are 0.3333. */
function hoursOf(minutes: number): number {
  return Math.round((minutes / 60) * 10_000) / 10_000
}

function toSlaValueRequest(value: SlaValueForm): ContractSlaValueRequest {
  const description = value.description.trim()
  return {
    // Already free of complaints, so metric and unit are codes of the catalogue.
    metric: value.metric === '' ? 'AVAILABILITY' : value.metric,
    targetValue: parseDecimal(value.targetValue) ?? 0,
    unit: value.unit === '' ? 'PERCENT' : value.unit,
    description: description === '' ? null : description,
  }
}
