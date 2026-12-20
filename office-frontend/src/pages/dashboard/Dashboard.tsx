import { useQuery } from '@tanstack/react-query'
import { LayoutDashboard } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/Button'
import { EmptyState, ErrorNotice, LoadingBlock, WarningNotice } from '../../components/Notice'
import { PageHeader } from '../../components/PageHeader'
import { splitByVisibility } from '../../dashboard/arrangement'
import { widgetOf } from '../../dashboard/draft'
import { dashboardKey, fetchDashboard } from '../../dashboard/storage'
import { formatLongDate } from '../../lib/format'
import { useRunsModule } from '../../lib/modules'
import { AddWidgetDialog } from './AddWidgetDialog'
import { AdjustingActions } from './AdjustingActions'
import { allowedWidgets } from './allowedWidgets'
import { useAdjusting } from './useAdjusting'
import { useFocusTarget } from './useFocusTarget'
import { useStandard } from './useStandard'
import { WidgetGrid } from './WidgetGrid'

/**
 * The overview of one tenant: the widgets of the user signed in, where they put them.
 *
 * <p>Without an arrangement of their own the user sees the standard, worked out of what they may
 * see. «Anpassen» is a state of its own: widgets move only there and their links are mute only
 * there, so looking at the overview never shifts it by accident (frontend ADR-0113, backend
 * ADR-0201).
 */
export function Dashboard({ tenantId }: { tenantId: number }) {
  const { can, user } = useAuth()
  const runs = useRunsModule()
  const helpId = useId()
  const [choosing, setChoosing] = useState(false)
  // Over as soon as something can be moved: a moved element would start its animation again.
  const [entering, setEntering] = useState(true)

  const allowed = allowedWidgets(can, runs, user?.superuser === true)
  const widgets = new Map(allowed.map((widget) => [widget.key, widget]))

  const stored = useQuery({
    queryKey: dashboardKey(tenantId),
    queryFn: () => fetchDashboard(tenantId),
  })
  const own = stored.data?.layout
  const standard = useStandard(tenantId, allowed, !stored.isPending && own === undefined)
  const { shown, hidden } = splitByVisibility(own?.widgets ?? [], new Set(widgets.keys()))
  const adjusting = useAdjusting({
    tenantId,
    widgets,
    own,
    shown,
    hidden,
    standard: standard.complete,
  })
  const { draft } = adjusting
  const board = useRef<HTMLDivElement>(null)
  const adjustButton = useRef<HTMLButtonElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  useFocusTarget(adjusting.focus, adjusting.stepped, { board, adjustButton, addButton })
  const placements = draft?.placements ?? (own === undefined ? standard.view : shown)

  return (
    <>
      <PageHeader
        title="Übersicht"
        subtitle={draft === null ? formatLongDate(new Date()) : <AdjustingHelp id={helpId} />}
      >
        {draft !== null ? (
          <AdjustingActions
            changed={adjusting.changed}
            busy={adjusting.saving}
            addButton={addButton}
            onAdd={() => setChoosing(true)}
            onReset={adjusting.reset}
            onAbandon={adjusting.abandon}
            onDone={adjusting.done}
          />
        ) : (
          allowed.length > 0 && (
            <Button
              variant="secondary"
              onClick={() => {
                setEntering(false)
                adjusting.start()
              }}
              disabled={stored.data === undefined}
              ref={adjustButton}
              className="max-lg:hidden"
            >
              <LayoutDashboard size={15} aria-hidden />
              Anpassen
            </Button>
          )
        )}
      </PageHeader>

      <p aria-live="polite" className="sr-only">
        {adjusting.announcement}
      </p>

      <div ref={board} className="px-8 pb-12">
        {draft !== null && adjusting.error !== null && (
          <div className="mb-6">
            <ErrorNotice error={adjusting.error} />
          </div>
        )}
        {draft !== null && (
          <div className="mb-6 lg:hidden">
            <WarningNotice>
              Zum Anpassen ist das Fenster zu schmal. Machen Sie es breiter, oder schliessen Sie
              mit «Fertig» oder «Abbrechen» ab.
            </WarningNotice>
          </div>
        )}
        {stored.isError && stored.data === undefined && (
          <div className="mb-6">
            <ErrorNotice
              error={
                new Error(
                  'Ihre eigene Anordnung liess sich nicht laden. Hier steht darum der Standard.',
                )
              }
            >
              <Button
                variant="secondary"
                onClick={() => void stored.refetch()}
                busy={stored.isFetching}
              >
                Erneut versuchen
              </Button>
            </ErrorNotice>
          </div>
        )}

        {stored.isPending ? (
          <LoadingBlock />
        ) : allowed.length === 0 ? (
          <EmptyState
            title="Hier gibt es für Sie nichts zu zeigen"
            description="Die Übersicht zeigt nur, wofür Sie ein Recht haben. Eine Administratorin oder ein Administrator kann es erteilen."
          />
        ) : placements.length === 0 && draft === null ? (
          <EmptyState
            title="Ihre Übersicht ist leer"
            description={
              standard.complete.length === 0
                ? 'Mit «Anpassen» wählen Sie, welche Module hier stehen.'
                : 'Mit «Anpassen» fügen Sie Widgets hinzu oder holen den Standard zurück.'
            }
          >
            {/* The button is not there below 1024 px, where nothing can be arranged. */}
            <p className="max-w-[52ch] text-body text-text-secondary lg:hidden">
              Dafür ist dieses Fenster zu schmal; auf einem breiteren steht der Knopf oben rechts.
            </p>
          </EmptyState>
        ) : (
          <WidgetGrid
            tenantId={tenantId}
            placements={placements}
            widgets={widgets}
            entering={entering}
            adjusting={
              draft === null
                ? undefined
                : {
                    helpId,
                    draft,
                    saving: adjusting.saving,
                    canStep: adjusting.canStep,
                    onStep: adjusting.step,
                    onRemove: adjusting.remove,
                    onDrop: adjusting.drop,
                  }
            }
          />
        )}
      </div>

      {draft !== null && (
        <AddWidgetDialog
          open={choosing}
          widgets={allowed.filter((widget) => widgetOf(draft, widget.key) === undefined)}
          full={adjusting.full}
          onAdd={(widget) => {
            setChoosing(false)
            adjusting.add(widget)
          }}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  )
}

/** How it works here, in the place of the date. The widgets point to it as well. */
function AdjustingHelp({ id }: { id: string }) {
  return (
    <p id={id} className="max-lg:hidden">
      <span className="block">Verschieben: ziehen oder Pfeiltasten.</span>{' '}
      <span className="block">Grösse: am Rand ziehen oder Umschalt und Pfeiltasten.</span>
    </p>
  )
}
