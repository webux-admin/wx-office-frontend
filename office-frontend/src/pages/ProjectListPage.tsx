import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { Badge } from '../components/Badge'
import { DataTable, type Column } from '../components/DataTable'
import { EmptyState } from '../components/Notice'
import { LinkButton } from '../components/LinkButton'
import { PageHeader } from '../components/PageHeader'
import { Panel } from '../components/Panel'
import { QuickSearchField } from '../components/QuickSearch'
import { SelectField } from '../components/SelectField'
import { useQuickSearch } from '../components/useQuickSearch'
import { useAuth } from '../auth/useAuth'
import { RequireTenant } from '../layout/RequireTenant'
import { api } from '../lib/api'
import { formatCount, formatDate } from '../lib/format'
import { originState } from '../lib/origin'
import { emptyPage, listQuery, PAGE_SIZE } from '../lib/paging'
import {
  INTERNAL_PROJECT_LABEL,
  PROJECT_KIND_FILTER_LABELS,
  PROJECT_MODULE,
  PROJECT_PATH,
  PROJECT_RIGHTS,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_TONES,
  internalParameter,
  isInternalProject,
  isProjectKindFilter,
  isProjectStatus,
  projectPeriod,
  projectsKey,
  projectsUrl,
  type ProjectKindFilter,
} from '../lib/project'
import { projectPhaseText } from '../lib/projectPhase'
import type { Page, Project, ProjectStatus } from '../lib/types'

/** Where the mask returns to, and what its back link says. */
const ORIGIN = originState(PROJECT_PATH, 'Projekte')

/**
 * The projects of the tenant, newest number first.
 *
 * <p>The search looks into number, name and the name of the customer — the last one is
 * answered by the backend, which asks the partner module, so this screen never sifts rows.
 *
 * <p>Archived projects stay out unless the filter asks for them: put away means out of the
 * way. The backend leaves them out by itself when no status is sent.
 *
 * <p>An internal project says «Intern» where the customer stands, and the filter «Art» asks the
 * backend for customer projects or internal ones only (backend ADR-0211).
 *
 * <p>The column «Phase» stands where a project of the page has phases, and names the current one,
 * as the backend works it out from one query for the page (backend ADR-0217). A page of projects
 * without phases looks as it did before.
 */
export function ProjectListPage() {
  return (
    <RequireTenant permission={PROJECT_RIGHTS.read} module={PROJECT_MODULE}>
      {(tenantId) => <ProjectList tenantId={tenantId} />}
    </RequireTenant>
  )
}

