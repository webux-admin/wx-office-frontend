import { describe, expect, it } from 'vitest'
import type { DocumentChainEntry } from '../../lib/types'
import {
  cancelledPredecessorNotice,
  chainEntryLabel,
  directPredecessorsOf,
  predecessorNotice,
  relationLabel,
  successorNotice,
  successorsOf,
} from './documentChain'

/** One document of a chain, with only what the test cares about spelled out. */
function entry(fields: Partial<DocumentChainEntry> = {}): DocumentChainEntry {
  return {
    id: 1,
    documentTypeCode: 'RE',
    documentTypeName: 'Rechnung',
    category: 'INVOICE',
    status: 'FINALISED',
    documentNumber: 'RE-2026-0001',
    documentDate: '2026-01-15',
    currencyCode: 'CHF',
    totalGross: 100,
    relation: 'SELF',
    distance: 0,
    ...fields,
  }
}

describe('relationLabel', () => {
  it('relationLabelTest', () => {
    expect(relationLabel('SUCCESSOR')).toBe('Nachfolgebeleg')
    expect(relationLabel('PREDECESSOR')).toBe('Vorgängerbeleg')
    expect(relationLabel('REVERSAL')).toBe('Storno')
  })

  /** A relation a later backend adds must not blank the badge. */
  it('relationLabelWithAnUnknownRelationTest', () => {
    expect(relationLabel('SOMETHING' as DocumentChainEntry['relation'])).toBe('SOMETHING')
  })
})

describe('successorsOf', () => {
  it('successorsOfTest', () => {
    const chain = [
      entry({ id: 1, relation: 'PREDECESSOR' }),
      entry({ id: 2, relation: 'SELF' }),
      entry({ id: 3, relation: 'SUCCESSOR' }),
    ]

    expect(successorsOf(chain).map((found) => found.id)).toEqual([3])
  })

  /** A reversal is not a successor: it takes the sale back rather than continuing it. */
  it('successorsOfIgnoresAReversalTest', () => {
    expect(successorsOf([entry({ relation: 'REVERSAL' })])).toEqual([])
  })

  it('successorsOfWithoutAChainTest', () => {
    expect(successorsOf(undefined)).toEqual([])
  })
})

describe('successorNotice', () => {
  it('successorNoticeTest', () => {
    const chain = [
      entry({ id: 1, relation: 'SELF' }),
      entry({ id: 2, relation: 'SUCCESSOR', documentNumber: 'RE-2026-0007' }),
    ]

    expect(successorNotice(chain)).toBe('Aus diesem Beleg wurde RE-2026-0007 geschrieben.')
  })

  it('successorNoticeWithSeveralTest', () => {
    const chain = [
      entry({ id: 2, relation: 'SUCCESSOR', documentNumber: 'LS-2026-0001' }),
      entry({ id: 3, relation: 'SUCCESSOR', documentNumber: 'LS-2026-0002' }),
    ]

    expect(successorNotice(chain)).toBe(
      'Aus diesem Beleg wurden LS-2026-0001, LS-2026-0002 geschrieben.',
    )
  })

  /** A header line is not a list: beyond three the count takes over. */
  it('successorNoticeCountsBeyondThreeTest', () => {
    const chain = [1, 2, 3, 4, 5].map((id) =>
      entry({ id, relation: 'SUCCESSOR', documentNumber: `LS-000${id}` }),
    )

    expect(successorNotice(chain)).toBe(
      'Aus diesem Beleg wurden LS-0001, LS-0002, LS-0003 und 2 weitere geschrieben.',
    )
  })

  it('successorNoticeWithADraftTest', () => {
    const chain = [entry({ id: 42, relation: 'SUCCESSOR', documentNumber: undefined })]

    expect(successorNotice(chain)).toBe('Aus diesem Beleg wurde Entwurf 42 geschrieben.')
  })

  /** Nothing to warn about is nothing on screen, not an empty sentence. */
  it('successorNoticeWithoutSuccessorsTest', () => {
    expect(successorNotice([entry({ relation: 'SELF' })])).toBeNull()
  })

  it('successorNoticeWithoutAChainTest', () => {
    expect(successorNotice(undefined)).toBeNull()
  })
})

describe('directPredecessorsOf', () => {
  it('directPredecessorsOfTest', () => {
    const chain = [
      entry({ id: 1, relation: 'PREDECESSOR', distance: -2 }),
      entry({ id: 2, relation: 'PREDECESSOR', distance: -1 }),
      entry({ id: 3, relation: 'PREDECESSOR', distance: -1 }),
      entry({ id: 4, relation: 'SELF' }),
      entry({ id: 5, relation: 'SUCCESSOR', distance: 1 }),
    ]

    expect(directPredecessorsOf(chain).map((found) => found.id)).toEqual([2, 3])
  })

  it('directPredecessorsOfWithoutAChainTest', () => {
    expect(directPredecessorsOf(undefined)).toEqual([])
  })
})

