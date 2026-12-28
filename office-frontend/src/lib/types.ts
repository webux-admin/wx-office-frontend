/**
 * Types of the backend DTOs.
 *
 * <p>Names and fields match the records in `ch.webux.office.*.web` one to one. The backend
 * omits null properties from its JSON, so anything the domain allows to be empty is optional
 * here as well.
 */

// --- master data -------------------------------------------------------------

/**
 * The selection lists a tenant maintains, by the path segment they are served under.
 *
 * <p>Their values are tenant data, not code: a legal form or a unit exists because somebody
 * entered it, so there is no union of allowed codes anywhere in this frontend.
 */
export type MasterDataList =
  | 'legal-forms'
  | 'salutations'
  | 'units'
  | 'languages'
  | 'countries'
  | 'currencies'
  | 'layout-templates'
  | 'revenue-accounts'
  | 'payment-methods'
  | 'dunning-types'
  | 'dunning-block-reasons'
  | 'billing-types'

/** One value of a selection list, as `/api/tenants/{id}/{list}` returns it. */
export type MasterDataEntry = {
  id: number
  code: string
  name: string
  /** Translations by language code; the name applies where one is missing. */
  labels?: Record<string, string>
  shortName?: string
  description?: string
  sortOrder?: number
  isDefault?: boolean
  active?: boolean
  /** Delivered with the application: renamable and deactivatable, but not deletable. */
  system?: boolean
  /** Only on languages: whether documents may be issued in it. */
  documentLanguage?: boolean
  /**
   * Only on units: how many decimal places a quantity in this unit may carry.
   *
   * <p>Absent means no rule at all, 0 means whole numbers only. Read when a quantity is
   * entered, never frozen onto a document — it is an input rule, not a document value.
   */
  decimalPlaces?: number
}

/**
 * The structural enums, by the path segment they are served under.
 *
 * <p>These steer logic, so a tenant cannot add or remove a value — only rename, reorder and
 * hide one. That is why they come from a different endpoint than the selection lists.
 */
export type CatalogueName =
  | 'partner-type'
  | 'address-usage'
  | 'product-type'
  | 'vat-category'
  | 'price-origin'
  | 'vat-method'
  | 'vat-accounting-basis'
  | 'vat-exchange-rate-method'
  | 'reference-type'
  | 'document-category'
  | 'document-status'
  | 'line-kind'
  | 'offer-outcome'
  | 'offer-decline-reason'
  | 'negative-stock-policy'
  | 'movement-reason'
  | 'movement-source-kind'
  | 'product-tracking'
  | 'stocktake-status'
  | 'account-type'
  // German only, and on purpose: the label of a position **is** the wording of OR Art.
  // 959a/959b, and a self-made French one would end up on a signed annual account. `labels`
  // stays empty until the official versions have been checked line by line (backend ADR-0112).
  | 'or-position'
  // Both from `AccountingCatalogues`, and both renamable by the tenant: the journal filters
  // «Buchungsart» and «Herkunft» take their wording from here and never from a constant in this
  // frontend (ADR-0017, backend ADR-0114).
  | 'entry-kind'
  | 'entry-source'

/** One value of a structural enum, as `/api/tenants/{id}/catalogues` returns it. */
export type CatalogueEntry = {
  code: string
  name: string
  labels?: Record<string, string>
  shortName?: string
  sortOrder?: number
  /** False when the tenant has hidden the value; it stays valid on stored records. */
  visible?: boolean
}

/** Every catalogue at once, keyed by its name. */
export type Catalogues = Partial<Record<CatalogueName, CatalogueEntry[]>>

/** What the payment period is counted from. */
export type DueDateBasis = 'DOCUMENT_DATE' | 'END_OF_MONTH'

/**
 * One payment condition of the tenant, as `/api/tenants/{id}/payment-terms` returns it.
 *
 * <p>More than a number of days: a term carries its discount stages, which is why it has a
 * table of its own instead of sitting in the generic selection lists.
 */
export type PaymentTerm = {
  id: number
  code: string
  name: string
  /** Translations by language code; the name applies where one is missing. */
  labels?: Record<string, string>
  description?: string
  netDays: number
  dueDateBasis?: DueDateBasis
  /** Discount stages, the earliest deadline first. */
  discounts?: PaymentTermDiscount[]
  sortOrder?: number
  isDefault?: boolean
  active?: boolean
  /** Delivered with the application: renamable and deactivatable, but not deletable. */
  system?: boolean
}

/** One discount stage: paying within `days` allows `percent` to be deducted. */
export type PaymentTermDiscount = { days: number; percent: number }

/** What a payment term means for one document, computed by the backend. */
export type PaymentTermCalculation = {
  code?: string
  name?: string
  netDays?: number
  dueDate?: string
  stages?: PaymentTermStage[]
  /** The sentence for the document, as the backend words it. */
  text?: string
}

/** One calculated discount stage of a {@link PaymentTermCalculation}. */
export type PaymentTermStage = {
  days?: number
  percent?: number
  discountDate?: string
  discountAmount?: number
  amountAfterDiscount?: number
}

// --- paging ------------------------------------------------------------------

/**
 * One page of a long list, the shape every paged endpoint answers in.
 *
 * <p>`totalElements` is the point of it: a page of fifty rows says nothing about whether
 * there are fifty-one or five thousand, so counting in the browser was never possible.
 */
export type Page<T> = {
  content: T[]
  /** Zero based number of this page. */
  page: number
  size: number
  totalElements: number
  totalPages: number
  /** `field,direction` pairs separated by semicolons; empty when the server chose. */
  sort: string
}

// --- user --------------------------------------------------------------------

/** A tenant the session may work in, with enough to name it on screen. */
export type TenantAccess = {
  id: number
  code: string
  name: string
  /** Stored by the user as the tenant to start in after login. */
  isDefault: boolean
  /**
   * The modules this tenant runs, as the names of the backend `LicensedModule` values.
   *
   * <p>Travels with the session so the sidebar can hide a module the tenant does not run,
   * without a request of its own. Always present — a tenant that runs nothing sends an empty
   * list, never a missing field (backend ADR-0079).
   */
  modules: string[]
}

/**
 * One switchable module as the module screen shows it.
 *
 * <p>`usage` says what already lies in the module, so switching it off is a decision with
 * figures in front of it. Absent where nothing does.
 */
export type TenantModule = {
  code: string
  label: string
  description: string
  active: boolean
  usage?: string
}

/** Answer of /api/auth/login, /me and the tenant switch. */
export type AuthenticatedUser = {
  userId: number
  username: string
  /** Tenant this session works in. Absent while a superuser has not picked one. */
  activeTenantId?: number | null
  superuser: boolean
  /** Tenants the user may switch to, named. Every tenant for a superuser. */
  tenants: TenantAccess[]
  /** Effective permissions in the active tenant. */
  permissions: string[]
}

export type User = {
  id: number
  username: string
  email: string
  displayName: string
  language?: string
  active: boolean
  superuser: boolean
  /** Set after too many failed sign in attempts; only an administrator clears it. */
  locked: boolean
  lastLoginAt?: string
  /**
   * How the account proves itself a second time, absent where nothing stands.
   *
   * <p>The preferred method where two of them do: whoever has an app is shown as having an
   * app (backend ADR-0087).
   */
  secondFactorMethod?: string
}

/** What a user may do in one tenant: through roles, plus anything granted directly. */
export type UserAccess = {
  userId: number
  tenantId: number
  roleIds: number[]
  directPermissions: string[]
  effectivePermissions: string[]
}

export type Role = {
  id: number
  tenantId: number
  name: string
  description?: string
  /** False for the roles a tenant is created with; those may be changed but not removed. */
  deletable: boolean
  permissions: string[]
}

/** Permission codes per module, as `/api/tenants/{id}/roles/permissions` groups them. */
export type PermissionCatalogue = Record<string, string[]>

// --- tenant ------------------------------------------------------------------

export type VatMethod = 'EFFECTIVE' | 'SALDO'
export type ReferenceType = 'QRR' | 'SCOR' | 'NON'

/**
 * A tenant.
 *
 * <p>The fields pointing at a selection list come in threes: the id it is stored under, the
 * stable code, and the label to show. Sending the code back is enough — the backend resolves
 * it — and the label is read-only.
 */
export type Tenant = {
  id: number
  code: string
  active?: boolean
  name: string
  legalFormId?: number
  legalForm?: string
  legalFormLabel?: string
  uid?: string
  commercialRegisterName?: string
  vat?: TenantVat
  address: TenantAddress
  contact?: TenantContact
  bank?: TenantBank
  baseCurrencyId?: number
  baseCurrency?: string
  baseCurrencyLabel?: string
  fiscalYearStartMonth?: number
  defaultLanguageId?: number
  defaultLanguage?: string
  defaultLanguageLabel?: string
  defaultPaymentTermId?: number
  /** The payment term as its stable code; sending it back is enough. */
  defaultPaymentTerm?: string
  defaultPaymentTermLabel?: string
  cashRoundingEnabled?: boolean
  cashRoundingIncrement?: number
  defaultRevenueAccountId?: number
  defaultRevenueAccount?: string
  defaultRevenueAccountLabel?: string
  invoiceFooterText?: string
  /**
   * From which deviation on a counted difference needs a written reason, in percent of the
   * expected quantity.
   *
   * <p>Shipped with 5. `0` means «always a reason» and is a value like any other; leaving the
   * field out of a payload means «not stated», and the backend then keeps what it stored.
   */
  stocktakeReasonPercent?: number
  /**
   * The absolute floor under that percentage: below it no reason is ever asked for.
   *
   * <p>A quantity, not a percentage. Without it one piece out of two thousand would need a
   * written explanation, and explanations that are always demanded stop being read.
   */
  stocktakeReasonMinimum?: number
  /**
   * Up to this difference a payment that is too large counts as a rounding.
   *
   * <p>An absolute amount, never a percentage: one percent of an invoice of 50’000.00 is
   * 500 francs of somebody else’s money, and a typing mistake does not scale with the
   * invoice (backend ADR-0105).
   */
  overpaymentRoundingLimit?: number
  /** Above this a keep needs a note — «aufgerundet» is then a claim. */
  overpaymentKeepLimit?: number
  /** The hard ceiling: above it a keep cannot be chosen at all. */
  overpaymentKeepMaximum?: number
  /**
   * The last day already settled with the tax authority; nothing is posted up to and
   * including it.
   *
   * <p>**A field of its own and not part of {@link TenantVat}** — that is how the backend
   * carries it, and the VAT block is replaced wholesale on every save while this one is not.
   * Leaving it out of a payload keeps what is stored, like the two count thresholds: a form
   * that does not show it must not reset it (backend ADR-0113).
   */
  vatPeriodsLockedUntil?: string
  /**
   * How a section of a monthly invoice is printed for a customer without a choice of its own:
   * every position, or its title with the amount per VAT rate. A new tenant starts with
   * `DETAILED`; leaving the field out of a payload keeps what is stored (backend ADR-0177).
   */
  monthlyInvoiceDetail?: MonthlyInvoiceDetail
  createdAt?: string
  changedAt?: string
}

/**
 * How detailed a section of a monthly invoice is printed, as `MonthlyInvoiceDetail` of the
 * backend: `DETAILED` with every position, `SUMMARY` as the title with the amount per VAT rate.
 * A matter of print only — the positions always stay on the document (backend ADR-0177).
 */
export type MonthlyInvoiceDetail = 'DETAILED' | 'SUMMARY'

export type TenantVat = {
  vatLiable: boolean
  vatMethod?: VatMethod
  /** Only meaningful with the saldo method: the flat rate agreed with the tax office. */
  vatSaldoRate?: number
  vatLiableFrom?: string
  /**
   * When the tax claim arises — MWSTG Art. 39, «vereinbart» or «vereinnahmt».
   *
   * <p>**Not {@link VatMethod}**, which says how the tax is worked out. Required as soon as
   * the tenant is liable: the backend refuses a liable tenant without it, so a form that
   * sends the VAT block has to send this one too (backend ADR-0100).
   */
  vatAccountingBasis?: VatAccountingBasis
  /** Since when that basis holds; a change takes effect on a 1 January. */
  vatAccountingBasisFrom?: string
  /**
   * Which rate of the ESTV converts a foreign currency into francs — MWSTV Art. 45 Abs. 3: the
   * daily selling rate of the invoice date, or the monthly average of its month. Required as soon
   * as the tenant is liable, like the basis above: a form that sends the VAT block sends this too
   * (backend ADR-0189).
   */
  vatExchangeRateMethod?: VatExchangeRateMethod
  /** Since when that method holds; a change takes effect on a 1 January. Empty for always. */
  vatExchangeRateMethodFrom?: string
}

export type TenantAddress = {
  street?: string
  buildingNumber?: string
  postalCode: string
  town: string
  countryId?: number
  country?: string
  countryLabel?: string
}

export type TenantContact = { email?: string; phone?: string; website?: string }

export type TenantBank = {
  iban?: string
  /** Separate account for QR-bills carrying a QR reference; not every bank issues one. */
  qrIban?: string
  bankName?: string
  referenceType?: ReferenceType
  /** Customer identification of the bank, six digits. Without it there is no QR reference. */
  qrCustomerId?: string
}

// --- partner -----------------------------------------------------------------

export type PartnerType = 'ORGANISATION' | 'PERSON'
export type AddressUsage = 'ORDER' | 'OFFER' | 'DELIVERY_NOTE' | 'INVOICE' | 'DUNNING'

export type Partner = {
  id: number
  partnerNumber?: string
  partnerType: PartnerType
  active?: boolean
  isCustomer?: boolean
  isSupplier?: boolean
  name: string
  legalFormId?: number
  legalForm?: string
  legalFormLabel?: string
  uid?: string
  commercialRegisterName?: string
  salutationId?: number
  salutation?: string
  salutationLabel?: string
  firstName?: string
  lastName?: string
  languageId?: number
  language?: string
  languageLabel?: string
  email?: string
  phone?: string
  website?: string
  notes?: string
  paymentTermId?: number
  /** The payment term as its stable code; sending it back is enough. */
  paymentTerm?: string
  paymentTermLabel?: string
  currencyId?: number
  /**
   * The currency documents for this partner are written in, as its ISO 4217 code.
   *
   * <p>Set on every stored partner: leaving it empty while the record is created makes the
   * backend write the currency of the tenant into it, so a document never has to guess.
   */
  currency?: string
  currencyLabel?: string
  /**
   * Credit limit in the bookkeeping currency of the tenant, never in {@link Partner.currency}.
   *
   * <p>A limit is watched over every open document of the partner, and those may be written
   * in different currencies; only the bookkeeping currency compares.
   */
  creditLimit?: number
  /** Reference this supplier expects on payments made to it. */
  creditorReference?: string
  /**
   * How a section of a monthly invoice to this customer is printed; absent means the default of
   * the tenant, which `PartnerDefaults` names. Copied onto each section when it is written, so a
   * change here leaves invoices already written as they are (backend ADR-0177).
   */
  monthlyInvoiceDetail?: MonthlyInvoiceDetail
  addresses?: PartnerAddress[]
  contacts?: PartnerContact[]
}

export type PartnerAddress = {
  id?: number
  label?: string
  name: string
  addressLine?: string
  street?: string
  buildingNumber?: string
  postalCode: string
  town: string
  countryId?: number
  country?: string
  countryLabel?: string
  email?: string
  phone?: string
  useAsDefault?: boolean
  /** Kinds of document addressed here; empty falls back to the default address. */
  usages?: AddressUsage[]
}

export type PartnerContact = {
  id?: number
  salutationId?: number
  salutation?: string
  salutationLabel?: string
  firstName?: string
  lastName: string
  jobTitle?: string
  email?: string
  phone?: string
  mobile?: string
  languageId?: number
  language?: string
  languageLabel?: string
  isPrimary?: boolean
}

/**
 * A contact person the search across all partners found, with the partner it belongs to.
 *
 * <p>No address: a contact person hangs on the partner, not on one of its addresses (backend
 * ADR-0182).
 */
export type ContactHit = {
  contactId: number
  firstName?: string | null
  lastName: string
  jobTitle?: string | null
  email?: string | null
  phone?: string | null
  mobile?: string | null
  isPrimary: boolean
  partnerId: number
  partnerNumber?: string | null
  partnerName: string
  isCustomer: boolean
  isSupplier: boolean
  partnerActive: boolean
}

// --- listview ----------------------------------------------------------------

/**
 * One stored choice of columns: the keys of the visible columns, in their order (backend
 * `ListLayoutDto`, ADR-0185).
 */
export type ListLayout = {
  columns: string[]
  /** The state the choice was read in; a change is saved on it. */
  lockVersion: number
}

/**
 * The stored choices of one list for the user signed in (backend `ListLayoutsDto`).
 *
 * <p>Either is missing where nothing is stored: the user chose nothing, or the tenant set no
 * default.
 */
export type ListLayouts = {
  own?: ListLayout
  tenantDefault?: ListLayout
}

// --- dashboard ---------------------------------------------------------------

/**
 * One widget of the overview with its place and size, in cells of a grid of twelve columns
 * (backend `WidgetPlacementDto`, ADR-0201). Columns and rows count from 0.
 */
export type WidgetPlacement = {
  key: string
  column: number
  row: number
  width: number
  height: number
}

/** How a user arranged the overview (backend `DashboardLayoutDto`). */
export type DashboardLayout = {
  widgets: WidgetPlacement[]
  /** The state the arrangement was read in; a change is saved on it. */
  lockVersion: number
}

/** The overview of the user signed in (backend `DashboardDto`). */
export type DashboardAnswer = {
  /** Missing while the user arranged nothing and sees the standard. */
  layout?: DashboardLayout
}

// --- statistics ----------------------------------------------------------------

/** The periods the statistics know by name, and `CUSTOM` for two named days (backend ADR-0207). */
export type StatisticsPeriod =
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_QUARTER'
  | 'LAST_QUARTER'
  | 'THIS_FISCAL_YEAR'
  | 'LAST_FISCAL_YEAR'
  | 'LAST_12_MONTHS'
  | 'CUSTOM'

/** What a period is held against. */
export type StatisticsComparison = 'NONE' | 'PREVIOUS_PERIOD' | 'PREVIOUS_YEAR' | 'CUSTOM'

/** How a period is cut for a trend. */
export type StatisticsGrouping = 'DAY' | 'WEEK' | 'MONTH' | 'QUARTER' | 'YEAR'

/**
 * The period of a statistic and what it is held against, with their days as the server worked
 * them out (backend `StatisticsRangeDto`). Every statistic answers with it under `range`.
 */
export type StatisticsRange = {
  period: StatisticsPeriod
  from: string
  to: string
  compare: StatisticsComparison
  /** Missing with `NONE`. */
  compareFrom?: string
  compareTo?: string
  /** Today in Zurich; a running period ends here. */
  today: string
}

/**
 * One figure beside the one it is compared with (backend `ComparedFigureDto`).
 *
 * <p>Every part can be missing: `value` where there is nothing to say — an average without an
 * invoice —, `comparison` and `change` without a comparison, and `changePercent` where the
 * comparison is not above 0.00.
 */
export type ComparedFigure = {
  value?: number
  comparison?: number
  change?: number
  /** In per cent, to one decimal. */
  changePercent?: number
}

/** The sales overview of a period (backend `SalesOverviewDto`). */
export type SalesOverview = {
  range: StatisticsRange
  /** How the trend is cut: what was asked for, else what the length of the period chose. */
  groupBy: StatisticsGrouping
  /** One entry per bookkeeping currency, never added up; empty before the first invoice. */
  currencies: SalesInCurrency[]
}

/** The sales figures in one bookkeeping currency. */
export type SalesInCurrency = {
  currencyCode: string
  /** Invoices less Gutschriften, without VAT (backend ADR-0202). */
  revenue: ComparedFigure
  invoices: ComparedFigure
  /** The net of the invoices by their number; no value without an invoice. */
  averagePerInvoice: ComparedFigure
  creditNotes: ComparedFigure
  creditNoteAmount: ComparedFigure
  vat: ComparedFigure
  gross: ComparedFigure
  trend: SalesTrendRow[]
}

/**
 * One row of the trend: the n-th section of the period beside the n-th of the comparison. Either
 * side is missing where the other period has more sections.
 */
export type SalesTrendRow = {
  section?: SalesTrendSection
  comparison?: SalesTrendSection
}

/** One section of a trend, cut off where its period begins or ends. */
export type SalesTrendSection = {
  from: string
  to: string
  /** Today lies in its calendar unit: it is not over yet. */
  running: boolean
  revenue: number
  invoices: number
}

/** Where an invoice stands today: every invoice is in exactly one (backend ADR-0208). */
export type InvoiceStateKey = 'PAID' | 'PARTLY_PAID' | 'OPEN'

/**
 * What the list of the invoices of a period is narrowed to. `OVERDUE` is a slice across the
 * states — open or partly paid, and past the due day —, not a fourth state.
 */
export type InvoiceStateChoice = 'ALL' | 'OPEN' | 'PARTLY_PAID' | 'OVERDUE' | 'PAID'

/**
 * The customer a statistic is narrowed to (backend `InvoicedCustomerDto`). The name is the one on
 * their newest invoice and is missing where the tenant never invoiced them.
 */
export type InvoicedCustomer = {
  id: number
  name?: string
}

/** The invoices in one state: how many, and what they come to with VAT. */
export type InvoiceStateFigures = {
  invoices: ComparedFigure
  gross: ComparedFigure
}

/**
 * The invoices of a period by where they stand today (backend `InvoiceSummaryDto`).
 *
 * <p>The state is today's, for the comparison too: a period looked at again tomorrow shows what
 * was paid until then.
 */
export type InvoiceSummary = {
  range: StatisticsRange
  /** Set where the statistic was asked for one customer. */
  partner?: InvoicedCustomer
  /** One entry per currency of the invoices, never added up; empty without an invoice. */
  currencies: InvoiceSummaryInCurrency[]
}

/** The invoices of a period in one document currency, with VAT. */
export type InvoiceSummaryInCurrency = {
  currencyCode: string
  invoices: ComparedFigure
  gross: ComparedFigure
  states: {
    paid: InvoiceStateFigures
    partlyPaid: InvoiceStateFigures
    open: InvoiceStateFigures
  }
  /** Everything that settled the invoices: money, credit notes and write-offs together. */
  settled: ComparedFigure
  /** Paid with money, a voucher or a customer credit. */
  settledByMoney: ComparedFigure
  credited: ComparedFigure
  writtenOff: ComparedFigure
  /** What the invoices still owe; never below 0.00. */
  open: ComparedFigure
  owingInvoices: ComparedFigure
  overdue: ComparedFigure
  overdueInvoices: ComparedFigure
  /** What was paid above the total, 0.00 or below; stands apart and is not set off. */
  overpaid: ComparedFigure
  overpaidInvoices: ComparedFigure
  paymentDays: {
    /** How many invoices the days are taken from. */
    invoices: ComparedFigure
    /** Days from the invoice date to the day it was paid; no value without a paid invoice. */
    average: ComparedFigure
    median: ComparedFigure
    onTime: ComparedFigure
    /** The share paid by the due day, in per cent. */
    onTimePercent: ComparedFigure
  }
}

/** The invoices of a period as a list (backend `InvoiceListDto`). */
export type InvoiceList = {
  range: StatisticsRange
  partner?: InvoicedCustomer
  state: InvoiceStateChoice
  /** Set where the list was asked for one currency. */
  currencyCode?: string
  invoices: Page<PeriodInvoiceRow>
}

/** One invoice of a period with where it stands today. */
export type PeriodInvoiceRow = {
  documentId: number
  documentNumber: string
  documentDate: string
  partnerId: number
  partnerNumber: string
  partnerName: string
  dueDate?: string
  currencyCode: string
  totalGross: number
  settled: number
  /** What is left to pay; below 0.00 for an overpaid invoice. */
  open: number
  state: InvoiceStateKey
  overdue: boolean
  /** The value date since which the invoice has been covered; missing while it is not. */
  paidOn?: string
  daysToPayment?: number
}

/**
 * The invoiced revenue of a period in one bookkeeping currency, beside the comparison: what the
 * rows of a ranking add up to (backend `RankingTotalDto`, ADR-0209).
 */
export type RankingTotal = {
  currencyCode: string
  revenue: ComparedFigure
}

/**
 * The revenue of a period by customer (backend `CustomerRankingDto`).
 *
 * <p>All rows of all pages add up to the total of the listed currency — the revenue of the sales
 * overview for the same period.
 */
export type CustomerRanking = {
  range: StatisticsRange
  /** One total per bookkeeping currency, never added up; empty before the first invoice. */
  currencies: RankingTotal[]
  /** The currency the rows are in; missing before the first invoice. */
  currencyCode?: string
  /** The term the rows are narrowed by, as the server read it. */
  search?: string
  customers: Page<CustomerRankingRow>
}

/** One customer of a ranking, under the name of their newest document. */
export type CustomerRankingRow = {
  partnerId: number
  partnerNumber?: string
  name: string
  revenue: ComparedFigure
  /** Invoices of the period; a Gutschrift is none. */
  invoices: number
  /** In per cent of the total, to one decimal. Missing where the total is not above 0.00. */
  share?: number
}

/** The revenue of a period by product (backend `ProductRankingDto`). */
export type ProductRanking = {
  range: StatisticsRange
  currencies: RankingTotal[]
  currencyCode?: string
  search?: string
  products: Page<ProductRankingRow>
  /**
   * What belongs to no product, by what it is. A fixed list beside the page: never paged, sorted
   * or searched. With the products of all pages it adds up to the total.
   */
  withoutProduct: RevenueWithoutProductRow[]
}

/** One product of a ranking, under number and name of its newest position. */
export type ProductRankingRow = {
  productId: number
  productNumber?: string
  name: string
  /** Before any discount on a whole document. */
  revenue: ComparedFigure
  share?: number
  /** Missing where the positions of the period are in more than one unit. */
  quantity?: number
  unitCode?: string
  unitName?: string
  /** Revenue by quantity; missing without a quantity above 0. */
  averagePrice?: number
}

/** What a part of the revenue without a product is (backend `RevenueWithoutProduct.Kind`). */
export type RevenueWithoutProductKind =
  | 'FREE_POSITIONS'
  | 'MODULE_POSITIONS'
  | 'ADVANCE_DEDUCTIONS'
  | 'DISCOUNT_AND_ROUNDING'

/** The revenue of one kind of position without a product. */
export type RevenueWithoutProductRow = {
  kind: RevenueWithoutProductKind
  revenue: ComparedFigure
  share?: number
}

// --- invoice statistics --------------------------------------------------------

/**
 * The invoiced revenue: issued invoices less issued Gutschriften, without VAT, by document date
 * (backend `InvoicedRevenueDto`, ADR-0202).
 */
export type InvoicedRevenue = {
  /** Today in Zurich; the year runs up to this day. */
  asOf: string
  /** The same day a year before. */
  previousYearAsOf: string
  /** One entry per bookkeeping currency, never added up; empty before the first invoice. */
  currencies: RevenueInCurrency[]
}

/** The invoiced revenue in one bookkeeping currency. */
export type RevenueInCurrency = {
  currencyCode: string
  yearToDate: number
  previousYearToDate: number
  /** In per cent, to one decimal. Missing where the year before was not above 0.00. */
  changePercent?: number
  /** Twelve months, oldest first, the last one the running month. */
  months: RevenueMonth[]
}

/** One whole calendar month. */
export type RevenueMonth = {
  /** `yyyy-MM` */
  month: string
  net: number
  /** How many invoices, Gutschriften not counted. */
  invoices: number
  previousYearNet: number
}

/**
 * The customers with the largest invoiced revenue of the last twelve months (backend
 * `RevenueByCustomerDto`, ADR-0202).
 */
export type RevenueByCustomer = {
  from: string
  to: string
  /** One entry per bookkeeping currency; empty before the first invoice. */
  currencies: CustomersInCurrency[]
}

/** The ranking in one bookkeeping currency; customers and others add up to the total. */
export type CustomersInCurrency = {
  currencyCode: string
  total: number
  customers: RankedCustomer[]
  /** How many customers are not in the list, and what they were invoiced together. */
  otherCustomers: number
  otherNet: number
}

export type RankedCustomer = { partnerId: number; name: string; net: number }

/**
 * The open items by how long they have been due (backend `OpenItemAgingDto`, ADR-0203). In the
 * currency of the documents, like the list behind it.
 */
export type OpenItemAging = {
  /** Today in Zurich; due on this day is not overdue yet. */
  asOf: string
  /** One entry per currency something is open in, never added up; empty when nothing is. */
  currencies: OpenItemsInCurrency[]
}

/** What is open in one currency: the buckets and the overpaid together make the total. */
export type OpenItemsInCurrency = {
  currencyCode: string
  openTotal: number
  count: number
  overdueTotal: number
  overdueCount: number
  /** Always all five, from not due to the oldest. */
  buckets: OpenItemBucket[]
  /** Below zero: what customers paid too much on invoices. In no bucket. */
  overpaidTotal: number
  overpaidCount: number
}

/** How long an invoice has been overdue, in days. */
export type AgeBucket =
  | 'NOT_DUE'
  | 'DAYS_1_TO_30'
  | 'DAYS_31_TO_60'
  | 'DAYS_61_TO_90'
  | 'OVER_90_DAYS'

export type OpenItemBucket = { bucket: AgeBucket; amount: number; count: number }

// --- offer statistics ----------------------------------------------------------

/** The open offers, and how the others turned out (backend `OfferStatisticsDto`, ADR-0203). */
export type OfferStatistics = {
  /** Today in Zurich; valid until this day is not expired yet. */
  asOf: string
  /** One entry per bookkeeping currency; empty before the first offer was issued. */
  open: OpenOffers[]
  outcomes: OfferOutcomes
}

export type OpenOffers = {
  currencyCode: string
  /** Without VAT. */
  net: number
  count: number
  /** The part of both whose validity is over. */
  expiredNet: number
  expiredCount: number
}

/** The offers decided in the last twelve months, by the moment of the decision. */
export type OfferOutcomes = {
  /** The first day of the twelve months. */
  from: string
  accepted: number
  declined: number
  decided: number
  /** Accepted of decided, by number, in per cent to one decimal. Missing when none was decided. */
  successRatePercent?: number
  /** Twelve months, oldest first, the last one the running month. */
  months: OfferOutcomeMonth[]
}

export type OfferOutcomeMonth = {
  /** `yyyy-MM` */
  month: string
  accepted: number
  declined: number
}

// --- product -----------------------------------------------------------------

export type ProductType = 'GOODS' | 'SERVICE'

export type VatCategory =
  | 'STANDARD'
  | 'REDUCED'
  | 'ACCOMMODATION'
  | 'EXEMPT_WITH_CREDIT'
  | 'EXEMPT_WITHOUT_CREDIT'

export type Product = {
  id: number
  productNumber?: string
  active?: boolean
  productType: ProductType
  name: string
  /** Second line under the name, printed on the document line as well. */
  subtitle?: string
  description?: string
  /** Note for the tenant's own staff. Never printed on a document. */
  internalComment?: string
  /** Bar code number as digits: GTIN-8, -12, -13 or -14. */
  eanCode?: string
  /** False when a document line with this product must not carry a discount. */
  discountable?: boolean
  /** Whether the stock of this product is followed at all. Only goods may. */
  stockManaged?: boolean
  tracking?: ProductTracking
  /**
   * The level a shortfall list warns below.
   *
   * <p>Absent means «do not watch at all»; 0 is a level and means «warn as soon as nothing
   * is left». The two are not the same thing.
   */
  minimumQuantity?: number
  unitId?: number
  unit: string
  unitLabel?: string
  /**
   * Always `null`. The revenue account left the maintained list and lives in the chart of
   * accounts, where it is addressed by its number; it is kept in the payload until the
   * backend drops it, and nothing here may read it any more.
   */
  revenueAccountId?: null
  /**
   * The account lines with this product are booked to, as a **number out of the chart**.
   *
   * <p>Empty means the account from the tenant settings applies. Always sent back on a save:
   * a payload without it clears the stored account.
   */
  revenueAccount?: string
  /** Always `null`, for the same reason as {@link revenueAccountId}. */
  revenueAccountLabel?: null
  vatCategory?: VatCategory
  /**
   * Read-only: the base price in force today, read from `prices`.
   *
   * <p>There so a list can show and sort by one number. Absent when no base price row applies
   * today. It is never sent; the rows are the truth.
   */
  basePrice?: number
  /** Every price of this product, base price and group prices alike. */
  prices?: PriceRow[]
  /**
   * The free fields this tenant defined, one entry each, filled in or not.
   *
   * <p>Absent when the tenant defined none. On write only `code` and the value are read.
   */
  freeFields?: ProductFreeFieldValue[]
}

/** What kind of value a free field of a product holds. */
export type FreeFieldType = 'TEXT' | 'NUMBER' | 'FLAG'

/**
 * The value a product carries in one of its free fields.
 *
 * <p>Exactly one of `text`, `number` and `flag` is filled; which one follows from `type`.
 * Caption and type are read-only and come from the definition.
 */
