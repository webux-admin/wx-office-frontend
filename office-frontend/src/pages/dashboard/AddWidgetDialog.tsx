import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import { WarningNotice } from '../../components/Notice'
import { QuickSearchField } from '../../components/QuickSearch'
import type { Widget } from './catalogue'
import { widgetSections } from './widgetSections'

/**
 * Everything that can still be put on the overview: the statistics and lists, then a tile for every
 * screen of the menu this user may open and the tenant runs. What is missing is not listed, greyed
 * out or otherwise: the user could do nothing about it here (frontend ADR-0119).
 *
 * <p>A click puts a widget on the overview and closes the box, so the user sees where it landed.
 */
export function AddWidgetDialog({
  open,
  widgets,
  full,
  onAdd,
  onClose,
}: {
  open: boolean
  /** What can still be added. */
  widgets: readonly Widget[]
  /** Whether no further widget fits on the overview. */
  full: boolean
  onAdd: (widget: Widget) => void
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Widget hinzufügen"
      description="Es kommt an den ersten freien Platz."
      dirty={false}
      footer={<DialogCancelButton label="Schliessen" />}
    >
      {full ? (
        <WarningNotice>
          Die Übersicht ist voll. Entfernen Sie zuerst ein Widget, dann hat ein anderes Platz.
        </WarningNotice>
      ) : widgets.length === 0 ? (
        <p className="text-body text-text-secondary">
          Alles, was Sie sehen dürfen, liegt schon auf der Übersicht.
        </p>
      ) : (
        <Choice widgets={widgets} onAdd={onAdd} />
      )}
    </Dialog>
  )
}

/** The search and what it finds. Its own component, so each opening starts with an empty search. */
function Choice({
  widgets,
  onAdd,
}: {
  widgets: readonly Widget[]
  onAdd: (widget: Widget) => void
}) {
  const [term, setTerm] = useState('')
  const sections = widgetSections(widgets, term)
  return (
    <>
      <QuickSearchField
        value={term}
        onChange={setTerm}
        placeholder="Modul, Liste oder Statistik"
        className="w-full"
      />
      {/* Always there, so a screen reader hears the sentence when it comes. */}
      <p aria-live="polite" className="text-body text-text-secondary">
        {sections.length === 0 && (
          <span className="mt-5 block">Nichts gefunden zu «{term.trim()}».</span>
        )}
      </p>
      <div className="mt-5 space-y-5">
        {sections.map(({ title, widgets: offered }) => (
          <section key={title} aria-label={title}>
            <h3 className="text-overline text-text-tertiary">{title}</h3>
            <ul className="mt-2 divide-y divide-line-subtle">
              {offered.map((widget) => (
                <li key={widget.key}>
                  <AddButton widget={widget} onAdd={onAdd} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

/** One widget to choose: its icon, its name and what it shows. */
function AddButton({ widget, onAdd }: { widget: Widget; onAdd: (widget: Widget) => void }) {
  return (
    <button
      type="button"
      onClick={() => onAdd(widget)}
      className="flex w-full items-center gap-3 rounded-[var(--radius-sm)] px-2 py-2.5 text-left transition-colors hover:bg-sunken"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-md)] bg-sunken text-text-secondary">
        <widget.icon size={16} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium">{widget.name}</span>
        {widget.description !== '' && (
          <span className="block text-small text-text-secondary">{widget.description}</span>
        )}
      </span>
      <Plus size={16} className="shrink-0 text-text-tertiary" aria-hidden />
    </button>
  )
}
