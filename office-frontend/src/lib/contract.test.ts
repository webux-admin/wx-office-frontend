import { describe, expect, it } from 'vitest'
import {
  BILLING_INTERVAL_LABELS,
  CONTRACT_END_REASON_LABELS,
  CONTRACT_MAX_POSITIONS,
  CONTRACT_MAX_SLA_VALUES,
  SLA_METRIC_LABELS,
  SLA_METRIC_UNITS,
  SLA_UNIT_LABELS,
  SLA_UNIT_RANGES,
  CONTRACT_RIGHTS,
  CONTRACT_STATUS_LABELS,
  CONTRACT_STATUS_TONES,
  agreementChanged,
  contractComplaints,
  contractCustomersUrl,
  contractServiceLabel,
  contractServicesUrl,
  contractStatusChangesUrl,
  contractStepUrl,
  contractVersionsUrl,
  contractTerm,
  contractUrl,
  contractVatCategoryCheckUrl,
  contractsKey,
  contractsUrl,
  emptyContractForm,
  emptyEndingForm,
  emptyPositionForm,
  emptySlaValueForm,
  endingComplaints,
  includedTimeStandingKey,
  includedTimeStandingText,
  includedTimeStandingUrl,
  includedTimeText,
  isAgreementEditable,
  isBillingInterval,
  isContractEndReason,
  isNoticePeriodUnit,
  isSlaMetric,
  isSlaUnit,
  movePosition,
  noticePeriodText,
  positionComplaints,
  positionIncludedText,
  readIncludedMinutes,
  resolvedPriceUrl,
  slaValueComplaints,
  slaValueText,
  slaValuesLine,
  toContractForm,
  toContractRequest,
  toPositionForm,
  toSlaValueForm,
  validFromComplaint,
  withPosition,
  withSlaMetric,
  withSlaValue,
  type ContractForm,
  type PositionForm,
  type SlaValueForm,
  withInclusive,
  withIncludedService,
  withoutIncludedTime,
  includableService,
  contractCurrency,
  positionTerms,
  positionQuantityText,
} from './contract'
import { formatQuantity } from './format'
import type { Contract, ContractIncludedTimeStanding, Product } from './types'

/** Six hours of Support each month, without a price of their own (backend ADR-0180). */
const SUPPORT_SIX_HOURS: Partial<PositionForm> = {
  title: 'Support',
  quantity: '6',
  unitPrice: '',
  inclusive: true,
  includedProductId: 71,
  includedServiceName: 'Support',
  includedServiceTerm: 'L-03 · Support',
}

/** 0:30 Support beside a price, as it was agreed before inclusive positions. */
const SUPPORT_HALF_HOUR: Partial<PositionForm> = {
  title: 'SLA Basic',
  unitPrice: '150.00',
  includedMinutes: '0:30',
  includedProductId: 71,
  includedServiceName: 'Support',
  includedServiceTerm: 'L-03 · Support',
}

/** Where the SLA stands on 25 November 2026. */
const STANDING: ContractIncludedTimeStanding = {
  contractId: 5,
  contractNumber: 'V-00007',
  positionKey: 'a1',
  positionTitle: 'SLA Basic',
  productId: 71,
  productNumber: 'L-03',
  productName: 'Support',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  minutes: 30,
  usedMinutes: 20,
  openMinutes: 45,
}

/** Writes a date the way the test can recognise it, without depending on the locale. */
const asIs = (value: string) => `[${value}]`

function position(overrides: Partial<PositionForm> = {}): PositionForm {
  return {
    ...emptyPositionForm('CHF'),
    title: 'Hosting',
    unitPrice: '1000.00',
    ...overrides,
  }
}

function sla(overrides: Partial<SlaValueForm> = {}): SlaValueForm {
  return { ...emptySlaValueForm(), targetValue: '99.5', description: 'pro Monat', ...overrides }
}

function filled(overrides: Partial<ContractForm> = {}): ContractForm {
  return {
    title: 'Hosting und Support',
    partnerId: '11',
    startDate: '2027-01-01',
    endDate: '',
    noticePeriodAmount: '3',
    noticePeriodUnit: 'MONTHS',
    note: '',
    positions: [position()],
    slaValues: [],
    validFrom: '',
    ...overrides,
  }
}

const STORED: Contract = {
  id: 5,
  contractNumber: 'V-00005',
  title: 'Hosting und Support',
  partnerId: 11,
  customerName: 'Bäckerei Huber AG',
  status: 'DRAFT',
  customerTown: 'Bern',
  startDate: '2027-01-01',
  endDate: null,
  noticePeriodAmount: 3,
  noticePeriodUnit: 'MONTHS',
  note: null,
  currency: 'CHF',
  positions: [
    {
      positionKey: 'a1',
      title: 'Hosting',
      productNumber: 'P-100',
      description: null,
      quantity: 1,
      unitPrice: 1000,
      currency: 'CHF',
      priceIncludesVat: false,
      vatCategory: 'STANDARD',
      interval: 'MONTHLY',
      amount: 1000,
    },
  ],
  totals: [{ interval: 'MONTHLY', amount: 1000 }],
  slaValues: [{ metric: 'AVAILABILITY', targetValue: 99.5, unit: 'PERCENT', description: null }],
}