export type ProductFreeFieldValue = {
  /** The place, for example `NUMBER_2`. */
  code: string
  type?: FreeFieldType
  /** The caption this tenant gave the field. */
  label?: string
  text?: string | null
  number?: number | null
  flag?: boolean | null
}

/**
 * What one free field means for this tenant.
 *
 * <p>The application keeps fifteen places on every product; this says what they are for. A
 * place without a definition is not offered anywhere.
 */
export type ProductFreeFieldDefinition = {
  id?: number
  /** The place, fixed after creation. */
  code: string
  /** The key a designed form binds a column to, for example `freeNumber2`. */
  columnCode?: string
  type?: FreeFieldType
  /** Caption in the default language. */
  name?: string
  /** Hint shown under the field in the product mask. */
  description?: string
  /** Translations by ISO 639-1 code. */
  labels?: Record<string, string>
  sortOrder?: number
  /** Whether the field is shown in the product mask at all. */
  active?: boolean
  /** Whether the value may go onto a document. */
  printable?: boolean
}

/**
 * How closely the stock of a product is followed.
 *
 * <p>A lot names a batch produced or delivered together; a serial number names exactly one
 * piece. Switching this over is only harmless while nothing is in stock.
 */
export type ProductTracking = 'NONE' | 'LOT' | 'SERIAL'

/**
 * One price of a product: for one price group or for none, from a quantity upwards, for a
 * stretch of time.
 *
 * <p>A row without `priceGroupId` is the base price, the step the resolution falls back to
 * when neither a customer price nor a group price applies. Both dates are inclusive and both
 * may be left out: no start means it has always applied, no end means until further notice.
 */
export type PriceRow = {
  /** Row id; echoed on read, ignored on write. */
  id?: number
  /** Absent for the base price. */
  priceGroupId?: number
  /** Quantity the price starts at; absent or 0 is the base entry. */
  minQuantity?: number
  /** ISO date, absent for no start. */
  validFrom?: string
  /** ISO date, absent for no end. */
  validTo?: string
  price: number
}

export type PriceGroup = {
  id: number
  code: string
  name: string
  description?: string
  /** True when the prices of this group are gross, as they are in retail. */
  priceIncludesVat?: boolean
  isDefault?: boolean
  active?: boolean
}

/**
 * A price agreed with one partner, from a minimum quantity upwards and for a stretch of time.
 *
 * <p>`id` says which row to rewrite; without one a row is added.
 */
export type PartnerPrice = {
  id?: number
  productId: number
  minQuantity?: number
  /** ISO date, absent for no start. */
  validFrom?: string
  /** ISO date, absent for no end. */
  validTo?: string
  price: number
}

export type PriceOrigin = 'PARTNER' | 'PRICE_GROUP' | 'DEFAULT_PRICE_GROUP' | 'BASE'

/** What one partner pays for one product, and which rule decided that. */
export type ResolvedPrice = {
  productId: number
  partnerId: number
  price: number
  origin: PriceOrigin
  priceGroupId?: number
  includesVat: boolean
}

/**
 * One product of the quick entry screen, as `PriceEntryRowDto` sends it.
 *
 * <p>Two prices, and the difference is the point. `effectivePrice` is what the chosen target
 * pays on the chosen day, wherever that price comes from; `ownPrice` is what the target has
 * of its own for exactly the period being edited, and only that one is written back.
 */
export type PriceEntryRow = {
  productId: number
  productNumber?: string
  name: string
  /** Absent where the article keeps none. The search runs over it, so a row may be here for it. */
  eanCode?: string
  unitLabel?: string
  /** Absent where nothing applies to this product at all. */
  effectivePrice?: number
  origin?: PriceOrigin
  /** Absent where the target has no price of its own for that period. */
  ownPrice?: number
  /** ISO date, first day of that own row. */
  ownValidFrom?: string
  /** ISO date, last day of that own row. */
  ownValidTo?: string
}

/**
 * What one save of the quick entry screen did.
 *
 * <p>`removed` and `closed` are changes nobody typed — a price taken away, and a running
 * price ended so the new period could start — so the screen says them out loud (ADR-0059).
 */
export type PriceEntryResult = {
  written: number
  removed: number
  closed: number
}

/** Percentage per VAT category, keyed by {@link VatCategory}. */
export type VatRates = Partial<Record<VatCategory, number>>

/**
 * One VAT rate period, as `ch.webux.office.product.web.VatRateDto` serialises it.
 *
 * <p>`validTo` is read-only: the backend closes and reopens periods itself when a change
 * is recorded or taken back.
 */
export type VatRatePeriod = {
  id?: number
  category: VatCategory
  validFrom: string
  validTo?: string
  rate: number
}

// --- inventory ---------------------------------------------------------------

/** What a location does when a booking would take its stock below zero. */
export type NegativeStockPolicy = 'WARN' | 'BLOCK'

/**
 * What issuing a document does to the stock.
 *
 * <p>A setting of the kind of document, not of its category: a business that never writes a
 * delivery note still has to move stock when it invoices (ADR-0064 of the backend).
 * `ISSUE_IF_NOT_BOOKED` books unless the same operation already did, which is what lets a
 * direct invoice book while an invoice after a delivery note does not. `RESERVE` speaks a
 * quantity for without moving it: the free quantity drops, the stock does not, and no movement
 * is written (ADR-0066 of the backend).
 */
export type StockEffect = 'NONE' | 'RESERVE' | 'ISSUE' | 'ISSUE_IF_NOT_BOOKED'

/**
 * One quantity that taking a document back would put into stock again, as
 * `StockReversalLineDto` sends it.
 *
 * <p>Read only, and nothing is booked to answer it. The reopen dialog names these before the
 * user confirms: taking a delivery note back is automatic, but the goods may already have left
 * the building.
 */
export type StockReversalLine = {
  productNumber?: string
  productName: string
  quantity: number
  unitShortName?: string
  locationName: string
}

/**
 * A place a tenant keeps goods in, as `StockLocationDto` sends it.
 *
 * <p>Flat on purpose: `binHint` is free text («Regal C3») and takes the place of a hierarchy
 * warehouse → zone → bin. `code` is read on create and never changes afterwards, and
 * `defaultLocation` is set through its own endpoint because it takes the mark off another
 * location.
 */
export type StockLocation = {
  id?: number
  code: string
  name: string
  binHint?: string
  note?: string
  active?: boolean
  defaultLocation?: boolean
  negativeStockPolicy?: NegativeStockPolicy
  sortOrder?: number
}

/** Which way a booked quantity goes. The API takes a positive quantity plus this. */
export type MovementDirection = 'IN' | 'OUT'

/** Why a quantity moved, as the catalogue `movement-reason` spells it. */
export type MovementReason =
  | 'OPENING'
  | 'RECEIPT'
  | 'CUSTOMER_RETURN'
  | 'ISSUE'
  | 'SCRAP'
  | 'OWN_USE'
  | 'LOSS'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'REVERSAL'
  | 'COUNT_ADJUSTMENT'

/** What made a movement happen, as the catalogue `movement-source-kind` spells it. */
export type SourceKind = 'MANUAL' | 'DOCUMENT' | 'STOCKTAKE'

/**
 * One line of the movement journal, as `StockMovementDto` sends it.
 *
 * <p>Read only from end to end: there is no endpoint that changes a movement and none that
 * deletes one. A mistake is corrected with a counter booking, which is another row of this
 * shape. Product number, name and unit are copies taken when it was booked, so a renamed
 * product leaves an old row exactly as it stands.
 */
export type StockMovement = {
  id: number
  productId: number
  productNumber?: string
  productName: string
  unitCode?: string
  unitShortName?: string
  locationId: number
  /** Signed: a receipt is positive, an issue negative. Never zero. */
  quantity: number
  reason: MovementReason
  /** The booking day as `YYYY-MM-DD`; may be earlier than today, never later. */
  bookedOn: string
  sourceKind: SourceKind
  sourceId?: number
  sourceNumber?: string
  /** The lot or serial number this row moved. Absent on a product nobody tracks. */
  lotId?: number
  /**
   * The number as it was written, frozen like the product name next to it.
   *
   * <p>A copy rather than a join: the journal, the search and the booking answer all need the
   * number, and it can never drift — a lot cannot be renamed once a movement points at it.
   */
  lotNumber?: string
  /** Ties the two lines of a transfer together. */
  transferGroupId?: number
  /** The movement this one takes back. */
  reversesMovementId?: number
  unitCost?: number
  unitCostCurrency?: string
  exchangeRate?: number
  exchangeRateDate?: string
  note?: string
  createdAt?: string
  createdBy?: string
}

/**
 * How much of one product lies at one location, as `StockBalanceDto` sends it.
 *
 * <p>A cache of the journal, and read only. There is no field here and no endpoint anywhere
 * that sets a stock.
 */
export type StockBalance = {
  productId: number
  locationId: number
  quantity: number
  /** What an issued order has spoken for. */
  reservedQuantity: number
  availableQuantity: number
  productNumber?: string
  productName: string
  productEan?: string
  unitShortName?: string
}

/** What a booking wrote, and what the stock looks like afterwards. */
export type StockBooking = {
  movements: StockMovement[]
  balances: StockBalance[]
}

/** What the booking dialog sends to book a quantity in or out. */
export type BookStockRequest = {
  productId: number
  locationId: number
  direction: MovementDirection
  reason: MovementReason
  /** Always above zero; the direction makes the sign. */
  quantity: number
  /** `YYYY-MM-DD`, absent means today. */
  bookedOn?: string
  unitCost?: number
  unitCostCurrency?: string
  exchangeRate?: number
  exchangeRateDate?: string
  note?: string
  /**
   * Which numbers the quantity is made of, for a product that is tracked.
   *
   * <p>One entry per lot or serial number; their quantities add up to {@link quantity}. Left
   * out for a product nobody tracks, where any entry would be refused.
   */
  lots?: LotAllocation[]
}

/** What the booking dialog sends to move goods from one location to another. */
export type TransferStockRequest = {
  productId: number
  fromLocationId: number
  toLocationId: number
  quantity: number
  bookedOn?: string
  note?: string
  /** Which numbers are moved; both halves of the transfer carry the same split. */
  lots?: LotAllocation[]
}

// --- lots and serial numbers -------------------------------------------------

/**
 * How a number stands for goods.
 *
 * <p>One model for both, not two: a serial number is a lot of exactly one piece. It follows
 * from {@link ProductTracking} and is never chosen by hand.
 */
export type LotKind = 'LOT' | 'SERIAL'

/**
 * A batch or a single piece under its number, as `LotDto` sends it.
 *
 * <p>Where the goods came from is not here and is not meant to be: that is what the journal
 * answers, filtered by this lot (backend ADR-0068).
 */
export type Lot = {
  id: number
  productId: number
  kind: LotKind
  lotNumber: string
  /** Warns and sorts, it never blocks. Absent on goods that do not expire. */
  expiryDate?: string | null
  /** True once the expiry date has passed. Such a lot stays choosable. */
  expired: boolean
  blocked: boolean
  blockedReason?: string | null
  note?: string | null
  /** What lies under this number over all locations. */
  quantity: number
  locations: LotLocationQuantity[]
  createdAt?: string
  changedAt?: string | null
}

/** How much of one lot lies at one location, as `LotLocationQuantityDto` sends it. */
export type LotLocationQuantity = {
  locationId: number
  locationName: string
  quantity: number
}

/**
 * One line of what the server suggests taking, as `LotProposalLineDto` sends it.
 *
 * <p>A line with no number is the stock that was there before the product was tracked. It can
 * be used up but never added to.
 */
export type LotProposalLine = {
  lotId: number | null
  lotNumber: string | null
  expiryDate: string | null
  expired: boolean
  /** What lies at the asked location under this number. */
  available: number
  /** What the server would take from it. Zero on an expired lot: choosable, never chosen. */
  proposed: number
}

/**
 * What to take out, earliest expiry first, as `LotProposalDto` sends it.
 *
 * <p>Suggests and books nothing. `uncovered` is what the location cannot cover at all — the
 * booking may still go through where the location only warns.
 */
export type LotProposal = {
  lines: LotProposalLine[]
  /** The stock without a number, as one line. Zero available where there is none. */
  withoutNumber: LotProposalLine
  uncovered: number
}

/**
 * One number that went out on a document, as `IssuedLotDto` sends it.
 *
 * <p>What a return is filled in from: a customer sends back what was delivered, so the mask
 * offers the numbers that last left the house rather than the ones the product happens to
 * carry. It suggests and binds nothing — the choice on a return is free, and a number that is
 * not in this list is warned about and never refused (backend ADR-0073).
 *
 * <p>At most twenty of them come back, so the list is an extract and never a proof: a number
 * missing from it may well be out with a customer (backend ADR-0073).
 */
export type IssuedLot = {
  lotNumber: string
  /** How many pieces left on that document, always positive. */
  quantity: number
  /** The day it left, `YYYY-MM-DD`. */
  bookedOn: string
  /** The document it left on. Only what a document booked is ever listed. */
  documentNumber: string
}

/**
 * Where one serial number lies right now, as `SerialNumberHoldingDto` sends it.
 *
 * <p>What a return asks before it is issued. A piece that is already lying somewhere cannot
 * arrive a second time, and the server refuses it — but only when the document is issued, which
 * on a return over twenty devices is twenty positions too late (backend ADR-0077, ADR-0081).
 *
 * <p>The server decides what is worth saying, not the mask: a batch, a number nobody ever wrote
 * down and a number that lies nowhere all come back **without** `locationName`. The rule that
 * only single pieces are refused lives in one place, and it is not this one.
 */
export type SerialNumberHolding = {
  /** The number as the lot master holds it, or as it was asked for where there is no lot. */
  lotNumber: string
  /** What the location holding it is called, absent where nothing is worth a warning. */
  locationName?: string | null
}

/**
 * One number and what of the booked quantity falls on it, as `LotAllocationRequest` takes it.
 *
 * <p>`lotNumber: null` means the stock without a number and is only allowed on the way out.
 * The quantity is always positive — the direction of the booking makes the sign.
 */
export type LotAllocation = {
  lotNumber: string | null
  quantity: number
}

/** What the generator is asked for; it computes numbers and saves nothing. */
export type SerialNumberProposalRequest = {
  prefix?: string
  start: number
  count: number
  /** How many digits the running number is padded to. */
  padding?: number
}

/** The computed numbers, as `SerialNumbersDto` sends them. */
export type SerialNumbers = {
  numbers: string[]
}

/** What the lot dialog sends when a lot is created or changed. */
export type LotRequest = {
  lotNumber: string
  expiryDate?: string
  note?: string
}

/** What the lot dialog sends to freeze a lot. The reason is shown wherever it is refused. */
export type BlockLotRequest = {
  reason: string
}

/** Why a stock needs attention, as `ShortageCause` spells it. */
export type ShortageCause = 'NEGATIVE' | 'BELOW_MINIMUM'

/**
 * One line of the stock list, as `StockRowDto` sends it.
 *
 * <p>One row per product and location; lots sit a level below and do not lengthen this list.
 * Number, name, bar code and unit are the copies frozen at the last booking, not today's
 * values — this is the view of what was booked.
 */
export type StockRow = {
  productId: number
  productNumber?: string
  productName: string
  productEan?: string
  unitShortName?: string
  locationId: number
  locationName: string
  quantity: number
  /** What an issued order has spoken for. */
  reservedQuantity: number
  /** Free to be given away: stock less what is spoken for. */
  availableQuantity: number
  /** The level warned below. Absent means «do not watch at all»; 0 is not the same thing. */
  minimumQuantity?: number
  /** What is wrong with this stock. Absent while all is well. */
  shortage?: ShortageCause
}

/**
 * One line of the shortfall list, as `ShortageRowDto` sends it: one job somebody has to do.
 *
 * <p>Number, name, bar code and unit are today's values — the list is driven by the product
 * list, and a product without a single booking has no frozen copy anywhere.
 *
 * <p>`locationId` and `locationName` are absent for `BELOW_MINIMUM`: the minimum belongs to
 * the product and is counted over every location.
 */
export type ShortageRow = {
  productId: number
  productNumber?: string
  productName: string
  productEan?: string
  unitShortName?: string
  locationId?: number
  locationName?: string
  quantity: number
  availableQuantity: number
  minimumQuantity?: number
  /** How much is missing, always positive. */
  missingQuantity: number
  cause: ShortageCause
}

/**
 * Where a reservation stands in its life.
 *
 * <p>Three states and two ways out. `OPEN` counts against the free quantity, `CONSUMED` was
 * delivered in full, `RELEASED` was given back — by a Storno, by a reopen, or by hand.
 */
export type StockReservationStatus = 'OPEN' | 'CONSUMED' | 'RELEASED'

/**
 * A quantity one document has spoken for, as `ReservationDto` sends it.
 *
 * <p>Read only, except for the one endpoint that releases it. Nothing sets a reserved
 * quantity: it is written when an order is issued and used up when a delivery note goes out
 * (ADR-0066 of the backend).
 *
 * <p>Product number, name and unit are the copies frozen when the order was issued, not
 * today's values — the same rule the movement journal follows.
 */
export type StockReservation = {
  id: number
  productId: number
  productNumber?: string
  productName: string
  unitShortName?: string
  locationId: number
  locationName: string
  /** How much was spoken for, always above zero. */
  quantity: number
  /** How much of it deliveries have used up. */
  quantityReleased: number
  /** What is still spoken for; this is what the free stock is short of. */
  openQuantity: number
  status: StockReservationStatus
  /** The document that reserved. */
  sourceId?: number
  /** The line of that document that reserved. */
  sourceLineId?: number
  sourceNumber?: string
  /** The day it was reserved on, as `YYYY-MM-DD`. */
  reservedOn: string
  releasedAt?: string
  releasedBy?: string
  releasedReason?: string
}

/** What the release dialog sends to end one reservation by hand. */
export type ReleaseReservationRequest = {
  /** Required, at most 60 characters. */
  reason: string
}

/**
 * One document holding part of a quantity back, as `ReservationHolderDto` sends it.
 *
 * <p>The answer to the only question a seller asks after «why can I not deliver this»: who is
 * it promised to.
 */
export type ReservationHolder = {
  documentNumber?: string
  /** How much of the product that document still holds, always above zero. */
  quantity: number
}

/** What one location holds of one product, as `LocationAvailabilityDto` sends it. */
export type LocationAvailability = {
  locationId: number
  locationName: string
  onHand: number
  reserved: number
  availableQuantity: number
}

/**
 * What is free of one product, as `ProductAvailabilityDto` sends it.
 *
 * <p>One figure carries the answer: `availableQuantity` is stock less what issued orders have
 * spoken for. Stock and reserved quantity stand next to it so it can be checked.
 *
 * <p><b>The three quantities are absent when no stock is kept of this product</b>, and that is
 * not the same as zero — a 0 next to a service reads as «sold out» and is a false statement.
 * Read `stockManaged`, never the figures.
 *
 * <p>`locations` and `heldBy` are empty on the batch answer: a hit list has no room for them,
 * and reading them per row would cost one request per hit.
 */
export type ProductAvailability = {
  productId: number
  stockManaged: boolean
  onHand?: number
  reserved?: number
  /** Stock less what is spoken for. Negative means more is promised than is there. */
  availableQuantity?: number
  locations?: LocationAvailability[]
  heldBy?: ReservationHolder[]
}

/** One document holding part of a quantity back, as `StockHolderDto` sends it. */
export type StockHolder = {
  documentNumber?: string
  quantity: number
}

/**
 * One product a document asks for more of than its location has free, as `StockShortfallDto`
 * sends it.
 *
 * <p>One entry per product, not per position — two positions over the same article are one
 * shortfall. Which positions they were travels in `lineNumbers`.
 *
 * <p>No product name: the description stands on the document line the mask already holds.
 */
export type StockShortfall = {
  /** The printed positions this demand comes from, in printing order. */
  lineNumbers: number[]
  productId: number
  locationName: string
  /** What the document asks for, added up over its positions. */
  required: number
  onHand: number
  reserved: number
  /** Stock less what is spoken for, may be negative. */
  available: number
  heldBy: StockHolder[]
  /** True where issuing would be refused rather than only warned about. */
  blocking: boolean
}

/**
 * What a document would be short of if it were issued now, as `StockCheckDto` sends it.
 *
 * <p>A reading: asking books nothing, holds nothing and changes nothing. An empty list means
 * covered — and so does the answer for a kind of document that moves no stock at all.
 */
export type StockCheck = {
  shortfalls: StockShortfall[]
}

// --- document ----------------------------------------------------------------

export type DocumentCategory = 'OFFER' | 'ORDER' | 'DELIVERY_NOTE' | 'INVOICE' | 'CREDIT_NOTE'
export type DocumentStatus = 'DRAFT' | 'FINALISED' | 'CANCELLED'

export type DocumentType = {
  id: number
  code: string
  category: DocumentCategory
  name: string
  numberPrefix?: string
  addressUsage?: AddressUsage
  documentLayoutId?: number
  documentLayout?: string
  /** What that form is called, so a list can name it without reading the forms itself. */
  documentLayoutName?: string
  copies?: DocumentTypeCopy[]
  /**
   * The kinds of document one of these may be taken over from, in the order they are
   * offered. Empty when a document of this kind is always written from scratch.
   */
  predecessorTypeIds?: number[]
  /** What a copy of such a document does with the amounts. */
  copyPriceMode?: CopyPriceMode
  /**
   * Only on offer kinds: how many days a new offer is valid, counted from its document
   * date. Absent when a new offer starts without a valid-until date.
   */
  offerValidityDays?: number
  /** What issuing a document of this kind does to the stock (ADR-0064 of the backend). */
  stockEffect?: StockEffect
  /** The location it books at; absent means the tenant's default one. */
  stockLocationId?: number
  /**
   * What that location is called. Worked out on the server, because only it knows which one it
   * is: the one this kind names, or the tenant's default. Absent when the kind moves no stock.
   */
  stockLocationName?: string
  active: boolean
  /**
   * True for the kind its step of a sale starts with. Exactly one per tenant and category,
   * and it is what a new document and a new customer are suggested (ADR-0054 of the backend).
   */
  categoryDefault?: boolean
}

/**
 * What happens to the amounts when a document is copied.
 *
 * <p>Only for a copy. Taking a document over from a predecessor always keeps the amounts.
 */
export type CopyPriceMode = 'COPY' | 'RECALCULATE'

/**
 * A document offered for takeover.
 *
 * <p>`openLineCount` is a hint, not a refusal: a partial delivery out of one offer is the
 * normal case. It counts only issued follow-ups of the kind being written, so a draft takes
 * nothing away and a delivered Auftrag is still fully open for the Rechnung.
 */
export type PredecessorCandidate = {
  id: number
  documentNumber: string
  documentDate: string
  partnerId: number
  partnerName: string
  totalGross: number
  currency: string
  /** How many charged positions it carries. */
  itemLineCount: number
  /** How many of them still have something open; zero means the document is done. */
  openLineCount: number
  /**
   * What to read beside it, such as the collecting draft of the month that already holds its
   * positions (backend ADR-0175); absent or empty for nothing.
   */
  notices?: string[]
}

/**
 * What is still open on one position of a document, for a kind of follow-up to take over.
 *
 * <p>Three numbers where a mask used to show one. The backend works them out from the lines
 * pointing at that position; nothing here is added up in the browser.
 */
export type OpenLineQuantity = {
  /** Database id of the line, which a taken-over line names as its `predecessorLineId`. */
  lineId: number
  /** Its printed position on the source document. */
  lineNumber: number
  productId?: number
  productNumber?: string
  description?: string
  /** The unit in its short form, for example `Std.`. */
  unit?: string
  orderedQuantity: number
  deliveredQuantity: number
  openQuantity: number
}

// --- print layouts -----------------------------------------------------------

/** The paper a form is printed on. `CUSTOM` carries its own width and height. */
export type PaperFormat = 'A4' | 'A5' | 'A3' | 'LETTER' | 'LEGAL' | 'CUSTOM'

/** Which way the paper lies. Ignored for a custom format, which names both sides itself. */
export type PaperOrientation = 'PORTRAIT' | 'LANDSCAPE'

/**
 * Paper and margins of a form, all lengths in millimetres.
 *
 * <p>The margins bind only the content that flows. A placed element may sit anywhere on the
 * paper, margins included — that is how a footer is made.
 */
export type LayoutPage = {
  format: PaperFormat
  orientation: PaperOrientation
  /** Only for `CUSTOM`, 50 to 450. */
  customWidth: number | null
  /** Only for `CUSTOM`, 50 to 450. */
  customHeight: number | null
  /** Where the content starts on every page after the first. */
  marginTop: number
  marginRight: number
  /** Where the content ends on every page. */
  marginBottom: number
  marginLeft: number
}

/** Where the Swiss QR payment part goes when the document has one. */
export type PaymentPartPlacement = 'OWN_PAGE' | 'LAST_PAGE_BOTTOM'

/** What an element placed on the page draws. */
export type LayoutElementType = 'TEXT' | 'FIELD' | 'IMAGE' | 'LINE' | 'ADDRESS' | 'PAGE_NUMBER'

/** Whether a placed element prints on the first page only or on every page. */
export type LayoutRepeat = 'FIRST_PAGE' | 'EVERY_PAGE'

/** How text is aligned inside its box. */
export type LayoutAlign = 'left' | 'right' | 'center'

/**
 * How an element or a section looks. Every value is checked again on the server before it
 * becomes CSS.
 *
 * <p>Font size and line width are points, the colour is `#rrggbb`. A value left out or `null`
 * means the default of the renderer: 9 pt, black, left aligned.
 */
export type LayoutStyle = {
  fontSize?: number | null
  bold?: boolean
  italic?: boolean
  align?: LayoutAlign | null
  colour?: string | null
  /** Thickness of a line in points, only for `LINE`. */
  lineWidth?: number | null
}

/**
 * One element placed at a fixed spot.
 *
 * <p>On the page, `x` and `y` are millimetres from the top left corner of the paper. Inside a
 * free section they are measured from the top left corner of that section, and `repeat` is
 * absent: the element moves with the content.
 */
export type LayoutElement = {
  type: LayoutElementType
  /** Only on page elements. A `PAGE_NUMBER` always behaves as `EVERY_PAGE`. */
  repeat?: LayoutRepeat
  /** `FIELD`: the path of the value. `ADDRESS`: `recipient` or `issuer`. */
  field: string | null
  /** `TEXT`: the text. `FIELD`: the label printed in front of the value. */
  text: string | null
  /** `IMAGE`: a `data:` URI (png, jpeg, gif, webp). */
  image: string | null
  x: number
  y: number
  /**
   * `null` means up to the right margin — or to the edge of the paper for an element that
   * starts inside that margin. Zero is a width too: a standing line has none.
   */
  width: number | null
  /** `null` means as high as the content. */
  height: number | null
  style: LayoutStyle
}

/**
 * One column of the positions table, as the form asks for it.
 *
 * <p>Width, heading and alignment are optional: `null` takes the proposal of the catalogue.
 * A width of zero means the column takes whatever is left over.
 */
export type LayoutColumn = {
  code: string
  widthMm: number | null
  label: string | null
  align: LayoutAlign | null
}

/** What a section of the content flow draws. */
export type LayoutSectionType =
  | 'DOCUMENT_TEXT'
  | 'POSITIONS'
  | 'TOTALS'
  | 'VAT_SUMMARY'
  | 'PAYMENT_TERMS'
  | 'DISCOUNT_STAGES'
  | 'FREE'

/** What every section that draws content of the document shares. */
type LayoutSectionBox = {
  /**
   * Offset from the left margin in millimetres. `null` means at the margin — and right
   * aligned for totals and the VAT summary, which is where a Swiss invoice has them.
   */
  x: number | null
  /** `null` means up to the right margin; for totals and the VAT summary it means 78 mm. */
  width: number | null
  /** Gap below the section in millimetres, 0 to 50. */
  spaceAfter: number
  style: LayoutStyle
}

/** The free text of a document, above or below the positions. */
export type DocumentTextSection = LayoutSectionBox & {
  type: 'DOCUMENT_TEXT'
  field: 'header' | 'footer'
}

/** The table of positions with its columns. An empty list means the default columns. */
export type PositionsSection = LayoutSectionBox & {
  type: 'POSITIONS'
  columns: LayoutColumn[]
  showHeader: boolean
  rowLines: boolean
}

/** A section whose content is fixed and of which only place, width and look are chosen. */
export type PlainSection = LayoutSectionBox & {
  type: 'TOTALS' | 'VAT_SUMMARY' | 'PAYMENT_TERMS' | 'DISCOUNT_STAGES'
}

/**
 * A box of fixed height across the content width that holds placed elements and moves with
 * the flow. Empty, it is a spacer.
 */
export type FreeSection = {
  type: 'FREE'
  /** 2 to 250 millimetres. */
  height: number
  spaceAfter: number
  /**
   * What the elements inside inherit where they name nothing themselves: the renderer writes
   * it onto the box. The designer has no setting for it, and sends it back as it came.
   */
  style: LayoutStyle
  elements: LayoutElement[]
}

/** One section of the content flow. They stack in list order. */
export type LayoutSection = DocumentTextSection | PositionsSection | PlainSection | FreeSection

/**
 * A form as the designer edits it and the renderer reads it, version 2.
 *
 * <p>This is the shape the designer sends. What the server answers is the same form with two
 * habits of its serialiser: a property that is `null` is left out altogether, and every
 * section carries an empty `columns` and `elements` list whatever its type. The designer
 * reads an answer through `normalizeDefinition`, which closes both gaps.
 *
 * <p>Three ideas: the page, the elements placed on it, and the content that flows from
 * `flow.top` on the first page and from the top margin on every later one.
 */
export type PrintLayoutDefinition = {
  version: 2
  page: LayoutPage
  paymentPart: PaymentPartPlacement
  elements: LayoutElement[]
  flow: {
    /** Where the content starts on the first page, in millimetres from the top of the paper. */
    top: number
    sections: LayoutSection[]
  }
}

/**
 * A form documents are printed on.
 *
 * <p>`system` means it is delivered with the application: it may be renamed and chosen, but
 * not drawn over — whoever wants to change it copies it first.
 */
export type PrintLayout = {
  id: number
  code: string
  name: string
  system: boolean
  active: boolean
  designed: boolean
  /** The kinds of document printed on it. Empty means nobody prints on this form. */
  usedBy?: DocumentTypeRef[]
  definition?: PrintLayoutDefinition
}

/** A kind of document named from somewhere else, with just enough to show and to link. */
export type DocumentTypeRef = {
  id: number
  code: string
  name: string
}

/** One value a form may place on the page, with what it prints on the sample document. */
export type PrintoutField = {
  path: string
  label: string
  group: string
  sample: string
}

/** One column the positions table may show. A proposed width of zero fills the rest. */
export type PrintoutColumn = {
  code: string
  label: string
  widthMm: number
  numeric: boolean
  sample: string
}

/** A paper format the designer offers; `CUSTOM` is not among them. */
export type PrintoutFormat = {
  code: Exclude<PaperFormat, 'CUSTOM'>
  label: string
  widthMm: number
  heightMm: number
}

/** One row of the sample positions. */
export type PrintoutSampleLine =
  | {
      kind: 'ITEM'
      /** A value for every column code of the catalogue, empty where the sample has none. */
      cells: Record<string, string>
      /** Lines under the description: a second name, the period of supply. */
      details?: string[]
    }
  | { kind: 'COMMENT'; text: string }
  | { kind: 'SUBTOTAL'; label: string; amount: string }

/**
 * One row of the sample totals. `VAT` rows move to the VAT summary when the form has one.
 *
 * <p>Under the total, an invoice paid with a Wertgutschein carries a `SETTLED` row per voucher
 * and a `DUE` row, «Zu zahlen», drawn like the total (backend ADR-0190).
 */
export type PrintoutSampleTotal = {
  label: string
  amount: string
  kind: 'SUBTOTAL' | 'DISCOUNT' | 'NET' | 'VAT' | 'GRAND' | 'SETTLED' | 'DUE'
}

/** The made up document the designer draws on the sheet, formatted exactly as the PDF. */
export type PrintoutSample = {
  recipient: string[]
  issuer: string[]
  headerText: string
  footerText: string
  lines: PrintoutSampleLine[]
  totals: PrintoutSampleTotal[]
  paymentTerms: string[]
  discountStages: string[]
  pageNumber: string
}

/** What a form may show and what the sample document says, as the server offers it. */
export type PrintLayoutFields = {
  fields: PrintoutField[]
  columns: PrintoutColumn[]
  formats: PrintoutFormat[]
  sample: PrintoutSample
}

/**
 * One printed copy of a kind of document.
 *
 * <p>No entries means the document is printed once without a label. The copies decide what
 * comes out of the printer, never what is archived.
 *
 */
export type DocumentTypeCopy = {
  position: number
  label: string
  /** How many sheets of this copy, at least 1. */
  copies?: number
  /**
   * The form this copy prints on. Absent means it is made from the document itself — a copy
   * with a form of its own is drawn on that form instead (ADR-0053 of the backend).
   */
  documentLayoutId?: number
  /** What that form is called, read only. */
  documentLayoutName?: string
  /** True for a copy that stays in the house and is never mailed to the customer. */
  internal?: boolean
}

