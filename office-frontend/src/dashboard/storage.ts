import { api } from '../lib/api'
import type { DashboardAnswer, DashboardLayout } from '../lib/types'
import type { Placement } from './grid'

/**
 * The address of the overview of the user signed in. Whose overview it is, the session says.
 *
 * @param tenantId the active tenant
 * @returns the path
 */
export function dashboardUrl(tenantId: number): string {
  return `/api/tenants/${tenantId}/dashboard`
}

/**
 * The cache key of the stored arrangement.
 *
 * @param tenantId the active tenant
 * @returns the key under which the arrangement is kept
 */
export function dashboardKey(tenantId: number) {
  return ['dashboard', tenantId] as const
}

/**
 * Reads how the user arranged the overview.
 *
 * @param tenantId the active tenant
 * @returns the answer, without a layout where the user sees the standard
 */
export function fetchDashboard(tenantId: number): Promise<DashboardAnswer> {
  return api.get<DashboardAnswer>(dashboardUrl(tenantId))
}

/**
 * Stores an arrangement, on the state it was read in.
 *
 * @param tenantId the active tenant
 * @param widgets every widget with its place; none for an empty overview
 * @param lockVersion the state of the stored arrangement; left out where there is none yet
 * @returns the stored arrangement; rejected with 409 where it changed in the meantime
 */
export function saveDashboard(
  tenantId: number,
  widgets: readonly Placement[],
  lockVersion?: number,
): Promise<DashboardLayout> {
  return api.put<DashboardLayout>(dashboardUrl(tenantId), { widgets, lockVersion })
}

/**
 * Removes the user's arrangement, so the standard shows again.
 *
 * @param tenantId the active tenant
 */
export function resetDashboard(tenantId: number): Promise<void> {
  return api.delete<void>(dashboardUrl(tenantId))
}