function ProjectList({ tenantId }: { tenantId: number }) {
  const { can } = useAuth()
  const search = useQuickSearch()
  const [status, setStatus] = useState<ProjectStatus | ''>('')
  const [kind, setKind] = useState<ProjectKindFilter>('')
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState('projectNumber,desc')
  const mayWrite = can(PROJECT_RIGHTS.write)

  const query = listQuery({
    search: search.term,
    status,
    internal: internalParameter(kind),
    page,
    size: PAGE_SIZE,
    sort,
  })
  const projects = useQuery({
    queryKey: [...projectsKey(tenantId), 'list', query],
    queryFn: () => api.get<Page<Project>>(`${projectsUrl(tenantId)}?${query}`),
    placeholderData: keepPreviousData,
  })

  const result = projects.data ?? emptyPage<Project>()
  const filtered = search.term !== '' || status !== '' || kind !== ''
  const phased = result.content.some((project) => project.phases != null)

  const columns: Column<Project>[] = [
    {
      key: 'number',
      header: 'Nummer',
      width: 'w-[6.875rem]',
      sortKey: 'projectNumber',
      render: (project) => (
        <span className="font-mono text-small text-text-tertiary">{project.projectNumber}</span>
      ),
    },
    {
      key: 'name',
      header: 'Projekt',
      sortKey: 'name',
      render: (project) => (
        <Link
          to={`${PROJECT_PATH}/${project.id}`}
          state={ORIGIN}
          className="font-medium transition-colors hover:text-accent-text"
        >
          {project.name}
        </Link>
      ),
    },
    {
      key: 'customer',
      header: 'Kunde',
      render: (project) =>
        isInternalProject(project) ? (
          <span className="text-text-tertiary">{INTERNAL_PROJECT_LABEL}</span>
        ) : (
          <span className="text-text-secondary">{project.customerName ?? '-'}</span>
        ),
    },
    {
      key: 'responsible',
      header: 'Verantwortlich',
      width: 'w-[10.625rem]',
      render: (project) => (
        <span className="text-text-secondary">{project.responsibleName ?? '-'}</span>
      ),
    },
    {
      key: 'period',
      header: 'Zeitraum',
      width: 'w-[12.5rem]',
      sortKey: 'startDate',
      render: (project) => (
        <span className="text-text-secondary tabular-nums">
          {projectPeriod(project.startDate, project.endDate, formatDate)}
        </span>
      ),
    },
    ...(phased ? [phaseColumn] : []),
    {
      key: 'status',
      header: 'Status',
      width: 'w-[8.125rem]',
      render: (project) => (
        <Badge tone={PROJECT_STATUS_TONES[project.status]}>{PROJECT_STATUS_LABELS[project.status]}</Badge>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Projekte"
        subtitle={`${formatCount(result.totalElements)} Projekte`}
      >
        {mayWrite && (
          <LinkButton to={`${PROJECT_PATH}/neu`} state={ORIGIN}>
            <Plus size={15} aria-hidden />
            Projekt
          </LinkButton>
        )}
      </PageHeader>

      <div className="px-8 pb-12">
        <Panel padded={false}>
          <div className="flex flex-wrap items-end gap-4 border-b border-line-subtle px-5 py-4">
            <QuickSearchField
              value={search.value}
              onChange={(next) => {
                search.setValue(next)
                setPage(0)
              }}
              placeholder="Nummer, Projekt oder Kunde"
              maxLength={120}
            />
            <SelectField
              label="Status"
              value={status}
              onChange={(event) => {
                const value = event.target.value
                setStatus(isProjectStatus(value) ? value : '')
                setPage(0)
              }}
            >
              <option value="">Ohne Archiv</option>
              {Object.entries(PROJECT_STATUS_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Art"
              value={kind}
              onChange={(event) => {
                const value = event.target.value
                setKind(isProjectKindFilter(value) ? value : '')
                setPage(0)
              }}
            >
              {Object.entries(PROJECT_KIND_FILTER_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </SelectField>
          </div>

          <DataTable
            columns={columns}
            rows={result.content}
            keyOf={(project) => project.id}
            rowTo={(project) => `${PROJECT_PATH}/${project.id}`}
            rowState={ORIGIN}
            page={result}
            onPageChange={setPage}
            sort={sort}
            onSortChange={(next) => {
              setSort(next)
              setPage(0)
            }}
            loading={projects.isPending}
            error={projects.error}
            empty={
              <EmptyState
                title={filtered ? 'Nichts gefunden' : 'Noch keine Projekte'}
                description={
                  filtered
                    ? 'Für diese Suche gibt es kein Projekt. Ein anderer Begriff, Status oder eine andere Art hilft vielleicht.'
                    : 'Ein Projekt hält fest, woran gearbeitet wird, für einen Kunden oder für die eigene Firma.'
                }
              >
                {!filtered && mayWrite && (
                  <LinkButton to={`${PROJECT_PATH}/neu`} state={ORIGIN}>
                    <Plus size={15} aria-hidden />
                    Erstes Projekt anlegen
                  </LinkButton>
                )}
              </EmptyState>
            }
          />
        </Panel>
      </div>
    </>
  )
}

/**
 * The current phase of a project, or that all are completed; empty for a project without phases.
 * How many are completed stands beside it, quieter.
 */
const phaseColumn: Column<Project> = {
  key: 'phase',
  header: 'Phase',
  hideBelow: 'sm',
  render: (project) =>
    project.phases == null ? null : (
      <span className="inline-flex flex-wrap items-baseline gap-x-2">
        <span className={project.phases.currentName == null ? 'text-text-tertiary' : 'text-text-primary'}>
          {projectPhaseText(project.phases)}
        </span>
        <span className="text-small text-text-tertiary tabular-nums">
          {project.phases.completed}/{project.phases.total}
          <span className="sr-only"> abgeschlossen</span>
        </span>
      </span>
    ),
}
