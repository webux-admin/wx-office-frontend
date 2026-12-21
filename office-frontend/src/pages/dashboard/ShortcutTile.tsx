import type { Size } from '../../dashboard/grid'
import type { NavCounterKey } from '../../layout/navigation'
import { navCountText, useNavCounters } from '../../layout/useNavCounters'
import { formatCount } from '../../lib/format'
import { ModuleTile, type TileLook } from './ModuleTile'

/**
 * A tile that leads to one screen of the menu.
 *
 * <p>Under the name stands where the screen belongs. Where the menu shows how much is waiting
 * there, the tile says that instead — the same number, read once for both.
 */
export function ShortcutTile({
  look,
  place,
  counter,
  tenantId,
  size,
}: {
  look: TileLook
  /** The folder or group of the menu the screen stands in. */
  place: string
  counter?: NavCounterKey
  tenantId: number
  size: Size
}) {
  const counts = useNavCounters(tenantId, counter)
  const waiting = counter === undefined ? 0 : (counts[counter] ?? 0)
  const says = counter !== undefined && waiting > 0

  return (
    <ModuleTile
      look={look}
      size={size}
      number={says ? formatCount(waiting) : undefined}
      detail={says ? navCountText(counter, waiting) : place}
    />
  )
}
