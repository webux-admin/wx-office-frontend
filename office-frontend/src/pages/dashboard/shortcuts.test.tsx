import { describe, expect, it } from 'vitest'
import { flattenNav, NAV_GROUPS, visibleNavGroups, type NavGroup } from '../../layout/navigation'
import { WIDGETS } from './catalogue'
import { SHORTCUT_KEYS, shortcutWidgets } from './shortcuts'

const ALL_HREFS = NAV_GROUPS.flatMap(({ entries }) => flattenNav(entries)).map(({ href }) => href)
const everything = () => shortcutWidgets(visibleNavGroups(() => true, () => true, true))

describe('SHORTCUT_KEYS', () => {
  /**
   * Every screen of the menu can be put on the overview. A new entry without a key would be left
   * out of the dialog without a word.
   */
  it('everyScreenOfTheMenuHasATileTest', () => {
    const withATile = WIDGETS.map(({ href }) => href)

    expect(
      ALL_HREFS.filter(
        (href) => href !== '/' && !withATile.includes(href) && !(href in SHORTCUT_KEYS),
      ),
    ).toEqual([])
  })

  /** A key whose address is gone belongs to the new address, or its tile vanishes for everybody. */
  it('everyKeyLeadsToAScreenOfTheMenuTest', () => {
    expect(Object.keys(SHORTCUT_KEYS).filter((href) => !ALL_HREFS.includes(href))).toEqual([])
  })

  /** The server refuses any other key, and keeps these for good (backend ADR-0201). */
  it('shortcutKeysAreStorableAndUniqueTest', () => {
    const keys = [...WIDGETS.map(({ key }) => key), ...Object.values(SHORTCUT_KEYS)]

    for (const key of keys) expect(key).toMatch(/^[A-Za-z][A-Za-z0-9]{0,39}$/)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('shortcutWidgets', () => {
  it('shortcutWidgetsTest', () => {
    const tiles = everything()

    expect(tiles.map(({ href }) => href)).toEqual(ALL_HREFS.filter((href) => href in SHORTCUT_KEYS))
    expect(tiles.find(({ key }) => key === 'bankStatements')).toMatchObject({
      kind: 'shortcut',
      name: 'Bankauszüge',
      description: 'Bank',
      href: '/bankauszuege',
      size: { width: 3, height: 2 },
    })
  })

  /** A screen outside of a folder stands under its heading already. */
  it('shortcutWidgetsWithoutAFolderTest', () => {
    expect(everything().find(({ key }) => key === 'journal')).toMatchObject({
      name: 'Journal',
      description: '',
    })
  })

  /** In a list and read out, the name alone has to say which screen is meant. */
  it('shortcutWidgetsHaveANameOfTheirOwnTest', () => {
    const names = [...WIDGETS, ...everything()].map(({ name }) => name)

    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([])
    expect(names).toEqual(
      expect.arrayContaining([
        'Einstellungen (Buchhaltung)',
        'Einstellungen (Mahnwesen)',
        'Einstellungen (Zeiterfassung)',
        'Postausgang (Mandant)',
        'Postausgang (Belege)',
        'Offene Posten (Verkauf)',
        'Meine Tickets (Tickets)',
      ]),
    )
  })

  /** The name does not depend on what else this user sees. */
  it('shortcutWidgetsKeepTheirNameWithFewerRightsTest', () => {
    const groups = visibleNavGroups(
      (permission) => permission === 'DUNNING_READ',
      (module) => module === 'DUNNING',
    )

    expect(shortcutWidgets(groups).map(({ name }) => name)).toContain('Einstellungen (Mahnwesen)')
  })

  /** The screen has a tile with a number, which shows more than one that only leads there. */
  it('shortcutWidgetsLeaveOutWhatHasATileTest', () => {
    const hrefs = everything().map(({ href }) => href)

    for (const href of ['/', '/rechnungen', '/kunden', '/bestand']) expect(hrefs).not.toContain(href)
  })

  it('shortcutWidgetsWithoutAMenuTest', () => {
    const nothing: NavGroup[] = []

    expect(shortcutWidgets(nothing)).toEqual([])
  })
})
