import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { SegmentedControl } from '../../components/SegmentedControl'
import { api } from '../../lib/api'
import { fieldErrorsOf, isToldByFields } from '../../lib/fieldErrors'
import { formatAmount, formatCount } from '../../lib/format'
import {
  STATISTICS_FIELDS,
  creditNoteCountText,
  isAskable,
  moneyText,
  nothingInvoiced,
  nothingToCompare,
  salesExportUrl,
  salesOverviewKey,
  salesOverviewUrl,
  signedAmount,
  signedCount,
} from '../../lib/statistics'
import type { SalesInCurrency, SalesOverview, StatisticsRange } from '../../lib/types'
import { NOTHING_INVOICED, REVENUE_EXPLANATION } from '../dashboard/InvoicedRevenue'
import { ComparedTile } from './ComparedTile'
import { PeriodChooser } from './PeriodChooser'
import { NOTHING_IN_PERIOD, SalesTrend } from './SalesTrend'
import { StatisticsExport } from './StatisticsExport'
import type { useStatisticsAddress } from './useStatisticsAddress'

/**
 * The register «Übersicht» of the statistics: the period chooser, four tiles and the trend of the
 * invoiced revenue.
 *
 * <p><b>The screen adds nothing up and works out no period.</b> Every figure, every deviation and
 * the days of both periods come from the server (backend ADR-0207); what «fakturierter Umsatz»
 * means is the sentence of the widget on the overview, word for word, because it is the same
 * number.
 *
 * <p>Two bookkeeping currencies are never added: each has its block, and a switch chooses between
 * them. A tenant with one currency never sees the switch.
 *
 * <p>«Als CSV exportieren» takes the trend along as a file, one line per section and currency:
 * the file holds every currency, whichever block is on screen (#185).
 *
 * @param tenantId the tenant
 * @param address the question as the address holds it, and the ways to change it
 */
export function SalesOverviewRegister({
  tenantId,
  address,
}: {
  tenantId: number
  address: ReturnType<typeof useStatisticsAddress>
}) {
  const { choice, groupBy, setChoice, setGroupBy } = address
  const [currency, setCurrency] = useState<string>()
  const askable = isAskable(choice)

  const overview = useQuery({
    queryKey: salesOverviewKey(tenantId, choice, groupBy),
    queryFn: () => api.get<SalesOverview>(salesOverviewUrl(tenantId, choice, groupBy)),
    enabled: askable,
    // The figures of the question before stay while the next answer is on its way, so the
    // screen does not jump between two periods.
    placeholderData: keepPreviousData,
  })
  const data = askable ? overview.data : undefined
  const toldByFields = isToldByFields(overview.error, STATISTICS_FIELDS)

  return (
    <>
      <PeriodChooser
        choice={choice}
        onChange={setChoice}
        errors={overview.isError ? fieldErrorsOf(overview.error) : {}}
        range={data?.range}
        grouping={{ value: groupBy, answered: data?.groupBy, onChange: setGroupBy }}
      />

      {!askable ? (
        <Panel>
          <EmptyState
            title="Zeitraum unvollständig"
            description="Sobald jeder Tag gewählt ist, zeigt die Statistik die Zahlen dazu."
          />
        </Panel>
      ) : overview.isError ? (
        toldByFields ? (
          <Panel>
            <EmptyState
              title="Eingabe prüfen"
              description="Am markierten Feld steht, was der Server so nicht annimmt."
            />
          </Panel>
        ) : (
          <ErrorNotice error={overview.error} />
        )
      ) : data === undefined ? (
        <Panel>
          <LoadingBlock label="Statistik wird geladen" />
        </Panel>
      ) : data.currencies.length === 0 ? (
        <Panel>
          <EmptyState
            title={NOTHING_INVOICED.replace(/\.$/, '')}
            description="Die Statistik zählt ausgestellte Rechnungen und Gutschriften. Entwürfe zählen nicht."
          />
        </Panel>
      ) : (
        <div
          aria-busy={overview.isPlaceholderData || undefined}
          className={`grid grid-cols-1 gap-4 transition-opacity ${overview.isPlaceholderData ? 'opacity-60' : ''}`}
        >
          <StatisticsExport url={salesExportUrl(tenantId, choice, groupBy)} />
          {data.currencies.length > 1 && (
            <SegmentedControl
              label="Buchführungswährung"
              options={data.currencies.map(({ currencyCode }) => ({
                value: currencyCode,
                label: currencyCode,
              }))}
              value={blockOf(data, currency).currencyCode}
              onChange={setCurrency}
            />
          )}
          <Block block={blockOf(data, currency)} overview={data} />
        </div>
      )}
    </>
  )
}

