import { visibleNavGroups } from '../../layout/navigation'
import type { LicensedModuleCode } from '../../lib/modules'
import { WIDGETS, type Widget } from './catalogue'
import { shortcutWidgets } from './shortcuts'

/**
 * The widgets a session may put on its overview.
 *
 * <p>Two sources, as in the sidebar: the permission says who may, the switch says whether the
 * tenant runs the module at all (backend ADR-0060). A widget that is not among them is neither
 * offered nor drawn, and where it lies on a stored overview its place is kept for it.
 *
 * @param can whether the session holds a permission
 * @param runs whether the tenant runs a module
 * @param superuser whether the session belongs to a superuser
 * @returns the widgets of the catalogue, then a tile for every other screen of the menu
 */
export function allowedWidgets(
  can: (permission: string) => boolean,
  runs: (module: LicensedModuleCode) => boolean,
  superuser: boolean,
): Widget[] {
  return [
    ...WIDGETS.filter(
      ({ permission, module }) => can(permission) && (module === undefined || runs(module)),
    ),
    ...shortcutWidgets(visibleNavGroups(can, runs, superuser)),
  ]
}