/**
 * One of the copies a concrete document is printed in.
 *
 * <p>Materialised from the kind of document when the draft is started, and editable while it
 * stays a draft. Issuing the document freezes the list: a reprint has to come out the way it
 * went out.
 */
export type DocumentPrintout = {
  /** Row id; absent for a row the mask has just added. */
  id?: number
  /** Order in the print, 1 is the original. */
  position: number
  label: string
  copies: number
  /** The form this copy prints on; absent means the document itself (ADR-0053). */
  documentLayoutId?: number
  documentLayoutName?: string
  /** True for a copy that stays in the house and is never mailed to the customer. */
  internal?: boolean
}

/** Name and address as they were frozen onto the document when it was issued. */
export type DocumentParty = {
  name?: string
  addressLine?: string
  street?: string
  buildingNumber?: string
  postalCode?: string
  town?: string
  country?: string
  uid?: string
  email?: string
  /** The customer's stored address the lines were copied from; a hint, not a reference. */
  addressId?: number
  /** Whether that address was picked by hand rather than taken for the kind of document. */
  addressChosen?: boolean
}

/**
 * What a line of a document is.
 *
 * <p>Only an `ITEM` is charged. The other three shape the printed document: a note between
 * two positions, a running total, a page break.
 */
export type DocumentLineKind = 'ITEM' | 'COMMENT' | 'SUBTOTAL' | 'PAGE_BREAK'

export type DocumentLine = {
  /** Position as it is printed: the rank of the line, without gaps. */
  lineNumber: number
  kind: DocumentLineKind
  /**
   * The line of the predecessor document this one was taken over from; absent when it was
   * written from scratch. Lets the mask hold the quantity entered here against what is still
   * open on that line.
   */
  predecessorLineId?: number
  productId?: number
  productNumber?: string
  /** Absent on a page break, and on a subtotal that carries no caption. */
  description?: string
  /** Second line of the description, printed under it. Only on an `ITEM`. */
  subtitle?: string
  /** Longer text under the description, printed as well. Only on an `ITEM`. */
  note?: string
  /** Only on an `ITEM`; the other kinds carry no figures. */
  quantity?: number
  unit?: string
  unitPrice?: number
  discountPercent?: number
  /**
   * Discount as an amount on the whole line, not per piece, in the same basis as
   * `unitPrice` — gross where the price includes VAT. Never set together with
   * `discountPercent`.
   */
  discountAmount?: number
  vatCategory?: string
  vatRate?: number
  priceIncludesVat: boolean
  revenueAccount?: string
  serviceDateFrom?: string
  serviceDateTo?: string
  lineNet: number
  lineVat: number
  lineGross: number
  /**
   * Only on a `SUBTOTAL`: the `ITEM` lines since the previous subtotal, added up by the
   * backend. The browser never sums a document itself.
   */
  subtotalNet?: number
  subtotalVat?: number
  subtotalGross?: number
  /**
   * The batches or serial numbers this position moves, frozen onto the line. Empty where it
   * moves none (backend ADR-0069).
   */
  lots?: DocumentLineLot[]
  /** Whether this comment is the title of a section another module wrote (backend ADR-0172). */
  startsSection?: boolean
  /**
   * Only on a section title: whether the section is printed as its title with the amount per
   * VAT rate instead of its positions. The positions stay on the document (backend ADR-0177).
   */
  printCollapsed?: boolean
  /**
   * Whether the paper leaves this line out: a position or subtotal written with a section that
   * prints collapsed and has a row to print. A line appended later says false (backend ADR-0177).
   */
  omittedInPrint?: boolean
  /**
   * Only on a section title: the rows a collapsed print shows, one per VAT rate, worked out by
   * the backend from the same place the paper takes them from. Empty on any other line.
   */
  sectionPrint?: SectionPrintRow[]
  /**
   * Whether the position is printed without price, VAT rate and amount, because another one pays
   * for it (backend ADR-0180).
   */
  inclusive?: boolean
  /**
   * Only on the deduction of a final invoice: the advance invoice this position takes off,
   * without VAT and at the rate of the advance. Its amount follows from the advance, so the
   * position is never edited, only removed (backend ADR-0196).
   */
  settlesDocumentId?: number
}

/**
 * One row of a collapsed section as it is printed, as `SectionPrintRowDto` sends it.
 *
 * <p>`text` is formatted text: the title, with the services in brackets and the sum of the hours
 * where every position counts in hours (backend ADR-0191).
 */
export type SectionPrintRow = {
  text: string
  /** Absent on a document that shows no VAT. */
  vatRate?: number
  amount: number
  serviceDateFrom?: string
  serviceDateTo?: string
}

/**
 * What a partner without choices of its own follows, as `PartnerDefaultsDto` sends it.
 */
export type PartnerDefaults = {
  /** The detail of monthly invoices the tenant prints for a customer without its own. */
  monthlyInvoiceDetail: MonthlyInvoiceDetail
}

/**
 * One batch or serial number of a document line, as `DocumentLineLotDto` sends it.
 *
 * <p>A frozen copy, not a reference: a reprint in ten years shows what the document said, even
 * after the lot was corrected in the inventory.
 */
export type DocumentLineLot = {
  lotNumber: string
  tracking: LotKind
  /** Signed like the line: a return carries negative entries. */
  quantity: number
  expiryDate?: string
}

export type SalesDocument = {
  id: number
  documentTypeId: number
  documentTypeCode?: string
  category: DocumentCategory
  status: DocumentStatus
  /** Drawn only when the document is issued; a draft has none. */
  documentNumber?: string
  fiscalYear?: number
  documentDate: string
  finalisedAt?: string
  cancelledAt?: string
  /** The document this one was taken over from; absent when it was written from scratch. */
  predecessorDocumentId?: number
  /** Its number as it was frozen at takeover. */
  predecessorDocumentNumber?: string
  /**
   * The invoice a Gutschrift credits; absent on every other document. Number and date are
   * frozen copies, printed as «Gutschrift zu Rechnung … vom …» (backend ADR-0155).
   */
  creditedDocumentId?: number
  creditedDocumentNumber?: string
  creditedDocumentDate?: string
  partnerId: number
  partnerNumber?: string
  recipient?: DocumentParty
  issuer?: DocumentParty
  language?: string
  /** That language as it was named when the document was written, for showing a word. */
  languageLabel?: string
  currency: string
  baseCurrency?: string
  exchangeRate?: number
  exchangeRateDate?: string
  totalNet: number
  totalVat: number
  totalGross: number
  /**
   * Discount on the whole document as a percentage; absent when none was given or an amount
   * was. Already deducted from the totals above (ADR-0058 of the backend).
   */
  discountPercent?: number
  /** That discount as an amount without VAT; absent when none was given or a percentage was. */
  discountAmount?: number
  /** What the discount comes to without VAT; 0 where there is none. */
  discountNet?: number
  /** The VAT that falls away with it. */
  discountVat?: number
  /**
   * What a discount could reduce at all: the net sum of the positions the catalogue allows to
   * be reduced. The mask needs it to say what a percentage would come to before it is saved.
   */
  discountableBase?: number
  baseTotalNet?: number
  baseTotalVat?: number
  baseTotalGross?: number
  /**
   * Which of the three amounts of a subtotal is the one to read, on paper and in the mask:
   * the gross one where this is true, the net one otherwise. It also takes the kind of
   * document into account — one that shows no VAT never leads with a gross subtotal.
   */
  subtotalsIncludeVat: boolean
  /**
   * Which price base the document is written in: true when every charged line carries a
   * gross price. Unlike {@link subtotalsIncludeVat} it knows nothing about VAT being shown,
   * so a delivery note can be priced gross and still print none. This is the one to ask when
   * a new line has to start on the base of the document; the two are not interchangeable.
   */
  pricesIncludeVat: boolean
  headerText?: string
  footerText?: string
  /** Payment term as its frozen code; absent when the tenant has none. */
  paymentTerm?: string
  paymentTermName?: string
  /** The sentence to print. Absent while the document is a draft: it names amounts. */
  paymentTermText?: string
  netDays?: number
  dueDate?: string
  referenceType?: ReferenceType
  /** Drawn with the document number, so a draft has none. */
  paymentReference?: string
  /** Filled when the document is issued, with the amounts of the final total. */
  discountStages?: DocumentDiscountStage[]
  /**
   * The Wertgutscheine that pay an invoice, in the order entered; empty or absent where none
   * does. They pay, they do not reduce: the totals above stay the full consideration with its
   * VAT (backend ADR-0190).
   */
  vouchers?: VoucherRedemption[]
  /**
   * What is left to pay after the vouchers: the gross total less what they pay. Absent counts as
   * the gross total. The payment part, the reference and the discount stages work from it.
   */
  amountDue?: number
  /** Reference of the customer, printed so they can match the document to their order. */
  reference?: string
  /** Only on offers: the day up to which the offer stands, as `yyyy-MM-dd`. Absent when no
   * validity was given. */
  validUntil?: string
  /**
   * What issuing this document does to the stock. Comes from its kind of document, so the mask
   * can say what the Ausstellen button will do before it is pressed.
   */
  stockEffect?: StockEffect
  /**
   * The store this document itself names. Absent while it follows its kind of document — an
   * empty picker is not "no store" but "Vorgabe der Belegart" (ADR-0067 of the backend).
   */
  stockLocationId?: number
  /**
   * The store it really books at, already worked out over document, kind of document and
   * tenant default. What the mask picks out of the per-store breakdown of the inventory, so it
   * never holds that precedence rule a second time. Absent when it moves no stock.
   */
  effectiveStockLocationId?: number
  /**
   * What the location it books at is called. Absent when it moves no stock. Worked out on the
   * server: only it knows whether the document names a store, its kind names one, or the
   * tenant's default applies.
   */
  stockLocationName?: string
  lines?: DocumentLine[]
}

/** One discount stage of a document: pay by this date and this is what it costs. */
export type DocumentDiscountStage = {
  days: number
  percent: number
  discountDate: string
  discountAmount: number
  amountAfterDiscount: number
}

/**
 * A Wertgutschein that pays part of an invoice, as the draft keeps it and the paper prints it:
 * «Bezahlt mit Gutschein Nr. 2026-0042» (backend ADR-0190).
 */
export type VoucherRedemption = {
  /** The number printed on the voucher, 1 to 40 characters. */
  voucherNumber: string
  /** What of the voucher pays this invoice, in its currency; above zero, two decimals at most. */
  amount: number
}

/** The body of `PUT …/invoices/{id}/vouchers`: the whole list, an empty one takes them all off. */
export type VouchersRequest = {
  vouchers: VoucherRedemption[]
}

/**
 * One row of a document list: the head, without its lines.
 *
 * <p>Deliberately not a {@link SalesDocument}. A list of fifty documents used to carry every
 * line of every one of them; the lines come with the detail request.
 */
export type DocumentSummary = {
  id: number
  documentTypeId: number
  documentTypeCode?: string
  category: DocumentCategory
  status: DocumentStatus
  /** Drawn only when the document is issued; a draft has none. */
  documentNumber?: string
  fiscalYear?: number
  documentDate: string
  finalisedAt?: string
  cancelledAt?: string
  partnerId: number
  partnerNumber?: string
  /** Name of the recipient as it was when the document was written. */
  partnerName?: string
  currency: string
  totalNet: number
  totalGross: number
  /** Only on offers: how the issued offer went. An offer without a mark counts as `OPEN`. */
  offerOutcome?: OfferOutcome
  /**
   * Only on offers: whether the open offer outlived its valid-until day. Computed by the
   * backend against its clock — the browser never compares dates itself.
   */
  offerExpired?: boolean
  /**
   * Only on Rechnungen that carry a receivable: what the customer still owes, worked out by
   * the backend and never stored. Negative means the customer overpaid. Absent — not zero —
   * on a draft, a reversed Rechnung, the counter document of a reversal, and every other
   * category (backend ADR-0091).
   */
  openAmount?: number
  /** Only where `openAmount` is: whether money is open and the due day has passed. */
  overdue?: boolean
  /** The customer's reference from the head, for example an order number; absent without one. */
  reference?: string
  /** Only on offers that carry one: the last day the offer stands (backend ADR-0051). */
  validUntil?: string
  /**
   * The day payment is due, absent without a payment term. Any kind can carry one, but only
   * the Rechnungen list shows it: nothing else falls due (backend ADR-0187).
   */
  dueDate?: string
}

/** How an issued offer went: still waiting, turned into business, or turned down. */
export type OfferOutcome = 'OPEN' | 'ACCEPTED' | 'DECLINED'

/**
 * The follow-up state of one offer.
 *
 * <p>Answer of `GET /{offers}/{id}/tracking`. An offer nobody has touched yet answers as
 * `OPEN` with everything else absent — the row is only written when someone marks or
 * estimates the offer.
 */
export type OfferTracking = {
  outcome: OfferOutcome
  /**
   * Whether the open offer outlived its valid-until day. Always answered, computed by the
   * backend against its clock; an accepted or declined offer is never expired.
   */
  expired: boolean
  /** When the outcome was decided; absent while it is `OPEN`. */
  outcomeAt?: string
  /** Who decided it; absent while it is `OPEN`. */
  outcomeBy?: string
  /** Whole percent 0 to 100; absent while nobody estimated the offer. */
  winProbability?: number
  /** Why it was declined, as a code of the `offer-decline-reason` catalogue. */
  declinedReasonCode?: string
  declinedNote?: string
  /**
   * The gross total weighted by the probability, computed by the backend. Absent while no
   * probability is set. The browser never multiplies the two itself.
   */
  weightedGross?: number
}

/** One follow-up reminder of an offer, as `GET /{offers}/{id}/reminders` returns it. */
export type OfferReminder = {
  id: number
  /** When it is due, as an ISO instant; shown in the reader time zone. */
  dueAt: string
  note?: string
  done: boolean
  doneAt?: string
  doneBy?: string
  createdAt: string
  createdBy?: string
}

/**
 * One due reminder of the signed-in user, across every offer of the tenant.
 *
 * <p>Answer of `GET /{offers}/reminders/due`. It names the offer instead of pointing at one
 * already loaded, because the overview shows it without having any offer open.
 */
export type DueOfferReminder = {
  reminderId: number
  documentId: number
  /** The number of the offer; absent while it is a draft. */
  documentNumber?: string
  /** Name of the recipient as it stands on the offer. */
  partnerName?: string
  dueAt: string
  note?: string
}

/**
 * What a new document would carry for one customer, worked out by the backend.
 *
 * <p>Answer of `GET /{documents}/defaults?documentTypeId=&partnerId=`. It exists so the mask
 * that starts a document shows the values it is going to get instead of guessing them: which
 * address is used, which language the customer is written to in, which currency and which
 * payment term apply. Every one of them stays editable.
 */
export type DocumentDefaults = {
  /** Address as it would be frozen onto the document. */
  recipient?: DocumentParty
  partnerNumber?: string
  languageCode?: string
  languageLabel?: string
  currencyCode?: string
  currencyLabel?: string
  paymentTermId?: number
  paymentTermName?: string
  /** Which of the partner addresses the kind of document asks for. */
  addressUsage?: AddressUsage
  /** The stored address the draft would take, the one preselected in the mask. */
  addressId?: number
  /**
   * The kind of document this answer is about: the one that was asked for, or the one this
   * customer gets for this step of a sale when none was named (ADR-0054 of the backend).
   */
  documentTypeId?: number
  documentTypeCode?: string
  documentTypeName?: string
}

/**
 * Which kind of document one customer gets for one step of a sale.
 *
 * <p>Always answers with a kind where the tenant has one, whether the customer was assigned
 * it or the default of the step applies. `overridden` says which of the two it was.
 */
export type PartnerDocumentType = {
  category: DocumentCategory
  documentTypeId: number
  documentTypeCode: string
  documentTypeName: string
  /** True when this customer carries a kind of its own instead of the default. */
  overridden: boolean
  /** Whether that kind may still be used for new documents. */
  active: boolean
  /** What comes out of the printer for this customer, copy by copy. */
  copies?: PartnerDocumentCopy[]
  /** How many sheets labelled «Kopie» this customer gets on top of the original (backend ADR-0137). */
  extraCopies?: number
}

/**
 * One copy of a kind of document, as one customer gets it.
 *
 * <p>Carries both numbers: what the kind of document asks for, and what this customer
 * agreed. Only a difference between the two is stored (ADR-0055 of the backend).
 */
export type PartnerDocumentCopy = {
  /** Which copy, by its place in the printing order. */
  position: number
  label: string
  /** How many sheets the kind of document asks for. */
  defaultCopies: number
  /** How many sheets this customer gets; 0 means they do not get it at all. */
  copies: number
  /** True when this customer deviates from the kind of document here. */
  overridden: boolean
}

/**
 * How one document of a chain hangs together with the one that was asked about.
 *
 * <p>`RELATED` is the second Lieferschein of the same Auftrag: on the chain, but not on the
 * way to this document.
 */
export type DocumentRelation = 'SELF' | 'PREDECESSOR' | 'SUCCESSOR' | 'REVERSAL' | 'RELATED'

/**
 * One document of the chain another one hangs on.
 *
 * <p>A read model: what a list row shows, plus how it relates. The relation is the point —
 * a list of numbers alone would leave the reader to work out which came out of which.
 */
export type DocumentChainEntry = {
  id: number
  documentTypeCode: string
  documentTypeName: string
  category: DocumentCategory
  status: DocumentStatus
  /** Absent while it is a draft. */
  documentNumber?: string
  documentDate: string
  currencyCode: string
  totalGross: number
  finalisedAt?: string
  cancelledAt?: string
  relation: DocumentRelation
  /** How many takeovers lie between the two; negative upstream, positive downstream. */
  distance: number
}

export type DocumentStatusEntry = {
  status: DocumentStatus
  changedAt: string
  changedBy?: string
  note?: string
}

/**
 * One row of a partner's history: something that happened between the tenant and that
 * partner.
 *
 * <p>Not a {@link DocumentSummary}. A history row names the kind of document the way the
 * tenant calls it instead of by code, drops the recipient that is the same in every row, and
 * adds what a reader looks for in a record — the due date, the reference and the document it
 * was taken over from.
 *
 * <p>What is empty is `null` rather than absent: the backend answers every field of the
 * record, and a draft has no number the same way it has no `finalisedAt`.
 */
export type DocumentHistoryEntry = {
  id: number
  documentTypeId: number
  /** Code of that kind of document, for example `RE`. */
  documentTypeCode: string
  /** Name of that kind as the tenant wrote it; never translated here. */
  documentTypeName: string
  /** Behaviour this document follows, one of {@link DocumentCategory}. */
  category: string
  /** `DRAFT`, `FINALISED` or `CANCELLED`, one of {@link DocumentStatus}. */
  status: string
  /** The number as printed, `null` while it is a draft. */
  documentNumber: string | null
  fiscalYear: number | null
  documentDate: string
  /** When payment is due, `null` where nothing is owed. */
  dueDate: string | null
  /** What the partner asked us to quote. */
  reference: string | null
  predecessorDocumentNumber: string | null
  currency: string
  totalNet: number
  totalGross: number
  finalisedAt: string | null
  cancelledAt: string | null
}

// --- numbering ---------------------------------------------------------------

export type NumberRange = {
  tenantId: number
  documentTypeCode: string
  fiscalYear: number
  prefix?: string
  padding?: number
  nextNumber?: number
  /** What the next issued document will be called, for example `RE-2026-0042`. */
  nextDocumentNumber?: string
}

// --- inventory counts (backend ADR-0070) -------------------------------------

/** Where a count list stands. It never goes back. */
export type StocktakeStatus = 'DRAFT' | 'COUNTING' | 'POSTED'

/** What a count list covers: the whole location, or the chosen products. */
export type StocktakeScope = 'ALL' | 'SELECTION'

/**
 * What happens to the lines nobody counted.
 *
 * <p>Never decided silently: the posting dialog offers both without a preselection, and the
 * answer stays on the record — an incomplete count must never look like a complete one.
 */
export type UncountedHandling = 'KEEP' | 'SKIP'

/**
 * One count list, as `StocktakeDto` sends it.
 *
 * @see StocktakeLine for what it is counted from
 */
export type Stocktake = {
  id: number
  /** Drawn when it is booked; a list that was never booked has none. */
  stocktakeNumber?: string
  fiscalYear?: number
  locationId: number
  locationName?: string
  status: StocktakeStatus
  scope: StocktakeScope
  /** True while the expected quantity stays hidden from whoever counts. */
  blindCount: boolean
  countingDate: string
  note?: string
  /** What was chosen for the uncounted lines; absent until it is booked. */
  uncountedHandling?: UncountedHandling
  lineCount: number
  countedCount: number
  differenceSum?: number
  openedAt?: string
  postedAt?: string
  /**
   * How big the archived inventory protocol is, in bytes. Absent while the list is not booked,
   * and absent in the list, which does not read the archive — so a mask can name the size of
   * the file it offers without fetching it.
   */
  protocolByteCount?: number
  /** When that protocol was written, which is the moment the list was booked. */
  protocolCreatedAt?: string
  createdBy?: string
  changedBy?: string
}

/**
 * One line of a count list, as `StocktakeLineDto` sends it.
 *
 * <p>On a blind count `expectedQuantity` is absent while it is being counted — the server does
 * not send it at all, so it is not one request away either.
 */
export type StocktakeLine = {
  id: number
  productId: number
  productNumber?: string
  productName: string
  productEan?: string
  unitShortName?: string
  lotId?: number
  lotNumber?: string
  expectedQuantity?: number
  /** What somebody counted, absent while nobody has. Zero is a count, absent is not. */
  countedQuantity?: number
  countedAt?: string
  countedBy?: string
  stockAtPosting?: number
  differenceQuantity?: number
  differenceReason?: string
  movementId?: number
  /** True where a movement ran on this product between the start of the count and the booking. */
  movedSinceCounting: boolean
  /** True for goods that turned up and stood in no stock row. */
  addedDuringCounting: boolean
  sortOrder: number
}

/**
 * One line of the difference list, as `StocktakeDifferenceDto` sends it.
 *
 * <p>Only the lines that differ: what matches needs no decision.
 */
export type StocktakeDifference = {
  lineId: number
  productId: number
  productNumber?: string
  productName: string
  unitShortName?: string
  lotNumber?: string
  expectedQuantity: number
  /** What lies there now. Differs from the expected quantity where stock moved during the count. */
  stockNow: number
  countedQuantity?: number
  /** Counted minus stockNow, which is what would be booked. */
  difference: number
  movedSinceCounting: boolean
  /** True where this difference is above the tenant's threshold and has to be explained. */
  needsReason: boolean
  differenceReason?: string
}

/** One step of a count list through its states, as `StocktakeStatusEntryDto` sends it. */
export type StocktakeStatusEntry = {
  status: StocktakeStatus
  changedAt: string
  changedBy: string
  note?: string
}

/**
 * One line of the stock report for a cut-off date, as `StockAsOfDto` sends it.
 *
 * <p>Worked out from the movement journal, never from the projection: a balance sheet asks
 * about the 31st of December, and the projection knows today (backend ADR-0071). Number, name
 * and unit are the ones frozen onto the last movement up to that day, so a report on an old
 * date shows the wording of back then.
 */
export type StockAsOfEntry = {
  productId: number
  productNumber?: string
  productName: string
  locationId: number
  locationCode: string
  locationName: string
  quantity: number
  unitShortName?: string
  /** The last cost recorded up to the cut-off date; absent where none ever was. */
  unitCost?: number
  unitCostCurrency?: string
  /** Quantity times cost. Absent where there is no cost — never 0. */
  lineValue?: number
}

/**
 * What the whole stock report for a cut-off date adds up to, as `StockAsOfSummaryDto` sends it.
 *
 * <p>`showsValue` comes from the server rather than being worked out here: the all-or-nothing
 * rule of the value column belongs in one place.
 */
export type StockAsOfSummary = {
  asOf: string
  /** When it was worked out. The report is a recalculation and may read differently tomorrow. */
  generatedAt: string
  lineCount: number
  unvaluedLineCount: number
  foreignCurrencyLineCount: number
  baseCurrencyCode?: string
  /** Absent as soon as one line cannot be valued. A total that leaves lines out is no total. */
  totalValue?: number
  /** Bookings dated up to the cut-off date that were entered after it. There is no period lock. */
  backdatedMovements: number
  showsValue: boolean
}

// --- outbox ------------------------------------------------------------------

/** How a mail account signs in. One value today; Microsoft 365 follows. */
export type AuthKind = 'SMTP_PASSWORD'

/** How the connection to the mail server is protected. */
export type SmtpSecurity = 'NONE' | 'STARTTLS' | 'SSL'

/** What became of one queued mail. */
export type MessageStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED'

/**
 * The mail account of a tenant, as `MailAccountDto` sends it.
 *
 * <p>`passwordSet` and never the password itself: the backend hands it out nowhere, not even
 * as a cipher (backend ADR-0083). The mask therefore says «gespeichert» and offers an empty
 * field, and an empty field means «unchanged».
 */
export type MailAccount = {
  authKind: AuthKind
  host: string
  port: number
  security: SmtpSecurity
  username?: string
  senderAddress: string
  senderName?: string
  replyTo?: string
  active: boolean
  passwordSet: boolean
}

/** One row of the outbox list, as `OutboxSummaryDto` sends it. */
export type OutboxSummary = {
  id: number
  status: MessageStatus
  /** Every recipient in one line, the way the row shows it. */
  recipients: string
  subject: string
  attempts: number
  sentAt?: string
  lastError?: string
  createdAt: string
}

/** What hung on a mail, as `OutboxMessageDto.AttachmentDto` sends it. */
export type OutboxAttachment = {
  id: number
  fileName: string
  mediaType: string
  byteCount: number
}

/** One mail with its text and what hung on it, as `OutboxMessageDto` sends it. */
export type OutboxMessage = {
  id: number
  status: MessageStatus
  senderAddress: string
  senderName?: string
  replyTo?: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  body: string
  bodyHtml?: string
  /** `DOCUMENT` where a document was sent; absent for a free mail. */
  sourceModule?: string
  /** The document category, for example `INVOICE`. */
  sourceKind?: string
  sourceId?: number
  attachments: OutboxAttachment[]
  attempts: number
  nextAttemptAt?: string
  sentAt?: string
  lastError?: string
  createdAt: string
}

/**
 * One covering text, as `MailTemplateDto` sends it.
 *
 * <p>`overridden` false means the shipped text: the tenant has no row of its own, and what
 * stands in `subject` and `body` is what the application brings along (backend ADR-0085).
 */
export type MailTemplate = {
  categoryCode: string
  categoryLabel: string
  languageCode: string
  subject: string
  body: string
  overridden: boolean
}

/** What a document mail would look like, as `DocumentMailPreviewDto` sends it. */
export type DocumentMailPreview = {
  documentNumber: string
  to: string[]
  subject: string
  body: string
  senderAddress: string
  fileName: string
  byteCount: number
}

// --- second factor -----------------------------------------------------------

/**
 * Whether an account is protected, and how well.
 *
 * <p>As `SecondFactorStateDto` sends it. Never the secret and never the recovery codes —
 * those exist in readable form for exactly one moment.
 */
export type SecondFactorState = {
  enrolled: boolean
  /** How it is delivered, absent where nothing stands. */
  method?: string
  /** How many codes off the paper list are still good. */
  remainingRecoveryCodes: number
}

/** What a mask needs to get a second factor into an authenticator app. */
export type SecondFactorEnrolment = {
  /** The shared secret in Base32, for typing in where a camera fails. */
  secret: string
  otpAuthUri: string
  /** The link as an SVG image, ready to be put into the page. */
  qrSvg: string
}

/**
 * The codes that get somebody in without their telephone.
 *
 * <p>The only moment they are readable. Whoever does not put them in front of the user now
 * has lost them.
 */
export type RecoveryCodes = {
  codes: string[]
}

/**
 * How an open item was settled. Only `PAYMENT` is money that arrived.
 *
 * <p>The others close the item without money arriving either, and some without touching the
 * agreed consideration at all: bank charges and an exchange difference are not a reduction of
 * the price (backend ADR-0101). Nor is `VOUCHER`, a Wertgutschein the customer paid with: the
 * money came when it was sold, and the consideration stays whole (backend ADR-0190).
 */
export type PaymentKind =
  | 'PAYMENT'
  | 'CREDIT'
  | 'DISCOUNT'
  | 'WRITE_OFF'
  | 'ROUNDING'
  | 'BANK_CHARGE'
  | 'EXCHANGE_DIFFERENCE'
  | 'OVERPAYMENT_KEPT'
  | 'ADVANCE_APPLIED'
  | 'VOUCHER'

/** Whether a human or a statement import wrote a settlement line. */
export type PaymentSource = 'MANUAL' | 'IMPORT'

/**
 * One settlement line on a Rechnung.
 *
 * <p>Append only: a line is never changed and never deleted, it is taken back by a counter
 * line that carries the opposite amount (backend ADR-0091).
 */
export type Payment = {
  id: number
  documentId: number
  kind: PaymentKind
  /** Positive reduces the open item, negative is a counter line. */
  amount: number
  currency: string
  /** The day the money was valued, not the day somebody typed it. */
  valueDate: string
  /**
   * What the bank actually moved, in its own currency — the evidence beside the settled
   * amount. Equal to `amount` where nothing was converted (backend ADR-0106).
   */
  originalAmount: number
  originalCurrency: string
  /** Converts the original amount into the currency of the invoice. */
  exchangeRate: number
  /** How many units the rate refers to: 1 or 100. */
  exchangeRateUnit: number
  /** The day of the rate; absent where nothing was converted. */
  exchangeRateDate?: string
  source: PaymentSource
  /** Set on a counter line: the line it takes back. */
  reversesPaymentId?: number
  /** Set on a line that was taken back: the counter line that did it. */
  reversedByPaymentId?: number
  /**
   * The receipt this line was assigned out of.
   *
   * <p>Absent on a line that was recorded at the Rechnung itself, and on every line
   * written before the receipt existed — those are not a forgotten migration, they are
   * what they say they are (backend ADR-0103).
   */
  receiptId?: number
  /**
   * The Gutschrift that wrote this line. Such a line goes back only with the Storno of the
   * Gutschrift, never on its own (backend ADR-0155).
   */
  creditNoteId?: number
  /**
   * The number of the Wertgutschein, on a line of the kind `VOUCHER` and on its counter line;
   * absent on any other (backend ADR-0190).
   */
  voucherNumber?: string
  note?: string
  recordedAt: string
  recordedBy: string
}

/**
 * One line of an invoice as a Gutschrift can take it, as `CreditableInvoiceDto.Line` sends it.
 */
export type CreditableLine = {
  lineId: number
  lineNumber: number
  description: string
  quantity: number
  unit?: string
  /** The price per unit as invoiced, before the line discount. */
  unitPrice: number
  /** Whether that price contains VAT; the Gutschrift line is written in the same basis. */
  priceIncludesVat: boolean
  vatRate: number
  lineGross: number
  /** What issued Gutschriften gave back on this line so far, including VAT. */
  creditedGross: number
  /** The quantity the dialog starts with. One unit where what is left does not divide. */
  proposedQuantity: number
  /**
   * The price per unit the dialog starts with. Ticked on every line, the proposals credit exactly
   * what the invoice has left — after its discount, a rebate line, earlier Gutschriften and
   * write-offs (backend ADR-0156). Zero where nothing is left on the line.
   */
  proposedUnitPrice: number
}

/** What is left to credit under one VAT category and rate. This is the limit that counts. */
export type CreditableGroup = {
  vatCategory: string
  vatRate: number
  invoiced: number
  credited: number
  /** What write-offs took off under this rate so far. */
  writtenOff: number
  remaining: number
}

/**
 * What an invoice still has to give for a Gutschrift, as `CreditableInvoiceDto` sends it.
 *
 * <p>Every figure comes from the server; the dialog shows them and adds nothing up.
 */
export type CreditableInvoice = {
  invoiceId: number
  documentNumber: string
  documentDate: string
  currency: string
  totalGross: number
  credited: number
  /** What write-offs and reductions without a rate (a discount typed in) took off so far. */
  writtenOff: number
  remaining: number
  lines: CreditableLine[]
  groups: CreditableGroup[]
}

/** One Gutschrift of an invoice, as the invoice lists it. */
export type CreditNoteSummary = {
  id: number
  /** Absent while it is a draft. */
  documentNumber?: string
  documentDate: string
  status: DocumentStatus
  currency: string
  totalGross: number
}

/** One line of a Gutschrift on the wire: which line of the invoice, how much, at what price. */
export type CreditNoteLineBody = {
  invoiceLineId: number
  quantity: number
  unitPrice: number
  /** Left out to keep the text of the invoice line. */
  description?: string
}

/** What `POST …/credit-notes` and `PUT /credit-notes/{id}` take. */
export type CreditNoteBody = {
  documentDate: string
  headerText?: string
  footerText?: string
  reference?: string
  lines: CreditNoteLineBody[]
}

