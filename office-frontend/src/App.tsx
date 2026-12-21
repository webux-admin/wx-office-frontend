import { Fragment, lazy, Suspense } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAuth } from './auth/RequireAuth'
import { AppShell } from './layout/AppShell'
import { RegisterGroupLayout } from './layout/RegisterGroupLayout'
import { LoadingBlock } from './components/Notice'
import { UnauthorizedError } from './lib/api'
import {
  ACCOUNTING_SETTINGS_PATH,
  CHART_OF_ACCOUNTS_PATH,
  DRAFT_PATH,
  ENTRY_PATH,
  FISCAL_YEARS_PATH,
  ACCOUNTING_ARCHIVE_PATH,
  ACCOUNTING_INTEGRITY_PATH,
  ACCOUNTING_SETUP_PATH,
  ACCOUNT_BALANCE_PATH,
  BALANCE_SHEET_PATH,
  RECONCILIATION_PATH,
  CLOSING_PATH,
  INCOME_STATEMENT_PATH,
  JOURNAL_PATH,
  PRIOR_YEAR_PATH,
  TAX_CODES_PATH,
  WRITE_OFF_ACCOUNTS_PATH,
} from './lib/accounting'
import { firstBasicDataPath } from './lib/basicData'
import { STOCK_AS_OF_PATH } from './lib/inventory'
import { SECURITY_PATH } from './lib/loginPolicy'
import { MODULE_PATH } from './lib/modules'
import { OPEN_ITEM_PATH, WRITE_OFF_RUN_PATH } from './lib/openItem'
import { SUBSCRIPTION_PATH } from './lib/subscription'
import { MONTHLY_INVOICES_PATH } from './lib/monthlyInvoices'
import { MY_TICKETS_PATH } from './lib/myTickets'
import { TICKET_PATH } from './lib/ticket'
import { TIMETRACKING_PATH, TIMETRACKING_SETTINGS_PATH } from './lib/timetracking'
import {
  TIME_BILLING_CUSTOMER_ROUTE,
  TIME_BILLING_PATH,
  TIME_BILLING_PROJECT_ROUTE,
} from './lib/timeBilling'
import {
  STATISTICS_CUSTOMERS_PATH,
  STATISTICS_INVOICES_PATH,
  STATISTICS_PATH,
  STATISTICS_PRODUCTS_PATH,
} from './lib/statistics'
import { TIME_EVALUATION_PATH } from './lib/timeEvaluation'
import { CUSTOMER_CREDIT_PATH } from './lib/customerCredit'
import { PAYMENT_RECEIPT_PATH } from './lib/paymentReceipt'
import {
  BANK_ACCOUNT_PATH,
  BANK_STATEMENT_PATH,
  BANK_TRANSACTION_PATH,
} from './lib/banking'
import { MATCH_RULE_PATH } from './lib/matching'
import { CLEARING_PATH } from './lib/clearing'
import { MAIL_TEMPLATE_PATH, OUTBOX_ACCOUNT_PATH, OUTBOX_PATH } from './lib/outbox'
import { CREDIT_NOTE_KIND, SALES_DOCUMENT_KINDS } from './lib/salesDocument'
import { LoginPage } from './pages/LoginPage'

/**
 * Every screen is its own chunk.
 *
 * <p>Loaded when it is opened, not when the application starts. In development that is the
 * difference between the browser fetching every screen up front and fetching the one someone
 * asked for; in production it splits one large bundle into pieces nobody downloads in vain.
 *
 * <p>The login screen is the exception: it is the first thing an unauthenticated visitor
 * sees, and a chunk for it would only add a round trip before the password field appears.
 */
