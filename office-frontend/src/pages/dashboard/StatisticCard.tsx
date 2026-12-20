import { useId, type ReactNode } from 'react'
import { Button } from '../../components/Button'
import { Spinner } from '../../components/Spinner'
import { Tooltip } from '../../components/Tooltip'
import type { ListState } from './WidgetList'

/**
 * The card of a statistic on the overview: what it shows, what exactly that means, and one block
 * per bookkeeping currency.
 *
 * <p>Two currencies are never added. A tenant that changed its bookkeeping currency sees the one
 * it invoices in now and switches to the other; everybody else never sees the switch.
 */
export function StatisticCard<Block extends { currencyCode: string }>({
  title,
  explanation,
  state,
  blocks,
  chosen,
  onChoose,
  children,
}: {
  title: string
  /** What the figures count and what they do not. */
  explanation: string
  /** Still asking, failed, or here. */
  state: ListState
  /** One entry per bookkeeping currency; undefined while there is no answer. */
  blocks: readonly Block[] | undefined
  /** The currency the user switched to. */
  chosen: string | undefined
  onChoose: (currencyCode: string) => void
  /** Draws the block of one currency. */
  children: (block: Block) => ReactNode
}) {
  const block = blocks?.find(({ currencyCode }) => currencyCode === chosen) ?? blocks?.[0]
  return (
    <section
      aria-label={title}
      aria-busy={state.isPending}
      className="@container flex h-full min-h-0 flex-col rounded-[var(--radius-lg)] border border-line-subtle bg-surface p-4"
    >
      <div className="flex min-h-5 shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 className="text-body leading-4 font-semibold">{title}</h2>
          <Tooltip label={`Was «${title}» zählt`} text={explanation} />
        </div>
        {blocks !== undefined && blocks.length > 1 && block !== undefined && (
          <CurrencySwitch
            codes={blocks.map(({ currencyCode }) => currencyCode)}
            value={block.currencyCode}
            onChange={onChoose}
          />
        )}
      </div>
      {blocks !== undefined ? (
        block === undefined ? (
          <p className="mt-3 text-body text-text-secondary">Noch keine Rechnung ausgestellt.</p>
        ) : (
          children(block)
        )
      ) : state.isPending ? (
        <p className="mt-3 text-text-tertiary">
          <Spinner size={14} label={`${title} wird geladen`} />
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <p role="alert" className="text-body text-danger">
            Die Zahlen liessen sich nicht laden.
          </p>
          <Button variant="ghost" onClick={() => void state.refetch()}>
            Erneut versuchen
          </Button>
        </div>
      )}
    </section>
  )
}

/** Switches between the bookkeeping currencies, small enough to stand beside a heading. */
function CurrencySwitch({
  codes,
  value,
  onChange,
}: {
  codes: readonly string[]
  value: string
  onChange: (code: string) => void
}) {
  const name = useId()
  return (
    <fieldset className="flex shrink-0 rounded-[var(--radius-sm)] bg-sunken p-0.5">
      <legend className="sr-only">Buchführungswährung</legend>
      {codes.map((code) => (
        <label
          key={code}
          className={`relative cursor-pointer rounded-[var(--radius-xs)] px-1 text-caption leading-4 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[0.125rem] has-[:focus-visible]:outline-accent-text ${
            code === value
              ? 'bg-surface font-medium text-text-primary'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          <input
            type="radio"
            name={name}
            checked={code === value}
            onChange={() => onChange(code)}
            className="sr-only"
          />
          {code}
        </label>
      ))}
    </fieldset>
  )
}
