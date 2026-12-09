import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Columns3Cog } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/useAuth'
import {
  LIST_LAYOUT_DEFAULT_RIGHT,
  choiceOrder,
  listLayoutsKey,
  moveKey,
  resetOwnListLayout,
  sameColumns,
  saveDefaultListLayout,
  saveOwnListLayout,
  shownKeys,
  type LayoutSource,
} from '../lib/listLayout'
import type { ListLayouts } from '../lib/types'
import { Button } from './Button'
import { CheckboxField } from './CheckboxField'
import type { Column } from './DataTable'
import { Dialog } from './Dialog'
import { DialogCancelButton } from './DialogCancelButton'
import { ErrorNotice } from './Notice'
import { RowOrderButtons } from './RowOrderButtons'
import type { ListLayoutState } from './useListLayout'

/** Says where the columns on screen come from, as the first line of the dialog. */
const SOURCE_SENTENCES: Record<LayoutSource, string> = {
  own: 'Die Liste zeigt Ihre eigene Wahl.',
  tenant: 'Die Liste zeigt die Vorgabe für alle.',
  list: 'Die Liste zeigt ihre Grundeinstellung.',
}

/** The keys of a change and the state it is saved on. */
type Change = { columns: string[]; lockVersion?: number }

/**
 * The button «Spalten» and the dialog behind it: which columns a list shows, and in which
 * order.
 *
 * <p>Stands in the toolbar of the list, beside the quick search, because the choice decides
 * what the search runs through (backend ADR-0185). A choice is the user's own and follows them
 * to every device; with {@link LIST_LAYOUT_DEFAULT_RIGHT} it can become the default for
 * everybody without a choice of their own.
 *
 * <p>The column that names the row stays ticked: without it a row could not be opened.
 */
export function ColumnChooser<T>({
  layout,
  className = '',
}: {
  layout: ListLayoutState<T>
  /** Places the button in the toolbar, for example `ml-auto`. */
  className?: string
}) {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [order, setOrder] = useState<string[]>([])
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set())
  const cacheKey = listLayoutsKey(layout.tenantId, layout.list)
  const mayWriteDefault = can(LIST_LAYOUT_DEFAULT_RIGHT)
  const chosen = shownKeys(order, shown)

  // A refused change reads the stored state again, so the next try is saved on it rather than
  // running into the same 409.
  const reread = () => void queryClient.invalidateQueries({ queryKey: cacheKey })

  const saveOwn = useMutation({
    mutationFn: ({ columns, lockVersion }: Change) =>
      saveOwnListLayout(layout.tenantId, layout.list, columns, lockVersion),
    onSuccess: (own) => {
      queryClient.setQueryData<ListLayouts>(cacheKey, (before) => ({ ...before, own }))
      setOpen(false)
    },
    onError: reread,
  })

  const resetOwn = useMutation({
    mutationFn: () => resetOwnListLayout(layout.tenantId, layout.list),
    onSuccess: () => {
      queryClient.setQueryData<ListLayouts>(cacheKey, (before) => ({ ...before, own: undefined }))
      setOpen(false)
    },
    onError: reread,
  })

  const saveDefault = useMutation({
    mutationFn: async ({ columns, lockVersion, dropOwn }: Change & { dropOwn: boolean }) => {
      const tenantDefault = await saveDefaultListLayout(
        layout.tenantId,
        layout.list,
        columns,
        lockVersion,
      )
      // Whoever sets the default sees what everybody sees: an own choice would hide it from
      // exactly the person who just arranged it.
      if (dropOwn) await resetOwnListLayout(layout.tenantId, layout.list)
      return tenantDefault
    },
    onSuccess: (tenantDefault) => {
      queryClient.setQueryData<ListLayouts>(cacheKey, { tenantDefault })
      setOpen(false)
    },
    onError: reread,
  })

  const busy = saveOwn.isPending || resetOwn.isPending || saveDefault.isPending
  const error = saveOwn.error ?? resetOwn.error ?? saveDefault.error

  /** Stores the ticked columns as the user's own choice. */
  const apply = () =>
    saveOwn.mutate({ columns: chosen, lockVersion: layout.stored?.own?.lockVersion })

  const openChooser = () => {
    setOrder(choiceOrder(layout.keys, layout.offered.map((column) => column.key)))
    setShown(new Set(layout.keys))
    saveOwn.reset()
    resetOwn.reset()
    saveDefault.reset()
    setOpen(true)
  }

  const tick = (key: string, on: boolean) => {
    const next = new Set(shown)
    if (on) next.add(key)
    else next.delete(key)
    setShown(next)
  }

  const nameOf = (key: string) =>
    columnName(layout.offered.find((column) => column.key === key), key)

  return (
    <>
      <Button
        variant="secondary"
        onClick={openChooser}
        disabled={!layout.ready}
        className={className}
      >
        <Columns3Cog size={15} aria-hidden />
        Spalten
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Spalten"
        description={`${SOURCE_SENTENCES[layout.source]} Gesucht wird in den Spalten, die sichtbar sind.`}
        dirty={!sameColumns(chosen, layout.keys)}
        onSubmit={busy ? undefined : apply}
        footer={
          <>
            <DialogCancelButton />
            <Button onClick={apply} busy={saveOwn.isPending} disabled={busy} shortcut>
              Übernehmen
            </Button>
          </>
        }
      >
        <ul aria-label="Spalten der Liste" className="divide-y divide-line-subtle">
          {order.map((key, index) => {
            const name = nameOf(key)
            const fixed = key === layout.fixed
            return (
              <li key={key} className="flex items-center justify-between gap-3 py-2">
                <CheckboxField
                  label={name}
                  checked={shown.has(key)}
                  disabled={fixed}
                  tooltip={fixed ? 'Immer sichtbar, sie öffnet den Eintrag.' : undefined}
                  onChange={(event) => tick(key, event.target.checked)}
                />
                <RowOrderButtons
                  name={name}
                  upDisabled={index === 0}
                  downDisabled={index === order.length - 1}
                  onUp={() => setOrder(moveKey(order, key, -1))}
                  onDown={() => setOrder(moveKey(order, key, 1))}
                />
              </li>
            )
          })}
        </ul>
        {/* Below the list rather than in the foot: four long labels do not fit on one rule, and
            these two are the rarer way out. */}
        {(layout.stored?.own !== undefined || mayWriteDefault) && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-4">
            {layout.stored?.own !== undefined && (
              <Button
                variant="ghost"
                onClick={() => resetOwn.mutate()}
                busy={resetOwn.isPending}
                disabled={busy}
              >
                Auf Vorgabe zurücksetzen
              </Button>
            )}
            {mayWriteDefault && (
              <Button
                variant="secondary"
                onClick={() =>
                  saveDefault.mutate({
                    columns: chosen,
                    lockVersion: layout.stored?.tenantDefault?.lockVersion,
                    dropOwn: layout.stored?.own !== undefined,
                  })
                }
                busy={saveDefault.isPending}
                disabled={busy}
              >
                Als Vorgabe für alle speichern
              </Button>
            )}
          </div>
        )}
        {mayWriteDefault && (
          <p className="mt-2 text-small text-text-tertiary">
            «Als Vorgabe für alle speichern» gilt für jeden ohne eigene Wahl, auch für Sie.
          </p>
        )}
        {error !== null && (
          <div className="mt-4" aria-live="polite">
            <ErrorNotice error={error} />
          </div>
        )}
      </Dialog>
    </>
  )
}

/** The name of a column in the chooser: its header, else its label, else its key. */
function columnName<T>(column: Column<T> | undefined, key: string): string {
  return column?.header || column?.label || key
}