const AccountingStatePage = lazy(() => import('./pages/AccountingStatePage').then((module) => ({ default: module.AccountingStatePage })))
const EntryPage = lazy(() => import('./pages/EntryPage').then((module) => ({ default: module.EntryPage })))
const EntryDraftPage = lazy(() => import('./pages/EntryDraftPage').then((module) => ({ default: module.EntryDraftPage })))
const JournalPage = lazy(() => import('./pages/JournalPage').then((module) => ({ default: module.JournalPage })))
const AccountBalanceListPage = lazy(() => import('./pages/accounting/AccountBalanceListPage').then((module) => ({ default: module.AccountBalanceListPage })))
const AccountSheetPage = lazy(() => import('./pages/accounting/AccountSheetPage').then((module) => ({ default: module.AccountSheetPage })))
const BalanceSheetPage = lazy(() => import('./pages/BalanceSheetPage').then((module) => ({ default: module.BalanceSheetPage })))
const ClosingPage = lazy(() => import('./pages/ClosingPage').then((module) => ({ default: module.ClosingPage })))
const IncomeStatementPage = lazy(() => import('./pages/IncomeStatementPage').then((module) => ({ default: module.IncomeStatementPage })))
const ReconciliationPage = lazy(() => import('./pages/accounting/ReconciliationPage').then((module) => ({ default: module.ReconciliationPage })))
const AccountingSetupPage = lazy(() => import('./pages/AccountingSetupPage').then((module) => ({ default: module.AccountingSetupPage })))
const AccountingArchivePage = lazy(() => import('./pages/accounting/AccountingArchivePage').then((module) => ({ default: module.AccountingArchivePage })))
const AccountingIntegrityPage = lazy(() => import('./pages/accounting/AccountingIntegrityPage').then((module) => ({ default: module.AccountingIntegrityPage })))
const PriorYearPage = lazy(() => import('./pages/accounting/PriorYearPage').then((module) => ({ default: module.PriorYearPage })))
const ChartOfAccountsPage = lazy(() => import('./pages/ChartOfAccountsPage').then((module) => ({ default: module.ChartOfAccountsPage })))
const FiscalYearPage = lazy(() => import('./pages/FiscalYearPage').then((module) => ({ default: module.FiscalYearPage })))
const TaxCodePage = lazy(() => import('./pages/TaxCodePage').then((module) => ({ default: module.TaxCodePage })))
const WriteOffAccountPage = lazy(() => import('./pages/accounting/WriteOffAccountPage').then((module) => ({ default: module.WriteOffAccountPage })))
const CataloguePage = lazy(() => import('./pages/CataloguePage').then((module) => ({ default: module.CataloguePage })))
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const DocumentTypeListPage = lazy(() => import('./pages/DocumentTypeListPage').then((module) => ({ default: module.DocumentTypeListPage })))
const DocumentTypePage = lazy(() => import('./pages/DocumentTypePage').then((module) => ({ default: module.DocumentTypePage })))
const PrintLayoutListPage = lazy(() => import('./pages/PrintLayoutListPage').then((module) => ({ default: module.PrintLayoutListPage })))
const PrintLayoutPage = lazy(() => import('./pages/PrintLayoutPage').then((module) => ({ default: module.PrintLayoutPage })))
const MasterDataPage = lazy(() => import('./pages/MasterDataPage').then((module) => ({ default: module.MasterDataPage })))
const NumberRangePage = lazy(() => import('./pages/NumberRangePage').then((module) => ({ default: module.NumberRangePage })))
const SalesDocumentListPage = lazy(() => import('./pages/SalesDocumentListPage').then((module) => ({ default: module.SalesDocumentListPage })))
const SalesDocumentPage = lazy(() => import('./pages/SalesDocumentPage').then((module) => ({ default: module.SalesDocumentPage })))
const CreditNotePage = lazy(() => import('./pages/CreditNotePage').then((module) => ({ default: module.CreditNotePage })))
const PartnerListPage = lazy(() => import('./pages/PartnerListPage').then((module) => ({ default: module.PartnerListPage })))
const PartnerPage = lazy(() => import('./pages/PartnerPage').then((module) => ({ default: module.PartnerPage })))
const ProjectListPage = lazy(() => import('./pages/ProjectListPage').then((module) => ({ default: module.ProjectListPage })))
const ProjectPage = lazy(() => import('./pages/ProjectPage').then((module) => ({ default: module.ProjectPage })))
const MyTicketsPage = lazy(() => import('./pages/MyTicketsPage').then((module) => ({ default: module.MyTicketsPage })))
const TicketListPage = lazy(() => import('./pages/TicketListPage').then((module) => ({ default: module.TicketListPage })))
const TicketPage = lazy(() => import('./pages/TicketPage').then((module) => ({ default: module.TicketPage })))
const ContractListPage = lazy(() => import('./pages/ContractListPage').then((module) => ({ default: module.ContractListPage })))
const ContractPage = lazy(() => import('./pages/ContractPage').then((module) => ({ default: module.ContractPage })))
const SubscriptionRunPage = lazy(() => import('./pages/SubscriptionRunPage').then((module) => ({ default: module.SubscriptionRunPage })))
const MonthlyInvoicesPage = lazy(() => import('./pages/MonthlyInvoicesPage').then((module) => ({ default: module.MonthlyInvoicesPage })))
const TimeEntryPage = lazy(() => import('./pages/TimeEntryPage').then((module) => ({ default: module.TimeEntryPage })))
const TimeBillingWorklistPage = lazy(() => import('./pages/TimeBillingWorklistPage').then((module) => ({ default: module.TimeBillingWorklistPage })))
const TimeBillingPage = lazy(() => import('./pages/TimeBillingPage').then((module) => ({ default: module.TimeBillingPage })))
const StatisticsPage = lazy(() => import('./pages/StatisticsPage').then((module) => ({ default: module.StatisticsPage })))
const TimeEvaluationPage = lazy(() => import('./pages/TimeEvaluationPage').then((module) => ({ default: module.TimeEvaluationPage })))
const TimeTrackingSettingsPage = lazy(() => import('./pages/TimeTrackingSettingsPage').then((module) => ({ default: module.TimeTrackingSettingsPage })))
const PaymentTermPage = lazy(() => import('./pages/PaymentTermPage').then((module) => ({ default: module.PaymentTermPage })))
const PriceGroupPage = lazy(() => import('./pages/PriceGroupPage').then((module) => ({ default: module.PriceGroupPage })))
const PriceEntryPage = lazy(() => import('./pages/PriceEntryPage').then((module) => ({ default: module.PriceEntryPage })))
const ProductListPage = lazy(() => import('./pages/ProductListPage').then((module) => ({ default: module.ProductListPage })))
const ProductPage = lazy(() => import('./pages/ProductPage').then((module) => ({ default: module.ProductPage })))
const ProductFreeFieldPage = lazy(() => import('./pages/ProductFreeFieldPage').then((module) => ({ default: module.ProductFreeFieldPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })))
const DunningSettingsPage = lazy(() => import('./pages/DunningSettingsPage').then((module) => ({ default: module.DunningSettingsPage })))
const DunningLevelPage = lazy(() => import('./pages/DunningLevelPage').then((module) => ({ default: module.DunningLevelPage })))
const DunningBlockPage = lazy(() => import('./pages/DunningBlockPage').then((module) => ({ default: module.DunningBlockPage })))
const DunningNoticePage = lazy(() => import('./pages/DunningNoticePage').then((module) => ({ default: module.DunningNoticePage })))
const DunningTextPage = lazy(() => import('./pages/DunningTextPage').then((module) => ({ default: module.DunningTextPage })))
const DunningWorklistPage = lazy(() => import('./pages/DunningWorklistPage').then((module) => ({ default: module.DunningWorklistPage })))
const CustomerCreditPage = lazy(() => import('./pages/CustomerCreditPage').then((module) => ({ default: module.CustomerCreditPage })))
const PaymentReceiptListPage = lazy(() => import('./pages/PaymentReceiptListPage').then((module) => ({ default: module.PaymentReceiptListPage })))
const BankStatementListPage = lazy(() => import('./pages/BankStatementListPage').then((module) => ({ default: module.BankStatementListPage })))
const BankStatementDetailPage = lazy(() => import('./pages/BankStatementDetailPage').then((module) => ({ default: module.BankStatementDetailPage })))
const BankTransactionListPage = lazy(() => import('./pages/BankTransactionListPage').then((module) => ({ default: module.BankTransactionListPage })))
const BankAccountPage = lazy(() => import('./pages/BankAccountPage').then((module) => ({ default: module.BankAccountPage })))
const MatchRulePage = lazy(() => import('./pages/MatchRulePage').then((module) => ({ default: module.MatchRulePage })))
const ClearingPage = lazy(() => import('./pages/ClearingPage').then((module) => ({ default: module.ClearingPage })))
const OpenItemListPage = lazy(() => import('./pages/OpenItemListPage').then((module) => ({ default: module.OpenItemListPage })))
const WriteOffRunPage = lazy(() => import('./pages/WriteOffRunPage').then((module) => ({ default: module.WriteOffRunPage })))
const RolePage = lazy(() => import('./pages/RolePage').then((module) => ({ default: module.RolePage })))
const StockListPage = lazy(() => import('./pages/StockListPage').then((module) => ({ default: module.StockListPage })))
const StockShortageListPage = lazy(() => import('./pages/StockShortageListPage').then((module) => ({ default: module.StockShortageListPage })))
const StockReservationListPage = lazy(() => import('./pages/StockReservationListPage').then((module) => ({ default: module.StockReservationListPage })))
const StocktakeListPage = lazy(() => import('./pages/StocktakeListPage').then((module) => ({ default: module.StocktakeListPage })))
const StocktakePage = lazy(() => import('./pages/StocktakePage').then((module) => ({ default: module.StocktakePage })))
const StockMovementListPage = lazy(() => import('./pages/StockMovementListPage').then((module) => ({ default: module.StockMovementListPage })))
const StockLocationListPage = lazy(() => import('./pages/StockLocationListPage').then((module) => ({ default: module.StockLocationListPage })))
const ModulePage = lazy(() => import('./pages/ModulePage').then((module) => ({ default: module.ModulePage })))
const OutboxAccountPage = lazy(() => import('./pages/OutboxAccountPage').then((module) => ({ default: module.OutboxAccountPage })))
const OutboxListPage = lazy(() => import('./pages/OutboxListPage').then((module) => ({ default: module.OutboxListPage })))
const OutboxTemplatePage = lazy(() => import('./pages/OutboxTemplatePage').then((module) => ({ default: module.OutboxTemplatePage })))
const StockAsOfPage = lazy(() => import('./pages/StockAsOfPage').then((module) => ({ default: module.StockAsOfPage })))
const TenantListPage = lazy(() => import('./pages/TenantListPage').then((module) => ({ default: module.TenantListPage })))
const SecurityPolicyPage = lazy(() => import('./pages/SecurityPolicyPage').then((module) => ({ default: module.SecurityPolicyPage })))
const TenantPage = lazy(() => import('./pages/TenantPage').then((module) => ({ default: module.TenantPage })))
const UserListPage = lazy(() => import('./pages/UserListPage').then((module) => ({ default: module.UserListPage })))
const UserPage = lazy(() => import('./pages/UserPage').then((module) => ({ default: module.UserPage })))
const VatPage = lazy(() => import('./pages/VatPage').then((module) => ({ default: module.VatPage })))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A lost session is not a network hiccup: retrying it only delays the login screen.
      retry: (failureCount, error) => !(error instanceof UnauthorizedError) && failureCount < 2,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
})

