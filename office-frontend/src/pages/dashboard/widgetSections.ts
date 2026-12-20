import { flattenNav, NAV_GROUPS } from '../../layout/navigation'
import type { Widget } from './catalogue'

/** Widgets under one heading. */
export type WidgetSection = { title: string; widgets: Widget[] }

/** The screens of the menu with their group, in the order of the menu. */
const SCREENS = NAV_GROUPS.flatMap(({ title, entries }) =>
  flattenNav(entries).map(({ href }) => ({ href, title })),
)

/**
 * Sorts widgets for choosing one: the statistics and lists first, then the tiles under the groups
 * of the menu and in its order, whether they count something or only lead there.
 *
 * <p>Whoever looks for a screen knows where it stands in the menu. The statistics and lists are few
 * and show more than a tile, and below sixty tiles nobody would find them.
 *
 * @param widgets the widgets to choose from
 * @param term what was typed into the search; each word has to occur in the name or the folder of a
 *   widget, or begin its heading; where that finds nothing, stand anywhere in the heading. Blank
 *   finds all of them
 * @returns the headings with something under them
 */
export function widgetSections(widgets: readonly Widget[], term = ''): WidgetSection[] {
  const words = term.toLocaleLowerCase('de-CH').split(/\s+/).filter(Boolean)
  const search = (inHeading: (heading: string, word: string) => boolean) =>
    sections
      .map(({ title, widgets }) => ({
        title,
        widgets: widgets.filter(({ name, description }) => {
          const text = `${name} ${description}`.toLocaleLowerCase('de-CH')
          const heading = title.toLocaleLowerCase('de-CH')
          return words.every((word) => text.includes(word) || inHeading(heading, word))
        }),
      }))
      .filter((section) => section.widgets.length > 0)
  const tiles = SCREENS.flatMap(({ href, title }) =>
    widgets.filter((widget) => widget.href === href).map((widget) => ({ title, widget })),
  )
  const sections = [
    { title: 'Statistiken', widgets: widgets.filter(({ kind }) => kind === 'statistic') },
    { title: 'Listen', widgets: widgets.filter(({ kind }) => kind === 'list') },
    ...NAV_GROUPS.map(({ title }) => ({
      title,
      widgets: tiles.filter((tile) => tile.title === title).map(({ widget }) => widget),
    })),
  ]
  // First only from its beginning: «Einstellungen» means the screens of that name, not everything
  // under «Systemeinstellungen» and «Moduleinstellungen» — unless there is no such screen.
  const exact = search((heading, word) => heading.startsWith(word))
  return exact.length > 0 ? exact : search((heading, word) => heading.includes(word))
}
