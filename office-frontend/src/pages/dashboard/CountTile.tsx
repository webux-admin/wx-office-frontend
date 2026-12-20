import { useQuery } from '@tanstack/react-query'
import { Spinner } from '../../components/Spinner'
import { formatCount } from '../../lib/format'
import type { Size } from '../../dashboard/grid'
import { ModuleTile, type TileLook } from './ModuleTile'
import { totalOf, type RecordsQuery } from './queries'

/** What a tile with a number on it says and where it leads. */
export type CountTileContent = TileLook & {
  query: (tenantId: number) => RecordsQuery
  /** The line under the name, for example «3 Entwürfe». */
  detail: (count: number) => string
}

/** A tile of the overview that counts the records behind it. */
export function CountTile({
  content,
  tenantId,
  size,
}: {
  content: CountTileContent
  tenantId: number
  size: Size
}) {
  // A tile shows one number, so it reads the total off one row instead of loading them all.
  const count = useQuery({ ...content.query(tenantId), select: totalOf })
  const detail = count.isPending
    ? undefined
    : count.data === undefined
      ? 'Nicht geladen'
      : content.detail(count.data)

  return (
    <ModuleTile
      look={content}
      size={size}
      number={count.isPending ? <Spinner size={12} /> : formatCount(count.data)}
      detail={detail}
    />
  )
}
