import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { projectsKey } from '../../lib/project'
import {
  phaseIdsMoved,
  projectPhaseOrderUrl,
  projectPhaseStepUrl,
  projectPhaseUrl,
  projectPhaseWriteScope,
  projectPhasesKey,
  projectPhasesUrl,
  toPhaseRequest,
  type PhaseEdit,
  type PhaseForm,
} from '../../lib/projectPhase'
import { ticketsKey } from '../../lib/ticket'
import type { ProjectPhase, ProjectPhaseOrderRequest, ProjectPhaseStateRequest } from '../../lib/types'

/**
 * The phases of a project, as the project module keeps them (backend ADR-0217).
 *
 * @param tenantId the tenant
 * @param projectId the project, `null` for one that is not stored yet and has none
 * @returns the query; its data are the phases in their order
 */
export function useProjectPhases(tenantId: number, projectId: number | null) {
  return useQuery({
    queryKey: projectPhasesKey(tenantId, projectId ?? 0),
    queryFn: () => api.get<ProjectPhase[]>(projectPhasesUrl(tenantId, projectId ?? 0)),
    enabled: projectId !== null,
  })
}

/**
 * Every way that writes on the phases of a project, one after the other.
 *
 * <p>Each answers with all phases, and the next one is made on that answer: an order step names
 * the order the step before left behind, completing names the version the last change gave. What
 * was refused reads the phases anew, so the bar shows what somebody else did.
 *
 * @param tenantId the tenant
 * @param projectId the project
 * @returns the mutations: `add`, `change`, `step`, `move` and `remove`
 */
export function usePhaseWrites(tenantId: number, projectId: number) {
  const queryClient = useQueryClient()
  const key = projectPhasesKey(tenantId, projectId)
  const scope = projectPhaseWriteScope(projectId)
  const latest = () => queryClient.getQueryData<ProjectPhase[]>(key) ?? []

  const settled = {
    scope,
    onSuccess: (phases: ProjectPhase[]) => {
      queryClient.setQueryData(key, phases)
      // The list names the current phase of every project; the tickets name their phase.
      void queryClient.invalidateQueries({ queryKey: [...projectsKey(tenantId), 'list'] })
      void queryClient.invalidateQueries({ queryKey: ticketsKey(tenantId) })
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: key }),
  }

  const add = useMutation({
    ...settled,
    mutationFn: (form: PhaseForm) =>
      api.post<ProjectPhase[]>(projectPhasesUrl(tenantId, projectId), toPhaseRequest(form, null)),
  })

  const change = useMutation({
    ...settled,
    mutationFn: ({ phaseId, edit }: { phaseId: number; edit: PhaseEdit }) =>
      api.put<ProjectPhase[]>(
        projectPhaseUrl(tenantId, projectId, phaseId),
        toPhaseRequest(edit, edit.lockVersion),
      ),
  })

  const step = useMutation({
    ...settled,
    mutationFn: ({ phaseId, to }: { phaseId: number; to: 'complete' | 'reopen' }) => {
      const phase = latest().find((candidate) => candidate.id === phaseId)
      const body: ProjectPhaseStateRequest = { lockVersion: phase?.lockVersion ?? 0 }
      return api.post<ProjectPhase[]>(projectPhaseStepUrl(tenantId, projectId, phaseId, to), body)
    },
  })

  const move = useMutation({
    ...settled,
    mutationFn: ({ phaseId, by }: { phaseId: number; by: -1 | 1 }) => {
      const body: ProjectPhaseOrderRequest = { phaseIds: phaseIdsMoved(latest(), phaseId, by) }
      return api.put<ProjectPhase[]>(projectPhaseOrderUrl(tenantId, projectId), body)
    },
  })

  const remove = useMutation({
    ...settled,
    mutationFn: (phaseId: number) =>
      api.delete<ProjectPhase[]>(projectPhaseUrl(tenantId, projectId, phaseId)),
  })

  return { add, change, step, move, remove }
}
