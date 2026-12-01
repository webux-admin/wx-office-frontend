import type {
  DeliveryNoteBillingPreview,
  DeliveryNoteBillingPreviewLine,
  SubscriptionCollectingDraft,
  SubscriptionContractPlan,
  SubscriptionPreview,
  TimeBillingRunPreviewLine,
  TimeIncludedTimeUse,
  TimeWorklistLine,
} from './types'
import type { MonthlyTimePart } from './monthlyInvoices'

/**
 * The month of three customers, as the three previews of the backend answer it — shared by the
 * tests of `monthlyInvoices.ts` and of the screen.
 *
 * <p>Huber has a contract in francs, a Lieferschein in euros and time on a project, part of it in
 * the contract; Keller two Lieferscheine in francs; Muster a contract and time without project.
 */

export const HUBER = 11
export const KELLER = 12
export const MUSTER = 13
export const WEBSITE = 51

/** A contract with one period due, as the subscription preview lists it. */
export function contract(
  overrides: Partial<SubscriptionContractPlan> = {},
): SubscriptionContractPlan {
  return {
    contractId: 5,
    contractNumber: 'V-00007',
    title: 'SLA Basic',
    partnerId: HUBER,
    customerName: 'Bäckerei Huber AG',
    status: 'ACTIVE',
    versionNo: 1,
    invoiceText: 'Vertrag V-00007, Version 1',
    currency: 'CHF',
    total: 150,
    totalNet: 150,
    lines: [
      {
        positionKey: 'k-1',
        title: 'SLA Basic',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        quantity: 1,
        unitPrice: 150,
        priceIncludesVat: false,
        vatCategory: 'STANDARD',
        amount: 150,
        parts: [
          { periodStart: '2026-11-01', periodEnd: '2026-11-30', days: 30, amount: 150, vatRate: 8.1 },
        ],
      },
    ],
    skipped: [],
    notices: [],
    ...overrides,
  }
}

/** The collecting draft a customer's contracts would go into. */
export function subscriptionDraft(
  overrides: Partial<SubscriptionCollectingDraft> = {},
): SubscriptionCollectingDraft {
  return {
    partnerId: HUBER,
    customerName: 'Bäckerei Huber AG',
    currency: 'CHF',
    headerText: 'Monatsrechnung November 2026',
    documentId: null,
    needsExchangeRate: false,
    lineCount: 1,
    total: 150,
    totalNet: 150,
    contractIds: [5],
    notices: [],
    ...overrides,
  }
}

export const SUBSCRIPTION_PREVIEW: SubscriptionPreview = {
  month: '2026-11',
  vatLiable: true,
  collect: true,
  invoiceCount: 2,
  lineCount: 2,
  skippedCount: 0,
  totals: [{ currency: 'CHF', amount: 250 }],
  contracts: [
    contract(),
    contract({
      contractId: 6,
      contractNumber: 'V-00008',
      title: 'Hosting',
      partnerId: MUSTER,
      customerName: 'Muster AG',
      total: 100,
      totalNet: 100,
    }),
  ],
  drafts: [
    subscriptionDraft(),
    subscriptionDraft({
      partnerId: MUSTER,
      customerName: 'Muster AG',
      total: 100,
      totalNet: 100,
      contractIds: [6],
    }),
  ],
}

/** An open Lieferschein, as the preview of the Lieferscheine lists it. */
export function deliveryNote(
  overrides: Partial<DeliveryNoteBillingPreviewLine> = {},
): DeliveryNoteBillingPreviewLine {
  return {
    deliveryNoteId: 42,
    deliveryNoteNumber: 'LS-00042',
    deliveryDate: '2026-11-07',
    partnerId: HUBER,
    customerName: 'Bäckerei Huber AG',
    currency: 'EUR',
    openLineCount: 1,
    amounts: [{ vatRate: 8.1, net: 80, vat: 6.48 }],
    totalNet: 80,
    totalGross: 86.48,
    refusal: null,
    sectionTitle: 'Lieferung vom 07.11.2026, Lieferschein LS-00042',
    documentId: null,
    newDraft: true,
    headerText: 'Monatsrechnung November 2026',
    notices: [],
    ...overrides,
  }
}

export const DELIVERY_NOTE_PREVIEW: DeliveryNoteBillingPreview = {
  month: '2026-11',
  until: '2026-11-30',
  from: '2025-12-01',
  olderCount: 0,
  failed: [],
  lines: [
    deliveryNote(),
    deliveryNote({
      deliveryNoteId: 43,
      deliveryNoteNumber: 'LS-00043',
      partnerId: KELLER,
      customerName: 'Keller GmbH',
      currency: 'CHF',
      totalNet: 200,
      totalGross: 216.2,
    }),
    deliveryNote({
      deliveryNoteId: 44,
      deliveryNoteNumber: 'LS-00044',
      partnerId: KELLER,
      customerName: 'Keller GmbH',
      currency: 'CHF',
      totalNet: 50,
      totalGross: 54.05,
      newDraft: false,
      headerText: null,
    }),
  ],
}

/** What the SLA includes of the time on the website. */
export const INCLUDED_USE: TimeIncludedTimeUse = {
  contractId: 5,
  contractNumber: 'V-00007',
  positionKey: 'k-1',
  positionTitle: 'SLA Basic',
  productId: 31,
  serviceName: 'Support',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  minutes: 30,
  usedBeforeMinutes: 0,
  includedMinutes: 30,
  billedMinutes: 45,
}

/** A row of the worklist. */
export function worklistLine(overrides: Partial<TimeWorklistLine> = {}): TimeWorklistLine {
  return {
    partnerId: HUBER,
    customerName: 'Bäckerei Huber AG',
    projectId: WEBSITE,
    projectNumber: 'P-00012',
    projectName: 'Website',
    openEntries: 2,
    openMinutes: 75,
    billedMinutes: 75,
    estimatedAmount: 187.5,
    currency: 'CHF',
    oldestWorkDate: '2026-11-03',
    ...overrides,
  }
}

/** What a run collecting in the month would write for one row of time. */
export function timeLine(
  overrides: Partial<TimeBillingRunPreviewLine> = {},
): TimeBillingRunPreviewLine {
  return {
    partnerId: HUBER,
    projectId: WEBSITE,
    customerName: 'Bäckerei Huber AG',
    projectNumber: 'P-00012',
    projectName: 'Website',
    entries: 2,
    totalNet: 112.5,
    currency: 'CHF',
    skipped: [],
    refusal: null,
    documentId: null,
    newDraft: false,
    headerText: null,
    sectionTitle: 'Projekt P-00012 Website',
    notices: [],
    includedTime: [INCLUDED_USE],
    billedMinutes: 45,
    includedMinutes: 30,
    ...overrides,
  }
}

export const TIME_PART: MonthlyTimePart = {
  worklist: [
    worklistLine(),
    worklistLine({
      partnerId: MUSTER,
      customerName: 'Muster AG',
      projectId: null,
      projectNumber: null,
      projectName: null,
      openMinutes: 120,
      billedMinutes: 120,
    }),
  ],
  lines: [
    timeLine(),
    timeLine({
      partnerId: MUSTER,
      projectId: null,
      customerName: 'Muster AG',
      projectNumber: null,
      projectName: null,
      entries: 1,
      totalNet: 300,
      sectionTitle: 'Weitere Leistungen',
      includedTime: [],
      billedMinutes: 120,
      includedMinutes: 0,
    }),
  ],
}