/**
 * Where money that arrived came from.
 *
 * <p>The kind says where it came from, never what became of it: a prepayment that is fully
 * assigned keeps its kind and drops out of the credit balance through the calculated
 * remainder (backend ADR-0104).
 */
export type ReceiptKind = 'PAYMENT' | 'ADVANCE' | 'OVERPAYMENT' | 'UNALLOCATED'

/** How a customer credit disappears without an invoice. */
export type CreditUseKind = 'REFUNDED' | 'RELEASED'

/**
 * Why a customer credit is being used up without an invoice.
 *
 * <p>A closed catalogue and not a free text: OR Art. 957a Abs. 2 asks for a Belegnachweis and
 * for Nachprüfbarkeit, and «zurückbezahlt» in a note field is neither.
 */
export type CreditUseReason =
  | 'REFUND_ON_REQUEST'
  | 'REFUND_NO_CONTRACT'
  | 'REFUND_DUPLICATE_PAYMENT'
  | 'RELEASE_TIME_BARRED'
  | 'RELEASE_UNCLAIMED'

/**
 * One way a customer credit went out without an invoice.
 *
 * <p>Append only: an entry is never changed and never deleted, it is taken back by a counter
 * entry carrying the opposite amount.
 */
export type CreditUse = {
  id: number
  receiptId: number
  useKind: CreditUseKind
  reason: CreditUseReason
  /** Negative on a counter entry. */
  amount: number
  currency: string
  /** The day it was decided, separate from the value date of the money. */
  bookingDate: string
  /** Where the money went; absent on a release, which pays nothing out. */
  refundIban?: string
  note?: string
  reversesUseId?: number
  reversedByUseId?: number
  recordedAt: string
  recordedBy: string
}

/**
 * One customer credit: a payment receipt with something left over.
 *
 * <p>Every figure is worked out and none of it is stored — `remaining` is what arrived minus
 * everything assigned to invoices minus everything refunded or released.
 */
export type CustomerCredit = {
  receiptId: number
  kind: ReceiptKind
  /** Who paid. A prepayment always names one; an unclear receipt may not. */
  partnerId?: number
  partnerNumber?: string
  payerName?: string
  amount: number
  applied: number
  used: number
  /** What the tenant still owes on this receipt. */
  remaining: number
  currency: string
  valueDate: string
  /** Days since the value date, so a credit cannot grow old unnoticed. */
  ageDays: number
  note?: string
  /** The latest day the customer was told about the credit; absent while nobody recorded one. */
  noticedOn?: string
  /** The day a prepayment fell due, from its youngest entry; only ever on a prepayment. */
  repaymentDueOn?: string
  /**
   * The earliest day the claim can be time-barred, worked out by the server and never stored.
   *
   * <p>Absent on a prepayment without a due date: its ten years have not begun (OR Art. 130).
   * A date and nothing more — whether the tenant pleads limitation is its own decision
   * (OR Art. 142, backend ADR-0198).
   */
  earliestLimitationDate?: string
  /** Empty on the list, filled on one credit. */
  uses: CreditUse[]
}

/**
 * What a notice on a customer credit records.
 *
 * <p>`NOTICE`: the day the customer learned of the credit, which starts the three years of
 * OR Art. 67. `REPAYMENT_DUE`: the day a prepayment fell due, which starts its ten years
 * (OR Art. 127, Art. 130) — only on a prepayment.
 */
export type CreditNoticeKind = 'NOTICE' | 'REPAYMENT_DUE'

/**
 * One notice on a customer credit.
 *
 * <p>Append only, with evidence: a wrong entry is corrected by a newer one, never changed
 * (backend ADR-0198).
 */
export type CreditNotice = {
  id: number
  receiptId: number
  kind: CreditNoticeKind
  /** The day of the notice, or the day the repayment fell due. */
  effectiveOn: string
  /** What proves it — a letter, a mail, a clause of the contract. */
  evidence: string
  recordedAt: string
  recordedBy: string
}

/**
 * What one customer is owed, in one currency.
 *
 * <p><b>One row per customer *and* currency.</b> The currency is part of the group key, never
 * summed across — this is the figure that goes on account 2030 «Erhaltene Anzahlungen», and it
 * is never netted against the open items (OR Art. 958c Abs. 1 Ziff. 7).
 */
export type CustomerCreditBalance = {
  partnerId?: number
  partnerNumber?: string
  partnerName?: string
  currency: string
  balance: number
  /** The value date of the oldest receipt still carrying something. */
  oldestValueDate?: string
  receiptCount: number
}
/**
 * What is left to do with a payment receipt.
 *
 * <p>Worked out from amount, assigned sum and counter receipt — never stored. A reversed
 * receipt is reversed whatever its figures say: how much of it had been spread before it was
 * taken back is a question about the past (backend ADR-0103).
 */
export type ReceiptState = 'OPEN' | 'PARTIAL' | 'ASSIGNED' | 'REVERSED'

/**
 * Where a receipt stands against 2030 «Erhaltene Anzahlungen» (backend ADR-0194): booked there,
 * missing although it belongs there — recorded from the changeover day on without a money
 * account —, or outside the books (before that day, another currency, no 2030, taken back).
 */
export type ReceiptPostingState = 'POSTED' | 'UNPOSTED' | 'NOT_KEPT'

/**
 * Money that arrived, before it belongs to any Rechnung.
 *
 * <p>Append only, like the settlement lines it feeds: a receipt entered wrongly is taken back
 * by a counter receipt, never changed and never deleted (OR Art. 957a Abs. 2).
 */
export type PaymentReceipt = {
  id: number
  /** Where the money came from — not what became of it. */
  kind: ReceiptKind
  /** Who paid. Absent while that is not known — an unread reference is the normal case. */
  partnerId?: number
  partnerNumber?: string
  payerName?: string
  /** What arrived. Negative only on a counter receipt. */
  amount: number
  currency: string
  /** The day the money was valued, not the day somebody typed it. */
  valueDate: string
  source: PaymentSource
  /** The reference exactly as it arrived, unnormalised. */
  payerReference?: string
  /** `QRR`, `SCOR`, `NON`, or absent where it could not be told. */
  referenceType?: string
  /** What the bank calls this entry. Empty until a statement import fills it. */
  externalReference?: string
  note?: string
  /** The account of the chart the money landed on, as it was recorded; absent where none was named. */
  ledgerAccount?: string
  /** What of it is already spread over Rechnungen. */
  assigned: number
  /** What is left to spread. Never negative — more than arrived cannot be assigned. */
  unassigned: number
  state: ReceiptState
  /** Where it stands against 2030; absent on an answer that did not ask the books. */
  posting?: ReceiptPostingState
  /** The settlement lines it produced. Empty on the list, filled on the single receipt. */
  assignments: Payment[]
  /** Set on a counter receipt: the receipt it takes back. */
  reversesReceiptId?: number
  /** Set on a receipt that was taken back: the counter receipt that did it. */
  reversedByReceiptId?: number
  recordedAt: string
  recordedBy: string
}
/** What one Rechnung still owes. Every figure is worked out, none of it is stored. */
export type OpenItem = {
  documentId: number
  documentNumber?: string
  documentDate: string
  /** Absent when no payment term was printed on the Rechnung. */
  dueDate?: string
  partnerId: number
  partnerNumber?: string
  partnerName?: string
  currency: string
  totalGross: number
  /** Everything set against it: payments, credits, Skonto, write-offs. */
  settled: number
  /** Total minus settled. Negative means the customer overpaid. */
  open: number
  overdue: boolean
  /** Days past the due day, 0 while it is not overdue. */
  daysOverdue: number
}

/**
 * Why a receivable is being given up.
 *
 * <p>A closed catalogue and not a free text: OR Art. 957a Abs. 2 asks for a Belegnachweis and
 * for Nachprüfbarkeit, and «Rest» in a note field is neither (backend ADR-0101).
 */
export type WriteOffReason =
  | 'SKONTO'
  | 'SKONTO_UNBERECHTIGT'
  | 'KLEINDIFFERENZ'
  | 'DEBITORENVERLUST'
  | 'BANKSPESEN'
  | 'KURSDIFFERENZ'
  | 'UEBERZAHLUNG'

/** How a tenant settles its VAT: on agreed or on collected consideration (MWSTG Art. 39). */
export type VatAccountingBasis = 'AGREED_CONSIDERATION' | 'COLLECTED_CONSIDERATION'

/** How the report of collected consideration groups its days. */
export type ReportPeriod = 'MONTH' | 'QUARTER' | 'HALF_YEAR' | 'YEAR'

/**
 * What payments collected per period, currency, VAT category and rate, and what kept
 * overpayments and released customer credits added — the source of the declaration on
 * collected consideration (MWSTG Art. 40 Abs. 2, backend ADR-0195 and ADR-0198). In the
 * currency of the invoices, never converted.
 */
export type CollectedConsideration = {
  from: string
  to: string
  period: ReportPeriod
  /** One row per period and group, oldest period first. */
  rows: CollectedConsiderationRow[]
}

/** One period and one group of the collected consideration. */
export type CollectedConsiderationRow = {
  /** The first day of the period, cut at the first day of the report. */
  periodStart: string
  /** The last day of the period, cut at the last day of the report. */
  periodEnd: string
  currencyCode: string
  vatCategory: VatCategory
  vatRate: number
  /** What the settlement lines collected, tax included. */
  collectedGross: number
  collectedNet: number
  collectedVat: number
  /** What kept overpayments added, tax included. */
  keptGross: number
  keptNet: number
  keptVat: number
  /**
   * What released customer credits added, tax included: the rest of a receipt that settled
   * invoices, at their rates. A released prepayment is not in it (backend ADR-0198).
   */
  releasedGross: number
  releasedNet: number
  releasedVat: number
  /** Collected, kept and released together, tax included. */
  totalGross: number
  /** The tax of all three together. */
  totalVat: number
}

/** What customers owed per currency, VAT category and rate on one day (MWSTV Art. 106). */
export type ReceivablesByRate = {
  on: string
  rows: ReceivablesByRateRow[]
}

/** What was owed under one group on that day. */
export type ReceivablesByRateRow = {
  currencyCode: string
  vatCategory: VatCategory
  vatRate: number
  /** Owed, tax included. */
  gross: number
  net: number
  vat: number
  /** How many open invoices have a share in it. */
  invoices: number
}

/**
 * Which rate of the ESTV converts a foreign currency into francs (MWSTV Art. 45 Abs. 3): the daily
 * selling rate of the invoice date, or the monthly average of its month (backend ADR-0189).
 */
export type VatExchangeRateMethod = 'DAILY_RATE' | 'MONTHLY_AVERAGE'

/** One kind of rate an invoice can be issued with (`IssueRateOutlookDto.ChoiceDto`). */
export type IssueRateChoice = {
  exchangeRateKind: VatExchangeRateMethod
  /** The day the rate is of: the invoice date, or the first of its month for a monthly average. */
  rateDate: string
  /** A rate to start from, never fetched from anywhere; absent where there is none. */
  suggestedRate?: number | null
  /** Where the suggestion comes from: «wie RE-2026-0412», «aus dem Entwurf, vom 07.11.2026». */
  suggestionOrigin?: string | null
}

/** What issuing an invoice draft asks about its rate (`IssueRateOutlookDto`, backend ADR-0189). */
export type IssueRateOutlook = {
  /** Whether issuing converts the invoice with a rate of the ESTV at all. */
  required: boolean
  /** Whether it can be issued at the rate of the draft, without asking. */
  fits: boolean
  currency: string
  /** The method of the tenant on the date of the invoice; absent where none is known. */
  method?: VatExchangeRateMethod | null
  draftRate?: number | null
  /** The day of the rate in the draft; absent where the draft names none. */
  draftRateDate?: string | null
  /** One kind where the method is known, both where whoever issues has to choose. */
  choices: IssueRateChoice[]
}

/** The rate whoever issues confirms, as the body of `…/finalise` (`IssueRateRequest`). */
export type IssueRateBody = {
  exchangeRate: number
  /** Left out where the tenant has a method for the date of the invoice. */
  exchangeRateKind?: VatExchangeRateMethod
  /** The day the rate was confirmed for: the backend refuses where the invoice now asks another. */
  rateDate?: string
}

/**
 * An advance invoice a final invoice could take off, as `AdvanceDeductionCandidateDto` sends it
 * (`GET …/invoices/{id}/advance-deductions/candidates`).
 *
 * <p>Only an issued, not reversed invoice of the same customer and currency that no other
 * document takes off yet. The shares are what is left of it after Gutschriften and write-offs,
 * one per VAT category and rate, worked out by the backend (backend ADR-0196).
 */
export type AdvanceDeductionCandidate = {
  invoiceId: number
  documentNumber: string
  documentDate: string
  currency: string
  /** The total of the advance invoice as it was issued, with VAT. */
  totalGross: number
  /** What would come off in all, without VAT: the sum of the shares. */
  net: number
  /** The same with the VAT of each share. */
  gross: number
  shares: AdvanceDeductionShare[]
}

/** What an advance invoice would take off under one VAT category and rate. */
export type AdvanceDeductionShare = {
  vatCategory: string
  /** The rate of the advance invoice, also an earlier one: 7.7 for an advance of 2023. */
  vatRate: number
  net: number
  /** The tax on `net` at that rate; 0.00 on an invoice that shows no VAT. */
  vat: number
}

/** What one write-off does to the tax of one category and rate. */
export type WriteOffVatLine = {
  vatCategory: string
  /** The rate of the **original invoice**, not today's. */
  vatRate: number
  /** The share of the consideration, gross — what the booking is worked out from. */
  grossShare: number
  vatAmount: number
}

/**
 * One write-off: a receivable reduced without money arriving.
 *
 * <p>Held, not booked. This application keeps no general ledger; what it holds is the tax
 * consequence per rate, so an evaluation can fill in the VAT return (backend ADR-0101).
 */
export type WriteOff = {
  id: number
  documentId: number
  /** The settlement line it hangs on. */
  paymentId: number
  reason: WriteOffReason
  /** The period the tax correction takes effect in — not the value date beside it. */
  bookingDate: string
  grossAmount: number
  currency: string
  /** Absent where the tenant was not liable for VAT. */
  accountingBasis?: VatAccountingBasis
  vatMethod?: VatMethod
  evidence?: string
  note?: string
  /** Set on a counter entry: the write-off it takes back. */
  reversesWriteOffId?: number
  correctedVat: number
  vatLines: WriteOffVatLine[]
  createdAt: string
  createdBy: string
}

/** One open item a write-off run would give up. Reading it writes nothing. */
export type WriteOffCandidate = {
  documentId: number
  documentNumber?: string
  documentDate: string
  dueDate?: string
  daysOverdue: number
  partnerId: number
  partnerNumber?: string
  partnerName?: string
  currency: string
  totalGross: number
  /** Everything already set against it — what the percentage form is measured against. */
  settled: number
  open: number
  /** The most this item may give up under the tolerance of the run. */
  limit: number
  /** What would be booked: the whole remainder. */
  writeOffAmount: number
}

/**
 * A proposal with the three figures a reader checks before ticking anything.
 *
 * <p>`largestWriteOff` is the one that matters: one percent of a large invoice is no longer a
 * small difference, and without it «1 %» quietly becomes a hundred francs on one line.
 */
export type WriteOffProposal = {
  count: number
  total: number
  largestWriteOff: number
  currency: string
  candidates: WriteOffCandidate[]
}

/** One item a run gave up, with the settlement line it produced. */
export type WriteOffPosted = {
  documentId: number
  documentNumber?: string
  amount: number
  paymentId: number
}

/** One item a run did not give up, with the reason in plain German. */
export type WriteOffSkipped = {
  documentId: number
  documentNumber?: string
  message: string
}

/**
 * What one write-off run produced.
 *
 * <p>Three lists rather than one status: a run of three hundred items is almost never wholly
 * one thing, and «teilweise gebucht» is the answer a user has to be able to read.
 */
export type WriteOffRunResult = {
  runId: number
  postedCount: number
  skippedCount: number
  postedTotal: number
  posted: WriteOffPosted[]
  skipped: WriteOffSkipped[]
  failed: WriteOffSkipped[]
}


/** Whether a customer gets one reminder per invoice or one letter for all of them. */
export type DunningGrouping = 'PER_INVOICE' | 'PER_PARTNER'

/**
 * How a dunning fee is treated for VAT.
 *
 * <p>`FOLLOWS_INVOICE` is the default and the practice of the ESTV: the fee is part of the
 * consideration and taxed at the rates of the chased invoice (MWST-Info 04, Ziff. 3.8.2.3).
 * `NON_CONSIDERATION` writes the fee invoice without VAT, for a tenant whose Treuhänder
 * confirmed it in writing (backend ADR-0183).
 */
export type FeeVatMode = 'FOLLOWS_INVOICE' | 'NON_CONSIDERATION'

/**
 * A kind of document the fee invoice may be written on: every kind for invoices but the
 * default one, which would mix the fees into the ordinary revenue.
 */
export type FeeDocumentType = {
  id: number
  code: string
  name: string
  /** A switched-off kind is listed only so a choice stored before still reads with its name. */
  active: boolean
}

/** How a tenant runs its dunning. */
export type DunningSettings = {
  numberRangeCode: string
  /** Below this nothing is chased, in the accounting currency. 0 chases every rappen. */
  minimumOpenAmount: number
  showPaymentPart: boolean
  grouping: DunningGrouping
  feeVatMode: FeeVatMode
  /**
   * Revenue account of the fee, as a number out of the chart of accounts.
   *
   * <p>A string and not an id: the account travels as a code, and the dunning module stores it
   * with a format check without ever reading the chart (backend ADR-0127).
   */
  feeRevenueAccountNo?: string
  /** The kind the fee invoice is written on. Created as «Mahngebühr» (MG) on first use. */
  feeDocumentTypeId?: number
  /** What the kind may be changed to. */
  feeDocumentTypes: FeeDocumentType[]
  /** Hangs the PDFs of the chased invoices onto a mailed reminder. Off by default. */
  attachInvoiceCopies: boolean
  /** Blind copy of every sent reminder. Empty means none. */
  noticeBcc?: string
  /** How many levels are switched on — the answer to «wie viele Stufen hat es». */
  activeLevelCount: number
  /** Whether the settings say enough for a fee to be charged at all. */
  feeBookable: boolean
  /**
   * Whether the bookkeeping would refuse the fee because its chart lacks the account — and
   * with the fee invoice the whole reminder. Only ever true while the tenant keeps its books
   * here.
   */
  feeAccountMissing: boolean
  /** Whether reminders of this tenant could go out by mail at all. */
  mailReady: boolean
  /** Why not, absent while mail works. A greyed control without a sentence is a riddle. */
  mailBlockedReason?: string
}

/**
 * One step of the dunning: when it falls due, how long it grants, and what it costs.
 *
 * <p>`dunningTypeName` is the name **in the administration**, from the catalogue
 * *Mahnarten*. The printed title per language is something else and arrives with issue 3/9.
 */
export type DunningLevel = {
  id: number
  levelNo: number
  dunningTypeId: number
  dunningTypeName?: string
  daysAfterDue: number
  paymentDays: number
  minDaysSincePrevious: number
  /** 0.00 unless agreed by contract: Swiss law knows no statutory dunning fee. */
  feeAmount: number
  active: boolean
}

/** How one customer is chased, and whether that is their own setting or the default. */
export type PartnerDunningGrouping = {
  partnerId: number
  grouping: DunningGrouping
  /** False means the answer is the tenant's default and will move with it. */
  deviation: boolean
}

/** One placeholder of the closed dunning catalogue. */
export type DunningPlaceholder = {
  /** The name as it is written in a text, without the braces. */
  token: string
  /**
   * Whether it carries a value in a collective reminder too. `false` means the mask has to
   * say so before somebody builds a sentence around it (backend ADR-0097).
   */
  availableWhenCollective: boolean
}

/** The text of one dunning level in one language. */
export type DunningText = {
  dunningLevelId: number
  levelNo: number
  /** The language this text is **in**. */
  languageCode: string
  /** The language that was asked for; differs when the text was borrowed. */
  requestedLanguage: string
  /** Whether the asked-for language had no text and this one stands in for it. */
  borrowed: boolean
  /** Whether this is still the text delivered with the application. */
  shipped: boolean
  title: string
  introText?: string
  closingText?: string
  mailSubject?: string
  mailBody?: string
  /** Placeholders used here that a collective reminder leaves empty. */
  singleInvoiceTokens: string[]
}

/** One dunning text with its placeholders filled in. */
export type DunningTextRendered = {
  title: string
  introText: string
  closingText: string
  mailSubject: string
  mailBody: string
}

/** What a dunning text looks like filled, in both operating modes. */
export type DunningTextPreview = {
  singleInvoice: DunningTextRendered
  collective: DunningTextRendered
  singleInvoiceTokens: string[]
}

/** Why a Rechnung that owes money is not being chased right now. */
export type DunningSkipReason =
  | 'BLOCKED'
  | 'NO_DUE_DATE'
  | 'LEVEL_REMOVED'
  | 'EXHAUSTED'
  | 'BELOW_MINIMUM'
  | 'NOT_DUE'
  | 'COOLING_OFF'
  | 'NO_ADDRESS'
  | 'FEE_ACCOUNT_MISSING'
  | 'FEE_DOCUMENT_TYPE_MISSING'

/** One invoice inside a letter of the work list. */
export type DunnableInvoice = {
  documentId: number
  documentNumber?: string
  documentDate: string
  /** Absent is a data error the row points at, not a reason to stay silent. */
  dueDate?: string
  currency: string
  totalGross: number
  openAmount: number
  /** The same in the accounting currency — what the threshold is judged on. */
  openBaseAmount: number
  daysOverdue: number
}

/**
 * One letter the dunning would send, or one it would not.
 *
 * <p>Always a list of invoices, even where it holds one: the single reminder is the case «list
 * with one entry», so the mask never has to know which mode produced it (backend ADR-0096).
 */
export type DunningCandidate = {
  partnerId: number
  partnerName?: string
  languageCode: string
  /** The level that would be sent, 0 where the case is skipped. */
  levelNo: number
  levelName?: string
  invoices: DunnableInvoice[]
  openAmount: number
  currency: string
  oldestDueDate?: string
  maxDaysOverdue: number
  /** How it would leave the house, already resolved. Absent where the case is skipped. */
  channel?: DunningChannel
  /** Where a mailed reminder would go, absent where the customer has no mail address. */
  mailAddress?: string
  /** Absent where a letter would go out. */
  skipReason?: DunningSkipReason
  note?: string
  /**
   * What this customer is owed, in the currency of this letter. Absent where nothing is.
   *
   * <p>The list <b>warns</b> and never hides the row: a prepayment can be earmarked, and
   * whether it settles this invoice is a declaration under OR Art. 120 ff. that belongs to a
   * person (backend ADR-0104).
   */
  partnerCreditBalance?: number
  partnerCreditCurrency?: string
}

/** How far one invoice has been chased. */
export type DunningState = {
  documentId: number
  level: number
  lastIssuedOn?: string
}

/**
 * One dunning stop: a customer or a single invoice that is not being chased.
 *
 * <p>A lifted stop stays in the list. It is not deleted — that it once held, and who took
 * it back, belongs to the history of that customer (backend ADR-0099).
 */
export type DunningBlock = {
  id: number
  /** The customer it is on, absent when it is on one invoice. */
  partnerId?: number
  /** The invoice it is on, absent when it is on a customer. */
  documentId?: number
  reasonId: number
  reasonName: string
  /** The single case. A fact, not a judgement. */
  note?: string
  /** The last day it holds. Absent means «until it is lifted». */
  validUntil?: string
  holds: boolean
  /** Whether it ran out of time rather than being lifted. */
  expired: boolean
  liftedAt?: string
  liftedBy?: string
  liftedReason?: string
  /**
   * Whether nothing is owed any more. Then the stop **could** be lifted — it never is
   * automatically, because a stop is about a customer and not about one settled invoice.
   */
  nothingOpen: boolean
  createdAt: string
  createdBy: string
}

/** How an issued reminder reached the customer. */
export type DunningChannel = 'PRINT' | 'MAIL'

/**
 * What a run may be asked for.
 *
 * <p>`AUTO` is a request, never a record: it says «decide per letter» and is resolved
 * before anything is written. In any real customer list some have a mail address and some
 * do not, so one channel for a whole run would leave the others unchased (backend
 * ADR-0095).
 */
export type DunningChannelChoice = DunningChannel | 'AUTO'

/**
 * One invoice on an issued reminder, frozen at the moment of issuing.
 *
 * <p>`openAmount` is what was owed **then**, not today: the letter is with the customer and
 * has to stay readable as it went out (backend ADR-0094).
 */
export type DunningNoticeLine = {
  documentId: number
  documentNumber?: string
  documentDate: string
  dueDate?: string
  daysOverdue: number
  totalGross: number
  settledAmount: number
  openAmount: number
}

/**
 * One issued reminder: a letter with a gapless number and an archived PDF.
 *
 * <p>A collective reminder over three invoices is **one** notice with three lines and one
 * number, not three notices.
 */
export type DunningNotice = {
  id: number
  /** The run it belongs to, absent for one issued on its own. */
  runId?: number
  noticeNumber: string
  fiscalYear: number
  issuedAt: string
  /** The day it was issued — from the server clock, never from the cut-off. */
  issuedOn: string
  payableUntil?: string
  partnerId: number
  recipientName: string
  languageCode: string
  currency: string
  levelNo: number
  levelName?: string
  /** The printed title, frozen as it went out. */
  levelTitle: string
  /** The fee of the level, in the accounting currency; 0 without one. */
  feeAmount: number
  /** The invoice the fee was charged on, issued with the reminder. Absent without a fee. */
  feeInvoiceDocumentId?: number
  feeInvoiceNumber?: string
  /** Currency of the fee invoice: the accounting currency of the tenant. */
  feeCurrency?: string
  totalOpenAmount: number
  channel: DunningChannel
  /** Set once it was taken back. A withdrawn reminder is never deleted. */
  withdrawnAt?: string
  withdrawnBy?: string
  withdrawnReason?: string
  lines: DunningNoticeLine[]
}

/** One letter the rule allowed but that could not be written. */
export type DunningFailure = {
  partnerId: number
  levelNo: number
  documentIds: number[]
  message: string
}

/**
 * What one dunning run produced.
 *
 * <p>`failed` is not the same as `skipped`: a skipped case was never meant to go out, a
 * failed one was — and every failure stayed with its own letter, the ones before it are
 * issued (backend ADR-0094).
 */
export type DunningRunResult = {
  runId?: number
  issued: DunningNotice[]
  skipped: DunningCandidate[]
  failed: DunningFailure[]
  /**
   * Letters that **were** issued but whose mail could not be queued. They stand, numbered
   * and archived, and have to be printed (backend ADR-0095).
   */
  unsent: DunningFailure[]
}

// --- Bankauszug (Modul banking, backend ADR-0107) ---------------------------------------

/** Where an imported statement file stands. */
export type ImportState = 'RECEIVED' | 'PARSED' | 'FAILED'

/**
 * How far one item of a statement has got.
 *
 * <p>`POSTED` and `ACCOUNTED` are two different facts and not two words for one: the first
 * means a settlement line was made out of the movement, the second that it was booked straight
 * onto an account of the chart, without an invoice behind it. The labels say which.
 */
export type TransactionState =
  | 'NEW'
  | 'MATCHED'
  | 'POSTED'
  | 'ACCOUNTED'
  | 'UNMATCHED'
  | 'IGNORED'

/**
 * What kind of reference a bank statement item carries, decided by its format.
 *
 * <p>Not the same as {@link ReferenceType} above, which is the tenant's setting for the
 * payment part of a document. That one says what we ask for; this one says what came back —
 * and it knows two more answers, because a bank delivers whatever the payer typed.
 */
export type BankReferenceType = 'QRR' | 'SCOR' | 'OTHER' | 'NONE'

/**
 * How the bank resolves a batch credit on an account (backend ADR-0200): in the camt.053 itself
 * (`INTERNAL`), in a camt.054 of its own (`EXTERNAL`), or not at all because it books every
 * payment singly (`SINGLE`). An agreement with the bank — the file does not say it.
 */
export type DetailResolution = 'INTERNAL' | 'EXTERNAL' | 'SINGLE'

/** A bank account the tenant receives statements for. */
export type BankAccount = {
  id: number
  iban: string
  currency: string
  label: string
  /** Whether invoicing on this account uses a QR reference. Information only. */
  qrAccount: boolean
  active: boolean
  /** How the bank resolves a batch credit on this account. */
  detailResolution: DetailResolution
}

/** What a client sends to add or change a bank account. */
export type BankAccountRequest = {
  /** Left out to add one. */
  id?: number
  /** Only read when adding — stored bookings point at it. */
  iban?: string
  /** Only read when adding. */
  currency?: string
  label: string
  qrAccount: boolean
  active: boolean
  /** Left out, a change keeps the stored value and a new account starts with `INTERNAL`. */
  detailResolution?: DetailResolution
}

/**
 * One imported statement file.
 *
 * <p>`duplicateCount` is not a failure: the same payment arrives once as a camt.054 advice
 * and again inside the camt.053 that resolves the batch.
 */
export type BankStatementImport = {
  id: number
  accountId?: number
  accountLabel?: string
  fileName: string
  byteCount: number
  messageType: string
  messageId?: string
  messageCreatedAt?: string
  accountIban?: string
  accountCurrency?: string
  electronicSequenceNumber?: number
  /** `DUPL`, `COPY` or `CODU` where the bank says this is a repeat. Warns, never refuses. */
  copyDuplicateIndicator?: string
  statementCount: number
  entryCount: number
  transactionCount: number
  storedCount: number
  duplicateCount: number
  skippedCount: number
  state: ImportState
  /** Plain text for a person, never a stack trace. */
  failureReason?: string
  /** What the statement numbers say is missing. A note, never a refusal. */
  sequenceGap?: string
  createdAt: string
  createdBy: string
  /**
   * The place of the file's seal in the seal chain of the accounting (backend ADR-0197). Absent
   * only for a file from before the seal that no start has sealed yet.
   */
  sealChainNumber?: number | null
  /**
   * When the file was sealed — from then on its integrity is proven. Later than `createdAt` for
   * a file sealed after the fact.
   */
  sealedAt?: string | null
  /**
   * How the bank resolves a batch credit on the account, as set today. Absent on a file that
   * failed before its account was known.
   */
  detailResolution?: DetailResolution | null
  /**
   * Booked batch credits of this file without items that no camt.054 has resolved yet. Counted
   * when asked, so it drops to zero once the camt.054 is read (backend ADR-0200).
   */
  awaitingDetailCount: number
  /** What those batch credits add up to, in the account currency. */
  awaitingDetailAmount: number
}

/** One booking on the statement, as the bank wrote it. */
export type BankEntry = {
  id: number
  entryReference?: string
  amount: number
  currency: string
  creditDebit: 'CRDT' | 'DBIT'
  /** Only `BOOK` is money that moved; `PDNG` may still be withdrawn. */
  status: 'BOOK' | 'PDNG' | 'INFO'
  bookingDate?: string
  valueDate?: string
  reversalIndicator: boolean
  bankTransactionCode?: string
  chargesTotal?: number
  /** Whether the charge is already inside `amount`. Without it, it is counted twice or not. */
  chargesIncluded?: boolean
  counterValueAmount?: number
  transactionCount: number
  /** The items actually read, summed. A gap to `amount` is meant to be visible. */
  transactionSum?: number
  additionalEntryInformation?: string
}

/** One payment off a statement — what a later step will try to match to an invoice. */
export type BankTransaction = {
  id: number
  entryId: number
  importId: number
  accountIban: string
  /** The bank's own reference. The key against a double credit. */
  accountServicerReference: string
  endToEndId?: string
  amount: number
  /** Read off this item, not inherited from the account. */
  currency: string
  inAccountCurrency: boolean
  instructedAmount?: number
  instructedCurrency?: string
  exchangeRate?: number
  exchangeUnitCurrency?: string
  /** 1 or 100 — settled at import, because no field in the file names it. */
  exchangeUnitCount?: number
  creditDebit: 'CRDT' | 'DBIT'
  bookingDate?: string
  valueDate?: string
  referenceType: BankReferenceType
  reference?: string
  /** Whether the reference passes its own check digit. */
  referenceValid: boolean
  remittanceStructured?: string
  remittanceUnstructured?: string
  /** On a return this is still the party of the original payment. */
  debtorName?: string
  ultimateDebtorName?: string
  debtorIban?: string
  returnReasonCode?: string
  returnInformation?: string
  state: TransactionState
}

// --- Zuordnungskaskade (Modul banking, backend ADR-0108) --------------------------------

/** How sure the cascade is about who paid. `EGAL` only ever appears in a rule. */
export type PartyMatch = 'VOLL' | 'TEILWEISE' | 'NEIN' | 'EGAL'

/** What the reference or the document number said. `EGAL` only ever appears in a rule. */
export type ReferenceMatch = 'EINDEUTIG' | 'MEHRDEUTIG' | 'NEIN' | 'EGAL'