/**
 * Routes and the providers they all need.
 *
 * <p>Paths are German, because they are read by the people using the application. Only routes
 * a controller answers exist. A path leading to an empty screen would promise a module that
 * is not there.
 */
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<LoadingBlock label="Maske wird geladen" />}>
            <Routes>
              <Route path="/anmelden" element={<LoginPage />} />

              <Route
                element={
                  <RequireAuth>
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route path="/" element={<DashboardPage />} />

                <Route path="/kunden" element={<PartnerListPage role="customer" />} />
                <Route path="/kunden/:id" element={<PartnerPage role="customer" />} />

                <Route path="/lieferanten" element={<PartnerListPage role="supplier" />} />
                <Route path="/lieferanten/:id" element={<PartnerPage role="supplier" />} />
                <Route path="/projekte" element={<ProjectListPage />} />
                <Route path="/projekte/:id" element={<ProjectPage />} />
                <Route path={`${TICKET_PATH}/:id`} element={<TicketPage />} />
                {/* The billing mask of one project or customer: a detail address, so it gets
                    no register strip, like a mask opened from a list. */}
                <Route
                  path={TIME_BILLING_PROJECT_ROUTE}
                  element={<TimeBillingPage target="PROJECT" />}
                />
                <Route
                  path={TIME_BILLING_CUSTOMER_ROUTE}
                  element={<TimeBillingPage target="CUSTOMER" />}
                />
                <Route path="/vertraege" element={<ContractListPage />} />
                <Route path="/vertraege/:id" element={<ContractPage />} />
                <Route path={SUBSCRIPTION_PATH} element={<SubscriptionRunPage />} />
                <Route path={MONTHLY_INVOICES_PATH} element={<MonthlyInvoicesPage />} />
                <Route path={STATISTICS_PATH} element={<StatisticsPage />} />
                <Route
                  path={STATISTICS_INVOICES_PATH}
                  element={<StatisticsPage register="invoices" />}
                />
                <Route
                  path={STATISTICS_CUSTOMERS_PATH}
                  element={<StatisticsPage register="customers" />}
                />
                <Route
                  path={STATISTICS_PRODUCTS_PATH}
                  element={<StatisticsPage register="products" />}
                />

                <Route path="/produkte" element={<ProductListPage />} />
                <Route path="/produkte/:id" element={<ProductPage />} />


                <Route path="/bestand" element={<StockListPage />} />
                <Route path="/unterdeckung" element={<StockShortageListPage />} />
                <Route path="/reservierungen" element={<StockReservationListPage />} />
                <Route path="/lagerbewegungen" element={<StockMovementListPage />} />
                <Route path="/inventuren" element={<StocktakeListPage />} />
                <Route path="/inventuren/:id" element={<StocktakePage />} />
                {/* The neighbours above write their path out, this one takes it from
                    lib/inventory: the address is already a constant there, and menu and route
                    read the same one so neither can move without the other. */}
                <Route path={STOCK_AS_OF_PATH} element={<StockAsOfPage />} />


                {/* Offerte, Auftrag, Lieferschein and Rechnung share one list and one mask,
                    so their routes come out of the same table the menu is built from. Written
                    out eight times, a fifth kind would be four chances to forget a line. */}
                {SALES_DOCUMENT_KINDS.map((kind) => (
                  <Fragment key={kind.category}>
                    <Route path={kind.path} element={<SalesDocumentListPage kind={kind} />} />
                    <Route path={`${kind.path}/:id`} element={<SalesDocumentPage kind={kind} />} />
                  </Fragment>
                ))}
                {/* The Gutschrift has a mask and no list: it is written from its invoice
                    (backend ADR-0155). */}
                <Route path={`${CREDIT_NOTE_KIND.path}/:id`} element={<CreditNotePage />} />

                {/* Every maintained list is a screen of its own, so it can be linked and
                    bookmarked. The old collective address stays and points at the first one. */}
                <Route
                  path="/auswahllisten"
                  element={<Navigate to={firstBasicDataPath()} replace />}
                />

                <Route path="/feste-werte" element={<CataloguePage />} />
                <Route path="/mehrwertsteuer" element={<VatPage />} />
                <Route path="/belegarten/:id" element={<DocumentTypePage />} />
                <Route path="/druckvorlagen/:id" element={<PrintLayoutPage />} />
                {/* Like the module screen, these take their address from the building block
                    the menu reads, so neither can move without the other. */}
                <Route path={OUTBOX_ACCOUNT_PATH} element={<OutboxAccountPage />} />

                <Route path="/mandanten" element={<TenantListPage />} />
                <Route path={MODULE_PATH} element={<ModulePage />} />
                <Route path="/mandanten/:id" element={<TenantPage />} />

                <Route path="/benutzer" element={<UserListPage />} />
                <Route path="/benutzer/:id" element={<UserPage />} />

                <Route path={SECURITY_PATH} element={<SecurityPolicyPage />} />

                <Route path="/rollen" element={<RolePage />} />
                <Route path={PAYMENT_RECEIPT_PATH} element={<PaymentReceiptListPage />} />
                <Route path={CUSTOMER_CREDIT_PATH} element={<CustomerCreditPage />} />
                <Route path={OPEN_ITEM_PATH} element={<OpenItemListPage />} />
                <Route path={BANK_STATEMENT_PATH} element={<BankStatementListPage />} />
                <Route
                  path={`${BANK_STATEMENT_PATH}/:importId`}
                  element={<BankStatementDetailPage />}
                />
                <Route path={BANK_TRANSACTION_PATH} element={<BankTransactionListPage />} />
                <Route path={BANK_ACCOUNT_PATH} element={<BankAccountPage />} />
                <Route path={MATCH_RULE_PATH} element={<MatchRulePage />} />
                <Route path={CLEARING_PATH} element={<ClearingPage />} />
                <Route path={WRITE_OFF_RUN_PATH} element={<WriteOffRunPage />} />
                {/* The three screens of the group «Buchhaltung». They stand outside
                    `RegisterGroupLayout`: their menu entries are a group, not a folder, and a
                    group carries no register strip (ADR-0031). `/buchhaltung/buchen/:id` is the
                    same mask on a stored draft — a detail address, so it gets no strip either. */}
                <Route path={ENTRY_PATH} element={<EntryPage />} />
                <Route path={`${ENTRY_PATH}/:id`} element={<EntryPage />} />
                <Route path={DRAFT_PATH} element={<EntryDraftPage />} />
                <Route path={JOURNAL_PATH} element={<JournalPage />} />
                <Route path={ACCOUNT_BALANCE_PATH} element={<AccountBalanceListPage />} />
                <Route path="/buchhaltung/konten/:accountId" element={<AccountSheetPage />} />
                <Route path={BALANCE_SHEET_PATH} element={<BalanceSheetPage />} />
                <Route path={INCOME_STATEMENT_PATH} element={<IncomeStatementPage />} />
                <Route path={RECONCILIATION_PATH} element={<ReconciliationPage />} />
                <Route path={CLOSING_PATH} element={<ClosingPage />} />
                {/* The wizard has no menu entry: it is reached from the three empty states of
                    the accounting group and from the fiscal year screen. */}
                <Route path={ACCOUNTING_SETUP_PATH} element={<AccountingSetupPage />} />
                {/* The prior year screen has no menu entry either: it is reached from where the
                    question arises, and by its address with the year named. */}
                <Route path={PRIOR_YEAR_PATH} element={<PriorYearPage />} />
                <Route path={ACCOUNTING_ARCHIVE_PATH} element={<AccountingArchivePage />} />
                {/* The integrity screen has no menu entry either: it is a sub-page of the
                    archive and is reached from the button there. */}
                <Route path={ACCOUNTING_INTEGRITY_PATH} element={<AccountingIntegrityPage />} />
                <Route path="/mahnvorschlag" element={<DunningWorklistPage />} />
                <Route path="/mahnungen" element={<DunningNoticePage />} />
                <Route path="/mahnstopps" element={<DunningBlockPage />} />
                {/* The screens whose menu entry sits in a folder. The folder is their
                    register strip, drawn by the layout above them — no address changes, and
                    a screen that stands in no folder simply gets no strip (ADR-0031).

                    Detail masks stay outside on purpose: /belegarten carries the strip,
                    /belegarten/42 does not. They stand where they always stood; only these
                    fifteen were pulled together, and React Router picks by specificity
                    rather than by order. */}
                <Route element={<RegisterGroupLayout />}>
                  <Route path="/zahlungskonditionen" element={<PaymentTermPage />} />
                  <Route path="/preisgruppen" element={<PriceGroupPage />} />
                  <Route path="/preise-erfassen" element={<PriceEntryPage />} />

                  {/* Ten of the maintained lists sit in one of three folders; three do not,
                      and share this very route. Wrapping it is harmless: the strip is chosen
                      by the address, not by the route. */}
                  <Route path="/basisdaten/:liste" element={<MasterDataPage />} />

                  <Route path="/belegarten" element={<DocumentTypeListPage />} />
                  <Route path="/druckvorlagen" element={<PrintLayoutListPage />} />
                  <Route path="/nummernkreise" element={<NumberRangePage />} />
                  <Route path={OUTBOX_PATH} element={<OutboxListPage />} />
                  <Route path={MAIL_TEMPLATE_PATH} element={<OutboxTemplatePage />} />

                  <Route path="/mahnwesen-einstellungen" element={<DunningSettingsPage />} />
                  <Route path="/mahnstufen" element={<DunningLevelPage />} />
                  <Route path="/mahntexte" element={<DunningTextPage />} />

                  {/* Their menu entries sit in the folder «Buchhaltung», so the folder is their
                      register strip. */}
                  <Route path={CHART_OF_ACCOUNTS_PATH} element={<ChartOfAccountsPage />} />
                  <Route path={TAX_CODES_PATH} element={<TaxCodePage />} />
                  <Route path={WRITE_OFF_ACCOUNTS_PATH} element={<WriteOffAccountPage />} />
                  <Route path={FISCAL_YEARS_PATH} element={<FiscalYearPage />} />
                  <Route path={ACCOUNTING_SETTINGS_PATH} element={<AccountingStatePage />} />

                  {/* «Meine Zeiten» and «Abrechnen» sit in the folder «Zeiten» since #127, and
                      «Auswertung» between them since #128, so the folder is their register
                      strip. */}
                  <Route path={MY_TICKETS_PATH} element={<MyTicketsPage />} />
                  <Route path={TICKET_PATH} element={<TicketListPage />} />
                  <Route path={TIMETRACKING_PATH} element={<TimeEntryPage />} />
                  <Route path={TIME_EVALUATION_PATH} element={<TimeEvaluationPage />} />
                  <Route path={TIME_BILLING_PATH} element={<TimeBillingWorklistPage />} />

                  <Route path="/lagerorte" element={<StockLocationListPage />} />
                  <Route path="/produkt-freifelder" element={<ProductFreeFieldPage />} />
                  <Route path={TIMETRACKING_SETTINGS_PATH} element={<TimeTrackingSettingsPage />} />
                </Route>

                <Route path="/profil" element={<ProfilePage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
