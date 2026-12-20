import { useQuery } from '@tanstack/react-query'
import { listRowsThatFit } from '../../dashboard/listRows'
import { formatDateTime } from '../../lib/format'
import { OFFER_KIND } from '../../lib/salesDocument'
import { ORIGIN } from './origin'
import { dueRemindersQuery } from './queries'
import { WidgetList, WidgetRow } from './WidgetList'

/**
 * The follow-up reminders of the signed-in user that are due.
 *
 * <p>Only their own: a reminder is a personal note to call, not a work queue of the team. Every
 * row is already due — that is what the endpoint answers — so the moment stands in the danger
 * tone. The row leads straight onto the follow-up register of its offer. Where more are due than
 * fit, the heading says so: a reminder nobody sees is worse than none.
 */
export function DueReminders({ tenantId, height }: { tenantId: number; height: number }) {
  const due = useQuery(dueRemindersQuery(tenantId))
  const reminders = due.data ?? []
  const shown = reminders.slice(0, listRowsThatFit(height))

  return (
    <WidgetList
      title="Nachfassen"
      note={
        shown.length < reminders.length ? `${shown.length} von ${reminders.length}` : undefined
      }
      state={due}
      empty="Zurzeit ist nichts nachzufassen."
    >
      {shown.map((reminder) => (
        <WidgetRow
          key={reminder.reminderId}
          to={`${OFFER_KIND.path}/${reminder.documentId}`}
          state={{ ...ORIGIN, tab: 'nachfassen' }}
        >
          <span className="hidden w-26 shrink-0 font-mono text-small text-text-tertiary @2xs:block">
            {reminder.documentNumber ?? 'Entwurf'}
          </span>
          <span className="min-w-0 flex-1 truncate text-body">
            {reminder.partnerName ?? '-'}
            {reminder.note && <span className="text-text-secondary"> · {reminder.note}</span>}
          </span>
          <span className="shrink-0 text-small text-danger">
            {formatDateTime(reminder.dueAt)}
          </span>
        </WidgetRow>
      ))}
    </WidgetList>
  )
}