/** How the amount fits. `EGAL` only ever appears in a rule. */
export type AmountMatch = 'KEINER' | 'EINER' | 'MEHRERE' | 'NICHT_BETRACHTET' | 'EGAL'

/**
 * How much the cascade is prepared to claim.
 *
 * <p>Three named steps and never a percentage: a score cannot be explained to an audit, a
 * sentence can (backend ADR-0108).
 */
export type Confidence = 'HOCH' | 'MITTEL' | 'TIEF'

/** Where a proposal stands. */
export type MatchStatus = 'OFFEN' | 'ANGENOMMEN' | 'VERWORFEN' | 'ZURUECKGEZOGEN'

/**
 * Where on the camt statement bank charges stand: `Chrgs` on an entry of one item, or an
 * `InstdAmt` above what was credited (backend ADR-0199).
 */
export type ChargeSource = 'CHRGS' | 'INSTD_AMT'

/**
 * Bank charges the statement proves for a movement.
 *
 * @remarks Only ever present where they are exactly what the invoice leaves open after the
 * movement, to the rappen. A difference without this proof is an underpayment and stays open.
 */
export type ChargeProof = {
  /** What the banks kept, in the currency of the movement. */
  amount: number
  source: ChargeSource
}

/**
 * One assignment proposal.
 *
 * @remarks The `reason` is the point of this record, not the numbers beside it.
 */
export type MatchProposal = {
  id: number
  transactionId: number
  /** 1 is the best candidate; the alternatives follow. */
  rank: number
  documentId?: number
  documentNumber?: string
  partnerId?: number
  partnerName?: string
  proposedAmount: number
  currencyCode: string
  /** Positive: the invoice stays partly open. Negative: more arrived than was owed. */
  remainder: number
  /** Which step of the cascade found it, 1 to 8. */
  stage: number
  confidence: Confidence
  reviewRequired: boolean
  partyMatch: Exclude<PartyMatch, 'EGAL'>
  referenceMatch: Exclude<ReferenceMatch, 'EGAL'>
  amountMatch: Exclude<AmountMatch, 'EGAL'>
  /** The name similarity, absent outside the name step. */
  nameScore?: number
  /** How far the best name beat the second best. */
  nameMargin?: number
  reason: string
  status: MatchStatus
  /** High confidence, no review flag, nothing left over. */
  safe: boolean
  /** The bank charges that are exactly the remainder, where the statement proves them. */
  chargeProof?: ChargeProof
}

/** One line of the confidence catalogue. */
export type MatchRule = {
  id: number
  /** Lower wins. */
  priority: number
  partyMatch: PartyMatch
  referenceMatch: ReferenceMatch
  amountMatch: AmountMatch
  confidence: Confidence
  reviewRequired: boolean
  active: boolean
}

/** What a client sends to add or change a rule. */
export type MatchRuleBody = {
  id?: number
  priority: number
  /** Only read when adding: a rule that answers a different question is a different rule. */
  partyMatch?: PartyMatch
  referenceMatch?: ReferenceMatch
  amountMatch?: AmountMatch
  confidence: Confidence
  reviewRequired: boolean
  active: boolean
}

/**
 * What the matching runs on.
 *
 * @remarks The tolerance writes nothing — it decides only whether a proposal comes into being.
 */
export type MatchSettings = {
  toleranceAmount: number
  /** Never together with an amount. */
  tolerancePercent?: number
  toleranceMaximum: number
  learnPayerAccounts: boolean
}

/**
 * A payer account learned for a party.
 *
 * @remarks Shown so it can be removed: the right of access under revDSG Art. 25 and the duty
 * to erase under Art. 6 Abs. 4 both apply to it, and a datum nobody can
 * see is a right nobody can exercise.
 */
export type LearnedAccount = {
  id: number
  partnerId: number
  debtorIban: string
  learnedAt: string
  learnedBy: string
  hitCount: number
  lastSeenAt?: string
}

// --- Klaerungskorb (Modul banking, backend ADR-0109) ------------------------------------

/**
 * One line of the clearing basket: a bank movement and what the cascade made of it.
 *
 * @remarks `remittanceUnstructured` is never shortened. Somebody often decides on exactly the
 * text no automation understood, and a truncated field forces a trip into the e-banking.
 */
export type WorklistRow = {
  id: number
  importId: number
  accountIban: string
  amount: number
  currencyCode: string
  valueDate?: string
  bookingDate?: string
  debtorName?: string
  ultimateDebtorName?: string
  debtorIban?: string
  reference?: string
  referenceType: BankReferenceType
  referenceValid: boolean
  remittanceStructured?: string
  /** The free text, in full. */
  remittanceUnstructured?: string
  state: TransactionState
  /** «Clarify later» — blocks nothing, filters only. */
  toCheck: boolean
  toCheckNote?: string
  bestDocumentId?: number
  bestDocumentNumber?: string
  bestPartnerId?: number
  bestPartnerName?: string
  bestConfidence?: Confidence
  bestReason?: string
  bestRemainder?: number
  /** More than one means nothing was chosen. */
  proposalCount: number
  /** High confidence, no review flag, nothing left over. */
  safe: boolean
  /** The bank charges that are exactly the best remainder, where the statement proves them. */
  chargeProof?: ChargeProof
}

/**
 * The figures behind the badge in the navigation and the warning in the dunning work list.
 *
 * @remarks One source for both: a badge saying four and a warning saying five would be two
 * answers to one question. The batch credits that wait for their items belong to the same
 * answer (backend ADR-0200).
 */
export type WorklistCount = {
  open: number
  toCheck: number
  oldestValueDate?: string
  unassignedAmount: number
  currencyCode?: string
  /** Booked batch credits without items, not yet resolved by a camt.054. */
  awaitingDetail: number
  /**
   * How many of those are on an account whose bank should have resolved them itself or books
   * singly — there the setting at the bank wants checking, a camt.054 is not expected.
   */
  awaitingDetailUnexpected: number
  /** What the waiting batch credits add up to. */
  awaitingDetailAmount: number
  /** The currency of that sum; where there are several, the one with the largest amount. */
  awaitingDetailCurrencyCode?: string
}

/** One line of an assignment: this much of the payment settles this invoice. */
export type AssignmentLine = {
  documentId: number
  amount: number
  note?: string
}

/** What a client sends to assign one bank movement. */
export type AssignmentBody = {
  lines: AssignmentLine[]
  note?: string
}

/** A settlement line an assignment produced. */
export type AssignedPayment = {
  id: number
  documentId: number
  amount: number
  currencyCode: string
  valueDate?: string
  /** Set on a counter entry: a correction always stands as a pair. */
  reversesPaymentId?: number
  note?: string
}

/** What a collective run would book. Writes nothing. */
export type MatchRunProposal = {
  count: number
  total: number
  /** The biggest single amount — what decides whether somebody looks twice. */
  largest: number
  currencyCode?: string
  minConfidence: Confidence
  lines: WorklistRow[]
}

/** What a collective run did with one movement. */
export type MatchRunLine = {
  transactionId: number
  outcome: 'POSTED' | 'SKIPPED' | 'FAILED'
  documentId?: number
  documentNumber?: string
  paymentId?: number
  amount?: number
  confidence?: Confidence
  message?: string
}

/**
 * What a collective run did.
 *
 * @remarks Three lists and not one number: a run opens one transaction per movement, so
 * «40 gebucht» is never the whole story.
 */
export type MatchRunResult = {
  runId: number
  postedAmount: number
  currencyCode: string
  posted: MatchRunLine[]
  skipped: MatchRunLine[]
  failed: MatchRunLine[]
}

/**
 * What withdrawing an assignment would mean for the dunning.
 *
 * @remarks `AUSGESTELLT` is the heavier case: a reminder is a numbered, archived letter that
 * can be withdrawn but never deleted.
 */
export type DunningConflict = {
  documentId: number
  documentNumber: string
  kind: 'UNTERBLIEBEN' | 'AUSGESTELLT'
  level: number
  since?: string
  message: string
}

// --- Buchhaltung (Modul accounting, backend ADR-0110) -----------------------------------

/**
 * How the equity is laid out on the balance sheet.
 *
 * <p>Pre-filled from the legal form of the tenant, and asked outright once the setup assistant
 * exists: the legal form is a maintained list and is no sound sole source (backend ADR-0112).
 */
export type EquityLayout = 'JURISTIC' | 'SOLE_PROPRIETOR' | 'PARTNERSHIP'

/** Which form the profit and loss statement takes (OR Art. 959b Abs. 2). */
export type ProfitAndLossForm = 'PRODUCTION'

/**
 * The bookkeeping settings of one tenant.
 *
 * <p>Answered with 200 even where the tenant cannot keep books here at all. `blocker` then
 * carries the sentence saying why, and every other field is empty — the state screen is exactly
 * the place that explanation belongs, and a 400 would put a red error page there instead
 * (backend ADR-0110).
 */
/**
 * On which accounts one write-off reason is booked, as the backend answers it.
 *
 * <p>Two accounts, because the direction is not fixed: an exchange difference is a loss or a
 * gain depending on its sign. On six of the seven reasons they are the same.
 */
export type WriteOffAccount = {
  /** The constant of the reason: `SKONTO`, `DEBITORENVERLUST` and the five others. */
  reason: string
  debitAccountNumber?: string
  debitAccountName?: string
  creditAccountNumber?: string
  creditAccountName?: string
  /**
   * The code that decides direction and kind of the tax line, absent where the reason changes
   * no consideration. Never a rate: that comes from the invoice being corrected.
   */
  taxCode?: string
}

/**
 * Which account of the chart carries a bank account, as the backend answers it.
 *
 * @see BankAccount for the bank account itself, which lives in the banking module
 */
export type BankLedgerAccount = {
  id: number
  /** The IBAN, normalised: no spaces, capitals. */
  accountIban: string
  accountId: number
  /** Number and name of the account, so a row reads without a second question. */
  accountNumber?: string
  accountName?: string
  /** A mapping that was switched off is not booked to any more. */
  active: boolean
}

export type AccountingSettings = {
  /** Always `CHF` while there is a row: the books are kept in francs and in nothing else. */
  ledgerCurrency?: string
  /** The soft bolt: nothing is posted before that day. */
  postingsLockedUntil?: string
  postingStartsOn?: string
  /**
   * How the equity is broken down, as it stands in the settings row.
   *
   * <p>**Always filled while there is a row**, because the column is `NOT NULL` and the row is
   * written on the first read with `JURISTIC` where nothing else is known (backend ADR-0110).
   * Nothing may be pre-selected from it — for that there is `suggestedEquityLayout`.
   */
  equityLayout?: EquityLayout
  /**
   * What the legal form in the tenant master record points at — and empty where it points at
   * nothing.
   *
   * <p>Empty for a legal form somebody added themselves and for a tenant with none set. The
   * template dialog pre-selects from this one and pre-selects **nothing** where it is empty: a
   * pre-selected `JURISTIC` somebody clicks past gives an association the account «Aktien-,
   * Stamm-, Anteilschein- oder Stiftungskapital» (backend ADR-0112).
   */
  suggestedEquityLayout?: EquityLayout
  carryForwardAccount?: string
  /**
   * The account a document line falls back to when its product names none — step 2 of the
   * three-step chain (backend ADR-0127). Empty where the tenant has set none.
   */
  defaultRevenueAccountNo?: string
  chartSource?: string
  profitAndLossForm?: ProfitAndLossForm
  /** Why this tenant cannot keep books here, in German. Empty where it can. */
  blocker?: string
}

// --- Kontenplan (Modul accounting, backend ADR-0112) --------------------------------------

/**
 * What an account holds — the one selector the reports read.
 *
 * <p>Never derived from the number: the class of the number is presentation and nothing else.
 * Four OR positions name expense and income in one line, so the position cannot tell the two
 * apart either (backend ADR-0112).
 */
export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE' | 'CLOSING'

/**
 * The closed catalogue of positions of the minimum breakdown, in the order of the law.
 *
 * <p>Forty values, declared in the order of OR Art. 959a and 959b. They are named here so
 * that a position the backend does not know cannot be sent; their **labels** never live in this
 * frontend, they come from the catalogue `or-position` and are the wording of the law.
 */
export type OrPositionCode =
  | 'UV_FLUESSIGE_MITTEL'
  | 'UV_FORDERUNGEN_LL'
  | 'UV_UEBRIGE_FORDERUNGEN'
  | 'UV_VORRAETE'
  | 'UV_AKTIVE_ABGRENZUNG'
  | 'AV_FINANZANLAGEN'
  | 'AV_BETEILIGUNGEN'
  | 'AV_SACHANLAGEN'
  | 'AV_IMMATERIELLE'
  | 'AV_NICHT_EINBEZAHLTES_KAPITAL'
  | 'KFK_VERBINDLICHKEITEN_LL'
  | 'KFK_VERZINSLICH'
  | 'KFK_UEBRIGE'
  | 'KFK_PASSIVE_ABGRENZUNG'
  | 'LFK_VERZINSLICH'
  | 'LFK_UEBRIGE'
  | 'LFK_RUECKSTELLUNGEN'
  | 'EK_GRUNDKAPITAL'
  | 'EK_GESETZLICHE_KAPITALRESERVE'
  | 'EK_GESETZLICHE_GEWINNRESERVE'
  | 'EK_FREIWILLIGE_GEWINNRESERVEN'
  | 'EK_EIGENE_KAPITALANTEILE'
  | 'EK_GEWINNVORTRAG'
  | 'EK_JAHRESERGEBNIS'
  | 'EK_KAPITAL_INHABER'
  | 'EK_KAPITAL_BEWEGUNG'
  | 'EK_PRIVAT'
  | 'ER_NETTOERLOESE'
  | 'ER_BESTANDESAENDERUNGEN'
  | 'ER_MATERIALAUFWAND'
  | 'ER_PERSONALAUFWAND'
  | 'ER_UEBRIGER_BETRIEBSAUFWAND'
  | 'ER_BETRIEBLICHER_NEBENERFOLG'
  | 'ER_ABSCHREIBUNGEN'
  | 'ER_FINANZERFOLG'
  | 'ER_BETRIEBSFREMD'
  | 'ER_AUSSERORDENTLICH'
  | 'ER_DIREKTE_STEUERN'
  | 'ER_JAHRESERGEBNIS'
  | 'ABSCHLUSS'

/**
 * One account of the chart, as `/api/tenants/{id}/accounting/accounts` returns it.
 *
 * <p>`systemKey` and `directPostingAllowed` are read only. The key moves through
 * `PUT /accounts/system-key/{key}` and nowhere else, and it appears on no screen — a tenant
 * could read none of the twenty-six values (backend ADR-0112).
 */
export type Account = {
  id: number
  /** Text, not a number: leading zeros survive and `1020.1` is a number a tenant may file under. */
  accountNumber: string
  name: string
  accountType: AccountType
  orPosition: OrPositionCode
  /** Set on the accounts the software finds by key; they can be neither switched off nor deleted. */
  systemKey?: string
  /** False on an account only the closing posts to, shown as a mark and on no form. */
  directPostingAllowed: boolean
  /** The tax code proposed for this account. Always absent until the tax codes arrive. */
  defaultTaxCodeId?: number
  note?: string
  active: boolean
}

/**
 * What the account form sends.
 *
 * <p>Neither `systemKey` nor `directPostingAllowed` is in here: a save leaves the stored key
 * exactly where it is.
 */
export type AccountRequest = {
  accountNumber: string
  name: string
  accountType: AccountType
  orPosition: OrPositionCode
  /** `null` clears the remark; the endpoint reads a missing field the same way. */
  note?: string | null
  active?: boolean
}

/**
 * One shipped chart template.
 *
 * <p>The list may hold one template or none, and both are states the screen renders. **It names
 * no template of its own**: which ones are shipped is decided by the migration, and a sentence
 * that names one would be wrong the moment it is not shipped (backend ADR-0112).
 */
export type ChartTemplate = {
  code: string
  name: string
  edition: string
  /** The source note, printed in the footer of the chart screen. */
  sourceNote: string
  /** Where it stands in the dialog; the smallest is preselected. */
  sortOrder: number
  /**
   * How many accounts a copy produces, per equity layout.
   *
   * <p>Not the row count of the template: a copy takes the lines every legal form gets plus
   * those of the one layout picked, so the same template answers three numbers. A layout no
   * line applies to is missing from the map.
   */
  accountCount: Partial<Record<EquityLayout, number>>
}

/** What the button «Aus der Vorlage anlegen» sends. */
export type ChartCopyRequest = { templateCode: string; equityLayout: EquityLayout }

/** What the copy from a template produced. `taxCodesCreated` stays 0 until the tax codes arrive. */
export type ChartCopyResult = {
  accountsCreated: number
  taxCodesCreated: number
  chartSource?: string
}

/**
 * One system key with its question and the account that answers it.
 *
 * <p>**The question comes from the backend.** A second copy of the twenty-six questions in the
 * client would drift, and the screen would then ask something the validation does not check.
 */
export type SystemKey = {
  /** The constant name. It travels so the client can address the endpoint, and is shown nowhere. */
  key: string
  question: string
  hint: string
  /** The account types this key accepts; the picker filters by them. */
  allowedTypes: AccountType[]
  /** The account carrying the key, absent while nobody has assigned it. */
  account?: Account
}

/**
 * What the account dialog offers for the position while somebody types a number.
 *
 * <p>A proposal, and marked as one on screen. It stores nothing — where there is none the
 * endpoint answers 204 and the field stays empty and compulsory, which is better than a
 * proposal that is wrong.
 */
export type PositionHint = {
  accountType: AccountType
  orPosition: OrPositionCode
  /** The template account the proposal was read from, so the dialog can say why. */
  basedOn: string
}

// --- Steuercodes (Modul accounting, backend ADR-0118) --------------------------------------

/**
 * Which side of the VAT return a tax code belongs to.
 *
 * <p>Output tax is owed to the federal tax administration, input tax is claimed back from it.
 * There is deliberately no third value for the fallback code: a direction that is only decided
 * while posting is no column value, so the fallback comes as two codes (backend ADR-0118).
 */
export type TaxDirection = 'OUTPUT' | 'INPUT'

/**
 * What a tax code does to the consideration it is booked on.
 *
 * <p>A reduction lowers the consideration **and the tax** (MWSTG Art. 41 Abs. 1) and therefore
 * carries a rate of its own; an increase belongs to the taxable base (Art. 24 Abs. 1).
 */
export type TaxKind = 'NORMAL' | 'REDUCTION' | 'INCREASE'

/**
 * Why a tenant has no tax codes at all.
 *
 * <p>**The screen never works this out itself.** Reading the VAT position of the tenant needs
 * `TENANT_READ`, which a bookkeeper holding `ACCOUNTING_READ` does not have to hold — a screen
 * that needs a foreign module right for its own explanation is a permission trap (backend
 * ADR-0118).
 */
export type TaxCodeEmptyReason = 'NOT_VAT_LIABLE' | 'SALDO' | 'NO_CHART' | 'NOT_COPIED'

/**
 * One tax code of a tenant, as `GET /accounting/tax-codes` returns it.
 *
 * <p>Flat on purpose: the account behind the code arrives as number **and** name, so the list
 * shows «2200 Umsatzsteuer (MWST)» without a second request.
 */
export type TaxCode = {
  id: number
  /** The short name a bookkeeper types — `UST81`, `VSM81`, `USTMIN81`. Unique per tenant. */
  code: string
  name: string
  direction: TaxDirection
  kind: TaxKind
  /**
   * The percentage, three decimals.
   *
   * <p>`0` for the zero-rate cases **and** for the two fallback codes, whose rate comes from
   * the entry line instead. Both are shown as «—», never as «0.0 %»: no rate and a rate of
   * nothing are two statements.
   */
  rate: number
  /** Absent where a zero-rate code needs no account. */
  taxAccountNumber?: string | null
  /** What the tenant calls that account; absent together with the number. */
  taxAccountName?: string | null
  /** The digit of the VAT return, absent for the two fallback codes. */
  estvDigit?: string | null
  /** Part of the turnover total of digit 200. Derived by the backend, never an opinion here. */
  inTurnoverTotal: boolean
  validFrom: string
  /** The last day the code may be booked on, absent while it is the current one. */
  validTo?: string | null
  /** An inactive code stays in every report: it was posted with. */
  active: boolean
  /** Output before input, current rates before old ones, the fallback last. */
  sortOrder: number
}

/**
 * The tax codes of one tenant together with the reason there are none.
 *
 * <p>An object and not a bare array: an empty array carries no reason, and the screen has to
 * tell four states apart (backend ADR-0118).
 */
export type TaxCodeCatalogue = {
  codes: TaxCode[]
  /** Absent or `null` while there are codes. */
  emptyReason?: TaxCodeEmptyReason | null
}

// --- Geschaeftsjahre (Modul accounting, backend ADR-0113) ---------------------------------

/**
 * Where a fiscal year stands.
 *
 * <p>`LOCKED` is reversible and `CLOSED` is not — the closing writes the entries that make it
 * so. Only `OPEN` ↔ `LOCKED` may be switched from a screen (backend ADR-0113).
 */
export type FiscalYearStatus = 'OPEN' | 'LOCKED' | 'CLOSED'

/**
 * Which of the three bolts holds the one boundary the screen shows.
 *
 * <p>Four values against the six of the per-day answer, and that is not an oversight: a
 * missing fiscal year is no date on the time axis and shifts no lower boundary — it shows up
 * in the empty state instead (backend ADR-0113).
 */
export type BoundarySource = 'NONE' | 'FISCAL_YEAR' | 'LOCK_DATE' | 'VAT_PERIOD'

/** Which kind of entry is being asked about; `NORMAL` is the ordinary case. */
export type EntryKind = 'NORMAL' | 'OPENING' | 'CLOSING'

/** The first barrier that closed on a given day, as `PostingWindow` names it. */
export type Barrier =
  | 'NONE'
  | 'NO_FISCAL_YEAR'
  | 'YEAR_LOCKED'
  | 'YEAR_CLOSED'
  | 'LOCK_DATE'
  | 'VAT_PERIOD'

/**
 * One fiscal year of a tenant, as `FiscalYearDto` sends it.
 *
 * <p>`deletable` and `editable` are answers and not columns: they say what the screen may
 * offer, so the screen does not repeat the rule behind them.
 */
export type FiscalYear = {
  id: number
  /** What the year is called on paper: «2026», «2026/27», «Gründungsjahr». */
  label: string
  /** The series the journal numbers of this year are drawn from. */
  numberYear: number
  startDate: string
  endDate: string
  status: FiscalYearStatus
  /** Whether the year may still be removed: no journal number drawn, no entry. */
  deletable: boolean
  /** Whether the dates may still be moved. */
  editable: boolean
  /** Whether it covers a calendar year it does not end in — what DBG Art. 79 Abs. 3 warns about. */
  spansAFullCalendarYear: boolean
  /**
   * How many entries of this year are posted.
   *
   * <p>The archive screen names it per year and switches its buttons off at zero: an empty ZIP
   * is refused rather than delivered. It rides on this list rather than on an endpoint of its
   * own, which would be a second cache beside `GET /fiscal-years` and would go stale in one.
   */
  postedEntries: number
  /**
   * How many of them are neither the opening entry of this year nor a counter entry to one.
   *
   * <p>The count the prior year capture is refused on: a changeover carries a year over as a
   * whole or not at all, and the fiscal year screen reads it to decide whether the way into the
   * prior year screen stands on a row. Below `postedEntries`, the year carries posted `OPENING`
   * rows — its opening entry, and after a replacement the reversed one and its counter entry
   * beside it.
   */
  postedEntriesBesidesOpening: number
}

/**
 * The one boundary the screen shows: from which day on this tenant books, and what holds it.
 *
 * <p>Three bolts are three dates, and a screen showing all three would ask a bookkeeper to do
 * the arithmetic. This is the latest of them with the name of its source (backend ADR-0113).
 */
export type PostingBoundary = {
  /** The first day that is free again, absent where nothing is locked. */
  postableFrom?: string | null
  /** The last locked day, absent where nothing is locked. */
  lockedUntil?: string | null
  source: BoundarySource
  /** The German sentence, empty where nothing is locked. */
  message: string
}

/**
 * How much time is left on the last fiscal year.
 *
 * <p>`warn` is counted in the backend and read here — the thirty days are a constant of
 * `FiscalYearRules` and live nowhere else (backend ADR-0113).
 */
export type FiscalYearExpiry = {
  /** The greatest end date of all years, absent where the tenant has none. */
  lastEndDate?: string | null
  /** Days from today to that date; negative once it has passed. */
  daysLeft?: number | null
  warn: boolean
}

/** What `GET /fiscal-years` answers: the list plus the four things the screen shows around it. */
export type FiscalYearList = {
  years: FiscalYear[]
  boundary: PostingBoundary
  expiry: FiscalYearExpiry
  /**
   * The soft bolt of the bookkeeping, absent where none is set.
   *
   * <p>A read value. Written it is under *Buchhaltung → Einstellungen* with
   * `ACCOUNTING_CONFIGURE` — two masks writing one row would be two caches of it.
   */
  postingsLockedUntil?: string | null
  /**
   * The last day of the settled VAT period, absent where nothing is settled.
   *
   * <p>A read value, and it travels in this answer rather than being read off
   * `GET /api/tenants/{id}`: that would make `TENANT_READ` the price of the fiscal year
   * screen's own explanation, and a bookkeeper without it would read «nicht gesetzt» at a date
   * that is set. Written it is on the tenant mask with `TENANT_WRITE` (backend ADR-0113).
   */
  vatPeriodsLockedUntil?: string | null
}

/** A fiscal year that does not exist yet: what the dialog fills its form with. */
export type FiscalYearProposal = {
  label: string
  numberYear: number
  startDate: string
  endDate: string
}

/**
 * What the calculator behind the create dialog answers for a range being typed.
 *
 * <p>`error` filled means the button stays off and the sentence stands at the field; `warning`
 * filled means the button is called «Trotzdem anlegen». Both come from the same rules the
 * creation itself uses — one truth, two ways to it.
 */
export type FiscalYearPreview = {
  numberYear: number
  label: string
  /** The length as `endDate - startDate`, so a calendar year counts 364. */
  days: number
  spansAFullCalendarYear: boolean
  warning: string
  error: string
  /** What the following year would look like, absent where none can be proposed. */
  following?: FiscalYearProposal | null
}

/** What the create dialog sends. One request, one transaction, up to two years. */
export type FiscalYearRequest = {
  label: string
  numberYear: number
  startDate: string
  endDate: string
  /** Set while the tick stands: the following year is laid out in the same transaction. */
  createFollowingYear?: boolean
}

/** Whether a booking may be written for one day, and why not. */
export type PostingWindow = {
  allowed: boolean
  barrier: Barrier
  /** The German sentence, empty where nothing is blocked. */
  reason: string
  fiscalYearId?: number | null
  /** The last blocked day; absent for the three answers a fiscal year gives. */
  lockedUntil?: string | null
}

// --- die Buchung (Modul accounting, backend ADR-0114, ADR-0115) ----------------------------

/**
 * Where an entry came from.
 *
 * <p>`MANUAL` is the only one this stage writes. The others are the doors the document, the
 * payment and the bank statement will post through later; the journal filter offers all five,
 * and its wording comes from the catalogue `entry-source` (backend ADR-0114).
 */
export type EntrySource = 'MANUAL' | 'DOCUMENT' | 'PAYMENT' | 'BANK' | 'SYSTEM'

/**
 * One line of an entry, as `EntryLineDto` sends it.
 *
 * <p>The frozen copies travel beside the ids: on a draft the read model fills them from the
 * account and the tax code, on a posted line they are what was frozen when it was posted and
 * the only answer there is. A renamed account must not change a statement printed years ago.
 *
 * <p>`taxGenerated` marks the line the application wrote itself. It shows in the journal and
 * is never an input row on the entry screen.
 */
export type EntryLine = {
  /** Absent on a line that was never stored. */
  id?: number | null
  /** Position in the entry, from 1. The server hands it out, never the screen. */
  lineNumber: number
  accountId: number
  accountNumber?: string | null
  accountName?: string | null
  /** What the entry screen reads its effect line off. */
  accountType?: AccountType | null
  orPosition?: OrPositionCode | null
  debit?: number | null
  credit?: number | null
  /** Absent to fall back to the entry text. */
  text?: string | null
  currencyCode?: string | null
  originalAmount?: number | null
  exchangeRate?: number | null
  exchangeRateUnit: number
  exchangeRateDate?: string | null
  taxCodeId?: number | null
  taxCode?: string | null
  taxRate?: number | null
  taxKind?: TaxKind | null
  /** The consideration the tax was worked out of; never on the generated tax line. */
  taxBase?: number | null
  taxAmount?: number | null
  estvDigit?: string | null
  taxGenerated: boolean
}

/**
 * One entry with its lines, as `EntryDto` sends it — a draft as well as one in the journal.
 *
 * <p>One payload for both states. The fields a draft leaves empty — `entryNumber`,
 * `chainNumber`, `postedAt`, `postedBy` — are exactly the ones only posting produces, and
 * `posted` says in one flag which of the two a screen is looking at. There is no status:
 * whether an entry is in the books follows from the moment it was written (backend ADR-0114).
 */
export type Entry = {
  id?: number | null
  fiscalYearId: number
  bookingDate: string
  entryKind: EntryKind
  source: EntrySource
  description: string
  documentReference: string
  sourceKind?: string | null
  sourceId?: number | null
  currencyCode: string
  /** The journal number, absent while it is a draft. */
  entryNumber?: string | null
  /** The entry this one reverses; set on a counter entry only. */
  reversesEntryId?: number | null
  reversalReason?: string | null
  chainNumber?: number | null
  postedAt?: string | null
  postedBy?: string | null
  posted: boolean
  /** What the entry moves: the debit sum, and therefore the credit sum as well. */
  amount: number
  lines: EntryLine[]
}

/** A stretch in which the accounting was switched off, cut to the fiscal year — `ModuleGapDto`. */
export type ModuleGap = {
  from: string
  to: string
  /** Still running: the screen then says «seit dem …» rather than naming an end. */
  open: boolean
}

/**
 * What stands above an evaluation — `ReportNoticesDto`.
 *
 * <p>The same shape over the trial balance, the account sheet and the printout, so all three say
 * the same thing rather than each wording it again.
 */
export type ReportNotices = {
  drafts: number
  /** Absent where nothing is waiting. */
  draftTotal?: number | null
  /** The ledger currency the total is in. Read off the books, never guessed. */
  currencyCode?: string | null
  moduleGaps: ModuleGap[]
  /** Issued invoices of this year without an entry — from the changeover day on. */
  unpostedDocuments: number
  /** Bank movements of this year that reached neither an invoice nor an account. */
  unpostedBankTransactions: number
  /** The confirmed changeover day; absent while none is, and then nothing books itself. */
  postingStartsOn?: string | null
}

/**
 * The five papers of the bookkeeping, by the key a client asks for them — backend
 * `AccountingReport.key()`.
 *
 * <p>The same five keys for the printable page (`/print/{report}`), the PDF (`/pdf/{report}`)
 * and the archive (`ArchivedReportDto.report`), so one evaluation never runs under two names.
 * Two of them — the balance sheet and the income statement — are laid out and are the only two
 * that take the presentation switches; the other three have no breakdown, and the endpoint
 * answers 400 rather than quietly ignoring a switch sent to them.
 */
export type AccountingReport =
  | 'journal'
  | 'account-sheets'
  | 'trial-balance'
  | 'balance-sheet'
  | 'income-statement'

/** One account of the trial balance — `TrialBalanceRowDto`. */
export type TrialBalanceRow = {
  /** What the drill-down into the account sheet is built from. */
  accountId: number
  accountNumber: string
  accountName: string
  accountType: string
  orPosition: string
  debitTotal: number
  creditTotal: number
  /** Debit minus credit, never turned round by account type: a liability stands negative. */
  balance: number
}

/**
 * The proof under the trial balance — `TrialBalanceControlDto`.
 *
 * <p>Always over every account of the chart, whatever the page, the search and the movement
 * switch happen to show.
 */
export type TrialBalanceControl = {
  debitTotal: number
  creditTotal: number
  /** Zero in a healthy holding. Anything else means somebody wrote past this application. */
  difference: number
  /** How many accounts the chart holds — not the number of rows in front of the reader. */
  accountCount: number
}

/** The answer of the trial balance — `TrialBalanceDto`. */
export type TrialBalance = {
  accounts: Page<TrialBalanceRow>
  control: TrialBalanceControl
  notices: ReportNotices
}

/** One line of an account sheet — `AccountSheetLineDto`. */
export type AccountSheetLine = {
  /** The entry, so the row can lead into the journal with that entry opened. */
  entryId: number
  bookingDate: string
  entryNumber: string
  documentReference?: string | null
  text?: string | null
  /** The other side, or «(mehrere)» where the entry has more than two lines. */
  contraAccount: string
  debit: number
  credit: number
  /** Worked out over the whole account, so page two continues page one. */
  runningBalance: number
}

