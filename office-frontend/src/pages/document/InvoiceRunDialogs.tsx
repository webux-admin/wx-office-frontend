import { useEffect, useState, type RefObject } from 'react'
import { useAuth } from '../../auth/useAuth'
import {
  maySendMany,
  withIssued,
  withSent,
  withoutUnmailable,
  type InvoiceFinaliseOutcome,
} from '../../lib/invoiceRun'
import { useRunsModule } from '../../lib/modules'
import { FinaliseRunDialog } from './FinaliseRunDialog'
import { MailRunDialog } from './MailRunDialog'
import { useInvoiceRunMemory } from './useInvoiceRunMemory'

/**
 * What is being done with which invoices, in the order their numbers follow.
 *
 * <p>`warnings` is what the screen knows about the selection and the backend does not, for example
 * a part of the month that is missing from the drafts.
 */
export type InvoiceRunStep = {
  kind: 'issue' | 'send'
  documentIds: number[]
  warnings?: string[]
}

/** The box that is or was open last, kept while it fades, and how often one has been opened. */
type Opened = { step: InvoiceRunStep; times: number }

/**
 * The two boxes over a selection of invoices — issue, then send what was issued — for the two
 * screens that offer them: the list of invoices and the monthly invoices (frontend ADR-0099).
 *
 * <p>The way from the one to the other is here, so both screens offer it alike: only where the
 * session may send and the tenant runs the outbox. What was issued and is not sent yet is kept
 * here as well, over the screens ({@link useInvoiceRunMemory}).
 *
 * @param step what is open; `null` for nothing
 * @param onStep opens another step, or closes with `null`
 * @param focusAfter takes the focus when a box closes and the button that opened it is gone or off
 * @param onIssued told what is issued now, by a run or found issued after one that broke
 */
export function InvoiceRunDialogs({
  tenantId,
  step,
  onStep,
  focusAfter,
  onIssued,
}: {
  tenantId: number
  step: InvoiceRunStep | null
  onStep: (step: InvoiceRunStep | null) => void
  focusAfter: RefObject<HTMLElement | null>
  onIssued?: (outcome: Pick<InvoiceFinaliseOutcome, 'issued' | 'skipped'>) => void
}) {
  const { can } = useAuth()
  const runs = useRunsModule()
  const { memory, remember } = useInvoiceRunMemory(tenantId)

  // A box is on screen longer than its step: it fades. Both keep the step they were opened with,
  // and each opening starts a box from its preview again.
  const [issue, setIssue] = useState<Opened | null>(null)
  const [send, setSend] = useState<Opened | null>(null)
  if (step?.kind === 'issue' && issue?.step !== step) {
    setIssue({ step, times: (issue?.times ?? 0) + 1 })
  }
  if (step?.kind === 'send' && send?.step !== step) {
    setSend({ step, times: (send?.times ?? 0) + 1 })
  }

  // The box gives the focus back to the button that opened it. Where that is gone — nothing left to
  // issue — or off, the keyboard would start again at the top of the page.
  const closed = step === null && (issue !== null || send !== null)
  useEffect(() => {
    if (!closed) return
    const active = document.activeElement
    const lost =
      !(active instanceof HTMLElement) ||
      active === document.body ||
      active.closest('[role="dialog"]') !== null ||
      (active instanceof HTMLButtonElement && active.disabled)
    if (lost) focusAfter.current?.focus()
  }, [closed, focusAfter])

  return (
    <>
      {issue !== null && (
        <FinaliseRunDialog
          key={`issue-${issue.times}`}
          tenantId={tenantId}
          open={step === issue.step}
          documentIds={issue.step.documentIds}
          warnings={issue.step.warnings ?? []}
          heldBack={new Set(memory.heldBack)}
          onClose={() => onStep(null)}
          onIssued={(outcome) => {
            remember((before) => withIssued(before, outcome))
            onIssued?.(outcome)
          }}
          onSend={
            maySendMany(can, runs)
              ? (documentIds) => onStep({ kind: 'send', documentIds })
              : undefined
          }
        />
      )}
      {send !== null && (
        <MailRunDialog
          key={`send-${send.times}`}
          tenantId={tenantId}
          open={step === send.step}
          documentIds={send.step.documentIds}
          onClose={() => onStep(null)}
          onSent={(outcome) =>
            remember((before) => withSent(before, send.step.documentIds, outcome))
          }
          onLeft={(preview) => remember((before) => withoutUnmailable(before, preview))}
        />
      )}
    </>
  )
}
