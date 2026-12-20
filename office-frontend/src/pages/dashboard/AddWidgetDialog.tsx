import { Plus } from 'lucide-react'
import { Dialog } from '../../components/Dialog'
import { DialogCancelButton } from '../../components/DialogCancelButton'
import type { Widget } from './catalogue'

const GROUPS: { kind: Widget['kind']; title: string }[] = [
  { kind: 'tile', title: 'Kacheln' },
  { kind: 'list', title: 'Listen' },
  { kind: 'statistic', title: 'Statistiken' },
]

/**
 * The catalogue, as far as it is of use: the widgets this user may see and has not placed yet. A
 * click puts one on the overview and closes the box, so the user sees where it landed.
 */
export function AddWidgetDialog({
  open,
  widgets,
  onAdd,
  onClose,
}: {
  open: boolean
  /** What can still be added. */
  widgets: readonly Widget[]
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
      {widgets.length === 0 && (
        <p className="text-body text-text-secondary">
          Alle Widgets, die Sie sehen dürfen, liegen schon auf der Übersicht.
        </p>
      )}
      <div className="space-y-5">
        {GROUPS.map(({ kind, title }) => {
          const offered = widgets.filter((widget) => widget.kind === kind)
          return offered.length === 0 ? null : (
            <section key={kind} aria-label={title}>
              <h3 className="text-overline text-text-tertiary">{title}</h3>
              <ul className="mt-2 divide-y divide-line-subtle">
                {offered.map((widget) => (
                  <li key={widget.key}>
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
                        <span className="block text-small text-text-secondary">
                          {widget.description}
                        </span>
                      </span>
                      <Plus size={16} className="shrink-0 text-text-tertiary" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </Dialog>
  )
}