/** The block of the chosen currency; the first one where nothing is chosen or it is gone. */
function blockOf(overview: SalesOverview, currency: string | undefined): SalesInCurrency {
  return (
    overview.currencies.find(({ currencyCode }) => currencyCode === currency) ??
    overview.currencies[0]
  )
}

/** The figures of one bookkeeping currency. */
function Block({ block, overview }: { block: SalesInCurrency; overview: SalesOverview }) {
  const { range, groupBy } = overview
  const compared = isCompared(range)
  const empty = nothingInvoiced(block.invoices, block.creditNotes)

  if (empty && (!compared || nothingToCompare(block.invoices, block.creditNotes))) {
    return (
      <Panel>
        <EmptyState
          title={NOTHING_IN_PERIOD.replace(/\.$/, '')}
          description={
            compared
              ? `Auch im Vergleichszeitraum steht kein Beleg in ${block.currencyCode}.`
              : `Im Zeitraum steht kein Beleg in ${block.currencyCode}.`
          }
        />
      </Panel>
    )
  }

  const { currencyCode } = block
  return (
    <>
      {empty && (
        <p className="text-body text-text-secondary">
          {NOTHING_IN_PERIOD} Die Zahlen des Vergleichs stehen daneben.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ComparedTile
          title="Umsatz"
          figure={block.revenue}
          compared={compared}
          format={formatAmount}
          formatChange={signedAmount}
          unit={currencyCode}
        >
          {block.gross.value !== undefined && block.vat.value !== undefined && (
            <p>
              Inkl. MWST{' '}
              <span className="whitespace-nowrap tabular-nums">
                {moneyText(currencyCode, block.gross.value)}
              </span>
              , davon MWST{' '}
              <span className="whitespace-nowrap tabular-nums">
                {formatAmount(block.vat.value)}
              </span>
            </p>
          )}
        </ComparedTile>
        <ComparedTile
          title="Anzahl Rechnungen"
          figure={block.invoices}
          compared={compared}
          format={formatCount}
          formatChange={signedCount}
        />
        <ComparedTile
          title="Durchschnitt je Rechnung"
          figure={block.averagePerInvoice}
          compared={compared}
          format={formatAmount}
          formatChange={signedAmount}
          unit={currencyCode}
          missing="Keine Rechnung"
        >
          <p>Ohne Gutschriften gerechnet.</p>
        </ComparedTile>
        <ComparedTile
          title="Gutschriften"
          figure={block.creditNoteAmount}
          compared={compared}
          format={formatAmount}
          formatChange={signedAmount}
          unit={currencyCode}
        >
          <p>
            {creditNoteCountText(block.creditNotes.value ?? 0)}
            {compared &&
              block.creditNotes.comparison !== undefined &&
              `, im Vergleich ${formatCount(block.creditNotes.comparison)}`}
          </p>
        </ComparedTile>
      </div>
      <p className="max-w-[90ch] text-small text-text-secondary">
        <span className="font-medium text-text-primary">Fakturierter Umsatz:</span>{' '}
        {REVENUE_EXPLANATION}
      </p>
      <SalesTrend block={block} range={range} groupBy={groupBy} />
    </>
  )
}

function isCompared(range: StatisticsRange): boolean {
  return range.compareFrom !== undefined && range.compareTo !== undefined
}