describe('contract', () => {
  it('contractRightsTest', () => {
    expect(CONTRACT_RIGHTS).toEqual({ read: 'CONTRACT_READ', write: 'CONTRACT_WRITE' })
  })

  it('isBillingIntervalTest', () => {
    expect(Object.keys(BILLING_INTERVAL_LABELS).every(isBillingInterval)).toBe(true)
    expect(isBillingInterval('WEEKLY')).toBe(false)
    expect(isBillingInterval('')).toBe(false)
  })

  it('isNoticePeriodUnitTest', () => {
    expect(isNoticePeriodUnit('MONTHS')).toBe(true)
    expect(isNoticePeriodUnit('YEARS')).toBe(false)
  })

  it('contractUrlsTest', () => {
    expect(contractsUrl(1)).toBe('/api/tenants/1/contracts')
    expect(contractUrl(1, 5)).toBe('/api/tenants/1/contracts/5')
    expect(contractsKey(1)).toEqual(['contracts', 1])
  })

  it('contractVatCategoryCheckUrlTest', () => {
    expect(contractVatCategoryCheckUrl(1)).toBe('/api/tenants/1/contracts/vat-category-check')
    expect(contractVatCategoryCheckUrl(42)).toBe('/api/tenants/42/contracts/vat-category-check')
  })

  it('contractCustomersUrlTest', () => {
    expect(contractCustomersUrl(1, 'hu ber')).toBe('/api/tenants/1/contracts/customers?search=hu+ber')
    expect(contractCustomersUrl(1, '')).toBe('/api/tenants/1/contracts/customers')
  })

  it('resolvedPriceUrlTest', () => {
    expect(resolvedPriceUrl(1, 11, 7, 2, '2027-01-01')).toBe(
      '/api/tenants/1/partners/11/products/7/price?quantity=2&dateOfSupply=2027-01-01',
    )
    expect(resolvedPriceUrl(1, 11, 7, 1, '')).toBe(
      '/api/tenants/1/partners/11/products/7/price?quantity=1',
    )
  })

  it('contractTermTest', () => {
    expect(contractTerm('2027-01-01', '2029-12-31', asIs)).toBe('[2027-01-01] – [2029-12-31]')
    expect(contractTerm('2027-01-01', null, asIs)).toBe('ab [2027-01-01], unbefristet')
    expect(contractTerm('2027-01-01', '2027-01-01', asIs)).toBe('[2027-01-01]')
  })

  it('noticePeriodTextTest', () => {
    expect(noticePeriodText(3, 'MONTHS')).toBe('3 Monate')
    expect(noticePeriodText(1, 'WEEKS')).toBe('1 Woche')
    expect(noticePeriodText(30, 'DAYS')).toBe('30 Tage')
    expect(noticePeriodText(null, null)).toBe('keine')
    expect(noticePeriodText(3, null)).toBe('keine')
  })

  it('toContractFormTest', () => {
    const form = toContractForm(STORED)

    expect(form.partnerId).toBe('11')
    expect(form.endDate).toBe('')
    expect(form.noticePeriodAmount).toBe('3')
    expect(form.positions[0]).toEqual({
      positionKey: 'a1',
      title: 'Hosting',
      productNumber: 'P-100',
      description: '',
      quantity: '1',
      unitPrice: '1000',
      currency: 'CHF',
      priceIncludesVat: false,
      vatCategory: 'STANDARD',
      interval: 'MONTHLY',
      amount: 1000,
      inclusive: false,
      includedMinutes: '',
      includedProductId: null,
      includedServiceName: '',
      includedServiceTerm: '',
    })
    expect(form.slaValues).toEqual([
      { metric: 'AVAILABILITY', targetValue: '99.5', unit: 'PERCENT', description: '' },
    ])
  })

  it('toContractFormWithoutNoticePeriodTest', () => {
    const form = toContractForm({ ...STORED, noticePeriodAmount: null, noticePeriodUnit: null })

    expect(form.noticePeriodAmount).toBe('')
    expect(form.noticePeriodUnit).toBe('')
  })

  it('toContractRequestTest', () => {
    expect(
      toContractRequest(
        filled({
          note: '  intern  ',
          positions: [
            position({ positionKey: 'a1', productNumber: ' P-100 ', quantity: '2', unitPrice: "1'000,50" }),
            position({ title: ' Support ', description: '  ' }),
          ],
        }),
      ),
    ).toEqual({
      title: 'Hosting und Support',
      partnerId: 11,
      startDate: '2027-01-01',
      endDate: null,
      noticePeriodAmount: 3,
      noticePeriodUnit: 'MONTHS',
      note: 'intern',
      positions: [
        {
          positionKey: 'a1',
          title: 'Hosting',
          productNumber: 'P-100',
          description: null,
          quantity: 2,
          unitPrice: 1000.5,
          currency: 'CHF',
          priceIncludesVat: false,
          vatCategory: 'STANDARD',
          interval: 'MONTHLY',
        },
        {
          positionKey: null,
          title: 'Support',
          productNumber: null,
          description: null,
          quantity: 1,
          unitPrice: 1000,
          currency: 'CHF',
          priceIncludesVat: false,
          vatCategory: 'STANDARD',
          interval: 'MONTHLY',
        },
      ],
      slaValues: [],
      lockVersion: null,
      validFrom: null,
    })
  })

  it('toContractRequestWithSlaValuesTest', () => {
    const request = toContractRequest(
      filled({
        slaValues: [
          sla({ targetValue: '99,5', description: '  pro Monat  ' }),
          sla({ metric: 'RESPONSE_TIME', targetValue: '4', unit: 'HOURS', description: ' ' }),
        ],
      }),
    )

    expect(request.slaValues).toEqual([
      { metric: 'AVAILABILITY', targetValue: 99.5, unit: 'PERCENT', description: 'pro Monat' },
      { metric: 'RESPONSE_TIME', targetValue: 4, unit: 'HOURS', description: null },
    ])
  })

  it('toContractRequestWithLockAndDayTest', () => {
    const request = toContractRequest(filled({ validFrom: '2028-01-01' }), 4)

    expect(request.lockVersion).toBe(4)
    expect(request.validFrom).toBe('2028-01-01')
    expect(toContractRequest(filled(), 0).lockVersion).toBe(0)
  })

  it('toContractRequestWithoutPositionsAndNoticeTest', () => {
    const request = toContractRequest(
      filled({ positions: [], noticePeriodAmount: '', noticePeriodUnit: '', endDate: '2029-12-31' }),
    )

    expect(request.positions).toEqual([])
    expect(request.noticePeriodAmount).toBeNull()
    expect(request.noticePeriodUnit).toBeNull()
    expect(request.endDate).toBe('2029-12-31')
  })

  it('contractComplaintsTest', () => {
    expect(contractComplaints(filled())).toEqual({})
  })

  it('contractComplaintsOfAnEmptyFormTest', () => {
    expect(contractComplaints(emptyContractForm())).toEqual({
      title: 'Ein Vertrag braucht eine Bezeichnung.',
      partnerId: 'Ein Vertrag braucht einen Kunden.',
      startDate: 'Ein Vertrag braucht einen Beginn.',
    })
  })

  it('contractComplaintsWithoutPositionsTest', () => {
    expect(contractComplaints(filled({ positions: [] }))).toEqual({})
  })

  it('contractComplaintsAtTheTermTest', () => {
    expect(contractComplaints(filled({ endDate: '2026-12-31' })).endDate).toBe(
      'Das Ende liegt vor dem Beginn.',
    )
    expect(contractComplaints(filled({ endDate: '2027-01-01' })).endDate).toBeUndefined()
  })

  it('contractComplaintsAtTheNoticePeriodTest', () => {
    expect(contractComplaints(filled({ noticePeriodUnit: '' })).noticePeriodUnit).toBe(
      'Zur Dauer fehlt die Einheit.',
    )
    expect(contractComplaints(filled({ noticePeriodAmount: '' })).noticePeriodAmount).toBe(
      'Zur Einheit fehlt die Dauer.',
    )
    expect(contractComplaints(filled({ noticePeriodAmount: '0' })).noticePeriodAmount).toBeDefined()
    expect(contractComplaints(filled({ noticePeriodAmount: '1000' })).noticePeriodAmount).toBeDefined()
    expect(contractComplaints(filled({ noticePeriodAmount: '1.5' })).noticePeriodAmount).toBeDefined()
    expect(contractComplaints(filled({ noticePeriodAmount: '999' }))).toEqual({})
    expect(contractComplaints(filled({ noticePeriodAmount: '', noticePeriodUnit: '' }))).toEqual({})
  })

  it('contractComplaintsWithTwoCurrenciesTest', () => {
    expect(
      contractComplaints(filled({ positions: [position(), position({ currency: 'EUR' })] })).positions,
    ).toBe('Alle Positionen eines Vertrags lauten auf dieselbe Währung.')
  })

  it('contractComplaintsWithTooManyPositionsTest', () => {
    const many = Array.from({ length: CONTRACT_MAX_POSITIONS + 1 }, () => position())

    expect(contractComplaints(filled({ positions: many })).positions).toBeDefined()
    expect(contractComplaints(filled({ positions: many.slice(1) })).positions).toBeUndefined()
  })

  it('contractComplaintsWithTooManySlaValuesTest', () => {
    const fifty = Array.from({ length: CONTRACT_MAX_SLA_VALUES }, () => sla())

    expect(contractComplaints(filled({ slaValues: fifty }))).toEqual({})
    expect(contractComplaints(filled({ slaValues: [...fifty, sla()] })).slaValues).toContain(
      'höchstens 50',
    )
  })

  it('positionComplaintsTest', () => {
    expect(positionComplaints(position())).toEqual({})
  })

  it('positionComplaintsWithFreePositionTest', () => {
    expect(positionComplaints(position({ unitPrice: '0.00' }))).toEqual({})
  })

  it('positionComplaintsWithNegativePriceTest', () => {
    expect(positionComplaints(position({ unitPrice: '-10' })).unitPrice).toBe(
      'Ein Rabatt wird als tieferer Preis vereinbart, nicht negativ.',
    )
  })

  it('positionComplaintsAtTheQuantityTest', () => {
    expect(positionComplaints(position({ quantity: '0' })).quantity).toBe(
      'Die Menge muss grösser als null sein.',
    )
    expect(positionComplaints(position({ quantity: '' })).quantity).toBe(
      'Die Menge fehlt oder ist keine Zahl.',
    )
    expect(positionComplaints(position({ quantity: '0.0001' })).quantity).toBeUndefined()
  })

  it('positionComplaintsAtTheDecimalsTest', () => {
    expect(positionComplaints(position({ unitPrice: '10.00005' })).unitPrice).toBe(
      'Der Einzelpreis hat höchstens 4 Nachkommastellen.',
    )
    expect(positionComplaints(position({ unitPrice: '10,1234' })).unitPrice).toBeUndefined()
    expect(positionComplaints(position({ unitPrice: '10.123400' })).unitPrice).toBeUndefined()
  })

  it('positionComplaintsOfAnEmptyPositionTest', () => {
    expect(
      positionComplaints({ ...emptyPositionForm(), vatCategory: '', interval: '', quantity: '' }),
    ).toEqual({
      title: 'Eine Position braucht eine Bezeichnung.',
      quantity: 'Die Menge fehlt oder ist keine Zahl.',
      unitPrice: 'Der Einzelpreis fehlt oder ist keine Zahl.',
      currency: 'Eine Währung wählen.',
      vatCategory: 'Eine MwSt-Kategorie wählen.',
      interval: 'Ein Intervall wählen.',
    })
  })

  it('positionComplaintsAtTheTextLimitsTest', () => {
    expect(positionComplaints(position({ title: 'x'.repeat(140) })).title).toBeUndefined()
    expect(positionComplaints(position({ title: 'x'.repeat(141) })).title).toBeDefined()
    expect(positionComplaints(position({ productNumber: 'x'.repeat(21) })).productNumber).toBeDefined()
  })

  it('withPositionTest', () => {
    const stored = toContractForm(STORED).positions

    const added = withPosition(stored, null, position({ title: 'Backup', amount: 99 }))

    expect(added).toHaveLength(2)
    // A new position has no amount the backend worked out.
    expect(added[1].amount).toBeNull()
  })

  it('withPositionKeepsTheAmountOfAnUnchangedPositionTest', () => {
    const stored = toContractForm(STORED).positions

    expect(withPosition(stored, 0, { ...stored[0], unitPrice: '1000.00' })[0].amount).toBe(1000)
    expect(withPosition(stored, 0, { ...stored[0], unitPrice: '1100' })[0].amount).toBeNull()
  })

  it('movePositionTest', () => {
    const list = [position({ title: 'A' }), position({ title: 'B' }), position({ title: 'C' })]

    expect(movePosition(list, 1, -1).map((entry) => entry.title)).toEqual(['B', 'A', 'C'])
    expect(movePosition(list, 1, 1).map((entry) => entry.title)).toEqual(['A', 'C', 'B'])
    expect(movePosition(list, 0, -1).map((entry) => entry.title)).toEqual(['A', 'B', 'C'])
    expect(movePosition(list, 2, 1).map((entry) => entry.title)).toEqual(['A', 'B', 'C'])
  })

  it('toPositionFormTest', () => {
    expect(toPositionForm({ ...STORED.positions[0], description: 'Text' }).description).toBe('Text')
  })

  it('contractStatusLabelsTest', () => {
    expect(CONTRACT_STATUS_LABELS).toEqual({ DRAFT: 'Entwurf', ACTIVE: 'Aktiv', ENDED: 'Beendet' })
    expect(Object.keys(CONTRACT_STATUS_TONES)).toEqual(['DRAFT', 'ACTIVE', 'ENDED'])
  })

  it('isContractEndReasonTest', () => {
    expect(Object.keys(CONTRACT_END_REASON_LABELS)).toEqual([
      'TERMINATED_BY_CUSTOMER',
      'TERMINATED_BY_TENANT',
      'MUTUAL_AGREEMENT',
      'TERM_EXPIRED',
      'REPLACED',
    ])
    expect(isContractEndReason('MUTUAL_AGREEMENT')).toBe(true)
    expect(isContractEndReason('')).toBe(false)
    expect(isContractEndReason('ZAHLT_NICHT')).toBe(false)
  })

  it('isAgreementEditableTest', () => {
    expect(isAgreementEditable('DRAFT')).toBe(true)
    expect(isAgreementEditable('ACTIVE')).toBe(true)
    expect(isAgreementEditable('ENDED')).toBe(false)
  })

  it('contractStepUrlTest', () => {
    expect(contractStepUrl(1, 5, 'activate')).toBe('/api/tenants/1/contracts/5/activate')
    expect(contractStepUrl(1, 5, 'end')).toBe('/api/tenants/1/contracts/5/end')
    expect(contractVersionsUrl(1, 5)).toBe('/api/tenants/1/contracts/5/versions')
    expect(contractStatusChangesUrl(1, 5)).toBe('/api/tenants/1/contracts/5/status-changes')
  })

  it('agreementChangedTest', () => {
    const stored = filled({ positions: [position({ positionKey: 'a1', amount: 1000 })] })

    expect(agreementChanged(stored, filled({ ...stored, title: 'Hosting' }))).toBe(true)
    expect(
      agreementChanged(stored, { ...stored, positions: [position({ positionKey: 'a1', unitPrice: '1100' })] }),
    ).toBe(true)
    expect(agreementChanged(stored, { ...stored, positions: [] })).toBe(true)
    expect(agreementChanged(stored, { ...stored, endDate: '2029-12-31' })).toBe(true)
  })

  it('agreementChangedWithSlaValuesTest', () => {
    const stored = filled({ slaValues: [sla()] })

    expect(agreementChanged(stored, { ...stored, slaValues: [sla({ targetValue: '99.9' })] })).toBe(
      true,
    )
    expect(agreementChanged(stored, { ...stored, slaValues: [sla({ unit: 'HOURS' })] })).toBe(true)
    expect(agreementChanged(stored, { ...stored, slaValues: [sla({ description: '' })] })).toBe(true)
    expect(agreementChanged(stored, { ...stored, slaValues: [] })).toBe(true)
    expect(agreementChanged(stored, { ...stored, slaValues: [sla(), sla()] })).toBe(true)
  })

  it('agreementChangedWithTheSameSlaValuesTest', () => {
    const stored = filled({ slaValues: [sla()] })

    // Compared by value, the way the backend compares: 99.5 and 99,50 agree.
    expect(agreementChanged(stored, { ...stored, slaValues: [sla({ targetValue: '99,50' })] })).toBe(
      false,
    )
    expect(
      agreementChanged(stored, { ...stored, slaValues: [sla({ description: ' pro Monat ' })] }),
    ).toBe(false)
  })

  it('agreementChangedWithNoteOrDayOnlyTest', () => {
    const stored = filled({ positions: [position({ positionKey: 'a1', amount: 1000 })] })

    expect(agreementChanged(stored, stored)).toBe(false)
    expect(agreementChanged(stored, { ...stored, note: 'Rückruf', validFrom: '2028-01-01' })).toBe(false)
    // The amount is what the backend worked out, not something the user agreed.
    expect(
      agreementChanged(stored, { ...stored, positions: [{ ...stored.positions[0], amount: null }] }),
    ).toBe(false)
  })

  it('validFromComplaintTest', () => {
    expect(validFromComplaint(filled({ validFrom: '2028-01-01' }))).toBeNull()
    expect(validFromComplaint(filled({ validFrom: '2027-01-01' }))).toBeNull()
    expect(validFromComplaint(filled({ validFrom: '2029-12-31', endDate: '2029-12-31' }))).toBeNull()
  })

  it('validFromComplaintOutsideTheTermTest', () => {
    expect(validFromComplaint(filled())).toBe('Ab welchem Tag gilt die Änderung?')
    expect(validFromComplaint(filled({ validFrom: '2026-12-31' }))).toContain('vor dem Vertragsbeginn')
    expect(validFromComplaint(filled({ validFrom: '2030-01-01', endDate: '2029-12-31' }))).toContain(
      'nach dem Vertragsende',
    )
  })

  it('emptyEndingFormTest', () => {
    expect(emptyEndingForm(STORED)).toEqual({ endedOn: '', reason: '' })
    expect(emptyEndingForm({ ...STORED, endDate: '2029-12-31' })).toEqual({
      endedOn: '2029-12-31',
      reason: '',
    })
  })

  it('endingComplaintsTest', () => {
    expect(endingComplaints(STORED, { endedOn: '2028-06-30', reason: 'TERMINATED_BY_CUSTOMER' })).toEqual({})
    expect(endingComplaints(STORED, { endedOn: '2027-01-01', reason: 'MUTUAL_AGREEMENT' })).toEqual({})
    const fixedTerm = { ...STORED, endDate: '2029-12-31' }
    expect(endingComplaints(fixedTerm, { endedOn: '2029-12-31', reason: 'TERM_EXPIRED' })).toEqual({})
  })

  it('endingComplaintsWithMissingOrWrongValuesTest', () => {
    expect(Object.keys(endingComplaints(STORED, { endedOn: '', reason: '' }))).toEqual([
      'reason',
      'endedOn',
    ])
    expect(endingComplaints(STORED, { endedOn: '2026-12-31', reason: 'REPLACED' }).endedOn).toContain(
      'vor seinem Beginn',
    )
    const fixedTerm = { ...STORED, endDate: '2029-12-31' }
    expect(endingComplaints(fixedTerm, { endedOn: '2030-01-01', reason: 'REPLACED' }).endedOn).toContain(
      'vereinbarte Ende',
    )
    expect(endingComplaints(fixedTerm, { endedOn: '2029-06-30', reason: 'TERM_EXPIRED' }).endedOn).toContain(
      'am vereinbarten Ende',
    )
    expect(endingComplaints(STORED, { endedOn: '2029-06-30', reason: 'TERM_EXPIRED' }).endedOn).toContain(
      'unbefristeter Vertrag',
    )
  })

  // --- service level values ------------------------------------------------------

  it('isSlaMetricAndUnitTest', () => {
    expect(Object.keys(SLA_METRIC_LABELS).every(isSlaMetric)).toBe(true)
    expect(Object.keys(SLA_UNIT_LABELS).every(isSlaUnit)).toBe(true)
    expect(isSlaMetric('CUSTOMER_SATISFACTION')).toBe(false)
    expect(isSlaUnit('SECONDS')).toBe(false)
    expect(isSlaMetric('')).toBe(false)
  })

  it('slaCatalogueTest', () => {
    // Every unit a metric names has a label and a range; every metric has at least one unit.
    for (const units of Object.values(SLA_METRIC_UNITS)) {
      expect(units.length).toBeGreaterThan(0)
      for (const unit of units) expect(SLA_UNIT_RANGES[unit].max).toBeGreaterThan(0)
    }
    expect(SLA_METRIC_UNITS.AVAILABILITY).toEqual(['PERCENT'])
    expect(SLA_UNIT_RANGES.PERCENT).toEqual({ min: 0, max: 100 })
  })

  it('slaValueTextTest', () => {
    expect(
      slaValueText({ metric: 'AVAILABILITY', targetValue: 99.5, unit: 'PERCENT', description: null }),
    ).toBe('Verfügbarkeit 99.5 %')
    expect(
      slaValueText({
        metric: 'RESPONSE_TIME',
        targetValue: 4,
        unit: 'HOURS',
        description: 'Priorität 1',
      }),
    ).toBe('Reaktionszeit 4 Stunden (Priorität 1)')
  })

  it('slaValueTextAtTheEdgesTest', () => {
    expect(slaValueText({ metric: 'RESOLUTION_TIME', targetValue: 1, unit: 'BUSINESS_DAYS' })).toBe(
      'Lösungszeit 1 Arbeitstag',
    )
    expect(
      slaValueText({ metric: 'RECOVERY_POINT_OBJECTIVE', targetValue: 0, unit: 'MINUTES' }),
    ).toBe('Maximaler Datenverlust (RPO) 0 Minuten')
    expect(slaValueText({ metric: 'AVAILABILITY', targetValue: 99.999, unit: 'PERCENT' })).toBe(
      'Verfügbarkeit 99.999 %',
    )
  })

  it('slaValuesLineTest', () => {
    const availability = { metric: 'AVAILABILITY', targetValue: 99.5, unit: 'PERCENT' } as const
    const response = {
      metric: 'RESPONSE_TIME',
      targetValue: 4,
      unit: 'HOURS',
      description: 'Priorität 1',
    } as const

    expect(slaValuesLine([availability, response])).toBe(
      'Verfügbarkeit 99.5 % · Reaktionszeit 4 Stunden',
    )
    expect(slaValuesLine([availability, response, response])).toBe(
      'Verfügbarkeit 99.5 % · Reaktionszeit 4 Stunden · 1 weitere',
    )
  })

  it('slaValuesLineOfNoneTest', () => {
    expect(slaValuesLine([])).toBe('')
  })

  it('emptySlaValueFormTest', () => {
    expect(emptySlaValueForm()).toEqual({
      metric: 'AVAILABILITY',
      targetValue: '',
      unit: 'PERCENT',
      description: '',
    })
  })

  it('toSlaValueFormTest', () => {
    expect(
      toSlaValueForm({ metric: 'SERVICE_HOURS', targetValue: 45, unit: 'HOURS_PER_WEEK', description: 'Mo–Fr' }),
    ).toEqual({ metric: 'SERVICE_HOURS', targetValue: '45', unit: 'HOURS_PER_WEEK', description: 'Mo–Fr' })
    expect(toSlaValueForm({ metric: 'AVAILABILITY', targetValue: 100, unit: 'PERCENT' }).description).toBe('')
  })

  it('withSlaMetricTest', () => {
    const response = sla({ metric: 'RESPONSE_TIME', unit: 'MINUTES', targetValue: '30' })

    // A unit the new metric allows stays; one it does not is replaced by its first.
    expect(withSlaMetric(response, 'RESOLUTION_TIME').unit).toBe('MINUTES')
    expect(withSlaMetric(response, 'AVAILABILITY').unit).toBe('PERCENT')
    expect(withSlaMetric(sla({ unit: '' }), 'SERVICE_HOURS').unit).toBe('HOURS_PER_WEEK')
    expect(withSlaMetric(response, 'AVAILABILITY').targetValue).toBe('30')
  })

  it('withSlaValueTest', () => {
    const values = [sla(), sla({ metric: 'RESPONSE_TIME', unit: 'HOURS', targetValue: '4' })]

    expect(withSlaValue(values, null, sla({ targetValue: '98' }))).toHaveLength(3)
    expect(withSlaValue(values, 1, sla({ targetValue: '98' }))[1].targetValue).toBe('98')
    expect(withSlaValue([], null, sla())).toEqual([sla()])
  })

  it('movePositionOfSlaValuesTest', () => {
    const values = [sla({ targetValue: '1' }), sla({ targetValue: '2' })]

    expect(movePosition(values, 1, -1).map((value) => value.targetValue)).toEqual(['2', '1'])
    expect(movePosition(values, 0, -1).map((value) => value.targetValue)).toEqual(['1', '2'])
  })

  it('slaValueComplaintsTest', () => {
    expect(slaValueComplaints(sla())).toEqual({})
    expect(slaValueComplaints(sla({ metric: 'RESPONSE_TIME', unit: 'HOURS', targetValue: '4' }))).toEqual({})
  })

  it('slaValueComplaintsAtTheBoundsTest', () => {
    expect(slaValueComplaints(sla({ targetValue: '0' }))).toEqual({})
    expect(slaValueComplaints(sla({ targetValue: '100' }))).toEqual({})
    expect(slaValueComplaints(sla({ targetValue: '99.999' }))).toEqual({})
    expect(
      slaValueComplaints(sla({ metric: 'SERVICE_HOURS', unit: 'HOURS_PER_WEEK', targetValue: '168' })),
    ).toEqual({})
    expect(
      slaValueComplaints(sla({ metric: 'RECOVERY_POINT_OBJECTIVE', unit: 'MINUTES', targetValue: '0' })),
    ).toEqual({})
    expect(slaValueComplaints(sla({ description: 'x'.repeat(1000) }))).toEqual({})
  })

  it('slaValueComplaintsOutOfRangeTest', () => {
    expect(slaValueComplaints(sla({ targetValue: '100.001' })).targetValue).toBe(
      'In Prozent liegt ein Zielwert zwischen 0 und 100.',
    )
    expect(slaValueComplaints(sla({ targetValue: '-0.5' })).targetValue).toBe(
      'Der Zielwert darf nicht negativ sein.',
    )
    expect(
      slaValueComplaints(sla({ metric: 'SERVICE_HOURS', unit: 'HOURS_PER_WEEK', targetValue: '0' }))
        .targetValue,
    ).toContain('zwischen 1 und 168')
  })

  // --- the time a position includes (backend ADR-0176) -------------------------------

  it('readIncludedMinutesTest', () => {
    expect(readIncludedMinutes('0:30')).toEqual({ state: 'read', minutes: 30 })
  })

  it('readIncludedMinutesOfEveryFormTest', () => {
    expect(readIncludedMinutes(' 1.5 ')).toEqual({ state: 'read', minutes: 90 })
    expect(readIncludedMinutes('1,25')).toEqual({ state: 'read', minutes: 75 })
    expect(readIncludedMinutes('2')).toEqual({ state: 'read', minutes: 120 })
    expect(readIncludedMinutes('90m')).toEqual({ state: 'read', minutes: 90 })
    expect(readIncludedMinutes('45 min')).toEqual({ state: 'read', minutes: 45 })
  })

  /** A quota is no time entry: beyond a day is allowed, up to every minute of a leap year. */
  it('readIncludedMinutesAtTheEdgesTest', () => {
    expect(readIncludedMinutes('0:01')).toEqual({ state: 'read', minutes: 1 })
    expect(readIncludedMinutes('40:00')).toEqual({ state: 'read', minutes: 2400 })
    expect(readIncludedMinutes('8784:00')).toEqual({ state: 'read', minutes: 527_040 })
    expect(readIncludedMinutes('   ')).toEqual({ state: 'empty' })
  })

  it('readIncludedMinutesRefusedTest', () => {
    expect(readIncludedMinutes('eine Stunde')).toEqual({
      state: 'refused',
      message: 'Keine Dauer erkannt. Zum Beispiel 0:30, 1.5 oder 90m.',
    })
    expect(readIncludedMinutes('1:60').state).toBe('refused')
    expect(readIncludedMinutes('0:00')).toEqual({
      state: 'refused',
      message: 'Mindestens 1 Minute je Periode.',
    })
    expect(readIncludedMinutes('8784:01')).toEqual({
      state: 'refused',
      message: 'Höchstens 8784:00 je Periode.',
    })
  })

  it('includedTimeTextTest', () => {
    expect(includedTimeText(30, 'Support', 'MONTHLY')).toBe('enthält je Monat 0:30 Support')
  })

  it('includedTimeTextOfEveryIntervalTest', () => {
    expect(includedTimeText(120, 'Support', 'QUARTERLY')).toBe('enthält je Quartal 2:00 Support')
    expect(includedTimeText(6000, 'Beratung', 'YEARLY')).toBe('enthält je Jahr 100:00 Beratung')
  })

  it('positionIncludedTextTest', () => {
    expect(positionIncludedText(position(SUPPORT_HALF_HOUR))).toBe('enthält je Monat 0:30 Support')
  })

  it('positionIncludedTextOfAPositionWithoutTest', () => {
    expect(positionIncludedText(position())).toBeNull()
    expect(positionIncludedText(position({ ...SUPPORT_HALF_HOUR, includedMinutes: 'x' }))).toBeNull()
    expect(positionIncludedText(position({ ...SUPPORT_HALF_HOUR, includedProductId: null }))).toBeNull()
  })

  it('includedTimeStandingTextTest', () => {
    expect(includedTimeStandingText(STANDING)).toBe(
      'Laufende Periode 01.11.2026 – 30.11.2026: 0:20 von 0:30 Support bezogen, 0:45 noch nicht abgerechnet.',
    )
  })

  /** Without TIME_READ or TIME_WRITE there is no open time: the sentence ends after «bezogen». */
  it('includedTimeStandingTextWithoutTheRightToTheOpenTimeTest', () => {
    expect(includedTimeStandingText({ ...STANDING, openMinutes: undefined })).toBe(
      'Laufende Periode 01.11.2026 – 30.11.2026: 0:20 von 0:30 Support bezogen.',
    )
  })

  it('includedTimeStandingTextWithoutOpenTimeTest', () => {
    expect(includedTimeStandingText({ ...STANDING, usedMinutes: 0, openMinutes: 0 })).toBe(
      'Laufende Periode 01.11.2026 – 30.11.2026: 0:00 von 0:30 Support bezogen.',
    )
  })

  it('contractServicesUrlTest', () => {
    expect(contractServicesUrl(1, 'sup')).toBe('/api/tenants/1/contracts/services?search=sup')
    expect(contractServicesUrl(1, '')).toBe('/api/tenants/1/contracts/services')
  })

  it('includedTimeStandingUrlTest', () => {
    expect(includedTimeStandingUrl(1, 11)).toBe(
      '/api/tenants/1/time-tracking/included-time?partnerId=11',
    )
    expect(includedTimeStandingKey(1, 11)).toEqual([...contractsKey(1), 'included-time', 11])
  })

  it('contractServiceLabelTest', () => {
    expect(contractServiceLabel({ productNumber: 'L-03', name: 'Support' })).toBe('L-03 · Support')
    expect(contractServiceLabel({ productNumber: null, name: 'Support' })).toBe('Support')
  })

  it('positionComplaintsOfTimeBesideAPriceTest', () => {
    expect(positionComplaints(position(SUPPORT_HALF_HOUR))).toEqual({})
  })

  it('positionComplaintsOfAnInclusivePositionTest', () => {
    expect(positionComplaints(position(SUPPORT_SIX_HOURS))).toEqual({})
    expect(positionComplaints(position({ ...SUPPORT_SIX_HOURS, quantity: '0:30' }))).toEqual({})
    expect(
      positionComplaints(position({ inclusive: true, unitPrice: '', quantity: '1' })),
    ).toEqual({})
  })

  it('positionComplaintsOfABrokenInclusivePositionTest', () => {
    const quantityOf = (quantity: string) =>
      positionComplaints(position({ ...SUPPORT_SIX_HOURS, quantity })).quantity

    expect(quantityOf('')).toBe('Die Dauer fehlt.')
    expect(quantityOf('0')).toBe('Mindestens 1 Minute je Periode.')
    expect(quantityOf('8785')).toBe('Höchstens 8784:00 je Periode.')
    expect(quantityOf('viel')).toBe('Keine Dauer erkannt. Zum Beispiel 0:30, 1.5 oder 90m.')
    expect(
      positionComplaints(
        position({ ...SUPPORT_SIX_HOURS, includedProductId: null, includedServiceTerm: 'sup' }),
      ),
    ).toEqual({ includedProductId: 'Eine Leistung aus der Liste wählen, oder das Feld leeren.' })
    // Without a service it is no duration, and «0:30» is no quantity.
    expect(
      positionComplaints(position({ inclusive: true, unitPrice: '', quantity: '0:30' })).quantity,
    ).toBe('Die Menge fehlt oder ist keine Zahl.')
  })

  it('withInclusiveTest', () => {
    const inclusive = withInclusive(position({ priceIncludesVat: true }), true)

    expect(inclusive).toMatchObject({
      inclusive: true,
      quantity: '1',
      unitPrice: '',
      priceIncludesVat: false,
    })
  })

  /** A slip of the box loses nothing, whichever kind the position was. */
  it('withInclusiveBringsTheTermsPutAsideBackTest', () => {
    for (const start of [
      position({ priceIncludesVat: true }),
      position(SUPPORT_SIX_HOURS),
      position(SUPPORT_HALF_HOUR),
    ]) {
      const turned = withInclusive(start, !start.inclusive)

      expect(turned.inclusive).toBe(!start.inclusive)
      expect(withInclusive(turned, start.inclusive, positionTerms(start))).toEqual(start)
    }
  })

  it('withInclusiveWithoutTermsHasAPriceToTypeTest', () => {
    expect(withInclusive(position(SUPPORT_SIX_HOURS), false)).toMatchObject({
      inclusive: false,
      unitPrice: '',
      includedProductId: null,
      includedServiceTerm: '',
    })
  })

  it('withInclusiveTakesTheServiceOfTheCatalogueTest', () => {
    const service = { productId: 71, productNumber: 'L-03', name: 'Support' }

    expect(withInclusive(position(), true, null, service)).toMatchObject({
      includedProductId: 71,
      includedServiceName: 'Support',
      title: 'Hosting',
      productNumber: 'L-03',
    })
  })

  it('withInclusiveTurnsTimeBesideAPriceIntoTheQuantityTest', () => {
    expect(withInclusive(position(SUPPORT_HALF_HOUR), true)).toMatchObject({
      inclusive: true,
      quantity: '0:30',
      includedMinutes: '',
      includedProductId: 71,
    })
  })

  it('withIncludedServiceTest', () => {
    const service = { productId: 71, productNumber: null, name: 'Support' }

    expect(withIncludedService(position({ title: ' ' }), service)).toMatchObject({
      title: 'Support',
      productNumber: '',
      includedProductId: 71,
      includedServiceTerm: 'Support',
    })
  })

  it('withoutIncludedTimeTest', () => {
    expect(withoutIncludedTime(position(SUPPORT_HALF_HOUR))).toMatchObject({
      unitPrice: '150.00',
      includedMinutes: '',
      includedProductId: null,
      includedServiceTerm: '',
    })
  })

  it('includableServiceTest', () => {
    const support = {
      id: 71,
      productNumber: 'L-03',
      productType: 'SERVICE',
      name: 'Support',
      unit: 'HOUR',
      active: true,
    } as Product

    expect(includableService(support)).toEqual({
      productId: 71,
      productNumber: 'L-03',
      name: 'Support',
    })
    expect(includableService({ ...support, productNumber: undefined })?.productNumber).toBeNull()
    expect(includableService({ ...support, unit: 'DAY' })).toBeNull()
    expect(includableService({ ...support, active: false })).toBeNull()
    expect(includableService({ ...support, productType: 'GOODS' })).toBeNull()
  })

  it('contractCurrencyTest', () => {
    expect(contractCurrency([])).toBe('')
    expect(
      contractCurrency([position({ ...SUPPORT_SIX_HOURS, currency: 'CHF' }), position({ currency: 'EUR' })]),
    ).toBe('EUR')
    expect(contractCurrency([position({ ...SUPPORT_SIX_HOURS, currency: 'CHF' })])).toBe('CHF')
  })

  it('positionQuantityTextTest', () => {
    expect(positionQuantityText(position({ quantity: '2.5' }))).toBe(formatQuantity(2.5))
    expect(positionQuantityText(position(SUPPORT_SIX_HOURS))).toBe('6:00 Std.')
    expect(positionQuantityText(position({ ...SUPPORT_SIX_HOURS, quantity: '20m' }))).toBe('0:20 Std.')
    expect(positionQuantityText(position({ inclusive: true, quantity: '3' }))).toBe(formatQuantity(3))
  })

  it('positionIncludedTextOfAnInclusivePositionTest', () => {
    expect(positionIncludedText(position(SUPPORT_SIX_HOURS))).toBe('enthält je Monat 6:00 Support')
    expect(positionIncludedText(position({ inclusive: true, quantity: '3' }))).toBeNull()
  })

  it('toPositionFormOfAnInclusivePositionTest', () => {
    const stored = (minutes: number, quantity: number) =>
      toPositionForm({
        ...STORED.positions[0],
        quantity,
        unitPrice: 0,
        amount: 0,
        inclusive: true,
        includedTime: { minutes, productId: 71, productNumber: 'L-03', productName: 'Support' },
      })

    expect(stored(360, 6)).toMatchObject({
      inclusive: true,
      quantity: '6',
      unitPrice: '',
      includedMinutes: '',
      includedProductId: 71,
      includedServiceTerm: 'L-03 · Support',
    })
    expect(stored(30, 0.5).quantity).toBe('0.5')
    expect(stored(20, 0.3333).quantity).toBe('0:20')
  })

  it('toContractRequestWithAnInclusivePositionTest', () => {
    const request = toContractRequest(
      filled({
        positions: [
          position({ ...SUPPORT_SIX_HOURS, quantity: '0:20', currency: 'CHF', priceIncludesVat: true }),
          position({ currency: 'EUR' }),
          position({ title: 'Domain', inclusive: true, quantity: '1', unitPrice: '15' }),
        ],
      }),
    )

    expect(request.positions[0]).toMatchObject({
      quantity: 0.3333,
      unitPrice: 0,
      currency: 'EUR',
      priceIncludesVat: false,
      inclusive: true,
      includedTime: { minutes: 20, productId: 71 },
    })
    expect('inclusive' in request.positions[1]).toBe(false)
    expect(request.positions[2]).toMatchObject({ quantity: 1, unitPrice: 0, inclusive: true })
    expect('includedTime' in request.positions[2]).toBe(false)
  })

  it('agreementChangedByAnInclusivePositionTest', () => {
    const stored = filled({ positions: [position(SUPPORT_SIX_HOURS)] })
    const changed = (overrides: Partial<PositionForm>) =>
      agreementChanged(stored, { ...stored, positions: [{ ...stored.positions[0], ...overrides }] })

    expect(changed({ quantity: '6:00', unitPrice: '15', priceIncludesVat: true })).toBe(false)
    expect(changed({ quantity: '8' })).toBe(true)
    expect(changed({ includedProductId: 72 })).toBe(true)
    expect(changed({ inclusive: false, unitPrice: '15' })).toBe(true)
  })

  it('withPositionKeepsTheAmountOfTheSameHoursTest', () => {
    const stored = [{ ...position(SUPPORT_SIX_HOURS), amount: 0 }]

    expect(withPosition(stored, 0, { ...stored[0], quantity: '6:00' })[0].amount).toBe(0)
    expect(withPosition(stored, 0, { ...stored[0], quantity: '7' })[0].amount).toBeNull()
    expect(withPosition(stored, 0, { ...stored[0], inclusive: false })[0].amount).toBeNull()
  })

  /** An inclusive position has no currency of its own: CHF beside EUR prices is no second one. */
  it('contractComplaintsIgnoresTheCurrencyOfAnInclusivePositionTest', () => {
    const positions = [
      position({ currency: 'EUR' }),
      position({ ...SUPPORT_SIX_HOURS, currency: 'CHF' }),
    ]

    expect(contractComplaints(filled({ positions })).positions).toBeUndefined()
    expect(
      contractComplaints(filled({ positions: [positions[0], position({ currency: 'CHF' })] })).positions,
    ).toBe('Alle Positionen eines Vertrags lauten auf dieselbe Währung.')
  })

  it('toPositionFormWithIncludedTimeTest', () => {
    const form = toPositionForm({
      ...STORED.positions[0],
      includedTime: { minutes: 30, productId: 71, productNumber: 'L-03', productName: 'Support' },
    })

    expect(form).toMatchObject({
      includedMinutes: '0:30',
      includedProductId: 71,
      includedServiceName: 'Support',
      includedServiceTerm: 'L-03 · Support',
    })
    expect(toPositionForm(STORED.positions[0])).toMatchObject({
      includedMinutes: '',
      includedProductId: null,
    })
  })

  it('toContractRequestWithIncludedTimeTest', () => {
    const request = toContractRequest(
      filled({ positions: [position(SUPPORT_HALF_HOUR), position()] }),
    )

    expect(request.positions[0].includedTime).toEqual({ minutes: 30, productId: 71 })
    expect('includedTime' in request.positions[1]).toBe(false)
  })

  it('agreementChangedByIncludedTimeTest', () => {
    const stored = filled({ positions: [position(SUPPORT_HALF_HOUR)] })

    expect(
      agreementChanged(stored, {
        ...stored,
        positions: [{ ...stored.positions[0], includedMinutes: '30m', includedServiceTerm: 'Support' }],
      }),
    ).toBe(false)
    expect(
      agreementChanged(stored, {
        ...stored,
        positions: [{ ...stored.positions[0], includedMinutes: '1:00' }],
      }),
    ).toBe(true)
  })

  it('withPositionKeepsTheAmountWhenOnlyTheServiceIsNamedAgainTest', () => {
    const stored = [{ ...position(SUPPORT_HALF_HOUR), amount: 150 }]

    expect(
      withPosition(stored, 0, { ...stored[0], includedServiceTerm: 'Support', includedMinutes: '0.5' })[0]
        .amount,
    ).toBe(150)
    expect(withPosition(stored, 0, { ...stored[0], includedProductId: 72 })[0].amount).toBeNull()
  })

  it('slaValueComplaintsOfBrokenInputTest', () => {
    expect(slaValueComplaints(sla({ targetValue: '' })).targetValue).toBe(
      'Der Zielwert fehlt oder ist keine Zahl.',
    )
    expect(slaValueComplaints(sla({ targetValue: '99.9995' })).targetValue).toBe(
      'Der Zielwert hat höchstens 3 Nachkommastellen.',
    )
    expect(slaValueComplaints(sla({ unit: 'HOURS' })).unit).toBe(
      'Verfügbarkeit wird nicht in Stunden angegeben.',
    )
    expect(slaValueComplaints(sla({ metric: '', unit: '' }))).toMatchObject({
      metric: 'Eine Kennzahl wählen.',
      unit: 'Eine Einheit wählen.',
    })
    expect(slaValueComplaints(sla({ description: 'x'.repeat(1001) })).description).toBe(
      'Höchstens 1000 Zeichen.',
    )
  })
})
