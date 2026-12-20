import { Panel } from '../../components/Panel'
import { SelectField } from '../../components/SelectField'
import { TextField } from '../../components/TextField'
import type { FieldErrors } from '../../lib/fieldErrors'
import {
  COMPARISON_OPTIONS,
  GROUPING_LABELS,
  GROUPING_OPTIONS,
  PERIOD_OPTIONS,
  rangeText,
  type StatisticsChoice,
} from '../../lib/statistics'
import type {
  StatisticsComparison,
  StatisticsGrouping,
  StatisticsPeriod,
  StatisticsRange,
} from '../../lib/types'

/** What a day field says while «Frei» is chosen and the day is missing. */
const DAY_MISSING = 'Einen Tag wählen.'

/** The size of a section of a trend: what is asked for, and what the server made of it. */
export type GroupingChoice = {
  /** What the user chose; `undefined` leaves it to the server. */
  value: StatisticsGrouping | undefined
  /** What the answer on screen is cut into, to name the automatic choice. */
  answered: StatisticsGrouping | undefined
  onChange: (next: StatisticsGrouping | undefined) => void
}

/**
 * The period of a statistic and what it is compared with — the one building block every register
 * of the statistics puts above its figures (frontend ADR-0121).
 *
 * <p>The presets are a selection, «Frei» opens two days. Below the fields both periods are written
 * out with the days <b>the server named</b>: the chooser works out no period, so what it shows is
 * what was counted. A change goes out at once; nothing waits for a button.
 *
 * <p>Switching to «Frei» starts from the days on screen, so somebody who wants «this year, but
 * only up to November» changes one field and not two.
 *
 * @param choice what is chosen
 * @param onChange takes the whole choice after a change
 * @param errors what the backend refused, by its parameter: each stands at its own field
 * @param range both periods as the server named them for the answer on screen
 * @param grouping the size of a section, for a statistic with a trend; left out, there is no field
 */
export function PeriodChooser({
  choice,
  onChange,
  errors,
  range,
  grouping,
}: {
  choice: StatisticsChoice
  onChange: (next: StatisticsChoice) => void
  errors: FieldErrors
  range: StatisticsRange | undefined
  grouping?: GroupingChoice
}) {
  const named = choice.period === 'CUSTOM'
  const namedComparison = choice.compare === 'CUSTOM'

  const choosePeriod = (period: StatisticsPeriod) =>
    onChange(
      period === 'CUSTOM'
        ? { ...choice, period, from: range?.from ?? '', to: range?.to ?? '' }
        : { ...choice, period, from: '', to: '' },
    )
  const chooseComparison = (compare: StatisticsComparison) =>
    onChange(
      compare === 'CUSTOM'
        ? {
            ...choice,
            compare,
            compareFrom: range?.compareFrom ?? '',
            compareTo: range?.compareTo ?? '',
          }
        : { ...choice, compare, compareFrom: '', compareTo: '' },
    )

  return (
    <Panel>
      <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
        <fieldset className="flex min-w-0 flex-wrap items-start gap-3">
          <legend className="sr-only">Zeitraum</legend>
          <SelectField
            label="Zeitraum"
            value={choice.period}
            onChange={(event) => choosePeriod(event.target.value as StatisticsPeriod)}
            error={errors.period}
            className="w-full sm:w-column-xl"
          >
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
          {named && (
            <>
              <TextField
                label="Von"
                type="date"
                value={choice.from}
                onChange={(event) => onChange({ ...choice, from: event.target.value })}
                error={choice.from === '' ? DAY_MISSING : errors.from}
                className="w-full sm:w-column-lg"
              />
              <TextField
                label="Bis"
                type="date"
                value={choice.to}
                onChange={(event) => onChange({ ...choice, to: event.target.value })}
                error={choice.to === '' ? DAY_MISSING : errors.to}
                tooltip="Beide Tage zählen mit. Ein Zeitraum umfasst höchstens fünf Jahre."
                className="w-full sm:w-column-lg"
              />
            </>
          )}
        </fieldset>

        <fieldset className="flex min-w-0 flex-wrap items-start gap-3">
          <legend className="sr-only">Vergleich</legend>
          <SelectField
            label="Vergleichen mit"
            value={choice.compare}
            onChange={(event) => chooseComparison(event.target.value as StatisticsComparison)}
            error={errors.compare}
            className="w-full sm:w-column-xl"
          >
            {COMPARISON_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
          {namedComparison && (
            <>
              <TextField
                label="Vergleich von"
                type="date"
                value={choice.compareFrom}
                onChange={(event) => onChange({ ...choice, compareFrom: event.target.value })}
                error={choice.compareFrom === '' ? DAY_MISSING : errors.compareFrom}
                className="w-full sm:w-column-lg"
              />
              <TextField
                label="Vergleich bis"
                type="date"
                value={choice.compareTo}
                onChange={(event) => onChange({ ...choice, compareTo: event.target.value })}
                error={errors.compareTo}
                hint={choice.compareTo === '' ? 'Leer: so lang wie der Zeitraum.' : undefined}
                className="w-full sm:w-column-lg"
              />
            </>
          )}
        </fieldset>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-line-subtle pt-4">
        {/* Announced, because the days change under a selection that reads the same as before. */}
        <p aria-live="polite" className="min-w-0 text-body text-text-secondary">
          {range === undefined ? (
            'Der Zeitraum steht hier, sobald die Zahlen da sind.'
          ) : (
            <>
              <span className="sr-only">Gezählt wird </span>
              <span className="font-medium text-text-primary tabular-nums">{rangeText(range)}</span>
            </>
          )}
        </p>
        {grouping !== undefined && (
          <SelectField
            label="Einteilung des Verlaufs"
            value={grouping.value ?? ''}
            onChange={(event) =>
              grouping.onChange(
                event.target.value === '' ? undefined : (event.target.value as StatisticsGrouping),
              )
            }
            error={errors.groupBy}
            className="w-full sm:w-column-xl"
          >
            <option value="">
              {grouping.value === undefined && grouping.answered !== undefined
                ? `Automatisch (${GROUPING_LABELS[grouping.answered]})`
                : 'Automatisch'}
            </option>
            {GROUPING_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
        )}
      </div>
    </Panel>
  )
}
