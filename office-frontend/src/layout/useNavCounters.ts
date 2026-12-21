import { useQuery } from '@tanstack/react-query'
import { attentionKey, fetchAttention } from '../lib/accounting'
import { fetchWorklistCount, worklistCountKey } from '../lib/clearing'
import {
  billedChangeNoticeCountKey,
  fetchOpenBilledChangeNoticeCount,
} from '../lib/subscription'
import { formatCount } from '../lib/format'
import { myTicketCountQuery } from '../lib/myTickets'
import type { NavCounterKey } from './navigation'

/** What each number counts, for whoever hears it and on the tile of the overview. */
const COUNTED: Record<NavCounterKey, string> = {
  CLEARING: 'offen',
  ACCOUNTING_DRAFTS: 'offen',
  SUBSCRIPTION_NOTICES: 'offen',
  MY_TICKETS: 'neu',
}

/**
 * @param counter the counter
 * @param count its number
 * @returns «29 offen», or «3 neu» for the tickets
 */
export function navCountText(counter: NavCounterKey, count: number): string {
  return `${formatCount(count)} ${COUNTED[counter]}`
}

/**
 * The numbers the sidebar shows beside its entries, and the tile on the overview that leads to the
 * same screen.
 *
 * <p><b>It lives here and not in a `lib/` module, because the counters belong to the menu.</b>
 * Until then it sat in `lib/clearing.ts` and answered a `WorklistCount` — the count of one
 * screen — which is why a second counter could not use it. What travels now is a map keyed by
 * the counter, so every entry reads its own number and none of them knows about the others.
 *
 * <p><b>The queries are declared unconditionally and each is switched on by its key.</b> Hooks
 * may not be called in a condition, and a hook per counter would multiply with the list. React
 * Query folds the calls of the individual `NavItem`s together over the query key, so it stays
 * at one request per counter however many entries ask.
 *
 * <p><b>A failure shows nothing.</b> No badge, no red box — a navigation showing an error is
 * more broken than one showing no number (ADR-0043). Hence `retry: false` and an empty map.
 *
 * @param tenantId the tenant, `null` while none is chosen
 * @param counter  which counter this entry wants, `undefined` for an entry without one
 * @returns the numbers that could be read; a counter that failed or was not asked is missing
 */
export function useNavCounters(
  tenantId: number | null | undefined,
  counter: NavCounterKey | undefined,
): Partial<Record<NavCounterKey, number>> {
  const tenant = tenantId ?? 0
  const known = tenantId !== null && tenantId !== undefined

  const clearing = useQuery({
    queryKey: worklistCountKey(tenant),
    queryFn: () => fetchWorklistCount(tenant),
    enabled: known && counter === 'CLEARING',
    // A number that changes once or twice a day needs no faster poll; coming back to the tab
    // is the moment it matters.
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  })

  const drafts = useQuery({
    queryKey: attentionKey(tenant),
    queryFn: () => fetchAttention(tenant),
    enabled: known && counter === 'ACCOUNTING_DRAFTS',
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  })

  const notices = useQuery({
    queryKey: billedChangeNoticeCountKey(tenant),
    queryFn: () => fetchOpenBilledChangeNoticeCount(tenant),
    enabled: known && counter === 'SUBSCRIPTION_NOTICES',
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  })

  const myTickets = useQuery({
    ...myTicketCountQuery(tenant),
    enabled: known && counter === 'MY_TICKETS',
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  })

  const counts: Partial<Record<NavCounterKey, number>> = {}
  if (clearing.data !== undefined) {
    // A batch credit waiting for its camt.054 holds payments nobody can assign yet. It counts
    // like an open one, or the badge would say nothing while 48’000 lie unresolved (backend
    // ADR-0200).
    counts.CLEARING = clearing.data.open + (clearing.data.awaitingDetail ?? 0)
  }
  if (notices.data !== undefined) {
    counts.SUBSCRIPTION_NOTICES = notices.data.open
  }
  // Only what is new, not all there is to do: tickets are the normal state of a working day, and a
  // number that never goes away is one nobody reads (frontend ADR-0127).
  if (myTickets.data !== undefined) {
    counts.MY_TICKETS = myTickets.data.unseen
  }
  // Only where a period is actually about to be locked. In hand bookkeeping a draft is the
  // normal state of an entry somebody is in the middle of, and a permanent badge for the
  // normal case is the fastest way to teach people to stop looking at badges — on the very
  // channel real trouble is reported through. The deadline itself is worked out by the
  // backend, where the three bolts and the clock are; the screen only asks whether the field
  // is filled.
  if (drafts.data !== undefined && drafts.data.lockingOn !== null
      && drafts.data.lockingOn !== undefined) {
    counts.ACCOUNTING_DRAFTS = drafts.data.drafts
  }
  return counts
}
