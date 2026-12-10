import { Link } from 'react-router-dom'
import { WarningNotice } from '../../components/Notice'
import { BANK_STATEMENT_PATH } from '../../lib/banking'
import { awaitingDetailSentence } from '../../lib/clearing'
import type { WorklistCount } from '../../lib/types'

/**
 * The note above the clearing basket about batch credits whose items have not arrived
 * (backend ADR-0200, ADR-0111).
 *
 * <p>The payments inside such a batch are not in the basket and cannot be until the camt.054 is
 * read. Without this line the basket would look finished while 48’000 lie unresolved — the
 * badge counts them, and the screen it leads to has to say why.
 *
 * <p>Its own part so the basket gains one line, and the count it reads is the one the badge and
 * the dunning work list read (ADR-0043).
 */
export function AwaitingDetailNotice({ count }: { count: WorklistCount | undefined }) {
  const sentence = awaitingDetailSentence(count)
  if (sentence === undefined) return null
  return (
    <WarningNotice>
      {sentence} Ihre Einzelposten stehen erst in dieser Liste, wenn der camt.054 eingelesen
      ist.{' '}
      <Link className="underline" to={BANK_STATEMENT_PATH}>
        Zu den Bankauszügen
      </Link>
    </WarningNotice>
  )
}
