import { describe, expect, it } from 'vitest'
import { projectsKey } from './project'
import {
  EMPTY_PHASE_FORM,
  NO_PHASE_DRAFTS,
  PHASE_FORM_FIELDS,
  PHASE_NAME_MAX_LENGTH,
  PROJECT_PHASES_MAX,
  hasPhaseDrafts,
  isPhaseFormChanged,
  openTicketsNote,
  phaseComplaints,
  phaseIdsMoved,
  phasePeriodText,
  phaseStateText,
  phaseTicketsText,
  phasesSummaryText,
  projectPhaseOrderUrl,
  projectPhaseStepUrl,
  projectPhaseText,
  projectPhaseUrl,
  projectPhaseWriteScope,
  projectPhasesKey,
  projectPhasesUrl,
  projectTicketsText,
  toPhaseEdit,
  toPhaseForm,
  toPhaseRequest,
} from './projectPhase'
import type { ProjectPhase } from './types'

const CONCEPT: ProjectPhase = {
  id: 41,
  name: 'Konzept',
  startDate: '2026-11-02',
  endDate: '2026-11-27',
  completedAt: '2026-11-27T15:00:00Z',
  current: false,
  overdue: false,
  lockVersion: 2,
}
const BUILD: ProjectPhase = {
  id: 42,
  name: 'Umsetzung',
  startDate: '2026-11-30',
  endDate: '2026-12-18',
  completedAt: null,
  current: true,
  overdue: true,
  lockVersion: 0,
}
const LAUNCH: ProjectPhase = {
  id: 43,
  name: 'Einführung',
  current: false,
  overdue: false,
  lockVersion: 0,
}

describe('constants', () => {
  it('projectPhaseLimitsTest', () => {
    // As the backend keeps them (backend ADR-0217).
    expect(PROJECT_PHASES_MAX).toBe(30)
    expect(PHASE_NAME_MAX_LENGTH).toBe(80)
    expect(PHASE_FORM_FIELDS).toEqual(['name', 'startDate', 'endDate'])
  })
})

describe('addresses', () => {
  it('projectPhasesUrlTest', () => {
    expect(projectPhasesUrl(4, 12)).toBe('/api/tenants/4/projects/12/phases')
    expect(projectPhaseUrl(4, 12, 41)).toBe('/api/tenants/4/projects/12/phases/41')
    expect(projectPhaseOrderUrl(4, 12)).toBe('/api/tenants/4/projects/12/phases/order')
  })

  it('projectPhaseStepUrlTest', () => {
    expect(projectPhaseStepUrl(4, 12, 41, 'complete')).toBe(
      '/api/tenants/4/projects/12/phases/41/complete',
    )
    expect(projectPhaseStepUrl(4, 12, 41, 'reopen')).toBe(
      '/api/tenants/4/projects/12/phases/41/reopen',
    )
  })

  /** Below the projects: whatever refreshes them refreshes the phases. */
  it('projectPhasesKeyTest', () => {
    expect(projectPhasesKey(4, 12)).toEqual([...projectsKey(4), 'phases', 12])
  })

  it('projectPhaseWriteScopeTest', () => {
    expect(projectPhaseWriteScope(12)).toEqual({ id: 'project-phases-12' })
    expect(projectPhaseWriteScope(13)).not.toEqual(projectPhaseWriteScope(12))
  })
})