/** The answer of one account sheet — `AccountSheetDto`. */
export type AccountSheet = {
  accountId: number
  accountNumber: string
  accountName: string
  accountType: string
  orPosition: string
  openingBalance: number
  debitTotal: number
  creditTotal: number
  /** The figure the trial balance shows for the same account and the same cut-off day. */
  closingBalance: number
  lines: Page<AccountSheetLine>
  notices: ReportNotices
}

/** Which of the two statements an answer carries — `StatementDto.report`. */
export type StatementKind = 'BALANCE_SHEET' | 'INCOME_STATEMENT'

/**
 * What one line of a statement is — `StatementRowDto.kind`.
 *
 * <p>`GROSS` is the one kind that is not an account and not a position: the four figures of OR
 * Art. 959b Abs. 2 Ziff. 7–9 name expense and income together and have to be printed gross, so
 * their two halves are always shown — while account lines are shown only where somebody asked
 * for them.
 */
export type StatementRowKind =
  | 'GROUP'
  | 'POSITION'
  | 'ACCOUNT'
  | 'GROSS'
  | 'SUBTOTAL'
  | 'TOTAL'
  | 'CONTROL'

/** What a note above a statement is about — `StatementNoteDto.kind`. */
export type StatementNoteKind =
  | 'NO_POSTING_START'
  | 'UNPOSTED_DOCUMENTS'
  | 'UNPOSTED_BANK_TRANSACTIONS'
  | 'NO_ANNUAL_ACCOUNTS'
  | 'PRIOR_YEAR_MISSING'
  | 'INTERIM'
  | 'DRAFTS'
  | 'MODULE_OFF_PERIOD'
  | 'INVENTORY_NO_CHANGE'

/**
 * One line of a balance sheet or an income statement — `StatementRowDto`.
 *
 * <p><b>Every amount is already the display amount and is signed.</b> The screen adds a column
 * and never works out a sign: the one place a sign is decided is `StatementBuilder` in the
 * backend, so screen, printout and CSV cannot drift apart.
 */
export type StatementRow = {
  kind: StatementRowKind
  /** How deep the line is indented, 0 for the outermost heading. */
  level: number
  /** The position of the minimum breakdown, absent on a heading and on a total. */
  position?: string | null
  label: string
  /** The account behind the line, and what the drill-down into the account sheet is built from. */
  accountId?: number | null
  /** The account number, only on an `ACCOUNT` line. */
  accountNumber?: string | null
  /** Absent on a heading. */
  amount?: number | null
  /** The whole year before, absent where there is none. */
  priorAmount?: number | null
  /** Whether the label carries «(Minusposten)». A labelling fact, never a sign. */
  negativeItem: boolean
  /** Worked out rather than read off accounts: «Saldo der Erfolgsrechnung» under the result. */
  synthetic: boolean
}

/**
 * One sentence above a statement — `StatementNoteDto`.
 *
 * <p>The text is worded in the backend so that the screen and the printout say the same thing;
 * a note only the browser knew would be missing from the paper (GeBüV Art. 6 Abs. 3).
 */
export type StatementNote = {
  kind: StatementNoteKind
  text: string
}

/** What is not in the figures yet, counted over this fiscal year — `StatementDraftsDto`. */
export type StatementDrafts = {
  count: number
  amount: number
}

/** The proof under a balance sheet — `StatementControlDto`. */
export type StatementControl = {
  label: string
  amount: number
  /** Whether it is zero, so the screen colours the line without comparing a decimal. */
  balanced: boolean
}

/**
 * The answer of the balance sheet and of the income statement — `StatementDto`.
 *
 * <p><b>Not paged</b>, and that is the list contract rather than an exception to it: the number
 * of lines is bounded by the position catalogue, and a balance sheet with a second page would be
 * one nobody could add up (ADR-0026).
 *
 * <p><b>It always carries everything</b> — every position, every account line, both columns. The
 * two switches of the screen filter locally; reloading for one of them would recompute the whole
 * aggregation.
 */
export type Statement = {
  report: StatementKind
  fiscalYearId: number
  fiscalYearLabel: string
  startDate: string
  endDate: string
  /** The cut-off day, absent for the whole year. */
  asOf?: string | null
  currency: string
  /** Absent where this is the first fiscal year of the bookkeeping. */
  priorFiscalYearId?: number | null
  priorFiscalYearLabel?: string | null
  drafts: StatementDrafts
  /** Absent on an income statement, whose result line is itself the proof. */
  control?: StatementControl | null
  notes: StatementNote[]
  rows: StatementRow[]
}

/** Where a tenant stands in setting up its bookkeeping — `SetupStateDto.nextStep`. */
export type SetupStep = 'EQUITY_AND_CHART' | 'FISCAL_YEAR' | 'OPENING' | 'DONE'

/**
 * One proposed row of the opening grid — `SuggestedLineDto`.
 *
 * <p>An account and no amount. `fromOpenItems` is true for exactly one row, the receivables
 * account, and the browser fills that one from `GET /open-items/total` — so no edge
 * `accounting → document` comes into being.
 */
export type SuggestedLine = {
  accountId: number
  accountNumber: string
  accountName: string
  fromOpenItems: boolean
}

/**
 * Where a tenant stands in setting up its bookkeeping — `SetupStateDto`.
 *
 * <p>One call and not four: the wizard opens at the first unfinished step, and four requests to
 * work that out would show three steps flickering past before settling on the right one.
 */
export type SetupState = {
  accountCount: number
  /** Absent where no equity layout is chosen yet. */
  equityLayout?: string | null
  /** The year the wizard is about: the one containing today, else the most recent. */
  fiscalYear?: FiscalYear | null
  /** The day the tenant starts keeping books here, absent where it has not been said. */
  postingStartsOn?: string | null
  /** The opening entry of that year, absent where it has none. */
  openingEntry?: Entry | null
  openingSuggestion: SuggestedLine[]
  nextStep: SetupStep
}

/** What `POST /opening-entry` answers — `OpeningEntryOutcomeDto`. */
export type OpeningEntryOutcome = {
  entryId: number
  /** Always there: an opening entry is posted the moment it is written. */
  entryNumber: string
  /** Derived by the server from `posting_starts_on`; the mask has no field for it. */
  bookingDate: string
  /** The opening entry this one replaced, absent where there was none. */
  replacedEntryNumber?: string | null
  /** The counter entry that took the old one out, absent likewise. */
  reversalEntryNumber?: string | null
}

/** What `POST /opening-entry` takes — `OpeningEntryBody`. */
export type OpeningEntryRequest = {
  fiscalYearId: number
  lines: EntryLineRequest[]
  replaceExisting: boolean
  /** Mandatory as soon as `replaceExisting` is set. */
  reason?: string | null
}

/**
 * One captured balance of the year before the changeover — `PriorYearDto.LineDto`.
 *
 * <p>Number and name are the frozen copies of the entry line, not a look-up in today's chart.
 */
export type PriorYearLine = {
  accountId: number
  accountNumber: string
  accountName: string
  /** The debit amount, zero where the credit side is used. */
  debit: number
  /** The credit amount, zero where the debit side is used. */
  credit: number
}

/**
 * What `GET /fiscal-years/{id}/prior-year-balances` answers — `PriorYearDto`.
 *
 * <p><b>`blockedBy` and `notice` are two fields on purpose.</b> The first says why no capture is
 * possible and turns the save button off; the second says what saving would do and turns
 * nothing off. A single field with a severity would make the screen decide from a code which of
 * the two it is holding.
 */
export type PriorYearBalances = {
  /** Whether the year carries figures at all. */
  captured: boolean
  /** The entry they stand in, absent where nothing is captured. */
  entryId?: number | null
  /** Its journal number, absent likewise. */
  entryNumber?: string | null
  /** The day it sits on — the last day of the year — absent where nothing is captured. */
  bookingDate?: string | null
  /** The captured balances, empty where nothing is captured. */
  lines: PriorYearLine[]
  debitTotal: number
  creditTotal: number
  /** Why no capture is possible, absent where one is. */
  blockedBy?: string | null
  /** What saving would do, announced without blocking. */
  notice?: string | null
  /** The journal number the notice speaks of, so the screen can offer a way to look at it. */
  followingYearEntryNumber?: string | null
}

/**
 * What `PUT /fiscal-years/{id}/prior-year-balances` takes — `PriorYearBody`.
 *
 * <p>No booking date and no fiscal year: the day is always the last one of the year being
 * captured and is derived by the server, and the year stands in the path. The lines are the same
 * shape the entry screen sends, tax code field and all — a tax code on these figures is refused
 * by the server with the sentence that says why.
 */
export type PriorYearRequest = {
  lines: EntryLineRequest[]
  /** Whether an opening entry that already stands may be replaced. Left out counts as no. */
  replaceExisting?: boolean
  /** Mandatory as soon as `replaceExisting` is set. */
  reason?: string | null
}

/**
 * One of the ten findings the closing run makes before it writes anything — `ClosingCheckDto`.
 *
 * <p>`step` is a string and not a number: four of the ten are «2a», «3a», «4a» and «7a»,
 * inserted where they belong rather than appended, so a reader of the process document and a
 * reader of the screen count the same way.
 */
export type ClosingCheck = {
  /** «1», «2», «2a», «3», «3a», «4», «4a», «5», «7» or «7a». */
  step: string
  passed: boolean
  /**
   * Whether a failure stops the run.
   *
   * <p>Exactly one of the ten never blocks: the reconciliation against the sub-ledgers, which
   * has its place, its number and its note and no finding — it needs the sum of the open items,
   * and that edge arrives with the document connection.
   */
  blocking: boolean
  /** The finding, in one sentence, ready to be shown. */
  message: string
  /** What to do about it, empty where there is nothing to do. */
  detail: string
}

/** One accrual account with what stands on it — `AccrualAccountDto`. */
export type AccrualAccount = {
  accountNumber: string
  accountName: string
  /** How many posted lines it carries in this year. */
  entryCount: number
  /** What they come to, as an amount without a sign. */
  amount: number
}

/**
 * One account the result may be carried onto — `CarryForwardOptionDto`.
 *
 * <p>Read out of the chart of this tenant and never out of a list of numbers. The account
 * showing the result of the single year is not among them: that one has to start the following
 * year at nil.
 */
export type CarryForwardOption = {
  accountNumber: string
  accountName: string
}

/** The year that follows the one being closed — `FollowingYearDto`. */
export type FollowingYear = {
  label: string
  startDate: string
  endDate: string
  numberYear: number
  /** Whether the tenant already keeps it. Where it does, the run uses it rather than opening one. */
  exists: boolean
  /** Its state, absent where it does not exist yet. */
  status?: FiscalYearStatus | null
}

/**
 * What the close of one fiscal year would do, before anything is written — `ClosingPreviewDto`.
 *
 * <p><b>It names no journal numbers.</b> They are drawn under a row lock at the moment of
 * posting, and naming them here would mean reading a counter that deliberately never leaves the
 * numbering module. What the screen may say is how many lines the entries will carry.
 */
export type ClosingPreview = {
  checks: ClosingCheck[]
  accruals: AccrualAccount[]
  /**
   * The net revenue of the year, for the sentence of OR Art. 958b Abs. 2 beside the confirmation.
   *
   * <p>A tick without a figure beside it is a tick everybody sets. No verdict travels with it:
   * whether a business may keep its books on receipts and payments is a judgement about that
   * business, not a computation over two sums.
   */
  netRevenue: number
  /** The financial income of the year, for the same sentence. */
  financialIncome: number
  /** The result as it stands: positive is a profit. */
  expectedResult: number
  /** How many lines the two closing entries would carry together. */
  closingLineCount: number
  /**
   * How the equity of this tenant is laid out, absent where none is chosen.
   *
   * <p>The last step reads it for the two things the options alone do not say: whether it asks
   * where the result goes — a company never chooses, its carry forward account is 2970 and
   * fixed — and which of the two sentences about the appropriation of the result it prints. A
   * sole proprietorship has no general meeting that could decide one.
   */
  equityLayout?: EquityLayout | null
  /** The account the result would go onto, absent where none is derivable. */
  carryForwardAccount?: string | null
  carryForwardOptions: CarryForwardOption[]
  followingYear: FollowingYear
  /** Whether an opening entry of the following year would be reversed and replaced. */
  replacesOpeningEntry: boolean
  /** How many accounts the carry forward would carry. */
  carriedAccounts: number
  /** Whether anything at all stops the run — worked out in the backend from the ten. */
  blocked: boolean
}

/**
 * What the closing dialog sends — `ClosingBody`.
 *
 * <p>`accrualsConfirmed` is the compulsory click of OR Art. 958b Abs. 1. Without it the run
 * refuses; the preview lets it stand open, because the wizard asks for it one step later.
 */
export type ClosingRequest = {
  accrualsConfirmed: boolean
  /** Where the result goes, absent to take what the tenant picked the last time. */
  carryForwardAccountNumber?: string | null
  /** Whether the sub-ledgers were reconciled by hand; written into the trail beside the click. */
  reconciliationConfirmed?: boolean
}

/** What the closing run wrote — `ClosingResultDto`. */
export type ClosingResult = {
  /** The journal numbers of the closing entries, in the order they were written. */
  entryNumbers: string[]
  /** The carry forward in the following year, absent where the year carried nothing forward. */
  openingEntryNumber?: string | null
  /** The year that was used or opened. */
  followingYearId: number
  carriedAccounts: number
  /** The result of the year: positive is a profit. */
  result: number
  /**
   * The five papers this run filed, in the order they were drawn. The screen fetches each of
   * them under `GET …/accounting/report-archive/{id}`; a count would leave it guessing which
   * rows of the archive belong to this run.
   */
  archivedReportIds: number[]
}

/** One entry the closing run wrote, as the screen names it — `ClosingEntryDto`. */
export type ClosingEntry = {
  /** The entry, so a row can lead into the journal with it opened. */
  entryId: number
  entryNumber: string
  bookingDate: string
  description: string
  /** «JA-2026-1», «JA-2026-2» or «EB-2027». */
  documentReference: string
  /**
   * Whether a counter entry has taken it back — which is what a reopened year looks like. The
   * entry itself stays where it is (OR Art. 958f).
   */
  reversed: boolean
}

/**
 * One line in the trail of a fiscal year — `YearLogDto`.
 *
 * <p>Only ever appended: a database trigger refuses every `UPDATE` on the table behind it, so
 * the rule holds even for a repair script that goes past the application (GeBüV Art. 3).
 */
export type YearLogLine = {
  event: 'STATUS' | 'MODULE_ON' | 'MODULE_OFF' | 'ACCRUALS'
  /** The state that stands after the change; set exactly where `event` is `STATUS`. */
  status?: FiscalYearStatus | null
  /** Why, absent where the move asks for no reason. */
  note?: string | null
  changedAt: string
  /** Who did it, `system` where nobody was logged in. */
  changedBy: string
}

/**
 * What the close of one fiscal year did, and the trail beside it — `ClosingSummaryDto`.
 *
 * <p>Answers for an open year as well, and then names no entries: the screen shows the same page
 * before and after the close, and «noch nicht abgeschlossen» is a state rather than a missing
 * resource.
 */
export type ClosingSummary = {
  fiscalYearId: number
  label: string
  status: FiscalYearStatus
  /**
   * The result of the year: positive is a profit.
   *
   * <p>The same figure before and after the close — before it stands on the income accounts,
   * afterwards on the balance sheet result account.
   */
  result: number
  entries: ClosingEntry[]
  /** The history of the year, newest first. */
  log: YearLogLine[]
}

/** What `POST /reopen` takes — `ReopenBody`. The reason is compulsory. */
export type ReopenRequest = {
  reason: string
}

/** What `POST /reopen` answers — `ReopenResultDto`. */
export type ReopenResult = {
  /**
   * The journal numbers of the counter entries, in the order they were written: the opening
   * entry of the following year first, then the two closing entries — the run backwards.
   */
  entryNumbers: string[]
}

/** What is open in one currency, right now — `OpenItemTotalDto`. */
export type OpenItemTotal = {
  currencyCode: string
  /** Can be negative where an invoice is overpaid — the credit is owed to the customer. */
  openTotal: number
  count: number
}

/** The open holding, one row per currency — `OpenItemTotalsDto`. */
export type OpenItemTotals = {
  rows: OpenItemTotal[]
}

/** What the draft list says about itself, above its rows — `EntryDto.AttentionDto`. */
export type EntryAttention = {
  drafts: number
  draftTotal: number
  /** Absent for a tenant that cannot keep books here at all. */
  currencyCode?: string | null
  /** Absent where nothing is waiting. */
  oldestBookingDate?: string | null
  /** The last locked day; absent where nothing is locked. */
  lockingOn?: string | null
  /** Issued invoices without an entry, from the changeover day to today. */
  unpostedDocuments: number
  /** Bank movements that reached neither an invoice nor an account, over the same window. */
  unpostedBankTransactions: number
  /** The confirmed changeover day; absent while none is. */
  postingStartsOn?: string | null
}

/**
 * What the confirmation dialog for the changeover day reads — `PostingStartProposalDto`.
 *
 * <p>Only a read: the day itself is confirmed through `PUT /settings` and through nothing else
 * (backend ADR-0120).
 */
export type PostingStartProposal = {
  /** The first day after the last month somebody booked by hand. */
  proposedStartsOn: string
  /** The day already confirmed, absent while none is. */
  confirmedStartsOn?: string | null
  /** The collective accounts the documents keep, with the hand entries on each. */
  accounts: HandBookedAccount[]
}

/** One collective account and the hand entries standing on it. */
export type HandBookedAccount = {
  systemKey: string
  accountNumber: string
  accountName: string
  manualEntries: number
  /** The booking date of the latest hand entry, absent where none stands. */
  lastBookingDate?: string | null
  /** The last day of the month that entry belongs to — «bis zum 30.06.2026». */
  bookedUntil?: string | null
}

/**
 * One row of the journal, as `JournalRowDto` sends it.
 *
 * <p>`amount` is the debit sum and, because no unbalanced entry can exist, the credit sum as
 * well. The screen puts the one figure in both columns of the head row.
 */
export type JournalRow = {
  id: number
  entryNumber: string
  bookingDate: string
  entryKind: EntryKind
  source: EntrySource
  description: string
  documentReference: string
  currencyCode: string
  amount: number
  /** Set on a counter entry: what marks the row and what it links back to. */
  reversesEntryId?: number | null
  reversalReason?: string | null
  chainNumber: number
  postedAt: string
  postedBy: string
  lines: EntryLine[]
}

/**
 * Which kind of break a run over the hash chain found — `IntegrityBreakDto.kind`.
 *
 * <p>`CONTENT` means a stored entry no longer matches its own hash — a column was changed
 * underneath the journal. `LINK` means it no longer hangs off its predecessor — an entry was
 * removed, inserted or re-hung.
 */
export type ChainBreakKind = 'CONTENT' | 'LINK'

/**
 * Where the hash chain stopped adding up, as `IntegrityBreakDto` sends it.
 *
 * <p>Only the first one is reported: from there on no statement about the content is worth
 * anything. The journal number and the booking date travel with the chain number because those
 * are the two things a fiduciary can look up (backend ADR-0115).
 */
export type ChainBreak = {
  chainNumber: number
  entryNumber: string
  bookingDate: string
  /**
   * What the fiscal year of the broken entry is called, and absent where that year is no longer
   * there: `AccountingReports.breakOf` looks the label up and hands over nothing when the row is
   * gone. `non_null` inclusion then leaves the field out instead of sending a null, so a reader
   * has to survive both.
   */
  fiscalYearLabel?: string | null
  kind: ChainBreakKind
}

/**
 * A stretch of chain numbers that is not there, as `ChainGapDto` sends it.
 *
 * <p>`afterChainNumber` is `0` where the chain does not start at one.
 */
export type ChainGap = {
  afterChainNumber: number
  beforeChainNumber: number
  missingCount: number
}

/**
 * What a run over the hash chain found, as `IntegrityReportDto` sends it.
 *
 * <p><b>A break and a gap travel apart.</b> A break means a stored entry no longer matches its
 * hash, a gap means a chain number is missing — the two call for different questions, and one
 * field covering both would be useless (backend ADR-0115).
 *
 * <p><b>There is no ready-made sentence in here.</b> The screen builds its own wording out of
 * these figures, because what it has to show in the bad case says what the reader must *not* do
 * (backend ADR-0126).
 *
 * <p>A tenant that has never posted answers `intact` with `postedEntries: 0` and no chain
 * numbers. That is not a finding.
 */
export type ChainIntegrity = {
  checkedAt: string
  checkedBy: string
  /** How many posted entries were walked — all of them, never a sample. */
  postedEntries: number
  firstChainNumber?: number | null
  lastChainNumber?: number | null
  intact: boolean
  firstBreak?: ChainBreak | null
  /** How many entries stand from the break to the end; `0` where there is none. */
  affectedEntries: number
  gaps: ChainGap[]
  /** How long the run took, journal and seals together. */
  durationMillis: number
  /**
   * The head of the journal chain — what the tenant records outside (backend ADR-0115). Absent
   * where nothing is posted.
   */
  lastChainHash?: string | null
  /** What the same run found on the seal chain over the bank statement files (backend ADR-0197). */
  seals: SealChainReport
}

/** What kind of voucher a seal covers — `SealChainReportDto` sends it by name. */
export type EvidenceKind = 'BANK_STATEMENT_FILE'

/**
 * Where the seal chain stopped adding up, as `SealBreakDto` sends it.
 *
 * <p>Only the first one is reported, as on the journal. It names the file the broken seal
 * covers, because that is what the reader can open and pass on.
 */
export type SealBreak = {
  chainNumber: number
  evidenceKind: EvidenceKind
  /** The import the seal covers — for a bank statement the id its detail page opens with. */
  evidenceId: number
  sealedAt: string
  kind: ChainBreakKind
}

/**
 * A sealed file whose bytes no longer match its seal, as `DifferingEvidenceDto` sends it.
 *
 * <p>`CHANGED` where the bytes add up to something else, `MISSING` where the file is gone.
 * Every one is reported, not only the first: the seal of each still stands, so each one is a
 * finding of its own.
 */
export type DifferingEvidence = {
  chainNumber: number
  evidenceKind: EvidenceKind
  evidenceId: number
  /** The file name; absent where the file is gone. */
  label?: string | null
  receivedAt: string
  sealedAt: string
  difference: 'CHANGED' | 'MISSING'
}

/**
 * What a run over the seal chain found, as `SealChainReportDto` sends it (backend ADR-0197).
 *
 * <p><b>Three findings travel apart:</b> a broken seal, a missing one (a gap) and a file that
 * differs from its intact seal. `intact` covers all three. A tenant without bank statement files
 * answers `checkedSeals: 0` and no numbers — not a finding.
 */
export type SealChainReport = {
  checkedSeals: number
  firstChainNumber?: number | null
  lastChainNumber?: number | null
  /** The head of the seal chain, recorded outside beside the head of the journal. */
  lastChainHash?: string | null
  intact: boolean
  firstBreak?: SealBreak | null
  affectedSeals: number
  gaps: ChainGap[]
  differingEvidence: DifferingEvidence[]
}

/**
 * The four things the access log records — `AccessLogRowDto.action`.
 *
 * <p>Four and only four: the archive export, the printout, the reach into the archive and the
 * run over the chain. Not every look at a screen — a log over that would be a system for
 * watching how employees behave at work, and Art. 26 Abs. 1 ArGV 3 forbids those (backend
 * ADR-0126).
 */
export type AccessAction = 'EXPORT' | 'PRINT' | 'ARCHIVE_READ' | 'INTEGRITY_CHECK'

/**
 * The five papers by the name the access log stores — `AccessLogRowDto.report`.
 *
 * <p><b>Not {@link AccountingReport}.</b> That one is the key an endpoint takes
 * (`balance-sheet`); this one is the enum name in the column (`BALANCE_SHEET`), and it is what
 * stays the same for ten years.
 */
export type AccessLogReport =
  | 'BALANCE_SHEET'
  | 'INCOME_STATEMENT'
  | 'TRIAL_BALANCE'
  | 'JOURNAL'
  | 'ACCOUNT_SHEETS'

/** Whether a logged access had anything to report — `AccessLogRowDto.outcome`. */
export type AccessOutcome = 'OK' | 'FINDING'

/**
 * One line of the access log, as `AccessLogRowDto` sends it.
 *
 * <p><b>Every catalogue travels twice: as the stored value and as the German wording.</b> The
 * value is what a filter and a sort are built on; the wording is what a reader sees. So the
 * screen shows `actionLabel`, `reportLabel` and `outcomeLabel` and never translates a value of
 * its own — a second table would be the second place the wording drifts.
 */
export type AccessLogRow = {
  id: number
  accessedAt: string
  accessedBy: string
  action: AccessAction
  /** The action in German, for example «Aus dem Archiv geholt». */
  actionLabel: string
  /** Absent for an export and for a chain run. */
  report?: AccessLogReport | null
  reportLabel?: string | null
  /** Frozen when the line was written; absent on a chain run, which spans every year. */
  fiscalYearLabel?: string | null
  outcome: AccessOutcome
  outcomeLabel: string
  /** The finding in plain German, absent where there is none. */
  detail?: string | null
  /** How many entries the run walked; absent off the run. */
  checkedCount?: number | null
  /** How long it took; absent off the run. */
  durationMillis?: number | null
  /** Whether the module was switched on at that moment. */
  moduleActive: boolean
}

/** Where a filed paper came from — `ArchivedReportDto.origin`. */
export type ArchiveOrigin = 'CLOSING' | 'MANUAL'

/**
 * One filed accounting paper, as `ArchivedReportDto` sends it.
 *
 * <p><b>Without the bytes.</b> A fiscal year closed twice holds ten papers of some sixteen
 * megabytes; whoever draws a list wants none of them and fetches the one that is clicked from
 * `GET /report-archive/{id}`.
 */
export type ArchivedReport = {
  /** The address the bytes are fetched under. */
  id: number
  /** The same five keys `/print/{report}` and `/pdf/{report}` take. */
  report: AccountingReport
  origin: ArchiveOrigin
  /** Which close it belongs to, counting from 1; absent on a paper filed by hand. */
  closingNumber?: number | null
  /** What is printed at its head, for example «Bilanz». */
  title: string
  /** The day the figures are about. */
  asOfDate: string
  /** The language it was laid out in. */
  languageCode: string
  /** How big the file is, so a list can say so before anybody clicks. */
  byteCount: number
  /** Checksum over the bytes, hex in lower case. */
  sha256: string
  /** How many rows the paper draws — the figure in its own foot. */
  entryCount: number
  /**
   * The highest chain number among the posted entries the paper shows — those of its fiscal
   * year booked on or before its cut-off day — and absent where that stretch holds none. Not the
   * tenant's highest: the closing run posts the opening entry of the following year before it
   * files the papers of the closed one, and that link stands on none of their sheets.
   */
  lastChainNumber?: number | null
  createdAt: string
  /** Who filed it, `system` where the run had nobody signed in. */
  createdBy: string
}

/**
 * What `POST /report-archive` takes to file one paper by hand — `ArchiveReportBody`.
 *
 * <p>Three fields and no fourth: no `withAccounts`, no `hideEmpty`, no `accountId` and no
 * language. Filed is the statutory presentation in the language of the tenant, never a view of
 * it (backend ADR-0125).
 */
export type ArchiveReportRequest = {
  report: AccountingReport
  fiscalYearId: number
  /** Cut-off day for an interim evaluation, absent for the whole year. */
  asOf?: string | null
}

/**
 * One line as the entry screen sends it.
 *
 * <p>Five fields, and the screen has no more: no currency, no rate and no line number. The
 * lines are numbered 1..n in the order they arrive (backend ADR-0114).
 */
export type EntryLineRequest = {
  accountId: number
  debit?: number | null
  credit?: number | null
  text?: string | null
  taxCodeId?: number | null
}

/**
 * What the entry screen sends to store or change a draft.
 *
 * <p>Neither the currency nor the fiscal year is in here: the year follows from the booking
 * date and the currency from the accounting settings.
 */
export type EntryRequest = {
  bookingDate: string
  /** Left out counts as `NORMAL`, and only that one is written in this stage. */
  entryKind?: EntryKind
  description: string
  documentReference: string
  lines: EntryLineRequest[]
}

/** What the reversal dialog sends. The booking date left out means the day of the original. */
export type ReversalRequest = {
  reversalReason: string
  bookingDate?: string
}

/** What became of one entry in a posting run. */
export type PostOutcome = 'POSTED' | 'SKIPPED' | 'FAILED'

/** One line of the three result lists of a posting run. */
export type PostRunOutcome = {
  entryId: number
  outcome: PostOutcome
  /** The journal number it was given; absent unless it was posted. */
  entryNumber?: string | null
  /** Why it was skipped or what went wrong; absent on a posted entry. */
  message?: string | null
}

/**
 * What a posting run did, as `PostRunResultDto` sends it.
 *
 * <p>Three lists and not a count: a run opens one transaction per entry, so «5 verbucht» is
 * never the whole story (backend ADR-0102, ADR-0109).
 */
export type PostRunResult = {
  posted: PostRunOutcome[]
  skipped: PostRunOutcome[]
  failed: PostRunOutcome[]
}

/** One entry a run would leave alone, with the sentence saying why. */
export type PostRunBlocked = {
  entryId: number
  reason: string
}

/**
 * What a run would do, before anything is written.
 *
 * <p>`firstNumber` and `lastNumber` are **always** absent in this stage: naming them would mean
 * reading the counter of `numbering`, and that counter never leaves that module. The dialog
 * therefore names no number range (backend ADR-0114, frontend ADR-0045).
 */
export type PostRunPreview = {
  postable: number[]
  blocked: PostRunBlocked[]
  firstNumber?: string | null
  lastNumber?: string | null
}

// --- die Buchungsvorlage und der Textvorschlag (Modul accounting, backend ADR-0114) --------

/** Which column of an entry a template line puts its amount in. */
export type EntrySide = 'DEBIT' | 'CREDIT'

/**
 * One line of a posting template or of a text suggestion, as `EntryTemplateLineDto` sends it.
 *
 * <p>One shape for both, because both are read against **today's** chart of accounts: a
 * template stores nothing but the account number and has id, name and `postable` worked out on
 * reading, a suggestion is read through the account id of the entry it comes from.
 */
export type EntryTemplateLine = {
  /** Absent where a template names a number the chart no longer holds. */
  accountId?: number | null
  accountNumber: string
  /** Absent where the account is gone. */
  accountName?: string | null
  side: EntrySide
  /** Absent where the template was saved without amounts. A proposal, never a value. */
  amount?: number | null
  taxCodeId?: number | null
  taxCode?: string | null
  /** Absent to fall back to the entry text. */
  text?: string | null
  /** Whether an entry may be posted here by hand. False where the account is gone. */
  postable: boolean
}

/**
 * One posting template, as `EntryTemplateDto` sends it.
 *
 * <p>`version` is what the row stood at when it was read, and it goes back out with every
 * `PUT`. It is the only type of this application that carries one: the optimistic lock of this
 * table is kept by hand, so the client has no other way of knowing the number (backend
 * ADR-0114).
 */
export type EntryTemplate = {
  id: number
  name: string
  /** The hint line under the name in the menu. Absent where none was given. */
  description?: string | null
  /** What the entry text is prefilled with. Absent where the template carries none. */
  entryDescription?: string | null
  documentReference?: string | null
  carriesAmounts: boolean
  sortOrder: number
  version: number
  lines: EntryTemplateLine[]
  /**
   * What stands in the way of applying it, in finished German sentences — «Konto 6105 gibt es
   * in Ihrem Kontenplan nicht mehr.» Always there, usually empty. Sentences and not codes: the
   * screen shows a ⚠ and the sentence, and a code would have to be worded a second time.
   */
  problems: string[]
}

/** What has been posted under a text like this before, as `EntrySuggestionDto` sends it. */
export type EntrySuggestion = {
  text: string
  /** How many posted entries carry it. What was booked eleven times stands above one. */
  useCount: number
  lastBookedOn: string
  /** The lines of the newest posted entry with that text. */
  lines: EntryTemplateLine[]
}

/**
 * One line as the two template dialogs send it.
 *
 * <p>No account id: a template stores the **number**, and the server resolves everything else.
 * An id whose account was deleted would be an orphan saying nothing; «6000» stays readable.
 */
export type EntryTemplateLineRequest = {
  accountNumber: string
  side: EntrySide
  amount?: number | null
  taxCode?: string | null
  text?: string | null
}

/**
 * What the two template dialogs send, for a `POST` as well as for a `PUT`.
 *
 * <p>`sortOrder` and `version` are ignored on a `POST` — a new template is appended — and both
 * are required on a `PUT`.
 */
export type EntryTemplateRequest = {
  name: string
  description?: string | null
  sortOrder?: number | null
  version?: number | null
  entryDescription?: string | null
  documentReference?: string | null
  lines: EntryTemplateLineRequest[]
}

/** Where a project stands, as the backend `ProjectStatus` spells it. */
export type ProjectStatus = 'OPEN' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED'

/**
 * A project, as `ProjectDto` of the backend sends it.
 *
 * <p>The names arrive already read from the partner and user modules. A name is absent when
 * the thing it names is gone — a contact person removed at the customer — while the id stays,
 * so a screen can tell «nobody chosen» from «chosen, but gone».
 */
