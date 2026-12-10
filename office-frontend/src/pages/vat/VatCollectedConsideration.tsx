import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type Column } from '../../components/DataTable'
import { EmptyState } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import { api } from '../../lib/api'
import { formatAmount, formatCount, formatDate, formatPercent, toIsoDate } from '../../lib/format'
import type {
  CollectedConsideration,
  CollectedConsiderationRow,
  ReceivablesByRate,
  ReceivablesByRateRow,
  ReportPeriod,
} from '../../lib/types'

/** The four groupings the backend knows, in the order a declaration period grows. */
const PERIODS: { value: ReportPeriod; label: string }[] = [
  { value: 'MONTH', label: 'Monat' },
  { value: 'QUARTER', label: 'Quartal' },
  { value: 'HALF_YEAR', label: 'Semester' },
  { value: 'YEAR', label: 'Jahr' },
]

const TURNED_ROUND = 'Der letzte Tag liegt vor dem ersten'

/**
 * The register «Vereinnahmte Entgelte»: what payments collected per period and rate, and what
 * customers owed per rate on one day (backend ADR-0195).
 *
 * <p>A released customer credit has its own column beside the kept overpayment: the rest of a
 * receipt that settled invoices is taxed at their rates on the day of the release, and a
 * released prepayment is not in it (backend ADR-0198).
 *
 * <p>Shown for every tenant, whatever its accounting basis: one that changes it finds the figures
 * in place (MWSTV Art. 106). The amounts stay in the currency of the invoices; converting them
 * for the declaration is not done here.
 *
 * @param tenantId the tenant
 * @param categoryLabel how a VAT category code is named on screen
 */
