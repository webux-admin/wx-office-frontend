import { describe, expect, it } from 'vitest'
import { allowedWidgets } from './allowedWidgets'
import { widgetSections } from './widgetSections'

const ALL = allowedWidgets(() => true, () => true, true)

function found(term: string): string[] {
  return widgetSections(ALL, term).flatMap(({ title, widgets }) =>
    widgets.map(({ name }) => `${title}: ${name}`),
  )
}

describe('widgetSections', () => {
  it('widgetSectionsTest', () => {
    const sections = widgetSections(ALL)

    expect(sections.map(({ title }) => title)).toEqual([
      'Statistiken',
      'Listen',
      'Übersicht',
      'Verkauf',
      'Buchhaltung',
      'Lager',
      'Stammdaten',
      'Systemeinstellungen',
      'Moduleinstellungen',
    ])
    expect(sections.flatMap(({ widgets }) => widgets)).toHaveLength(ALL.length)
  })

  /** Whether a screen has a number on its tile makes no difference to where it is looked for. */
  it('widgetSectionsFollowTheMenuTest', () => {
    const [, , , sale] = widgetSections(ALL)

    expect(sale.widgets.slice(0, 6).map(({ name }) => name)).toEqual([
      'Offerten',
      'Aufträge',
      'Lieferscheine',
      'Rechnungen',
      'Zahlungseingänge',
      'Guthaben',
    ])
  })

  it('widgetSectionsWithATermTest', () => {
    expect(found('journal')).toEqual(['Buchhaltung: Journal'])
  })

  /** The folder finds its screens, and the module the tile that is called after it. */
  it('widgetSectionsByFolderAndDescriptionTest', () => {
    expect(found('bestand')).toEqual(['Lager: Lager'])
    expect(found('mahnwesen')).toContain('Moduleinstellungen: Mahntexte')
  })

  it('widgetSectionsWithSeveralWordsTest', () => {
    expect(found('  Einstellungen   ZEIT ')).toEqual([
      'Moduleinstellungen: Einstellungen (Zeiterfassung)',
    ])
  })

  it('widgetSectionsByTheBeginningOfAGroupTest', () => {
    expect(found('verkauf')).toContain('Verkauf: Offerten')
    expect(found('system')).toContain('Systemeinstellungen: Benutzer')
  })

  /** Two groups end in that word; their screens are called something else. */
  it('widgetSectionsByTheEndOfAGroupTest', () => {
    const settings = found('einstellungen')

    expect(settings.length).toBeGreaterThan(1)
    expect(settings.every((entry) => /: Einstellungen/.test(entry))).toBe(true)
  })

  /** Without such a screen the groups are the best answer there is. */
  it('widgetSectionsByTheEndOfAGroupOnlyTest', () => {
    const others = ALL.filter(({ name }) => !name.startsWith('Einstellungen'))

    expect(widgetSections(others, 'einstellungen').map(({ title }) => title)).toEqual([
      'Systemeinstellungen',
      'Moduleinstellungen',
    ])
  })

  it('widgetSectionsWithUmlautsTest', () => {
    expect(found('AUFTRÄGE')).toEqual(['Listen: Letzte Aufträge', 'Verkauf: Aufträge'])
  })

  it('widgetSectionsWithABlankTermTest', () => {
    expect(found('   ')).toHaveLength(ALL.length)
  })

  it('widgetSectionsWithNothingFoundTest', () => {
    expect(widgetSections(ALL, 'Raumfahrt')).toEqual([])
  })

  it('widgetSectionsWithoutWidgetsTest', () => {
    expect(widgetSections([])).toEqual([])
  })
})