export type Project = {
  id: number
  projectNumber: string
  name: string
  /** The customer; `null` for an internal project, which has none (backend ADR-0211). */
  partnerId: number | null
  customerName?: string | null
  contactPersonId?: number | null
  contactPersonName?: string | null
  responsibleUserId?: number | null
  responsibleName?: string | null
  /** ISO date, `yyyy-mm-dd`. */
  startDate?: string | null
  /** ISO date, `yyyy-mm-dd`. */
  endDate?: string | null
  description?: string | null
  status: ProjectStatus
  createdAt?: string | null
  createdBy?: string | null
  changedAt?: string | null
  changedBy?: string | null
  version?: number | null
  /** How far it is through its phases; absent for a project without any (backend ADR-0217). */
  phases?: ProjectPhaseProgress | null
}

/** How far a project is through its phases (`ProjectDto.Phases`). */
export type ProjectPhaseProgress = {
  /** The first phase that is not completed; absent when every one is. */
  currentName?: string | null
  completed: number
  total: number
}

/** One phase of a project (`ProjectPhaseDto`), in the order of the project. */
export type ProjectPhase = {
  id: number
  name: string
  /** ISO date, `yyyy-mm-dd`. */
  startDate?: string | null
  /** ISO date, `yyyy-mm-dd`. */
  endDate?: string | null
  /** When it was completed; absent while it is open. A date never completes it. */
  completedAt?: string | null
  /** The first one that is not completed, as the backend works it out. */
  current: boolean
  /** Not completed and its end lies before today in Zurich, by the backend's count. */
  overdue: boolean
  lockVersion: number
}

/** What adding or changing a phase sends (`ProjectPhaseRequest`); a new one has no version. */
export type ProjectPhaseRequest = {
  name: string
  startDate: string | null
  endDate: string | null
  lockVersion: number | null
}

/** Completing or opening a phase again, on the state that was seen (`ProjectPhaseStateRequest`). */
export type ProjectPhaseStateRequest = { lockVersion: number }

/** Every phase of the project, in the new order (`ProjectPhaseOrderRequest`). */
export type ProjectPhaseOrderRequest = { phaseIds: number[] }

/** What the project form sends, for a `POST` as well as for a `PUT` (`ProjectRequest`). */
export type ProjectRequest = {
  name: string
  /** `null` for an internal project; it then has no contact person either. */
  partnerId: number | null
  contactPersonId: number | null
  responsibleUserId: number | null
  startDate: string | null
  endDate: string | null
  description: string | null
}

/** A customer a project can be written for (`ProjectCustomer`). */
export type ProjectCustomer = {
  partnerId: number
  partnerNumber?: string | null
  name: string
}

/** A contact person at the customer of a project (`ProjectContact`). */
export type ProjectContact = {
  contactId: number
  name: string
}

/** A user who can be made responsible for a project (`ProjectResponsible`). */
export type ProjectResponsible = {
  userId: number
  name: string
  /** `false` once the account was deactivated; such a user cannot be chosen anew. */
  active: boolean
}

/** How often a contract position is billed, as the backend `BillingInterval` spells it. */
export type BillingInterval = 'MONTHLY' | 'QUARTERLY' | 'YEARLY'

/** The unit of a notice period, as the backend `NoticePeriodUnit` spells it. */
export type NoticePeriodUnit = 'DAYS' | 'WEEKS' | 'MONTHS'

/**
 * The time a contract position includes per period, as `ContractIncludedTimeDto` sends it:
 * «enthält je Monat 0:30 Support». The one exception to values only: the service is named by
 * id, its number and name are copied (backend ADR-0176).
 */
export type ContractIncludedTime = {
  /** Minutes per period of the position. */
  minutes: number
  /** The service; sent back unchanged when the position is changed. */
  productId: number
  /** Its number as copied onto the contract; absent where it has none. */
  productNumber?: string | null
  /** Its name as copied onto the contract. */
  productName: string
}

/** What the contract form sends for the time a position includes (`ContractIncludedTimeRequest`). */
export type ContractIncludedTimeRequest = {
  minutes: number
  productId: number
}

/** A service the time of a position can be included for (`ContractService`): active, in hours. */
export type ContractService = {
  productId: number
  productNumber?: string | null
  name: string
}

/**
 * Something a contract lists at 0.00 in another VAT category than the positions that pay for it
 * (`VatCategoryWarningDto`). A warning only: one rate for all of it holds for an ancillary
 * service, a whole supply or under the 70/30 rule, which the Treuhänder judges (backend ADR-0192).
 */
export type ContractVatCategoryWarning = {
  /** The position; `null` for one that is not stored yet. */
  positionKey: string | null
  title: string
  /**
   * `POSITION` for the category of the inclusive position, `SERVICE` for the one of the service
   * whose time the position includes.
   */
  source: 'POSITION' | 'SERVICE'
  /** The code of the category that differs. */
  vatCategory: string
  /** The codes of the categories of the positions that pay, in the order they first appear. */
  paidCategories: string[]
  /** The warning in a sentence, as the mask shows it. */
  message: string
}

/** The answer of `POST …/contracts/vat-category-check` (`VatCategoryCheckDto`). */
export type ContractVatCategoryCheck = {
  /** In the order of the positions; empty where nothing differs. */
  warnings: ContractVatCategoryWarning[]
}

/**
 * Where the time a contract position includes stands in the period running today
 * (`IncludedTimeStandingDto`, `GET /time-tracking/included-time`). Text only, no traffic light
 * (backend ADR-0146, ADR-0176).
 */
export type ContractIncludedTimeStanding = {
  contractId: number
  contractNumber: string
  positionKey: string
  positionTitle: string
  productId: number
  productNumber?: string | null
  productName: string
  /** ISO date of the first day of the period. */
  periodStart: string
  /** ISO date of its last day; the last day of the contract when it ends within the period. */
  periodEnd: string
  /** What the period includes. */
  minutes: number
  /** What billings used of it, on drafts or invoices that still stand. */
  usedMinutes: number
  /**
   * Open billable time of the customer with the service in the period, not billed yet. Absent for
   * a reader with neither `TIME_READ` nor `TIME_WRITE`: with one person working for the customer,
   * it is that person's time (OR Art. 328b, backend ADR-0176).
   */
  openMinutes?: number | null
}

/**
 * One position of a contract, as `ContractPositionDto` sends it.
 *
 * <p>Values only: product number and text are what the catalogue said when the position was
 * written, nothing points back at the product (backend ADR-0144). The time it includes is the
 * one exception (backend ADR-0176).
 */
export type ContractPosition = {
  /** Stays the same while the position is changed; sent back unchanged. */
  positionKey: string
  title: string
  productNumber?: string | null
  description?: string | null
  quantity: number
  unitPrice: number
  currency: string
  priceIncludesVat: boolean
  vatCategory: VatCategory
  interval: BillingInterval
  /** Quantity times price for one interval, rounded to the rappen by the backend. */
  amount: number
  /** The time each period includes; absent for none. */
  includedTime?: ContractIncludedTime | null
  /**
   * Whether the position has no price of its own because another one pays for it; with a service
   * its quantity in hours is the time each period includes (backend ADR-0180).
   */
  inclusive?: boolean
}

/**
 * A metric of the fixed service level catalogue (backend `SlaMetric`): availability, response
 * and resolution time, service hours, recovery point and recovery time objective.
 */
export type SlaMetric =
  | 'AVAILABILITY'
  | 'RESPONSE_TIME'
  | 'RESOLUTION_TIME'
  | 'SERVICE_HOURS'
  | 'RECOVERY_POINT_OBJECTIVE'
  | 'RECOVERY_TIME_OBJECTIVE'

/** The unit of a service level target (backend `SlaUnit`). */
export type SlaUnit = 'PERCENT' | 'MINUTES' | 'HOURS' | 'DAYS' | 'BUSINESS_DAYS' | 'HOURS_PER_WEEK'

/**
 * One service level value of a contract, as `ContractSlaValueDto` sends it. A value of the
 * contract, never a measurement: the application measures nothing (backend ADR-0146).
 */
export type ContractSlaValue = {
  metric: SlaMetric
  /** The agreed target, up to three decimals. */
  targetValue: number
  unit: SlaUnit
  description?: string | null
}

/** One service level value as the contract form sends it (`ContractSlaValueRequest`). */
export type ContractSlaValueRequest = {
  metric: SlaMetric
  targetValue: number
  unit: SlaUnit
  description: string | null
}

/** What the positions of one interval come to together (`ContractTotalDto`). */
export type ContractTotal = {
  interval: BillingInterval
  amount: number
}

/**
 * Where a contract stands (backend `ContractStatus`): drafted, in force, or ended. It runs
 * through them in this order and never back (backend ADR-0145).
 */
export type ContractStatus = 'DRAFT' | 'ACTIVE' | 'ENDED'

/** Why a contract ended, a code of the fixed catalogue (backend `ContractEndReason`). */
export type ContractEndReason =
  | 'TERMINATED_BY_CUSTOMER'
  | 'TERMINATED_BY_TENANT'
  | 'MUTUAL_AGREEMENT'
  | 'TERM_EXPIRED'
  | 'REPLACED'

/**
 * A contract, as `ContractDto` of the backend sends it.
 *
 * <p>Name and town of the customer are the copy on the contract, taken on every save, not the
 * partner as it is today (backend ADR-0144).
 */
export type Contract = {
  id: number
  contractNumber: string
  title: string
  partnerId: number
  customerName: string
  customerTown?: string | null
  /** ISO date, `yyyy-mm-dd`. */
  startDate: string
  /** ISO date, `yyyy-mm-dd`; absent for an open ended contract. */
  endDate?: string | null
  noticePeriodAmount?: number | null
  noticePeriodUnit?: NoticePeriodUnit | null
  note?: string | null
  /** The one currency of all positions; absent without positions. */
  currency?: string | null
  status: ContractStatus
  /** The version the agreed values stand for; absent for a draft. */
  currentVersionNo?: number | null
  /** ISO date, the last day it runs after it was ended; absent unless ended. */
  endedOn?: string | null
  endReason?: ContractEndReason | null
  positions: ContractPosition[]
  /** The sum per interval, monthly first; an interval without positions is missing. */
  totals: ContractTotal[]
  /** The service level values, in the order shown. */
  slaValues: ContractSlaValue[]
  createdAt?: string | null
  createdBy?: string | null
  changedAt?: string | null
  changedBy?: string | null
  /** Optimistic locking; not a contract version. */
  lockVersion?: number | null
}

/** One position as the contract form sends it (`ContractPositionRequest`). */
export type ContractPositionRequest = {
  /** The stored position, `null` for a new one. */
  positionKey: string | null
  title: string
  productNumber: string | null
  description: string | null
  quantity: number
  unitPrice: number
  currency: string
  priceIncludesVat: boolean
  vatCategory: string
  interval: BillingInterval
  /** The time each period includes; left out for none. */
  includedTime?: ContractIncludedTimeRequest
  /** Sent only for a position without a price of its own (backend ADR-0180). */
  inclusive?: true
}

/** What the contract form sends, for a `POST` as well as for a `PUT` (`ContractRequest`). */
export type ContractRequest = {
  title: string
  partnerId: number
  startDate: string
  endDate: string | null
  noticePeriodAmount: number | null
  noticePeriodUnit: NoticePeriodUnit | null
  note: string | null
  positions: ContractPositionRequest[]
  slaValues: ContractSlaValueRequest[]
  /** On a `PUT`, the `lockVersion` the change was made to; ignored on a `POST`. */
  lockVersion: number | null
  /** On a `PUT` of an active contract that changes what was agreed: the day it holds from. */
  validFrom: string | null
}

/** What the end dialog sends (`ContractEndRequest`). */
export type ContractEndRequest = {
  /** ISO date, the last day the contract runs. */
  endedOn: string
  reason: ContractEndReason
}

/**
 * One version of a contract, as `ContractVersionDto` sends it: what was agreed from one day
 * on. Read only; there is no way to change one (backend ADR-0145).
 */
export type ContractVersion = {
  versionNo: number
  /** ISO date the version holds from. */
  validFrom: string
  title: string
  partnerId: number
  customerName: string
  customerTown?: string | null
  startDate: string
  endDate?: string | null
  noticePeriodAmount?: number | null
  noticePeriodUnit?: NoticePeriodUnit | null
  currency?: string | null
  positions: ContractPosition[]
  totals: ContractTotal[]
  /** The service level values as this version holds them. */
  slaValues: ContractSlaValue[]
  createdAt?: string | null
  createdBy?: string | null
}

/** One step of a contract from one status to the next (`ContractStatusChangeDto`). */
export type ContractStatusChange = {
  fromStatus: ContractStatus
  toStatus: ContractStatus
  changedAt?: string | null
  changedBy?: string | null
}

/** A customer a contract can be made with (`ContractCustomer`). */
export type ContractCustomer = {
  partnerId: number
  partnerNumber?: string | null
  name: string
}

// --- subscription run (backend ADR-0147) -------------------------------------------

/** Why the subscription run leaves a period unbilled, as `SkipReason` spells it. */
export type SubscriptionSkipReason =
  | 'CONTRACT_DRAFT'
  | 'CONTRACT_ENDED'
  | 'PARTIAL_PERIOD'
  | 'ALREADY_BILLED'
  | 'OVERLAPS_BILLED'
  | 'TAX_LIABILITY_STARTS'
  | 'NO_VAT_RATE'
  | 'SPLIT_NOT_POSSIBLE'
  /** Collecting, no collecting draft in the currency of the contract, and no rate to write one. */
  | 'NEEDS_EXCHANGE_RATE'
  /** Only positions without a price are due: no invoice over 0.00 is written (backend ADR-0180). */
  | 'ONLY_INCLUSIVE'

/**
 * One line of the draft a position becomes (`PlannedPartDto`): the whole period when the rate
 * holds throughout, one span per rate when it changes within the period (backend ADR-0150).
 */
export type SubscriptionPlannedPart = {
  /** ISO date, first day of supply of the line. */
  periodStart: string
  /** ISO date, last day of supply of the line. */
  periodEnd: string
  /** Calendar days of the line, both ends included. */
  days: number
  /** Its share of the agreed amount, to the rappen. */
  amount: number
  /** The percentage on these days; absent for a tenant without VAT or a category without one. */
  vatRate?: number | null
  /** The second line of its description on the draft; absent for an unsplit period. */
  shareText?: string | null
}

/** One position due for one period (`PlannedLineDto`). */
export type SubscriptionPlannedLine = {
  positionKey: string
  title: string
  /** ISO date, first day of the period. */
  periodStart: string
  /** ISO date, last day of the period. */
  periodEnd: string
  quantity: number
  unitPrice: number
  priceIncludesVat: boolean
  vatCategory: string
  /** Quantity times price, rounded to the rappen; gross when the price includes VAT. */
  amount: number
  /** The lines it becomes on the draft, in order: more than one when the rate changes. */
  parts: SubscriptionPlannedPart[]
  /** Whether the draft lists it without a price, because another position pays for it. */
  inclusive?: boolean
  /** The unit the quantity counts in, `HOUR` for inclusive time; absent for the default unit. */
  unitCode?: string | null
}

/** A period the run leaves unbilled, with the sentence saying why (`SkippedPeriodDto`). */
export type SubscriptionSkippedPeriod = {
  contractId: number
  contractNumber: string
  positionKey: string
  title: string
  periodStart: string
  periodEnd: string
  reason: SubscriptionSkipReason
  message: string
  /** The draft or invoice that billed the period already, where there is one. */
  documentId?: number | null
}

/** One contract in the preview (`ContractPlanDto`). */
export type SubscriptionContractPlan = {
  contractId: number
  contractNumber: string
  title: string
  /** The customer the draft is written for: the one of the version the lines come from. */
  partnerId: number
  customerName: string
  status: ContractStatus
  /** The version the lines come from; absent when nothing is due. */
  versionNo?: number | null
  /**
   * Contract number and version: the header text of its own draft, or the title of its section in
   * a collecting draft; absent when nothing is due.
   */
  invoiceText?: string | null
  currency?: string | null
  total: number
  /** The same without VAT, as the draft will split its lines (backend ADR-0178). */
  totalNet: number
  lines: SubscriptionPlannedLine[]
  skipped: SubscriptionSkippedPeriod[]
  notices: string[]
}

/** The billing months since the first run that no run covers (`MissingRunMonthsDto`). */
export type SubscriptionMissingRunMonths = {
  /** The months, `yyyy-MM`, oldest first; empty when nothing is missing. */
  months: string[]
}

/** A sum in one currency (`CurrencyTotalDto`). */
export type SubscriptionCurrencyTotal = {
  currency: string
  amount: number
}

/**
 * One collecting draft a collecting run would fill: the contracts of one customer in one currency
 * (`CollectingDraftDto`, backend ADR-0173).
 */
export type SubscriptionCollectingDraft = {
  partnerId: number
  customerName: string
  currency: string
  /** The header text a new draft gets, «Monatsrechnung November 2026». */
  headerText: string
  /** The collecting draft that is there already; absent when the run would write a new one. */
  documentId?: number | null
  /**
   * Whether the run cannot write this draft for want of an exchange rate: none is there and the
   * currency is not the bookkeeping one. The run then skips its contracts, they stay due, and it
   * is no invoice (backend ADR-0178).
   */
  needsExchangeRate: boolean
  lineCount: number
  /** What its contracts come to as agreed. */
  total: number
  /** The same without VAT, as the draft will split the lines. */
  totalNet: number
  /** Its contracts in the order of their sections; their lines stand in `contracts`. */
  contractIds: number[]
  /** For example a second invoice in a second currency, or a missing exchange rate. */
  notices: string[]
}

/** What a run for one billing month would do (`SubscriptionPreviewDto`). */
export type SubscriptionPreview = {
  /** The billing month, `yyyy-MM`. */
  month: string
  /** Whether the tenant is registered for VAT; without it no price says anything about VAT. */
  vatLiable: boolean
  /** Whether the run collects per customer and currency (backend ADR-0173). */
  collect: boolean
  /** Drafts the run would fill: one per contract, or one per customer and currency collecting. */
  invoiceCount: number
  lineCount: number
  skippedCount: number
  totals: SubscriptionCurrencyTotal[]
  contracts: SubscriptionContractPlan[]
  /** The collecting drafts; empty when the run does not collect. */
  drafts: SubscriptionCollectingDraft[]
}

/**
 * One contract the run billed: a draft of its own, or a section of a collecting draft
 * (`CreatedInvoiceDto`).
 */
export type SubscriptionCreatedInvoice = {
  contractId: number
  contractNumber: string
  customerName: string
  /** The draft; the contracts of one collecting draft share it. */
  documentId: number
  versionNo: number
  lineCount: number
  currency: string
  /** The total of the draft once the contract is on it; for a collecting draft its total so far. */
  totalGross: number
  /** Whether the contract wrote the draft rather than going into one that was there. */
  newDraft: boolean
}

/** A contract whose draft could not be written; nothing of it was kept (`FailedContractDto`). */
export type SubscriptionFailedContract = {
  contractId: number
  contractNumber: string
  customerName: string
  message: string
}

/** A sentence about one contract (`ContractNoticeDto`). */
export type SubscriptionNotice = {
  contractId: number
  contractNumber: string
  message: string
}

/**
 * What starts a run (`SubscriptionRunRequest`). The month alone is the run as it always was: a
 * draft per contract, for every customer.
 */
export type SubscriptionRunRequest = {
  /** The billing month, `yyyy-MM`. */
  month: string
  /** Whether each contract goes into the collecting draft of its customer (backend ADR-0173). */
  collect?: boolean
  /** The customers to bill, at most 1'000; absent or empty for every customer. */
  partnerIds?: number[]
  /**
   * The date of every draft the run writes, `yyyy-mm-dd`; absent for today. A collecting draft
   * that is there keeps its own (backend ADR-0178).
   */
  invoiceDate?: string
}

/** What a run did, in three lists and the notices (`SubscriptionRunResultDto`). */
export type SubscriptionRunResult = {
  runId: number
  month: string
  created: SubscriptionCreatedInvoice[]
  skipped: SubscriptionSkippedPeriod[]
  failed: SubscriptionFailedContract[]
  notices: SubscriptionNotice[]
}

/**
 * A contract version that reaches into a period the run billed earlier, still open
 * (`BilledChangeNoticeDto`, backend issue #120, ADR-0154).
 */
export type SubscriptionBilledChangeNotice = {
  id: number
  contractId: number
  contractNumber: string
  versionNo: number
  /** `yyyy-MM-dd`, the day the version holds from */
  validFrom: string
  positionTitle: string
  /** `yyyy-MM-dd` */
  periodStart: string
  /** `yyyy-MM-dd` */
  periodEnd: string
  billedVersionNo: number
}

/** The reasons of the catalogue an acknowledgement takes (`AcknowledgementReason`). */
export type SubscriptionAcknowledgementReason =
  | 'CORRECTION_ISSUED'
  | 'NO_CORRECTION_NEEDED'
  | 'OTHER'

/** The body that acknowledges a notice (`BilledChangeAcknowledgementRequest`). */
export type SubscriptionAcknowledgementBody = {
  reason: SubscriptionAcknowledgementReason
  note?: string
}

// --- time tracking (backend ADR-0160) -----------------------------------------------

/**
 * Where a time entry stands, as `TimeEntryState` of the backend spells it. Worked out by the
 * backend from the active billing row, never stored (backend ADR-0163).
 *
 * <p>`IN_DRAFT` stands on an invoice draft, `BILLED` on an issued invoice; both can only be read.
 * Each state needs one label and one tone in `lib/timetracking.ts`, and the compiler asks for both.
 */
export type TimeEntryState = 'OPEN' | 'IN_DRAFT' | 'BILLED' | 'NOT_BILLABLE'

/**
 * One time entry with the names of what it refers to (`TimeEntryDto`).
 *
 * <p>A name is absent when the thing it names no longer exists, while the id stays, so a screen
 * can tell «nothing chosen» from «chosen, but gone».
 */
export type TimeEntry = {
  id: number
  userId: number
  /** Absent where the tenant does not know the user any more. */
  userName?: string | null
  /** ISO date, `yyyy-mm-dd`. */
  workDate: string
  /** As measured, 1 to 1440. */
  durationMinutes: number
  /** `HH:mm`, absent without a range. */
  startTime?: string | null
  /** `HH:mm`, absent without a range; `00:00` is midnight at the end of the day. */
  endTime?: string | null
  projectId?: number | null
  projectNumber?: string | null
  projectName?: string | null
  /** The customer; with a project the one of the project. */
  partnerId?: number | null
  customerName?: string | null
  /** The service, a product of the type service. */
  productId?: number | null
  productNumber?: string | null
  serviceName?: string | null
  /** The ticket; the project is the one of the ticket (backend ADR-0218). */
  ticketId?: number | null
  ticketNumber?: string | null
  ticketTitle?: string | null
  description?: string | null
  billable: boolean
  state: TimeEntryState
  /** `false` while the entry can only be read: billed, or on a project that can only be read. */
  editable: boolean
  /** Why it can only be read; the same sentence a change or a delete is refused with. */
  readOnlyReason?: string | null
  /** The invoice it stands on, a draft or an issued one; absent while it stands on none. */
  documentId?: number | null
  /** The number of that invoice; absent on a draft that was never issued. */
  documentNumber?: string | null
  createdAt?: string | null
  createdBy?: string | null
  changedAt?: string | null
  changedBy?: string | null
  /** The state to send back with a change; a stored entry always has one. */
  lockVersion: number
}

/** The minutes of one day, for the week bar (`DayTotalDto`). */
export type TimeDayTotal = {
  /** ISO date, `yyyy-mm-dd`. */
  date: string
  /** The sum of the entries of the day, 0 for a day without. */
  totalMinutes: number
}

/** The times of one user over a range of days (`TimeSheetDto`). */
export type TimeSheet = {
  userId: number
  /** Absent where the tenant does not know the user any more. */
  userName?: string | null
  from: string
  to: string
  /** The minutes of the whole range; for a week, the week total. */
  totalMinutes: number
  /** One total for every day of the range, days without entries included. */
  days: TimeDayTotal[]
  /** By day, start time and the order they were recorded in. */
  entries: TimeEntry[]
}

/**
 * What the quick line sends, for a `POST` as well as for a `PUT` (`TimeEntryRequest`).
 *
 * <p>The duration comes as `durationMinutes` or as `startTime` and `endTime`. With a project
 * `partnerId` stays out: the customer is the one of the project, set by the server.
 */
export type TimeEntryRequest = {
  workDate: string
  durationMinutes: number | null
  startTime: string | null
  endTime: string | null
  projectId: number | null
  partnerId: number | null
  productId: number | null
  /** Brings its project along; `projectId` then stays empty (backend ADR-0218). */
  ticketId: number | null
  description: string | null
  /** `null` for the default: yes with a customer, no without. A `PUT` always says it. */
  billable: boolean | null
  /** On a `PUT`, the state the change was made to; ignored on a `POST`. */
  lockVersion?: number | null
}

/**
 * A project, a customer or a ticket time can be recorded on (`TargetChoice`): one list for one
 * picker.
 *
 * <p>A project names its customer, because an entry on a project is an entry for that customer.
 * An internal project names none, and time on it is never billable (backend ADR-0211).
 */
export type TimeTargetChoice = {
  kind: 'PROJECT' | 'CUSTOMER' | 'TICKET'
  /** Absent for a customer, and for a ticket without a project. */
  projectId?: number | null
  projectNumber?: string | null
  projectName?: string | null
  /** The customer; for a project the customer of the project, `null` for an internal one. */
  partnerId: number | null
  /** Only for a customer. */
  partnerNumber?: string | null
  /** Absent where the customer no longer exists. */
  customerName?: string | null
  /** The ticket, only for one; project and customer are then those of the ticket. */
  ticketId?: number | null
  ticketNumber?: string | null
  /** Written for the team; the screen suggests it as the text of the time, to be read first. */
  ticketTitle?: string | null
  /** Done or discarded. It takes time all the same: work is often written down afterwards. */
  ticketClosed?: boolean
}

/**
 * The time on a ticket and whether it takes more (`TicketTimeDto`), for the ticket mask.
 */
export type TicketTimeSum = {
  ticketId: number
  /** Recorded minutes; a running stopwatch does not count yet. */
  minutes: number
  /** True for the minutes of everybody (`TIME_READ`), false for one's own. */
  everybody: boolean
  takesTime: boolean
  /** Why it takes no new time, ready to be shown. */
  refusal?: string | null
  /** The ticket as the quick line offers it; absent where its project is gone. */
  target?: TimeTargetChoice | null
}

/** A service a time entry can name (`ServiceChoice`). */
export type TimeServiceChoice = {
  productId: number
  productNumber?: string | null
  name: string
}

/** A user of the tenant whose times can be looked at (`Colleague`). */
export type TimeColleague = {
  userId: number
  name: string
  /** `false` once the account was deactivated; the times stay. */
  active: boolean
}

/**
 * One chip «Zuletzt» (`RecentTarget`): a combination of project, customer and service recorded
 * on lately. Every part may be missing; none at all is internal time.
 */
export type TimeRecentTarget = {
  projectId?: number | null
  projectNumber?: string | null
  projectName?: string | null
  /** For a project, the customer the project names today. */
  partnerId?: number | null
  customerName?: string | null
  productId?: number | null
  productNumber?: string | null
  serviceName?: string | null
}

/**
 * The running stopwatch of the signed in user (`RunningTimerDto`, backend ADR-0161).
 *
 * <p>The screen counts on from `startedAt` itself; `elapsedMinutes` and the three flags say how
 * long it ran when the answer was made. A name is absent when the thing it names no longer
 * exists, while its id stays.
 */
export type RunningTimer = {
  id: number
  userId: number
  /** ISO instant, to the second; the stop counts the real seconds from here. */
  startedAt: string
  projectId?: number | null
  projectNumber?: string | null
  projectName?: string | null
  /** The customer; with a project the one of the project. */
  partnerId?: number | null
  customerName?: string | null
  /** The service, a product of the type service. */
  productId?: number | null
  productNumber?: string | null
  serviceName?: string | null
  /** The ticket; the project is the one of the ticket (backend ADR-0218). */
  ticketId?: number | null
  ticketNumber?: string | null
  ticketTitle?: string | null
  description?: string | null
  billable: boolean
  /** Whole minutes since the start, when the answer was made. */
  elapsedMinutes: number
  /** True from twelve hours on: the screen shows `notice` before it stops. */
  longRunning: boolean
  /** True after more than 24 hours: stopping needs the real end. */
  endRequired: boolean
  /** The sentence to show before stopping; absent before twelve hours. */
  notice?: string | null
  /** The state to send back with a change. */
  lockVersion: number
}

/**
 * The answer to a start of the stopwatch and to «Fortsetzen» (`TimerStartDto`).
 *
 * <p>`started` is false when another device started one at the same moment; `timer` is then
 * that one. `stoppedEntries` are what the stopwatch that ran before was turned into.
 */
export type TimerStart = {
  timer: RunningTimer
  started: boolean
  /** The earliest first; empty when no stopwatch ran. */
  stoppedEntries: TimeEntry[]
}

/**
 * What starts the stopwatch (`TimerRequest`). Every field may be left out; `{}` starts it on
 * internal time. With a project `partnerId` stays out: the customer is the project's.
 */
export type TimerRequest = {
  projectId?: number
  partnerId?: number
  productId?: number
  /** Brings its project along (backend ADR-0218). */
  ticketId?: number
  description?: string
  /** Left out for the default: yes with a customer, no without. */
  billable?: boolean
}

/**
 * What changes the running stopwatch (`TimerChangeRequest`).
 *
 * <p>A field left out is cleared, not kept — except `startedAt`, which left out keeps the start.
 */
export type TimerChangeRequest = TimerRequest & {
  /** The new start, an ISO instant not after now. */
  startedAt?: string
  /** The state of the stopwatch the change was made to, as read. */
  lockVersion: number
}

/** What may go with a stop (`TimerStopRequest`); empty stops it now. */
export type TimerStopRequest = {
  /** The real end as an ISO instant, after the start and not after now. */
  correctedEnd?: string
}

// --- time tracking: terms and summaries (backend ADR-0162) ---------------------------

/**
 * How the time on a project is billed (`BillingMode`). A project nobody set terms for is billed
 * `BY_EFFORT`.
 */
export type BillingMode = 'BY_EFFORT' | 'FIXED_PRICE' | 'NOT_BILLABLE'

/**
 * What the box «verrechenbar» shows for a target, and whether it may be switched on
 * (`BillableDefault`). Names no rate, so whoever only records time may read it.
 */
export type TimeBillableDefault = {
  /** What the box shows before the user touches it. */
  billable: boolean
  /** True when it cannot be switched on: the project is not billed, or the time is internal. */
  locked: boolean
  /** The tooltip of a locked box; absent while it is not locked. */
  lockedReason?: string | null
  /** The billing mode of the project; absent without a project. */
  billingMode?: BillingMode | null
}

/** How the time on a project is billed, as the register «Zeiten» shows it (`ProjectTermsDto`). */
export type ProjectTerms = {
  projectId: number
  billingMode: BillingMode
  /** Per hour, four decimals; absent for none, so the price of the service applies. */
  hourlyRate?: number | null
  /** ISO 4217 code of the rate, the base currency of the tenant; absent exactly without a rate. */
  currency?: string | null
  /** What «verrechenbar» is for a new entry on the project. */
  billableByDefault: boolean
  /** False when a new entry on the project may not be billable. */
  billableAllowed: boolean
  /** How many entries are billable and not billed yet; a change of the mode leaves them. */
  openEntries: number
  /** Absent while nobody saved terms for the project, like the audit fields after it. */
  createdAt?: string | null
  createdBy?: string | null
  changedAt?: string | null
  changedBy?: string | null
  /** The state to send back with a change; absent while nobody saved terms, and then none goes. */
  lockVersion?: number | null
}

/**
 * What changes the terms of a project (`ProjectTermsRequest`). No currency: the server saves the
 * rate in the base currency of the tenant and refuses one that is sent.
 */
export type ProjectTermsRequest = {
  billingMode: BillingMode
  /** Per hour, at most four decimals, not negative; `null` for none. */
  hourlyRate: number | null
  /** As read; left out while the terms were never saved. */
  lockVersion?: number
}

/**
 * The minutes on a project, for a customer or over a filter of the evaluation by state
 * (`TimeSummaryDto`). The four states add up to `totalMinutes`: open, on a draft, invoiced, not
 * billable (backend ADR-0163).
 */
export type TimeSummary = {
  entries: number
  totalMinutes: number
  /** Open, on a draft and invoiced together: the time to be billed, billed already or not. */
  billableMinutes: number
  openEntries: number
  openMinutes: number
  inDraftMinutes: number
  billedMinutes: number
  notBillableMinutes: number
}

/**
 * What the evaluation adds the minutes up by, as the path `/totals/by/{grouping}` spells it
 * (`TimeGrouping`). A week runs by ISO 8601, Monday to Sunday, like the week bar.
 */