export function VatCollectedConsideration({
  tenantId,
  categoryLabel,
}: {
  tenantId: number
  categoryLabel: (code: string | undefined | null) => string
}) {
  const year = toIsoDate().slice(0, 4)
  const [from, setFrom] = useState(`${year}-01-01`)
  const [to, setTo] = useState(`${year}-12-31`)
  const [period, setPeriod] = useState<ReportPeriod>('QUARTER')
  const [on, setOn] = useState(toIsoDate())

  // Both days are needed and in order; the backend refuses anything else, so an unfinished
  // range is not sent at all.
  const turnedRound = from !== '' && to !== '' && to < from
  const collected = useQuery({
    queryKey: ['vat-collected', tenantId, from, to, period],
    queryFn: () =>
      api.get<CollectedConsideration>(
        `/api/tenants/${tenantId}/vat/collected?from=${from}&to=${to}&period=${period}`,
      ),
    enabled: from !== '' && to !== '' && !turnedRound,
  })

  const receivables = useQuery({
    queryKey: ['vat-receivables', tenantId, on],
    queryFn: () => api.get<ReceivablesByRate>(`/api/tenants/${tenantId}/vat/receivables?on=${on}`),
    enabled: on !== '',
  })

  const collectedColumns: Column<CollectedConsiderationRow>[] = [
    {
      key: 'period',
      header: 'Periode',
      render: (row) => (
        <span className="tabular-nums">
          {formatDate(row.periodStart)} – {formatDate(row.periodEnd)}
        </span>
      ),
    },
    { key: 'currency', header: 'Währung', width: 'w-[5rem]', render: (row) => row.currencyCode },
    {
      key: 'category',
      header: 'MwSt-Behandlung',
      render: (row) => categoryLabel(row.vatCategory),
    },
    {
      key: 'rate',
      header: 'Satz',
      align: 'right',
      width: 'w-[5.5rem]',
      render: (row) => formatPercent(row.vatRate),
    },
    {
      key: 'collected',
      header: 'Vereinnahmt',
      align: 'right',
      render: (row) => formatAmount(row.collectedGross),
    },
    {
      key: 'kept',
      header: 'Einbehalten',
      align: 'right',
      render: (row) => formatAmount(row.keptGross),
    },
    {
      key: 'released',
      header: 'Aufgelöst',
      align: 'right',
      render: (row) => formatAmount(row.releasedGross),
    },
    {
      key: 'total',
      header: 'Total inkl. MWST',
      align: 'right',
      render: (row) => <span className="font-medium">{formatAmount(row.totalGross)}</span>,
    },
    {
      key: 'vat',
      header: 'Steuer',
      align: 'right',
      render: (row) => formatAmount(row.totalVat),
    },
  ]

  const receivableColumns: Column<ReceivablesByRateRow>[] = [
    { key: 'currency', header: 'Währung', width: 'w-[5rem]', render: (row) => row.currencyCode },
    {
      key: 'category',
      header: 'MwSt-Behandlung',
      render: (row) => categoryLabel(row.vatCategory),
    },
    {
      key: 'rate',
      header: 'Satz',
      align: 'right',
      width: 'w-[5.5rem]',
      render: (row) => formatPercent(row.vatRate),
    },
    {
      key: 'gross',
      header: 'Offen inkl. MWST',
      align: 'right',
      render: (row) => <span className="font-medium">{formatAmount(row.gross)}</span>,
    },
    { key: 'vat', header: 'Steuer', align: 'right', render: (row) => formatAmount(row.vat) },
    {
      key: 'invoices',
      header: 'Rechnungen',
      align: 'right',
      width: 'w-[7rem]',
      render: (row) => formatCount(row.invoices),
    },
  ]

  return (
    <>
      <Panel
        title="Vereinnahmte Entgelte je Satz"
        description="Was Zahlungen je Satz vereinnahmt haben, nach Valuta, und was behaltene Überzahlungen und aufgelöste Guthaben aus Rechnungszahlungen dazubrachten — in der Währung der Rechnungen, nicht umgerechnet."
        padded={false}
      >
        <div className="flex flex-wrap items-start gap-4 border-b border-line-subtle p-5">
          <TextField
            label="Von"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="max-w-[12rem]"
          />
          <TextField
            label="Bis"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            error={turnedRound ? TURNED_ROUND : undefined}
            className="max-w-[12rem]"
          />
          <SelectField
            label="Periode"
            value={period}
            onChange={(event) => setPeriod(event.target.value as ReportPeriod)}
            tooltip="Wie die Tage zusammengezählt werden. Eine Periode, die vor «Von» beginnt oder nach «Bis» endet, wird dort abgeschnitten."
            className="max-w-[12rem]"
          >
            {PERIODS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
        </div>

        <DataTable
          columns={collectedColumns}
          rows={collected.data?.rows ?? []}
          keyOf={(row) =>
            `${row.periodStart}|${row.currencyCode}|${row.vatCategory}|${row.vatRate}`
          }
          loading={collected.isFetching && collected.data === undefined}
          error={collected.error}
          empty={
            <EmptyState
              title="Nichts vereinnahmt"
              description="In diesen Tagen ist keine Zahlung eingegangen, die eine Rechnung beglich."
            />
          }
        />
      </Panel>

      <Panel
        title="Debitorenbestand je Satz"
        description="Was Kunden an einem Stichtag schuldeten, aufgeteilt wie die Rechnungen — der Bestand, über den bei einem Wechsel der Abrechnungsart abgerechnet wird."
        padded={false}
      >
        <div className="border-b border-line-subtle p-5">
          <TextField
            label="Stichtag"
            type="date"
            value={on}
            onChange={(event) => setOn(event.target.value)}
            className="max-w-[12rem]"
          />
        </div>

        <DataTable
          columns={receivableColumns}
          rows={receivables.data?.rows ?? []}
          keyOf={(row) => `${row.currencyCode}|${row.vatCategory}|${row.vatRate}`}
          loading={receivables.isFetching && receivables.data === undefined}
          error={receivables.error}
          empty={
            <EmptyState
              title="Nichts offen"
              description="An diesem Tag schuldete kein Kunde etwas aus einer Rechnung."
            />
          }
        />
      </Panel>
    </>
  )
}
