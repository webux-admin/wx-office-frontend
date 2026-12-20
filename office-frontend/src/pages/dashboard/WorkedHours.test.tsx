// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkedHours } from './WorkedHours'
import { widgetStage } from './widgetTesting'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const stage = widgetStage()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 20, 12) })
})

afterEach(() => {
  vi.useRealTimers()
})

/** One row of the answer, as much of it as the widget reads. */
const week = (period: string, billableMinutes: number, notBillableMinutes: number) => ({
  period,
  totals: {
    totalMinutes: billableMinutes + notBillableMinutes,
    billableMinutes,
    notBillableMinutes,
  },
})

const widget = (width = 6, height = 4) => <WorkedHours tenantId={1} size={{ width, height }} />

describe('WorkedHours', () => {
  it('workedHoursSmallTest', async () => {
    stage.answerWith([week('2026-W50', 2325, 630), week('2026-W51', 1605, 540)])
    await stage.render(widget(4, 2))

    expect(stage.visible()).toContain('35:45')
    expect(stage.visible()).toContain('KW 51, 14.12.2026 bis 20.12.2026')
    expect(stage.visible()).toContain('26:45 verrechenbar')
    expect(stage.visible()).toContain('9:00 nicht verrechenbar')
    expect(stage.find('table')).toBeNull()
  })

  it('workedHoursLargeTest', async () => {
    stage.answerWith([week('2026-W40', 60, 5), week('2026-W51', 1605, 540)])
    await stage.render(widget())

    const rows = stage.rows()
    expect(rows).toHaveLength(12)
    expect(rows[0]).toEqual(['KW 40 · 28. Sept. – 4. Okt. 2026', '1:00', '0:05', 'Zusammen 1:05'])
    // A week without time is not in the answer, and stands there with zero.
    expect(rows[10]).toEqual(['KW 50 · 7.–13. Dez. 2026', '0:00', '0:00', 'Keine Zeit erfasst'])
    expect(rows[11]).toEqual([
      'KW 51 · 14.–20. Dez. 2026',
      '26:45',
      '9:00',
      'Zusammen 35:45, Laufende Woche',
    ])
  })

  /** Twelve weeks of everybody together, whatever became of the times: never a person (ArGV 3). */
  it('workedHoursAskForEverybodyTogetherTest', async () => {
    stage.answerWith([])
    await stage.render(widget())

    expect(stage.asked()).toEqual([
      '/api/tenants/1/time-entries/totals/by/week?from=2026-09-28&to=2026-12-20',
    ])
  })

  /** 2026 has 53 weeks, and the 53rd reaches into January. */
  it('workedHoursAtTheTurnOfTheYearTest', async () => {
    vi.setSystemTime(new Date(2027, 0, 6, 12))
    stage.answerWith([
      week('2026-W52', 60, 0),
      week('2026-W53', 120, 0),
      week('2027-W01', 180, 0),
    ])
    await stage.render(widget())

    expect(stage.visible()).toContain('3:00')
    expect(stage.visible()).toContain('KW 1, 04.01.2027 bis 06.01.2027')
    expect(stage.rows().slice(-3)).toEqual([
      ['KW 52 · 21.–27. Dez. 2026', '1:00', '0:00', 'Zusammen 1:00'],
      ['KW 53 · 28. Dez. 2026 – 3. Jan. 2027', '2:00', '0:00', 'Zusammen 2:00'],
      ['KW 1 · 4.–10. Jan. 2027', '3:00', '0:00', 'Zusammen 3:00, Laufende Woche'],
    ])
  })

  it('workedHoursWithoutAnyTimeTest', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(480)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    stage.answerWith([])
    await stage.render(widget())

    expect(stage.visible()).toContain('0:00')
    expect(stage.visible()).toContain('In diesen zwölf Wochen wurde keine Zeit erfasst.')
    vi.restoreAllMocks()
  })

  /** What was done, and not who was at work: nothing is missing and no week is a bad one. */
  it('workedHoursKnowNoTargetTest', async () => {
    stage.answerWith([week('2026-W51', 15, 0)])
    await stage.render(widget())

    expect(stage.text()).not.toMatch(/Soll|Ziel|Saldo|fehl/)
    expect(stage.page().innerHTML).not.toMatch(/text-(danger|success|warning)/)
  })

  it('workedHoursLeadToTheEvaluationTest', async () => {
    stage.answerWith([])
    await stage.render(widget())

    expect(stage.find('a')?.getAttribute('href')).toBe(
      '/zeiten-auswertung?von=2026-09-28&bis=2026-12-20&zustand=alle&nach=woche',
    )
  })

  it('workedHoursWhileTheyLoadTest', async () => {
    await stage.render(widget())

    expect(stage.text()).toContain('«Geleistete Stunden» wird geladen')
  })

  it('workedHoursThatFailTest', async () => {
    stage.fail()
    await stage.render(widget())
    expect(stage.find('[role="alert"]')?.textContent).toBe('Die Zahlen liessen sich nicht laden.')

    stage.answerWith([week('2026-W51', 60, 0)])
    await stage.click('Erneut versuchen')
    expect(stage.visible()).toContain('1:00')
  })
})
