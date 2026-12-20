import { useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { AlertTriangle, ShieldCheck } from 'lucide-react'
import { Button } from '../../components/Button'
import { CheckboxField } from '../../components/CheckboxField'
import { DataTable, type Column } from '../../components/DataTable'
import { EmptyState, ErrorNotice, LoadingBlock } from '../../components/Notice'
import { PageHeader } from '../../components/PageHeader'
import { Panel } from '../../components/Panel'
import { SelectField } from '../../components/SelectField'
import { Tooltip } from '../../components/Tooltip'
import { RequireTenant } from '../../layout/RequireTenant'
import {
  ACCESS_LOG_ACTIONS,
  ACCESS_LOG_ACTION_PARAM,
  ACCESS_LOG_DEFAULT_SORT,
  ACCESS_LOG_FINDINGS_PARAM,
  ACCOUNTING_ARCHIVE_PATH,
  ACCOUNTING_RIGHTS,
  accessLogActionOf,
  accessLogKey,
  fetchAccessLog,
  fetchIntegrity,
  findingsOnlyOf,
  integrityKey,
  type AccessLogSortField,
} from '../../lib/accounting'
import { BANK_STATEMENT_PATH } from '../../lib/banking'
import { formatCount, formatDate, formatDateTime, swissNumberFormat } from '../../lib/format'
import { emptyPage, listQuery, PAGE_SIZE } from '../../lib/paging'
import type { AccessLogRow, ChainIntegrity, SealBreak, SealChainReport } from '../../lib/types'

/** What the reader of a broken journal must not do, and whom to tell — the decided wording. */
const JOURNAL_ADVICE =
  'Ändern Sie nichts, buchen Sie normal weiter, und melden Sie Journalnummer und Datum Ihrem '
  + 'Treuhänder und Ihrer Systembetreuung. Die Prüfung sagt, dass Daten ausserhalb dieser '
  + 'Anwendung verändert wurden — nicht, dass Sie einen Fehler gemacht haben.'

/**
 * The same advice for a broken seal chain. It asks for the seal number and the bank statement,
 * because a seal has no journal number, and drops «buchen Sie normal weiter»: uploading the next
 * statement is not what a seal finding is about (backend ADR-0197).
 */
const SEAL_ADVICE =
  'Ändern Sie nichts, und melden Sie Siegelnummer und Bankauszug Ihrem Treuhänder und Ihrer '
  + 'Systembetreuung. Die Prüfung sagt, dass Daten ausserhalb dieser Anwendung verändert wurden '
  + '— nicht, dass Sie einen Fehler gemacht haben.'

/** Seconds with one decimal, de-CH — «0.4», never «0,4». */
const SECONDS = swissNumberFormat({
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

/**
 * A column of the access log, tied to the fields the endpoint sorts by.
 *
 * <p>Every column here is sortable and none may offer a key of its own: the server answers 400
 * for a field outside its whitelist, so an invented sort key is caught while building rather
 * than by a reader whose click does nothing.
 */
type LogColumn = Column<AccessLogRow> & { sortKey: AccessLogSortField }

/**
 * «Integrität»: the proof that the books are unchanged, and the log of who took them out.
 *
 * <p><b>No `module` on the guard, and that is the law rather than an oversight.</b> Switching
 * the accounting module off closes the writing ways; it must not hide the books or the proof
 * about them. OR Art. 958f keeps them readable for ten years and GeBüV Art. 6 Abs. 1 wants a
 * person holding the read right to be able to look within a reasonable time — a fiduciary hired
 * after the switch went off would otherwise never get at either. So this screen never shows a
 * `ModuleOffNotice`, and neither endpoint behind it refuses while the switch is off (backend
 * ADR-0119, ADR-0126).
 *
 * <p><b>Opening the screen does not run the check.</b> The normal state is a statement of fact
 * read out of the log — «Alle 1’842 verbuchten Buchungen sind unverändert. Zuletzt geprüft am
 * 02.09.2026, 14:12 durch m.keller.» — and a run happens only when somebody presses the button.
 * A run appends a line to `accounting_access_log`, and that table has no way back out: a
 * database trigger refuses UPDATE and DELETE because the log is kept ten years (GeBüV Art. 9
 * Abs. 1 Bst. b Ziff. 4). Opening a screen must not grow a table nobody can ever tidy up.
 *
 * <p><b>A break and a gap are two sentences and never one word.</b> A break means a stored entry
 * no longer matches its hash; a gap means a chain number is missing. Rolled into one «ungültig»
 * they would send the reader to the wrong question (backend ADR-0115).
 *
 * <p><b>What the screen says in the bad case is what the reader must not do.</b> The sentence is
 * written here and not in the payload: «Ändern Sie nichts» is advice, and advice belongs where
 * the person stands (backend ADR-0126).
 *
 * <p><b>The same run proves the bank statement files.</b> Every stored camt file carries a seal
 * in a chain of its own, and the run holds each file against its seal. A broken seal, a missing
 * one and a file that differs from its whole seal are three findings, and the screen says them
 * apart and lists every differing file with a link to it. Where both chains are whole, the heads
 * of both stand underneath — the two values the tenant records outside, on one printout
 * (backend ADR-0197, frontend ADR-0108).
 */
export function AccountingIntegrityPage() {
  return (
    <RequireTenant permission={ACCOUNTING_RIGHTS.read}>
      {(tenantId) => <Integrity tenantId={tenantId} />}
    </RequireTenant>
  )
}

function Integrity({ tenantId }: { tenantId: number }) {
  const queryClient = useQueryClient()
  // Both filters stand in the address, so «schau dir die Befunde an» can be sent as a link and
  // a reload keeps what somebody narrowed to. The page number does not: it belongs to the
  // reading, not to the question (frontend ADR-0005).
  const [params, setParams] = useSearchParams()
  const action = accessLogActionOf(params.get(ACCESS_LOG_ACTION_PARAM))
  const findingsOnly = findingsOnlyOf(params.get(ACCESS_LOG_FINDINGS_PARAM))
  const filtered = action !== '' || findingsOnly
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState(ACCESS_LOG_DEFAULT_SORT)

  // Asked for by hand and never on mount: a run writes a line into a log that has no delete
  // path, so opening the screen would grow an unerasable table by one row every time.
  const report = useQuery({
    queryKey: integrityKey(tenantId),
    queryFn: () => fetchIntegrity(tenantId),
    enabled: false,
  })

  // What the screen says before anybody presses the button: the newest run the log holds. The
  // line carries the count, the moment, the user and the finding — enough for the sentence, and
  // reading it costs no new line.
  const lastRunQuery = listQuery({
    action: 'INTEGRITY_CHECK',
    size: 1,
    sort: ACCESS_LOG_DEFAULT_SORT,
  })
  const lastRun = useQuery({
    queryKey: accessLogKey(tenantId, lastRunQuery),
    queryFn: () => fetchAccessLog(tenantId, lastRunQuery),
  })

  const query = listQuery({
    action,
    findingsOnly: findingsOnly ? 'true' : '',
    page,
    size: PAGE_SIZE,
    sort,
  })
  const log = useQuery({
    queryKey: accessLogKey(tenantId, query),
    queryFn: () => fetchAccessLog(tenantId, query),
    placeholderData: keepPreviousData,
  })

  /**
   * Writes one filter into the address and starts the reading over.
   *
   * <p>Replace and not push: the back button belongs to the screen somebody came from, not to
   * the filter they last tried.
   */
  function narrow(name: string, value: string) {
    const next = new URLSearchParams(params)
    if (value === '') next.delete(name)
    else next.set(name, value)
    setPage(0)
    setParams(next, { replace: true })
  }

  /** Drops both filters at once, for the reader whose narrowing left nothing on the page. */
  function resetFilters() {
    const next = new URLSearchParams(params)
    next.delete(ACCESS_LOG_ACTION_PARAM)
    next.delete(ACCESS_LOG_FINDINGS_PARAM)
    setPage(0)
    setParams(next, { replace: true })
  }

  /** Runs the chain. The run writes a log line, so both readings of the log follow it. */
  async function check() {
    await report.refetch()
    // Every page of the log at once, the last-run line among them: the key of the page being
    // read is not known here, and a stale page is a log that hides the run just made.
    await queryClient.invalidateQueries({ queryKey: ['accounting-access-log', tenantId] })
  }

  const columns: LogColumn[] = [
    {
      key: 'accessedAt',
      header: 'Zeitpunkt',
      sortKey: 'accessedAt',
      width: 'w-[10rem]',
      render: (row) => <span className="tabular-nums">{formatDateTime(row.accessedAt)}</span>,
    },
    {
      key: 'accessedBy',
      header: 'Benutzer',
      sortKey: 'accessedBy',
      width: 'w-[9.375rem]',
      render: (row) => <span>{row.accessedBy}</span>,
    },
    {
      key: 'action',
      header: 'Vorgang',
      sortKey: 'action',
      // The wording comes with the row and is never built here: a second table would be the
      // second place it drifts (backend ADR-0126).
      render: (row) => (
        <span className="block">
          <span className="font-medium">{row.actionLabel}</span>
          {row.reportLabel && (
            <span className="text-text-secondary"> · {row.reportLabel}</span>
          )}
        </span>
      ),
    },
    {
      key: 'fiscalYearLabel',
      header: 'Jahr',
      sortKey: 'fiscalYearLabel',
      width: 'w-[5.625rem]',
      hideBelow: 'sm',
      render: (row) => <span className="tabular-nums">{row.fiscalYearLabel ?? '—'}</span>,
    },
    {
      key: 'outcome',
      header: 'Ergebnis',
      sortKey: 'outcome',
      render: (row) => (
        <span className="block">
          <span className={row.outcome === 'FINDING' ? 'font-medium text-danger' : ''}>
            {row.outcomeLabel}
          </span>
          {row.detail && (
            <span className="mt-0.5 block text-small text-text-secondary">{row.detail}</span>
          )}
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Integrität"
        subtitle="Ob die verbuchten Buchungen und die gesiegelten Bankauszüge unverändert sind — und wer die Bücher aus dieser Anwendung geholt hat."
        back={{ to: ACCOUNTING_ARCHIVE_PATH, label: 'Archiv' }}
      />

      <div className="grid gap-4 px-8 pb-12">
        <Panel>
          {/* Announced, because the answer changes under a button that stays where it is. */}
          <div className="grid gap-3" aria-live="polite">
            {/* A failed run stands above the statement and does not replace it: the button has
                to stay reachable, otherwise a single hiccup ends the screen. */}
            {report.error !== null && <ErrorNotice error={report.error} />}
            <ChainState
              loading={lastRun.isLoading}
              error={lastRun.error}
              found={report.data}
              lastLine={lastRun.data?.content[0]}
              busy={report.isFetching}
              onCheck={() => void check()}
            />
          </div>
        </Panel>

        <Panel
          title="Zugriffsprotokoll"
          description="Vier Dinge stehen darin: der Export, der Ausdruck, der Griff ins Archiv und die Prüfung der Kette."
          padded={false}
        >
          <div className="flex flex-wrap items-end gap-4 px-5 py-4">
            <SelectField
              label="Vorgang"
              value={action}
              onChange={(event) => narrow(ACCESS_LOG_ACTION_PARAM, event.target.value)}
              className="w-[13.75rem]"
            >
              <option value="">Alle Vorgänge</option>
              {ACCESS_LOG_ACTIONS.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {entry.label}
                </option>
              ))}
            </SelectField>
            <CheckboxField
              label="Nur Befunde"
              checked={findingsOnly}
              onChange={(event) =>
                narrow(ACCESS_LOG_FINDINGS_PARAM, event.target.checked ? 'true' : '')
              }
              className="pb-3"
            />
          </div>

          <DataTable
            columns={columns}
            rows={(log.data ?? emptyPage<AccessLogRow>()).content}
            keyOf={(row) => row.id}
            loading={log.isLoading}
            error={log.error}
            page={log.data}
            onPageChange={setPage}
            sort={sort}
            onSortChange={(next) => {
              setSort(next)
              setPage(0)
            }}
            empty={
              // Two different reasons for an empty page, and only one of them is «nothing was
              // ever recorded». Under a filter the emptiness says the filter matched nothing,
              // and a screen that claims the other one is lying about an audit trail.
              filtered ? (
                <EmptyState
                  title="Keine Treffer"
                  description="Für diese Auswahl steht nichts im Protokoll. Ohne Filter sind alle erfassten Zugriffe zu sehen."
                >
                  <Button variant="secondary" onClick={resetFilters}>
                    Filter zurücksetzen
                  </Button>
                </EmptyState>
              ) : (
                <EmptyState
                  title="Noch nichts protokolliert"
                  description="Das Protokoll beginnt mit der ersten Zeile nach der Einführung dieser Funktion. Frühere Zugriffe sind nicht nachträglich erfasst."
                />
              )
            }
          />
        </Panel>
      </div>
    </>
  )
}

/**
 * The top block: what is known about the state of the chain, in words.
 *
 * <p>Two sources, and the fresher one wins. A run made on this screen is preferred because it
 * carries the journal number, the booking date and the fiscal year of the break — the three
 * things the reader is asked to pass on, and none of them fits in a log line. Without such a
 * run the newest `INTEGRITY_CHECK` line of the log carries the sentence.
 *
 * <p>Every state of it is drawn — the log on its way, a failed reading, a chain nobody has
 * checked here yet, a tenant that has never posted, the whole chain and the broken one. A screen
 * that only knows the successful case is not finished.
 */
function ChainState({
  loading,
  error,
  found,
  lastLine,
  busy,
  onCheck,
}: {
  loading: boolean
  error: unknown
  /** The run made on this screen, absent until somebody pressed the button. */
  found: ChainIntegrity | undefined
  /** The newest run the log knows, absent where it holds none. */
  lastLine: AccessLogRow | undefined
  busy: boolean
  onCheck: () => void
}) {
  if (loading) return <LoadingBlock label="Das Zugriffsprotokoll wird gelesen" />
  if (error !== null && error !== undefined) return <ErrorNotice error={error} />
  if (found !== undefined) return <FreshRun found={found} busy={busy} onCheck={onCheck} />
  if (lastLine !== undefined) return <LastRun line={lastLine} busy={busy} onCheck={onCheck} />

  return (
    <EmptyState
      title="Noch nicht geprüft"
      description="Im Zugriffsprotokoll steht kein Prüflauf über diese Bücher. Die Prüfung rechnet die Sicherungskette über das Journal und die Siegel der Bankauszüge nach und ändert nichts."
    >
      <Button variant="secondary" busy={busy} onClick={onCheck}>
        Jetzt prüfen
      </Button>
    </EmptyState>
  )
}

/**
 * What the run just made on this screen found — the fullest answer there is.
 *
 * <p>The same run walks the seal chain over the bank statement files, so its answer stands
 * under the journal's. A tenant that keeps no books here can still hold sealed statements: then
 * the journal says «noch nichts verbucht» and the seals still get their sentence (backend
 * ADR-0197).
 */
function FreshRun({
  found,
  busy,
  onCheck,
}: {
  found: ChainIntegrity
  busy: boolean
  onCheck: () => void
}) {
  if (found.postedEntries === 0 && found.seals.checkedSeals === 0) return <NothingPosted />

  const whole = found.intact && found.seals.intact

  return (
    <>
      {found.postedEntries === 0 ? (
        <NothingPosted />
      ) : found.intact ? (
        <Intact
          count={found.postedEntries}
          checkedAt={found.checkedAt}
          checkedBy={found.checkedBy}
        />
      ) : (
        <BreakFromRun found={found} />
      )}
      <SealState seals={found.seals} />
      {whole && <ChainHeads found={found} />}
      <CheckButton label={whole ? 'Jetzt prüfen' : 'Erneut prüfen'} busy={busy} onCheck={onCheck} />
      <Explainer durationMillis={found.durationMillis} />
      <Reach />
    </>
  )
}

/**
 * The seal chain over the bank statement files, as the run just made found it.
 *
 * <p>Nothing at all where no file is sealed: a tenant without bank statements has no seals,
 * and a sentence about none would only be noise. Otherwise the good sentence, or the three
 * findings apart — a broken seal, a missing one, a file that no longer matches its seal.
 */
function SealState({ seals }: { seals: SealChainReport }) {
  if (seals.checkedSeals === 0) return null
  if (seals.intact) {
    return (
      <p className="flex items-start gap-2.5 text-control">
        <ShieldCheck size={17} className="mt-px shrink-0 text-accent-text" aria-hidden />
        <span>{sealSentence(seals.checkedSeals)}</span>
      </p>
    )
  }
  return <SealFinding seals={seals} />
}

/**
 * The good sentence for the seals, in the number the run walked.
 *
 * @param count the seals walked, at least one
 * @returns the sentence, in the singular where a single file would read wrong in the plural
 */
function sealSentence(count: number): string {
  if (count === 1) return 'Der einzige gesiegelte Bankauszug ist unverändert.'
  return `Alle ${formatCount(count)} gesiegelten Bankauszüge sind unverändert.`
}

/**
 * The bad answer about the seals: what was found first, then every figure underneath it.
 *
 * <p><b>Every differing file is listed and linked</b>, not only the first: each of them still
 * has a whole seal, so each is a finding of its own, and the reader opens the file to pass on
 * its name. The advice asks for the seal number and the file instead of a journal number — the
 * one thing the seal chain has no use for.
 */
function SealFinding({ seals }: { seals: SealChainReport }) {
  const first = seals.firstBreak
  const missing = seals.gaps.reduce((sum, gap) => sum + gap.missingCount, 0)
  const differing = seals.differingEvidence

  return (
    <BreakNotice
      headline={
        <p className="text-control font-medium">
          {sealHeadline(first, missing, differing.length)}
        </p>
      }
      advice={SEAL_ADVICE}
      detail={
        <>
          <p className="text-body text-text-secondary">
            Geprüft: {formatCount(seals.checkedSeals)} Siegel
            {first
              && ` · betroffen ab Siegel ${formatCount(first.chainNumber)}`
                + ` (${formatCount(seals.affectedSeals)})`}
            {first && (
              <>
                {' · '}
                <Link to={statementPath(first.evidenceId)} className="underline">
                  Bankauszug des Siegels öffnen
                </Link>
              </>
            )}
          </p>
          {seals.gaps.map((gap) => (
            <p
              key={`${gap.afterChainNumber}-${gap.beforeChainNumber}`}
              className="text-body text-text-secondary"
            >
              Lücke in der Siegelkette nach Siegel {formatCount(gap.afterChainNumber)} —{' '}
              {formatCount(gap.missingCount)} {gap.missingCount === 1 ? 'Siegel fehlt' : 'Siegel fehlen'}.
            </p>
          ))}
          {differing.length > 0 && (
            <ul className="grid gap-1 text-body">
              {differing.map((file) => (
                <li key={file.chainNumber}>
                  <Link to={statementPath(file.evidenceId)} className="underline">
                    {file.label ?? `Bankauszug ${file.evidenceId}`}
                  </Link>
                  <span className="text-text-secondary">
                    {' '}
                    (Siegel {formatCount(file.chainNumber)}, eingelesen{' '}
                    {formatDateTime(file.receivedAt)}):{' '}
                    {file.difference === 'MISSING'
                      ? 'die Datei fehlt.'
                      : 'die gespeicherte Datei weicht von ihrem Siegel ab.'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      }
    />
  )
}

/**
 * The one sentence above a seal finding: the break first, then a gap, then the files — the
 * order in which the findings say the most.
 */
function sealHeadline(
  first: SealBreak | null | undefined,
  missing: number,
  differing: number,
): string {
  if (first) return `Ab Siegel ${formatCount(first.chainNumber)} stimmt die Siegelkette nicht mehr.`
  if (missing === 1) return 'In der Siegelkette fehlt ein Siegel.'
  if (missing > 1) return `In der Siegelkette fehlen ${formatCount(missing)} Siegel.`
  if (differing === 1) return 'Ein Bankauszug stimmt nicht mehr mit seinem Siegel überein.'
  return `${formatCount(differing)} Bankauszüge stimmen nicht mehr mit ihrem Siegel überein.`
}

/** Where a bank statement opens — the id the seal carries is the import's. */
function statementPath(importId: number): string {
  return `${BANK_STATEMENT_PATH}/${importId}`
}

/**
 * The heads of both chains, for the tenant to record outside — one printout, both values
 * (backend ADR-0115, ADR-0197).
 *
 * <p>Only drawn where both chains are whole: the head of a broken chain is not worth keeping,
 * it would vouch for what was changed. A chain without a link has no head and no line.
 */
function ChainHeads({ found }: { found: ChainIntegrity }) {
  const heads = [
    {
      key: 'journal',
      label: 'Journal',
      first: found.firstChainNumber,
      last: found.lastChainNumber,
      hash: found.lastChainHash,
    },
    {
      key: 'seals',
      label: 'Siegel der Bankauszüge',
      first: found.seals.firstChainNumber,
      last: found.seals.lastChainNumber,
      hash: found.seals.lastChainHash,
    },
  ].filter((head) => head.hash !== null && head.hash !== undefined)

  if (heads.length === 0) return null

  return (
    <div className="grid gap-2">
      <p className="flex items-center gap-1.5 text-body text-text-secondary">
        Zum Festhalten ausserhalb dieser Anwendung
        <Tooltip
          label="Hinweis zum Festhalten der Kettenköpfe"
          text="Drucken Sie diese Werte aus und geben Sie sie Ihrem Treuhänder, zum Beispiel monatlich — Journal und Siegel auf demselben Blatt. Ein gelöschter letzter Eintrag reisst keine Lücke — nur der Vergleich mit dem festgehaltenen Kopf zeigt ihn."
        />
      </p>
      <dl className="grid gap-2">
        {heads.map((head) => (
          <div key={head.key}>
            <dt className="text-small text-text-tertiary">
              {head.label}, Nr. {formatCount(head.first)}–{formatCount(head.last)}
            </dt>
            <dd className="font-mono text-small break-all">{head.hash}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/**
 * What the log says about the last run, for the reader who has pressed nothing.
 *
 * <p>The line holds the count, the moment, the user, the outcome and the finding in plain
 * German. It does not hold the journal number of the break — that is what the button is for.
 */
function LastRun({
  line,
  busy,
  onCheck,
}: {
  line: AccessLogRow
  busy: boolean
  onCheck: () => void
}) {
  const finding = line.outcome === 'FINDING'

  // Nothing was posted when that run walked the chain. Unlike the fresh run this says nothing
  // about today, so the button stays — the first entry may have been posted since.
  if (!finding && line.checkedCount === 0) {
    return (
      <NothingPosted>
        <Button variant="secondary" busy={busy} onClick={onCheck}>
          Jetzt prüfen
        </Button>
      </NothingPosted>
    )
  }

  return (
    <>
      {finding ? (
        <BreakFromLog line={line} />
      ) : (
        <Intact
          count={line.checkedCount}
          checkedAt={line.accessedAt}
          checkedBy={line.accessedBy}
        />
      )}
      <CheckButton label={finding ? 'Erneut prüfen' : 'Jetzt prüfen'} busy={busy} onCheck={onCheck} />
      <Explainer durationMillis={line.durationMillis} />
      <Reach />
    </>
  )
}

/** A tenant with an empty journal. Not a finding and not a green tick over nothing. */
function NothingPosted({ children }: { children?: ReactNode }) {
  return (
    <EmptyState
      title="Noch nichts verbucht"
      description="Es ist noch nichts verbucht. Sobald die erste Buchung im Journal steht, prüft dieser Bildschirm die Sicherungskette darüber."
    >
      {children}
    </EmptyState>
  )
}

/**
 * The everyday answer: a statement of fact, not a green tick over nothing.
 *
 * @param count how many posted entries the run walked; unknown where the log line carries none
 */
function Intact({
  count,
  checkedAt,
  checkedBy,
}: {
  count: number | null | undefined
  checkedAt: string
  checkedBy: string
}) {
  return (
    <p className="flex items-start gap-2.5 text-control">
      <ShieldCheck size={17} className="mt-px shrink-0 text-accent-text" aria-hidden />
      <span>
        {intactSentence(count)}{' '}
        Zuletzt geprüft am {formatDateTime(checkedAt)} durch {checkedBy}.
      </span>
    </p>
  )
}

/**
 * The good sentence, in the number the run walked.
 *
 * @param count the entries walked, `null` where the log line does not carry the figure
 * @returns the sentence, in the singular where a single entry would read wrong in the plural
 */
function intactSentence(count: number | null | undefined): string {
  if (count === 1) return 'Die einzige verbuchte Buchung ist unverändert.'
  if (count === null || count === undefined) return 'Die verbuchten Buchungen sind unverändert.'
  return `Alle ${formatCount(count)} verbuchten Buchungen sind unverändert.`
}

/** The one control of this block. Its label says whether a run is known already. */
function CheckButton({
  label,
  busy,
  onCheck,
}: {
  label: string
  busy: boolean
  onCheck: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" busy={busy} onClick={onCheck}>
        {label}
      </Button>
    </div>
  )
}

/**
 * What the button does, and what it cost the last time it was pressed. Since the seals over the
 * bank statement files are walked by the same run, the sentence names both (backend ADR-0197).
 */
function Explainer({ durationMillis }: { durationMillis: number | null | undefined }) {
  return (
    <p className="text-body text-text-secondary">
      Die Prüfung rechnet die Sicherungskette über das Journal und die Siegel der Bankauszüge
      nach. Sie ändert nichts
      {durationMillis === null || durationMillis === undefined
        ? '.'
        : ` und dauerte beim letzten Mal ${SECONDS.format(durationMillis / 1000)} Sekunden.`}
    </p>
  )
}

/**
 * The honest limit, and it stays on the screen in the good case too: a proof whose reach is only
 * named when it fails is a proof somebody will overstate in the meantime.
 */
function Reach() {
  return (
    <p className="max-w-[80ch] text-body text-text-secondary">
      Was die Prüfung nicht leisten kann: sie belegt, dass die gespeicherten Buchungen
      unverändert sind — nicht, wann sie gespeichert wurden. Für den Nachweis des
      Speicherzeitpunkts braucht es ein Verfahren ausserhalb dieses Programms. Siehe
      «Buchhaltung exportieren», Abschnitt «Was Sie selbst dokumentieren müssen».
    </p>
  )
}

/**
 * The bad answer, in the wording that was decided for it.
 *
 * <p>Deliberately not an {@link ErrorNotice}: the request succeeded. What failed is the books,
 * the text is four sentences rather than a message line, and half of it is advice about what not
 * to do. The danger tokens are the same ones that notice uses, because the weight is the same.
 *
 * @param headline what was found, in one sentence
 * @param advice what not to do and whom to tell; the journal's wording where none is given
 * @param detail the figures underneath it, gaps among them
 */
function BreakNotice({
  headline,
  advice = JOURNAL_ADVICE,
  detail,
}: {
  headline: ReactNode
  advice?: string
  detail?: ReactNode
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-danger/40 bg-danger/8 px-4 py-3">
      <AlertTriangle size={17} className="mt-px shrink-0 text-danger" aria-hidden />
      <div className="grid min-w-0 flex-1 gap-2">
        {headline}
        <p className="max-w-[80ch] text-body">{advice}</p>
        {detail}
      </div>
    </div>
  )
}

/**
 * The break as the run reports it: with the journal number, the day and the fiscal year.
 *
 * <p><b>A break and a gap stand as separate sentences.</b> The one asks which entry was changed,
 * the other asks where a number went — and «die Kette ist ungültig» would answer neither.
 */
function BreakFromRun({ found }: { found: ChainIntegrity }) {
  const first = found.firstBreak

  return (
    <BreakNotice
      headline={
        first && (
          <p className="text-control font-medium">
            Ab Buchung {first.entryNumber} vom{' '}
            {formatDate(first.bookingDate)} stimmt die Sicherung nicht mehr.
          </p>
        )
      }
      detail={
        <>
          <p className="text-body text-text-secondary">
            Geprüft: {formatCount(found.postedEntries)} Buchungen
            {first
              && ` · betroffen ab Kettennummer ${formatCount(first.chainNumber)}`
                + ` (${formatCount(found.affectedEntries)})`}
            {/* The year is missing where its row is gone; then the sentence simply omits it
                rather than showing a hyphen the reader has to interpret. */}
            {first?.fiscalYearLabel && ` · Geschäftsjahr ${first.fiscalYearLabel}`}
          </p>
          {found.gaps.map((gap) => (
            <p
              key={`${gap.afterChainNumber}-${gap.beforeChainNumber}`}
              className="text-body text-text-secondary"
            >
              Zusätzlich: Lücke in der Kettennummer nach {formatCount(gap.afterChainNumber)} —{' '}
              {formatCount(gap.missingCount)} {gap.missingCount === 1 ? 'Nummer fehlt' : 'Nummern fehlen'}.
            </p>
          ))}
        </>
      }
    />
  )
}

/**
 * The break as the log kept it: the German sentence the run wrote, and nothing else.
 *
 * <p>The advice above asks for the journal number and the date, and the line carries neither.
 * So this one says outright where they come from instead of leaving the reader to guess.
 */
function BreakFromLog({ line }: { line: AccessLogRow }) {
  return (
    <BreakNotice
      headline={line.detail && <p className="text-control font-medium">{line.detail}</p>}
      detail={
        <p className="text-body text-text-secondary">
          {line.checkedCount === null || line.checkedCount === undefined
            ? ''
            : `Geprüft: ${formatCount(line.checkedCount)} Buchungen · `}
          Zuletzt geprüft am {formatDateTime(line.accessedAt)} durch {line.accessedBy}.
          Journalnummer und Datum der betroffenen Buchung nennt eine neue Prüfung.
        </p>
      }
    />
  )
}