describe('the form of one phase', () => {
  it('toPhaseFormTest', () => {
    expect(toPhaseForm(CONCEPT)).toEqual({
      name: 'Konzept',
      startDate: '2026-11-02',
      endDate: '2026-11-27',
    })
    expect(toPhaseForm(LAUNCH)).toEqual({ name: 'Einführung', startDate: '', endDate: '' })
  })

  it('toPhaseEditTest', () => {
    expect(toPhaseEdit(CONCEPT)).toEqual({ ...toPhaseForm(CONCEPT), lockVersion: 2 })
  })

  it('toPhaseRequestTest', () => {
    expect(toPhaseRequest({ name: ' Konzept ', startDate: '2026-11-02', endDate: '' }, 2)).toEqual({
      name: 'Konzept',
      startDate: '2026-11-02',
      endDate: null,
      lockVersion: 2,
    })
    expect(toPhaseRequest(EMPTY_PHASE_FORM, null)).toEqual({
      name: '',
      startDate: null,
      endDate: null,
      lockVersion: null,
    })
  })

  it('phaseComplaintsTest', () => {
    expect(phaseComplaints(toPhaseForm(CONCEPT))).toEqual({})
  })

  /** One day is a phase; a day before the start is not. */
  it('phaseComplaintsAtTheLimitsTest', () => {
    const day = { name: 'Abnahme', startDate: '2026-12-01', endDate: '2026-12-01' }

    expect(phaseComplaints(day)).toEqual({})
    expect(phaseComplaints({ ...day, endDate: '2026-11-30' })).toEqual({
      endDate: 'Das Ende liegt vor dem Beginn.',
    })
    expect(phaseComplaints({ ...day, startDate: '' , endDate: '2020-01-01' })).toEqual({})
  })

  it('phaseComplaintsWithoutANameTest', () => {
    expect(phaseComplaints({ ...EMPTY_PHASE_FORM, name: '   ' })).toEqual({
      name: 'Eine Phase braucht einen Namen.',
    })
  })

  it('isPhaseFormChangedTest', () => {
    expect(isPhaseFormChanged(toPhaseForm(CONCEPT), CONCEPT)).toBe(false)
    expect(isPhaseFormChanged({ ...toPhaseForm(CONCEPT), name: 'Konzept ' }, CONCEPT)).toBe(false)
    expect(isPhaseFormChanged({ ...toPhaseForm(CONCEPT), endDate: '' }, CONCEPT)).toBe(true)
  })

  it('isPhaseFormChangedOfANewPhaseTest', () => {
    expect(isPhaseFormChanged(EMPTY_PHASE_FORM, null)).toBe(false)
    expect(isPhaseFormChanged({ ...EMPTY_PHASE_FORM, name: '  ' }, null)).toBe(false)
    expect(isPhaseFormChanged({ ...EMPTY_PHASE_FORM, startDate: '2026-12-01' }, null)).toBe(true)
  })
})

describe('what is typed and not saved', () => {
  it('hasPhaseDraftsTest', () => {
    const renamed = { ...NO_PHASE_DRAFTS, edits: { 42: { ...toPhaseEdit(BUILD), name: 'Bau' } } }

    expect(hasPhaseDrafts(renamed, [CONCEPT, BUILD])).toBe(true)
    expect(hasPhaseDrafts({ ...NO_PHASE_DRAFTS, added: { ...EMPTY_PHASE_FORM, name: 'Betrieb' } }, [])).toBe(true)
  })

  it('hasPhaseDraftsWithNothingTypedTest', () => {
    const opened = { ...NO_PHASE_DRAFTS, edits: { 42: toPhaseEdit(BUILD) } }

    expect(hasPhaseDrafts(NO_PHASE_DRAFTS, [CONCEPT, BUILD])).toBe(false)
    expect(hasPhaseDrafts(opened, [CONCEPT, BUILD])).toBe(false)
  })

  /** Somebody deleted the phase meanwhile: what was typed for it has no field any more. */
  it('hasPhaseDraftsOfAPhaseThatIsGoneTest', () => {
    const renamed = { ...NO_PHASE_DRAFTS, edits: { 42: { ...toPhaseEdit(BUILD), name: 'Bau' } } }

    expect(hasPhaseDrafts(renamed, [CONCEPT])).toBe(false)
  })

  it('phaseIdsMovedTest', () => {
    expect(phaseIdsMoved([CONCEPT, BUILD, LAUNCH], 42, -1)).toEqual([42, 41, 43])
    expect(phaseIdsMoved([CONCEPT, BUILD, LAUNCH], 42, 1)).toEqual([41, 43, 42])
  })

  it('phaseIdsMovedAtTheEndsTest', () => {
    expect(phaseIdsMoved([CONCEPT, BUILD, LAUNCH], 41, -1)).toEqual([41, 42, 43])
    expect(phaseIdsMoved([CONCEPT, BUILD, LAUNCH], 43, 1)).toEqual([41, 42, 43])
    expect(phaseIdsMoved([CONCEPT], 41, 1)).toEqual([41])
    expect(phaseIdsMoved([CONCEPT, BUILD], 99, 1)).toEqual([41, 42])
  })
})