export type TimeGrouping =
  | 'user'
  | 'project'
  | 'customer'
  | 'service'
  | 'ticket'
  | 'week'
  | 'month'

/**
 * One row of the evaluation by group (`TimeGroupDto`).
 *
 * <p>A row of a person, project, customer, service or ticket carries `id`; a row without `id` is
 * «ohne Projekt», «ohne Kunde», «ohne Leistung» or «ohne Ticket» and stands last. A row of a week or a month carries
 * `period`, `from` and `to`: the days of it inside the filter, ready to be the range of the
 * next filter (backend ADR-0164).
 */
export type TimeGroup = {
  /** The user, project, customer or service; absent for the row without one and for a period. */
  id?: number | null
  /** The number of the project or the service. */
  number?: string | null
  /** The name of the user, project, customer or service; absent without one or where it is gone. */
  name?: string | null
  /** `2026-W53` for a week, `2028-02` for a month. */
  period?: string | null
  /** The first day of the week or month inside the filter, `yyyy-mm-dd`. */
  from?: string | null
  /** The last day of the week or month inside the filter, `yyyy-mm-dd`. */
  to?: string | null
  totals: TimeSummary
}

/** One row of the table «Standardleistung je Benutzer» (`UserDefaultDto`). */
export type TimeUserDefault = {
  userId: number
  userName: string
  /** False once the account was deactivated. */
  userActive: boolean
  /** The default service; absent for none. */
  productId?: number | null
  productNumber?: string | null
  /** Absent without a default, or where the product is gone. */
  serviceName?: string | null
  /** True while the quick line suggests it; false without one, or for one gone or deactivated. */
  serviceActive: boolean
}

/** What sets or removes the default service of a user (`UserDefaultRequest`). */
export type TimeUserDefaultRequest = {
  /** A product of the type service; `null` removes the default. */
  productId: number | null
}

// --- time tracking: billing (backend ADR-0163) ----------------------------------------

/** How the billed entries become lines of the invoice (`BillingGrouping`). */
export type TimeBillingGrouping = 'BY_SERVICE' | 'BY_ENTRY'

/** Where the rate of a line came from (`RateOrigin`). */
export type TimeRateOrigin =
  | 'PROJECT_RATE'
  | 'CUSTOMER_PRICE'
  | 'PRICE_GROUP'
  | 'DEFAULT_PRICE_GROUP'
  | 'BASE_PRICE'
  /** No rate: the minutes are included in a contract, the line stands at 0.00 (backend ADR-0176). */
  | 'CONTRACT'

/** Why a chosen entry does not go onto the invoice (`BillingSkipReason`). */
export type TimeSkipReason =
  | 'NOT_OPEN'
  | 'PROJECT_NOT_BILLED'
  | 'RATE_CURRENCY'
  | 'UNIT_NOT_HOURS'
  | 'NO_VAT_RATE'
  | 'TAX_LIABILITY_STARTS'

/**
 * One row of the worklist «Abrechnen» (`WorklistLineDto`): a customer without project, or one
 * project, with its open billable time up to the day.
 */
export type TimeWorklistLine = {
  partnerId: number
  /** Absent where the customer no longer exists. */
  customerName?: string | null
  /** Absent for the time of the customer without a project. */
  projectId?: number | null
  projectNumber?: string | null
  projectName?: string | null
  openEntries: number
  /** As measured. */
  openMinutes: number
  /** What an invoice would charge, each entry rounded up to the billing increment. */
  billedMinutes: number
  /** An estimate to the Rappen: the rate of each service on the latest day of its entries. */
  estimatedAmount: number
  /** ISO 4217 code of the estimate. */
  currency: string
  /** ISO date of the oldest open entry. */
  oldestWorkDate: string
}

/**
 * What the screen «Zeiten abrechnen» sends, for the preview and for writing the draft alike
 * (`BillRequest`). No amount, no rate, no minutes: the server works them out every time.
 */
export type TimeBillingRequest = {
  /** The customer; left out with a project, whose customer it is. */
  partnerId?: number
  /** The project; left out to bill the customer with and without projects. */
  projectId?: number
  /** The last day, `yyyy-mm-dd`; left out for today. */
  until?: string
  /** The entries ticked; left out for every open one up to the day. */
  entryIds?: number[]
  /** Left out for `BY_SERVICE`. */
  grouping?: TimeBillingGrouping
  /** An invoice draft of the customer to add to; left out for a new one. */
  documentId?: number
}

/** An open entry in the list with the ticks (`BillingCandidateDto`). */
export type TimeBillingCandidate = {
  entryId: number
  /** ISO date. */
  workDate: string
  userId: number
  /** For this screen only, never on the invoice; absent where the user is gone. */
  userName?: string | null
  projectId?: number | null
  projectNumber?: string | null
  productId?: number | null
  serviceName?: string | null
  /** As measured. */
  durationMinutes: number
  /**
   * What the invoice would charge, rounded up to the increment; for a ticked entry a contract
   * covers, only the rest beyond it.
   */
  billedMinutes: number
  description?: string | null
  /** Whether it was ticked in the request this preview answers. */
  selected: boolean
  /** The minutes of a ticked entry the time of a contract covers, 0 for none. */
  includedMinutes: number
}

/** One line of the preview, as it will stand on the invoice (`BillingLineDto`). */
export type TimeBillingLine = {
  productId: number
  /** The text of the line. */
  serviceName: string
  /** The second line; absent for none. */
  subtitle?: string | null
  /** The entries of the line, one per row; absent for none. */
  note?: string | null
  /** ISO date of the first day. */
  serviceDateFrom: string
  /** ISO date of the last day; absent for one day. */
  serviceDateTo?: string | null
  /** Hours, two decimals. */
  quantity: number
  /** The rate per hour. */
  unitPrice: number
  priceIncludesVat: boolean
  rateOrigin: TimeRateOrigin
  /** The price group of the rate; absent for another origin. */
  priceGroupName?: string | null
  /** In per cent. */
  vatRate: number
  /** Quantity times rate, to the Rappen. */
  amount: number
  entryIds: number[]
  /** The number of the contract the line is included in, at 0.00; absent for a charged line. */
  includedIn?: string | null
}

/**
 * What a billing does with the time a contract includes in one period (`IncludedTimeUseDto`):
 * «0:30 von 0:30 im Vertrag V-00007 enthalten, 0:45 verrechnet» (backend ADR-0176).
 */
export type TimeIncludedTimeUse = {
  contractId: number
  contractNumber: string
  /** The position that includes the time; with the period it tells two uses apart. */
  positionKey: string
  positionTitle: string
  productId: number
  serviceName: string
  /** ISO date of the first day of the period. */
  periodStart: string
  /** ISO date of its last day. */
  periodEnd: string
  /** What the period includes. */
  minutes: number
  /** What billings before this one used — and in a run, the rows of the customer before. */
  usedBeforeMinutes: number
  /** What this billing counts as included. */
  includedMinutes: number
  /** What this billing charges of the same service in the period beyond it. */
  billedMinutes: number
}

/** A chosen entry that does not go onto the invoice (`SkippedEntryDto`). */
export type TimeSkippedEntry = {
  entryId: number
  reason: TimeSkipReason
  /** The reason as a sentence. */
  message: string
}

/** What billing would write; nothing is written (`BillingPreviewDto`). */
export type TimeBillingPreview = {
  partnerId: number
  customerName: string
  /** Absent when billed by customer. */
  projectId?: number | null
  projectNumber?: string | null
  projectName?: string | null
  /** ISO date of the last day. */
  until: string
  grouping: TimeBillingGrouping
  /** The draft the lines would go onto; absent for a new one. */
  documentId?: number | null
  /** Its number; absent unless it was issued once. */
  documentNumber?: string | null
  /** ISO 4217 code of the invoice. */
  currency: string
  /** The language of its texts; absent for none. */
  language?: string | null
  /** 1 for none, else 5, 6, 10, 15 or 30. */
  billingIncrementMinutes: number
  /** The header of a new draft; absent for none. */
  headerText?: string | null
  /** Every open entry up to the day, the ticked ones marked. */
  candidates: TimeBillingCandidate[]
  lines: TimeBillingLine[]
  /** The ticked entries that would not go onto the invoice. */
  skipped: TimeSkippedEntry[]
  /** The sum of the lines this billing writes, as quoted; other lines of a draft are not in it. */
  totalAmount: number
  /** The same without VAT, before a discount on the whole draft. */
  totalNet: number
  /**
   * Whether the tenant is registered for VAT, as the draft takes it. When false the draft charges
   * no VAT, a line shows no rate, and `totalNet` equals `totalAmount`.
   */
  vatLiable: boolean
  /** What the billing does with the time the contracts of the customer include; empty for none. */
  includedTime: TimeIncludedTimeUse[]
}

/** What writing the draft produced (`BillingResultDto`). */
export type TimeBillingResult = {
  documentId: number
  /** True when this billing wrote the draft, false when it added to one. */
  newDraft: boolean
  currency: string
  /** Totals of the whole draft. */
  totalNet: number
  totalVat: number
  totalGross: number
  /** How many lines this billing wrote. */
  lines: number
  billedEntryIds: number[]
  skipped: TimeSkippedEntry[]
}

/** The settings of the time tracking of a tenant (`TimeTrackingSettingsDto`). */
export type TimeTrackingSettings = {
  /** 1 for none, or 5, 6, 10, 15 or 30. */
  billingIncrementMinutes: number
  /** Whether «Meine Zeiten» draws the day target. */
  dayTargetShown: boolean
  /** The day target, 60 to 720; kept while it is not shown. */
  dayTargetMinutes: number
  /** Absent while they were never saved, like `changedBy`. */
  changedAt?: string | null
  changedBy?: string | null
}

/**
 * What changes the settings (`TimeTrackingSettingsRequest`): all three every time, the ones a
 * panel does not change as it read them (#143).
 */
export type TimeTrackingSettingsRequest = {
  billingIncrementMinutes: number
  dayTargetShown: boolean
  dayTargetMinutes: number
}

/** The day target as the own week reads it (`DayTargetDto`, `GET /time-entries/mine/day-target`). */
export type TimeDayTarget = {
  shown: boolean
  /** The target of a working day, 60 to 720. */
  minutes: number
}

/** The entries to take off the invoice draft they stand on (`ReleaseRequest`). */
export type TimeReleaseRequest = {
  entryIds: number[]
}

/** One row of the worklist a billing run is to bill (`BillingRunTargetDto`). */
export type TimeBillingRunTarget = {
  partnerId: number
  /** Absent or `null` for the time of the customer without a project. */
  projectId?: number | null
}

/** What a billing run sends, for its preview and for the run alike (`BillingRunRequest`). */
export type TimeBillingRunRequest = {
  until: string
  targets: TimeBillingRunTarget[]
  /**
   * The month, `yyyy-MM`, whose collecting draft of each customer takes the rows as sections;
   * absent for a new draft per row, as the worklist sends it (backend ADR-0174).
   */
  collectMonth?: string | null
  /**
   * The date of a draft the run writes, `yyyy-mm-dd`; absent for today. A collecting draft that is
   * there keeps its own, and the preview does not read it (backend ADR-0178).
   */
  invoiceDate?: string | null
}

/** What a billing run would write for one row (`BillingRunPreviewLineDto`). */
export type TimeBillingRunPreviewLine = {
  partnerId: number
  projectId?: number | null
  customerName?: string | null
  projectNumber?: string | null
  projectName?: string | null
  /** How many entries would go onto the draft. */
  entries: number
  /** What they would come to without VAT, as quoted. */
  totalNet: number
  currency?: string | null
  /** The open entries that would not go onto it, and why. */
  skipped: TimeSkippedEntry[]
  /** Why the row cannot be billed at all; absent where it can. */
  refusal?: string | null
  /** The collecting draft that is there and would take the row; absent without collecting. */
  documentId?: number | null
  /** Whether the row would write a new draft; collecting, only the first row of a customer does. */
  newDraft: boolean
  /** The header of that new draft, «Monatsrechnung November 2026»; absent where none is written. */
  headerText?: string | null
  /**
   * The title of the section, «Projekt P-00012 Website» or «Weitere Leistungen»; absent without
   * collecting. Formatted text, not plain: a star or backslash of the project name comes escaped
   * («Projekt P-00013 Web\*Shop»), so show it through `markdownLite` like the comment line it becomes.
   */
  sectionTitle?: string | null
  /** What to read before the run, such as a second invoice in another currency. */
  notices: string[]
  /**
   * What the row does with the time the contracts of its customer include, after the rows of the
   * customer before it; empty for none (backend ADR-0176).
   */
  includedTime: TimeIncludedTimeUse[]
  /**
   * The minutes the draft would charge for the entries on it, each rounded up to the increment,
   * beyond what contracts include (backend ADR-0178).
   */
  billedMinutes: number
  /** The minutes of those entries contracts include, at 0.00. */
  includedMinutes: number
}

/** A draft a billing run wrote, or wrote into (`BillingRunResultDto.Created`). */
export type TimeBillingRunCreated = {
  partnerId: number
  projectId?: number | null
  /** The new draft, or the collecting draft the row went into. */
  documentId: number
  /** Whether the row wrote the draft; collecting, the rows of a customer share one. */
  newDraft: boolean
  lines: number
  entries: number
  /** How many open entries of the row did not go onto it. */
  skipped: number
  /** The total of the draft without VAT once the row stands on it. */
  totalNet: number
  currency: string
}

/** A row a billing run left alone or that broke (`BillingRunResultDto.Left`). */
export type TimeBillingRunLeft = {
  partnerId: number
  projectId?: number | null
  message: string
}

/** What a billing run did, in three lists (`BillingRunResultDto`). */
export type TimeBillingRunResult = {
  created: TimeBillingRunCreated[]
  skipped: TimeBillingRunLeft[]
  failed: TimeBillingRunLeft[]
}

// --- the Lieferscheine of a month (backend ADR-0175) -------------------------

/** What the open quantities of one VAT rate come to (`DeliveryNoteBillingPreviewDto.VatShareDto`). */
export type DeliveryNoteVatShare = {
  /** The rate in percent, for example `8.1`. */
  vatRate: number
  net: number
  vat: number
}

/**
 * One open Lieferschein and the collecting draft of the month it would go into
 * (`DeliveryNoteBillingPreviewDto.LineDto`).
 */
export type DeliveryNoteBillingPreviewLine = {
  deliveryNoteId: number
  deliveryNoteNumber: string
  /** The day it was delivered, which is the day of supply of its positions. */
  deliveryDate: string
  partnerId: number
  customerName: string
  /** Its currency; a Lieferschein in another currency gets a collecting draft of its own. */
  currency: string
  /** How many of its positions have something open. */
  openLineCount: number
  /** What the open quantities come to, one row per VAT rate. */
  amounts: DeliveryNoteVatShare[]
  totalNet: number
  totalGross: number
  /** Why the run passes it over — its kind is no predecessor of the invoice; absent where it takes it. */
  refusal?: string | null
  /**
   * The title of its section, «Lieferung vom 07.12.2026, Lieferschein LS-00042». Formatted text:
   * a star or backslash of the number comes escaped, so show it through `markdownLite`.
   */
  sectionTitle: string
  /** The collecting draft that is there and would take it; absent when there is none yet. */
  documentId?: number | null
  /** Whether it would write that draft: only the first of a customer and currency without one. */
  newDraft: boolean
  /** The header of that new draft, «Monatsrechnung November 2026»; absent where none is written. */
  headerText?: string | null
  /** What to read before the run, such as a second invoice in another currency. */
  notices: string[]
}

/** A customer the preview could not read (`DeliveryNoteBillingPreviewDto.FailureDto`). */
export type DeliveryNoteBillingPreviewFailure = {
  partnerId: number
  message: string
}

/** What a run over the Lieferscheine of a month would write (`DeliveryNoteBillingPreviewDto`). */
export type DeliveryNoteBillingPreview = {
  /** `yyyy-MM`. */
  month: string
  /** The last delivery date that counts; without one asked for, the end of the month. */
  until: string
  lines: DeliveryNoteBillingPreviewLine[]
  /** The customers that could not be read, each with the reason; the others are shown all the same. */
  failed: DeliveryNoteBillingPreviewFailure[]
  /** The first delivery date looked at; absent for no lower bound (backend ADR-0178). */
  from?: string | null
  /** How many Lieferscheine before `from` may still have something open; not looked at, 0 without. */
  olderCount: number
}

/** What the run over the Lieferscheine sends (`DeliveryNoteBillingRequest`). */
export type DeliveryNoteBillingRequest = {
  month: string
  /** Absent for the end of the month. */
  until?: string | null
  /** Absent or empty for every customer with an open Lieferschein; at most 1'000. */
  partnerIds?: number[]
  /** Only these; absent or empty for every open one. They narrow the run, never widen it. */
  deliveryNoteIds?: number[]
  /** The first delivery date that counts, `yyyy-mm-dd`; absent for no lower bound (backend ADR-0178). */
  from?: string | null
  /** The date of a new collecting draft, `yyyy-mm-dd`; absent for today. One that is there keeps its own. */
  invoiceDate?: string | null
}

/** A Lieferschein written as a section (`DeliveryNoteBillingResultDto.WrittenDto`). */
export type DeliveryNoteBillingWritten = {
  deliveryNoteId: number
  deliveryNoteNumber: string
  partnerId: number
  /** The collecting draft it went into; the Lieferscheine of a customer and currency share one. */
  documentId: number
  newDraft: boolean
  lineCount: number
  currency: string
  /** The running total of the draft with VAT once it stands on it. */
  totalGross: number
}

/**
 * A Lieferschein the run left alone or that broke, or a customer that broke as a whole
 * (`DeliveryNoteBillingResultDto.LeftDto`).
 */
export type DeliveryNoteBillingLeft = {
  /** Absent for a customer that broke before any of his Lieferscheine was read. */
  deliveryNoteId?: number | null
  deliveryNoteNumber?: string | null
  partnerId?: number | null
  message: string
}

/** What a run over the Lieferscheine did, in three lists (`DeliveryNoteBillingResultDto`). */
export type DeliveryNoteBillingResult = {
  written: DeliveryNoteBillingWritten[]
  skipped: DeliveryNoteBillingLeft[]
  failed: DeliveryNoteBillingLeft[]
}

/** What the run that issues invoice drafts would do with one document (backend ADR-0179). */
export type InvoiceFinaliseOutlook = 'ISSUE' | 'SKIP' | 'REFUSE'

/** One document of the selection, before issuing (`InvoiceFinaliseRunPreviewDto.LineDto`). */
export type InvoiceFinalisePreviewLine = {
  documentId: number
  /** Absent for a draft that never carried a number. */
  documentNumber?: string | null
  /** Absent for a document that does not exist. */
  partnerId?: number | null
  recipientName?: string | null
  /** The date it is issued with: issuing does not change it. */
  documentDate?: string | null
  currency?: string | null
  totalGross?: number | null
  /** The rate into the bookkeeping currency; absent in that currency. */
  exchangeRate?: number | null
  exchangeRateDate?: string | null
  outlook: InvoiceFinaliseOutlook
  /** Why it is skipped or refused; absent for one that would be issued. */
  reason?: string | null
  /** What to look at before issuing, such as the rate of a foreign currency. */
  notices: string[]
  /** What is probably wrong although nothing blocks it: positions of a reversed document. */
  warnings: string[]
  /** Whether the invoice is reversed: skipped like an issued one, but nothing of it to send. */
  cancelled: boolean
}

/** The drafts of one currency that would be issued (`InvoiceFinaliseRunPreviewDto.TotalDto`). */
export type InvoiceFinaliseTotal = {
  currency: string
  count: number
  totalGross: number
}

/**
 * The drafts of one currency issued at one rate of the ESTV
 * (`InvoiceFinaliseRunPreviewDto.RateDto`, backend ADR-0189).
 */
export type InvoiceFinaliseRateGroup = {
  currency: string
  exchangeRateKind: VatExchangeRateMethod
  /** The day of the rate: the invoice date, or the first of its month for the monthly average. */
  rateDate: string
  /** How many drafts of the selection. */
  count: number
  /** How many of them carry a rate of another day, and are refused without a rate for the group. */
  needingRate: number
  /** The rate the drafts carry, where they all carry the same one; absent where they differ. */
  draftRate?: number | null
  /** The rate given for the group with the request; absent where none was given. */
  exchangeRate?: number | null
  suggestedRate?: number | null
  /** Where the suggestion comes from, in words: «wie RE-2026-0412». */
  suggestionOrigin?: string | null
}

/** What issuing a selection of invoice drafts would do (`InvoiceFinaliseRunPreviewDto`). */
export type InvoiceFinalisePreview = {
  lines: InvoiceFinalisePreviewLine[]
  totals: InvoiceFinaliseTotal[]
  /** One group per currency, kind and day of rate, in the order they first appear. */
  rates: InvoiceFinaliseRateGroup[]
}

/** The drafts to issue, or to send, in the order their numbers follow. */
export type InvoiceRunRequest = {
  documentIds: number[]
}

/** One rate of the ESTV given for a group of drafts (`InvoiceFinaliseRunRequest.Rate`). */
export type InvoiceFinaliseRate = {
  currency: string
  exchangeRateKind: VatExchangeRateMethod
  rateDate: string
  exchangeRate: number
}

/** The drafts to issue with the rates given for them; `rates` left out for none (ADR-0189). */
export type InvoiceFinaliseRunRequest = InvoiceRunRequest & {
  rates?: InvoiceFinaliseRate[]
}

/** An invoice the run issued (`InvoiceFinaliseRunResultDto.IssuedDto`). */
export type InvoiceFinaliseIssued = {
  documentId: number
  documentNumber: string
  partnerId: number
  recipientName?: string | null
  documentDate: string
  currency: string
  totalGross: number
}

/** A document the run skipped or that the issuing refused (`InvoiceFinaliseRunResultDto.LeftDto`). */
export type InvoiceFinaliseLeft = {
  documentId: number
  documentNumber?: string | null
  partnerId?: number | null
  recipientName?: string | null
  message: string
  /** Whether the invoice is reversed: nothing of it is to be sent. */
  cancelled: boolean
}

/** What issuing a selection of invoice drafts did, in three lists (`InvoiceFinaliseRunResultDto`). */
export type InvoiceFinaliseResult = {
  issued: InvoiceFinaliseIssued[]
  skipped: InvoiceFinaliseLeft[]
  failed: InvoiceFinaliseLeft[]
}

/** What the run that sends invoices by mail would do with one of them (backend ADR-0179). */
export type InvoiceMailOutlook = 'MAIL' | 'NO_ADDRESS' | 'SKIP' | 'REFUSE'

/** One invoice of the selection, before sending (`DocumentBatchMailPreviewDto.LineDto`). */
export type InvoiceMailPreviewLine = {
  documentId: number
  documentNumber?: string | null
  recipientName?: string | null
  /** The address it would go to; absent where there is none. */
  recipientEmail?: string | null
  /** The language of the invoice, which picks the covering text. */
  language?: string | null
  outlook: InvoiceMailOutlook
  /** Why it would not be mailed; absent for one that would. */
  reason?: string | null
}

/** Who a selection of invoices would go to by mail (`DocumentBatchMailPreviewDto`). */
export type InvoiceMailPreview = {
  lines: InvoiceMailPreviewLine[]
}

/** An invoice put into the outbox (`DocumentBatchMailResultDto.QueuedDto`). */
export type InvoiceMailQueued = {
  documentId: number
  documentNumber: string
  recipientName?: string | null
  recipient: string
  language?: string | null
  messageId: number
}

/** An invoice that did not go into the outbox (`DocumentBatchMailResultDto.LeftDto`). */
export type InvoiceMailLeft = {
  documentId: number
  documentNumber?: string | null
  recipientName?: string | null
  message: string
}

/** What sending a selection of invoices did, in four lists (`DocumentBatchMailResultDto`). */
export type InvoiceMailResult = {
  queued: InvoiceMailQueued[]
  /** To be printed and posted. */
  withoutAddress: InvoiceMailLeft[]
  /** A message about it is in the outbox already, waiting or sent. */
  skipped: InvoiceMailLeft[]
  failed: InvoiceMailLeft[]
}

/** Where a ticket stands, as the backend `TicketStatus` spells it; the last two are closed. */
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE' | 'DISCARDED'

/** What kind of work a ticket is, as the backend `TicketType` spells it. */
export type TicketType = 'TASK' | 'BUG' | 'WISH'

/** How urgent a ticket is, as the backend `TicketPriority` spells it. */
export type TicketPriority = 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW'

/** One ticket as a list shows it (`TicketRowDto`). */
export type TicketRow = {
  id: number
  ticketNumber: string
  title: string
  type: TicketType
  status: TicketStatus
  priority: TicketPriority
  /** Whom it is for: the customer of its project, or its own; absent on an internal project. */
  partnerId?: number | null
  customerName?: string | null
  /** Absent for a ticket without one (backend ADR-0222). */
  projectId?: number | null
  /** Absent once the project is gone. */
  projectNumber?: string | null
  projectName?: string | null
  /** The phase of the project it stands in; absent for none (backend ADR-0217). */
  phaseId?: number | null
  phaseName?: string | null
  /** Who takes care of it; absent for nobody. */
  assigneeUserId?: number | null
  assigneeName?: string | null
  /** `false` for a person who was deactivated and still has the ticket. */
  assigneeActive: boolean
  /** ISO date, `yyyy-mm-dd`. */
  dueDate?: string | null
  /** The backend's answer, by the day in Zurich; the browser never counts days itself. */
  overdue: boolean
  /** When it was done or discarded; absent while it is open. */
  closedAt?: string | null
  /** `false` on an archived project, whose tickets can only be read. */
  editable: boolean
  /** How many items of its checklist are ticked, and how many there are; 0 for no checklist. */
  checklistDone: number
  checklistTotal: number
  commentCount: number
  /** How many files hang on it. */
  attachmentCount: number
  lockVersion: number
}

/** A file on a ticket, without its bytes (`TicketAttachmentDto`, backend ADR-0219). */
export type TicketAttachment = {
  id: number
  fileName: string
  /** What the backend found in the bytes, never what a browser said. */
  mediaType: string
  sizeBytes: number
  uploadedByUserId: number
  /** Absent once the user is gone. */
  uploadedByName?: string | null
  /** ISO instant. */
  uploadedAt: string
}

/** One ticket as its own mask shows it (`TicketDto`). */
export type Ticket = TicketRow & {
  /** Small Markdown, see `lib/markdownLite`. */
  description?: string | null
  reporterUserId: number
  reporterName?: string | null
  /** Why it can only be read, in a sentence; absent while it can be changed. */
  readOnlyReason?: string | null
  /** Only a ticket nobody started and nobody commented on can be deleted. */
  deletable: boolean
  checklist: ChecklistItem[]
  createdAt?: string | null
  createdBy?: string | null
  /** Title, fields and list of the ticket; a tick and a comment do not count as a change. */
  changedAt?: string | null
  /** The login name of whoever changed it last. */
  changedBy?: string | null
  /** Their name; absent when it was changed last before the ticket kept who it was. */
  changedByName?: string | null
}

/** One item of the checklist of a ticket (`ChecklistItemDto`). */
export type ChecklistItem = { id: number; text: string; done: boolean }

/** One item as the list is saved: by its id, or without one for a new item. */
export type ChecklistEntry = { id?: number; text: string }

/**
 * Saves the whole checklist in its order (`ChecklistRequest`). It says nothing about the ticks: an
 * item that is named by its id keeps the one it has.
 */
export type ChecklistRequest = { lockVersion: number; items: ChecklistEntry[] }

/** The state a tick asks for (`ChecklistTickRequest`), never «the other one». */
export type ChecklistTickRequest = { done: boolean }

/** A comment on a ticket (`TicketCommentDto`). */
export type TicketComment = {
  id: number
  /** Small Markdown, see `lib/markdownLite`. */
  body: string
  /** When its text was changed; absent while it is the one it was written with. */
  editedAt?: string | null
  lockVersion: number
}

/** What a comment sends (`TicketCommentRequest`); `lockVersion` is `null` for a new one. */
export type TicketCommentRequest = { body: string; lockVersion: number | null }

/** Somebody the timeline of a ticket names. */
export type TicketTimelinePerson = {
  userId: number
  /** Absent once the user is gone. */
  name?: string | null
  active: boolean
}

/** What the history of a ticket keeps: six fields, and the files (`TicketField`). */
export type TicketField =
  | 'STATUS'
  | 'ASSIGNEE'
  | 'PRIORITY'
  | 'DUE_DATE'
  | 'CUSTOMER'
  | 'PROJECT'
  | 'ATTACHMENT'

/** A value the history kept. */
export type TicketFieldValue = {
  /** A status, a priority, an ISO date, the name of a file, or the id of a person, a customer or a
   *  project. */
  code: string
  /** What that person, customer or project is called; absent when it is gone and for the other fields. */
  name?: string | null
  /** `false` for a person who was deactivated. */
  active: boolean
}

/** What changed; a side that is absent stands for nobody, for none, for no date, or for no file. */
export type TicketFieldChange = {
  field: TicketField
  from?: TicketFieldValue | null
  to?: TicketFieldValue | null
}

/** One entry of the timeline of a ticket, oldest first (`TimelineEntryDto`). */
export type TicketTimelineEntry = { at: string; by: TicketTimelinePerson } & (
  | { kind: 'CREATED' }
  | { kind: 'CHANGE'; change: TicketFieldChange }
  | { kind: 'COMMENT'; comment: TicketComment }
)

/** One column of the ticket board (`TicketBoardDto.Column`). */
export type TicketColumn = {
  status: TicketStatus
  /** How many tickets belong into it; more than `tickets` holds when it is cut off. */
  total: number
  /** The first of them, in the order of every ticket list. */
  tickets: TicketRow[]
}

/** The ticket board (`TicketBoardDto`): always its four columns, an empty one included. */
export type TicketBoard = { columns: TicketColumn[] }

/** Which block of «Meine Tickets» a ticket stands in, by its date (`DueGroup`). */
export type MyTicketGroup = 'OVERDUE' | 'TODAY' | 'NEXT_DAYS' | 'LATER' | 'NO_DATE'

/** One ticket of the signed-in user, never a closed one (`MyTicketDto`). */
export type MyTicket = {
  ticket: TicketRow
  /** The backend's answer, by the day in Zurich, like `overdue`. */
  group: MyTicketGroup
  /** Somebody else assigned it, and this user has not opened it since. */
  isNew: boolean
}

/** How much is on the signed-in user's hands (`MyTicketCount`); nothing closed counts. */
export type MyTicketCount = {
  open: number
  overdue: number
  /** Those that are new to them, which is what the menu shows. */
  unseen: number
}

/** Moves a ticket to another status (`TicketStatusRequest`). */
export type TicketStatusRequest = {
  /** Where the screen showed it; when it stands elsewhere by now, the backend answers 409. */
  from: TicketStatus
  to: TicketStatus
}

/** What the ticket form sends, for a `POST` as well as for a `PUT` (`TicketRequest`). */
export type TicketRequest = {
  /** Only without a project: with one it is the customer of the project (backend ADR-0222). */
  partnerId: number | null
  projectId: number | null
  /** A phase of that project, `null` for none; a completed one is refused unless it stays. */
  phaseId: number | null
  title: string
  description: string | null
  type: TicketType
  priority: TicketPriority
  assigneeUserId: number | null
  dueDate: string | null
  /** The state the change was made to; `null` for a new ticket. */
  lockVersion: number | null
}

/** Tickets given to one person, or to nobody (`TicketAssignmentRequest`). */
export type TicketAssignmentRequest = {
  ticketIds: number[]
  assigneeUserId: number | null
}

/** A project a ticket can stand on (`ProjectChoice` of the ticket module). */
export type TicketProjectChoice = {
  projectId: number
  projectNumber: string
  name: string
  /** Whose it is; absent for an internal project. */
  partnerId?: number | null
  customerName?: string | null
  /** `false` for a completed or archived project, which takes no new ticket. */
  takesTickets: boolean
}

/** A customer a ticket can be for (`CustomerChoice` of the ticket module). */
export type TicketCustomerChoice = {
  partnerId: number
  partnerNumber: string
  name: string
  /** `false` for one who was deactivated and gets no new ticket. */
  active: boolean
}

/** A phase a ticket can stand in, or be looked for in (`PhaseChoice`). */
export type TicketPhaseChoice = {
  phaseId: number
  name: string
  /** A completed phase takes no new ticket; those in it stay. */
  completed: boolean
  current: boolean
}

/**
 * How far the tickets of one phase are (`PhaseTotal`); the last row of the answer, without
 * `phaseId` and `name`, counts the tickets without a phase. A discarded ticket counts nowhere.
 */
export type TicketPhaseTotal = {
  phaseId?: number | null
  name?: string | null
  tickets: number
  done: number
}

/** Tickets of one project put into one of its phases, or into none (`TicketPhaseRequest`). */
export type TicketPhaseRequest = { ticketIds: number[]; phaseId: number | null }

/** A person a ticket can be given to (`AssigneeChoice`). */
export type TicketAssignee = {
  userId: number
  name: string
  active: boolean
  /** `false` for somebody who still has tickets and can be given no more. */
  assignable: boolean
}
