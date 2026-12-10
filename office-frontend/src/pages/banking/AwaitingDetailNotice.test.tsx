// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BANK_STATEMENT_PATH } from '../../lib/banking'
import type { WorklistCount } from '../../lib/types'
import { AwaitingDetailNotice } from './AwaitingDetailNotice'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function count(over: Partial<WorklistCount> = {}): WorklistCount {
  return {
    open: 2,
    toCheck: 0,
    oldestValueDate: '2026-04-15',
    unassignedAmount: 900,
    currencyCode: 'CHF',
    awaitingDetail: 1,
    awaitingDetailUnexpected: 0,
    awaitingDetailAmount: 48000,
    awaitingDetailCurrencyCode: 'CHF',
    ...over,
  }
}

function paint(value: WorklistCount | undefined) {
  act(() => {
    root.render(
      <MemoryRouter>
        <AwaitingDetailNotice count={value} />
      </MemoryRouter>,
    )
  })
}

describe('AwaitingDetailNotice', () => {
  /** The batch is named with its sum, and the way to the statements is one click. */
  it('awaitingDetailNoticeTest', () => {
    paint(count())

    expect(container.textContent).toContain('1 Sammelbuchung über 48’000.00 CHF wartet auf camt.054.')
    expect(container.querySelector(`a[href="${BANK_STATEMENT_PATH}"]`)).not.toBeNull()
  })

  /** Where the bank should have resolved the batch, the note says to check the setting. */
  it('awaitingDetailNoticeWhenNoneIsExpectedTest', () => {
    paint(count({ awaitingDetailUnexpected: 1 }))

    expect(container.textContent).toContain('Detailauflösung bei der Bank prüfen')
  })

  /** Nothing waits: the basket shows no note at all. */
  it('awaitingDetailNoticeWithNothingWaitingTest', () => {
    paint(count({ awaitingDetail: 0, awaitingDetailAmount: 0 }))

    expect(container.textContent).toBe('')
  })

  /** The count could not be read: no note, and no error either. */
  it('awaitingDetailNoticeWithoutAnAnswerTest', () => {
    paint(undefined)

    expect(container.textContent).toBe('')
  })
})
