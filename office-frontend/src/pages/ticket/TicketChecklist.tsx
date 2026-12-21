import { useRef, useState, type KeyboardEvent } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { ActionMenu } from '../../components/ActionMenu'
import { CheckboxField } from '../../components/CheckboxField'
import { IconButton } from '../../components/IconButton'
import { ErrorNotice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { RowOrderButtons } from '../../components/RowOrderButtons'
import { TextField } from '../../components/TextField'
import { isCancelShortcut } from '../../lib/shortcuts'
import {
  CHECKLIST_MAX_ITEMS,
  CHECKLIST_TEXT_MAX_LENGTH,
  withItem,
  withItemMoved,
  withItemText,
  withoutItem,
  type ChecklistChange,
} from '../../lib/ticketChecklist'
import type { TicketDrafts } from '../../lib/ticketDrafts'
import type { ChecklistItem, Ticket } from '../../lib/types'
import { focusText, useEditingFocus } from './draftFocus'
import { useChecklist } from './useChecklist'

/**
 * The checklist of a ticket: what belongs to the work, ticked off one by one.
 *
 * <p>Everything here is saved at once. Enter in the field at the end adds an item and leaves the
 * field ready for the next. Open items hold nothing up; the head says how many are done and no
 * more.
 *
 * @param editable whether the ticket can be changed; else the list is there to be read
 * @param drafts what is typed on the mask and not saved
 * @param reminder said at a field that still holds something after the ticket was saved
 */
export function TicketChecklist({
  tenantId,
  ticket,
  editable,
  drafts,
  onDrafts,
  reminder,
  className,
}: {
  tenantId: number
  ticket: Ticket
  editable: boolean
  drafts: TicketDrafts
  onDrafts: (change: (drafts: TicketDrafts) => TicketDrafts) => void
  reminder?: string
  className?: string
}) {
  const { items, failure, tick, save } = useChecklist(tenantId, ticket)
  const [adding, setAdding] = useState(false)
  const addition = useRef<HTMLDivElement>(null)
  const done = items.filter((item) => item.done).length
  const written = drafts.item.trim() !== ''

  const setItem = (item: string) => onDrafts((current) => ({ ...current, item }))
  const setName = (itemId: number, name: string | null) =>
    onDrafts((current) => {
      const names = { ...current.names }
      if (name === null) delete names[itemId]
      else names[itemId] = name
      return { ...current, names }
    })

  const add = async () => {
    if (adding || !written) return
    setAdding(true)
    if (await save(withItem(drafts.item))) setItem('')
    setAdding(false)
  }

  const remove = async (itemId: number) => {
    // The line goes, and the focus with it; the next thing to do here is another item.
    if (await save(withoutItem(itemId))) focusText(addition.current)
  }

  return (
    <Panel
      title="Checkliste"
      action={
        items.length > 0 && (
          <span className="shrink-0 text-small tabular-nums text-text-secondary">
            {done} von {items.length}
            <span className="sr-only"> erledigt</span>
          </span>
        )
      }
      className={className}
    >
      <div className="grid gap-4">
        {failure !== null && <ErrorNotice error={failure} />}
        {items.length > 0 && (
          <ul aria-label="Checkliste" className="-my-1.5 grid">
            {items.map((item, index) => (
              <Item
                key={item.id}
                item={item}
                first={index === 0}
                last={index === items.length - 1}
                editable={editable}
                name={drafts.names[item.id] ?? null}
                onName={(name) => setName(item.id, name)}
                onTick={(ticked) => tick(item.id, ticked)}
                onChange={save}
                onRemove={() => void remove(item.id)}
                reminder={reminder}
              />
            ))}
          </ul>
        )}
        {editable && items.length < CHECKLIST_MAX_ITEMS && (
          <div ref={addition} data-draft={written || undefined}>
            <TextField
              label="Neuer Punkt"
              value={drafts.item}
              onChange={(event) => setItem(event.target.value)}
              onKeyDown={onEnter(() => void add())}
              readOnly={adding}
              maxLength={CHECKLIST_TEXT_MAX_LENGTH}
              hint={written ? reminder : undefined}
              action={
                <IconButton label="Punkt hinzufügen" onClick={() => void add()} disabled={!written}>
                  <Plus size={15} aria-hidden />
                </IconButton>
              }
            />
          </div>
        )}
        {editable && items.length >= CHECKLIST_MAX_ITEMS && (
          <p className="text-small text-text-secondary">
            Eine Checkliste hat höchstens {CHECKLIST_MAX_ITEMS} Punkte.
          </p>
        )}
      </div>
    </Panel>
  )
}

/** One item: its tick and, for whoever may change the ticket, its place and its text. */
function Item({
  item,
  first,
  last,
  editable,
  name,
  onName,
  onTick,
  onChange,
  onRemove,
  reminder,
}: {
  item: ChecklistItem
  first: boolean
  last: boolean
  editable: boolean
  /** Its new text while it is renamed, `null` while it is not. */
  name: string | null
  onName: (name: string | null) => void
  onTick: (done: boolean) => void
  onChange: (change: ChecklistChange) => Promise<boolean>
  onRemove: () => void
  reminder?: string
}) {
  const line = useRef<HTMLLIElement>(null)
  const [saving, setSaving] = useState(false)
  const [refused, setRefused] = useState(false)
  const renaming = editable && name !== null
  useEditingFocus(line, renaming)

  const close = () => {
    setRefused(false)
    onName(null)
  }

  const rename = async () => {
    if (saving || name === null) return
    if (name.trim() === item.text) return close()
    if (name.trim() === '') return setRefused(true)
    setSaving(true)
    if (await onChange(withItemText(item.id, name))) close()
    setSaving(false)
  }

  if (renaming) {
    const changed = name.trim() !== item.text
    return (
      <li ref={line} data-draft={changed || undefined} className="py-1">
        <TextField
          label={`«${item.text}» umbenennen`}
          labelHidden
          value={name}
          onChange={(event) => onName(event.target.value)}
          onKeyDown={(event) => {
            if (!isCancelShortcut(event)) return onEnter(() => void rename())(event)
            // Taken here, so Escape ends the renaming and does not leave the mask as well.
            event.preventDefault()
            close()
          }}
          readOnly={saving}
          maxLength={CHECKLIST_TEXT_MAX_LENGTH}
          error={refused && name.trim() === '' ? 'Ein Punkt braucht einen Text.' : undefined}
          hint={changed ? reminder : undefined}
          action={
            <span className="flex">
              <IconButton label="Übernehmen" onClick={() => void rename()} disabled={saving}>
                <Check size={15} aria-hidden />
              </IconButton>
              <IconButton label="Abbrechen" onClick={close} disabled={saving}>
                <X size={15} aria-hidden />
              </IconButton>
            </span>
          }
        />
      </li>
    )
  }

  return (
    <li ref={line} className="flex items-start gap-3 py-1.5">
      <CheckboxField
        label={item.text}
        checked={item.done}
        onChange={(event) => onTick(event.target.checked)}
        disabled={!editable}
        className="min-w-0 flex-1 wrap-anywhere"
      />
      {editable && (
        // Taller than a line of text, and level with the first one.
        <span className="-my-1 flex shrink-0 items-center gap-1">
          <RowOrderButtons
            name={item.text}
            upDisabled={first}
            downDisabled={last}
            onUp={() => void onChange(withItemMoved(item.id, -1))}
            onDown={() => void onChange(withItemMoved(item.id, 1))}
          />
          <ActionMenu
            label={`Aktionen zu «${item.text}»`}
            groups={[
              {
                items: [
                  { label: 'Umbenennen', onSelect: () => onName(item.text) },
                  { label: 'Löschen', onSelect: onRemove },
                ],
              },
            ]}
          />
        </span>
      )}
    </li>
  )
}

/** Enter in a field of one line; not the Enter that ends a word of an input method. */
function onEnter(submit: () => void) {
  return (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    submit()
  }
}