describe('predecessorNotice', () => {
  /** A collecting invoice out of three Lieferscheine names all three. */
  it('predecessorNoticeTest', () => {
    const chain = [1, 2, 3].map((id) =>
      entry({ id, relation: 'PREDECESSOR', distance: -1, documentNumber: `LS-000${id}` }),
    )

    expect(predecessorNotice(chain)).toBe('Übernommen aus LS-0001, LS-0002 und LS-0003.')
  })

  it('predecessorNoticeWithTwoTest', () => {
    const chain = [
      entry({ id: 1, relation: 'PREDECESSOR', distance: -1, documentNumber: 'LS-0001' }),
      entry({ id: 2, relation: 'PREDECESSOR', distance: -1, documentNumber: 'LS-0002' }),
      entry({ id: 3, relation: 'SELF' }),
    ]

    expect(predecessorNotice(chain)).toBe('Übernommen aus LS-0001 und LS-0002.')
  })

  /** A header line is not a list: beyond three the count takes over. */
  it('predecessorNoticeCountsBeyondThreeTest', () => {
    const chain = [1, 2, 3, 4, 5].map((id) =>
      entry({ id, relation: 'PREDECESSOR', distance: -1, documentNumber: `LS-000${id}` }),
    )

    expect(predecessorNotice(chain)).toBe(
      'Übernommen aus LS-0001, LS-0002, LS-0003 und 2 weiteren.',
    )
  })

  /** One predecessor is the ordinary takeover; the register shows it, the head stays quiet. */
  it('predecessorNoticeWithOnePredecessorTest', () => {
    const chain = [
      entry({ id: 1, relation: 'PREDECESSOR', distance: -2, documentNumber: 'AU-0001' }),
      entry({ id: 2, relation: 'PREDECESSOR', distance: -1, documentNumber: 'LS-0001' }),
      entry({ id: 3, relation: 'SELF' }),
    ]

    expect(predecessorNotice(chain)).toBeNull()
  })

  it('predecessorNoticeWithoutAChainTest', () => {
    expect(predecessorNotice(undefined)).toBeNull()
    expect(predecessorNotice([])).toBeNull()
  })
})

describe('cancelledPredecessorNotice', () => {
  /** A Lieferschein reversed after the run copied its positions into the collecting draft. */
  it('cancelledPredecessorNoticeTest', () => {
    const chain = [
      entry({ id: 1, relation: 'PREDECESSOR', distance: -1, documentNumber: 'LS-0001' }),
      entry({
        id: 2,
        relation: 'PREDECESSOR',
        distance: -1,
        documentNumber: 'LS-0002',
        status: 'CANCELLED',
      }),
      entry({ id: 3, relation: 'SELF' }),
    ]

    expect(cancelledPredecessorNotice(chain)).toBe(
      'LS-0002 wurde storniert, nachdem Positionen daraus übernommen wurden. Positionen prüfen.',
    )
  })

  it('cancelledPredecessorNoticeWithSeveralTest', () => {
    const chain = [1, 2, 3].map((id) =>
      entry({
        id,
        relation: 'PREDECESSOR',
        distance: -1,
        documentNumber: `LS-000${id}`,
        status: 'CANCELLED',
      }),
    )

    expect(cancelledPredecessorNotice(chain)).toBe(
      'LS-0001, LS-0002 und LS-0003 wurden storniert, nachdem Positionen daraus übernommen ' +
        'wurden. Positionen prüfen.',
    )
  })

  /** Further up the chain is not this document's business, and a standing one is fine. */
  it('cancelledPredecessorNoticeWithoutACancelledPredecessorTest', () => {
    const chain = [
      entry({ id: 1, relation: 'PREDECESSOR', distance: -2, status: 'CANCELLED' }),
      entry({ id: 2, relation: 'PREDECESSOR', distance: -1 }),
      entry({ id: 3, relation: 'SELF' }),
    ]

    expect(cancelledPredecessorNotice(chain)).toBeNull()
    expect(cancelledPredecessorNotice(undefined)).toBeNull()
  })
})

describe('chainEntryLabel', () => {
  it('chainEntryLabelTest', () => {
    expect(chainEntryLabel(entry())).toBe('RE-2026-0001 · Rechnung')
  })

  it('chainEntryLabelForADraftTest', () => {
    expect(chainEntryLabel(entry({ id: 42, documentNumber: undefined }))).toBe(
      'Entwurf 42 · Rechnung',
    )
  })
})