describe('wording', () => {
  it('phasePeriodTextTest', () => {
    expect(phasePeriodText('2026-11-08', '2026-12-03')).toBe('08.11. – 03.12.2026')
    expect(phasePeriodText('2026-12-23', '2027-01-12')).toBe('23.12.2026 – 12.01.2027')
  })

  it('phasePeriodTextWithOneDayTest', () => {
    expect(phasePeriodText('2027-02-12', '2027-02-12')).toBe('12.02.2027')
    expect(phasePeriodText('2026-11-14', null)).toBe('ab 14.11.2026')
    expect(phasePeriodText(undefined, '2026-12-13')).toBe('bis 13.12.2026')
    expect(phasePeriodText(null, null)).toBe('')
  })

  it('phaseStateTextTest', () => {
    expect(phaseStateText(CONCEPT)).toBe('Abgeschlossen')
    expect(phaseStateText(BUILD)).toBe('Aktuell, überfällig')
    expect(phaseStateText({ ...BUILD, overdue: false })).toBe('Aktuell')
    expect(phaseStateText(LAUNCH)).toBe('Offen')
    expect(phaseStateText({ ...LAUNCH, overdue: true })).toBe('Überfällig')
  })

  it('phasesSummaryTextTest', () => {
    expect(phasesSummaryText([CONCEPT, BUILD, LAUNCH])).toBe(
      'Aktuell: Umsetzung · 1 von 3 abgeschlossen',
    )
  })

  it('phasesSummaryTextWhenAllAreCompletedTest', () => {
    const done = { ...BUILD, completedAt: '2026-12-18T16:00:00Z', current: false, overdue: false }

    expect(phasesSummaryText([CONCEPT, done])).toBe('Alle 2 Phasen abgeschlossen')
    expect(phasesSummaryText([CONCEPT])).toBe('Die Phase ist abgeschlossen')
  })

  it('projectPhaseTextTest', () => {
    expect(projectPhaseText({ currentName: 'Umsetzung', completed: 1, total: 3 })).toBe('Umsetzung')
    expect(projectPhaseText({ completed: 3, total: 3 })).toBe('Alle abgeschlossen')
  })

  it('phaseTicketsTextTest', () => {
    expect(phaseTicketsText({ tickets: 5, done: 3 })).toBe('3 von 5 erledigt')
    expect(phaseTicketsText({ tickets: 1200, done: 1200 })).toBe('1’200 von 1’200 erledigt')
    expect(phaseTicketsText({ tickets: 0, done: 0 })).toBe('Keine Tickets')
  })

  it('projectTicketsTextTest', () => {
    expect(
      projectTicketsText([
        { phaseId: 41, name: 'Konzept', tickets: 4, done: 4 },
        { phaseId: 42, name: 'Umsetzung', tickets: 6, done: 3 },
        { tickets: 2, done: 0 },
      ]),
    ).toBe('7 von 12 Tickets erledigt')
    expect(projectTicketsText([{ tickets: 1, done: 0 }])).toBe('0 von 1 Ticket erledigt')
  })

  it('projectTicketsTextWithoutTicketsTest', () => {
    expect(projectTicketsText([{ phaseId: 41, tickets: 0, done: 0 }, { tickets: 0, done: 0 }])).toBeNull()
    expect(projectTicketsText([])).toBeNull()
  })

  it('openTicketsNoteTest', () => {
    expect(openTicketsNote('Konzept', { phaseId: 41, tickets: 5, done: 3 })).toBe(
      '«Konzept» ist abgeschlossen. 2 Tickets darin sind noch nicht erledigt.',
    )
    expect(openTicketsNote('Konzept', { phaseId: 41, tickets: 1, done: 0 })).toBe(
      '«Konzept» ist abgeschlossen. 1 Ticket darin ist noch nicht erledigt.',
    )
  })

  /** Nothing open, or nobody here may know about the tickets: no note at all. */
  it('openTicketsNoteWithNothingOpenTest', () => {
    expect(openTicketsNote('Konzept', { phaseId: 41, tickets: 3, done: 3 })).toBeNull()
    expect(openTicketsNote('Konzept', { phaseId: 41, tickets: 0, done: 0 })).toBeNull()
    expect(openTicketsNote('Konzept', undefined)).toBeNull()
  })
})
