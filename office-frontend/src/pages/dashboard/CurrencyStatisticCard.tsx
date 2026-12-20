import { useId, type ComponentProps, type ReactNode } from 'react'
import { NothingToCount, StatisticCard } from './StatisticCard'

/**
 * The card of a statistic with one block per bookkeeping currency.
 *
 * <p>Two currencies are never added. A tenant that changed its bookkeeping currency sees the one
 * it invoices in now and switches to the other; everybody else never sees the switch.
 */
export function CurrencyStatisticCard<Block extends { currencyCode: string }>({
  blocks,
  empty,
  chosen,
  onChoose,
  children,
  ...card
}: {
  /** One entry per bookkeeping currency; undefined while there is no answer. */
  blocks: readonly Block[] | undefined
  /** What stands there when there is no block at all. */
  empty: string
  /** The currency the user switched to. */
  chosen: string | undefined
  onChoose: (currencyCode: string) => void
  /** Draws the block of one currency. */
  children: (block: Block) => ReactNode
} & Pick<
  ComponentProps<typeof StatisticCard>,
  'title' | 'explanation' | 'href' | 'state'
>) {
  const block = blocks?.find(({ currencyCode }) => currencyCode === chosen) ?? blocks?.[0]
  return (
    <StatisticCard
      {...card}
      data={blocks}
      aside={
        blocks !== undefined &&
        blocks.length > 1 &&
        block !== undefined && (
          <CurrencySwitch
            codes={blocks.map(({ currencyCode }) => currencyCode)}
            value={block.currencyCode}
            onChange={onChoose}
          />
        )
      }
    >
      {() => (block === undefined ? <NothingToCount>{empty}</NothingToCount> : children(block))}
    </StatisticCard>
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
    <fieldset className="relative flex shrink-0 rounded-[var(--radius-sm)] bg-sunken p-0.5">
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
