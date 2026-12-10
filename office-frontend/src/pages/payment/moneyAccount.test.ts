import { describe, expect, it } from 'vitest'
import {
  ACCOUNT_NUMBER_PATTERN,
  NOT_AN_ACCOUNT_NUMBER,
  moneyAccountComplaint,
  moneyAccountRequired,
  refundAccountRequired,
  type BooksKept,
} from './moneyAccount'

/**
 * When money has to name its money account (backend ADR-0194).
 *
 * <p>The backend decides; these rules only say it before «Speichern». Each case mirrors one
 * condition of `ReceiptPosting.needsAccount` — the confirmed day, the currency of the books,
 * books that are not barred — and the one the refund adds, 2030 with an account.
 */

/** Books kept from 1 July 2026 in francs. */
const BOOKS: BooksKept = { ledgerCurrency: 'CHF', postingStartsOn: '2026-07-01' }

const MISSING = 'Das Geldkonto fehlt.'

describe('moneyAccountRequired', () => {
  /** A receipt in francs well after the changeover day books, so its account is required. */
  it('moneyAccountRequiredTest', () => {
    expect(moneyAccountRequired('2026-09-15', 'CHF', BOOKS)).toBe(true)
  })

  /** The changeover day itself is kept; the day before is not. */
  it('moneyAccountRequiredOnTheChangeoverDayTest', () => {
    expect(moneyAccountRequired('2026-07-01', 'CHF', BOOKS)).toBe(true)
    expect(moneyAccountRequired('2026-06-30', 'CHF', BOOKS)).toBe(false)
  })

  /**
   * Money in another currency does not book — a receipt carries no rate — so nothing is
   * required. A typed currency counts as the backend reads it: trimmed and in capitals.
   */
  it('moneyAccountRequiredInAnotherCurrencyTest', () => {
    expect(moneyAccountRequired('2026-09-15', 'EUR', BOOKS)).toBe(false)
    expect(moneyAccountRequired('2026-09-15', ' chf ', BOOKS)).toBe(true)
  })

  /**
   * Books that are not known — no right to read them, the module off, the answer on its way —
   * require nothing here; the server answers instead.
   */
  it('moneyAccountRequiredWithoutBooksTest', () => {
    expect(moneyAccountRequired('2026-09-15', 'CHF', undefined)).toBe(false)
    expect(moneyAccountRequired('2026-09-15', 'CHF', { ledgerCurrency: 'CHF' })).toBe(false)
    expect(moneyAccountRequired('2026-09-15', 'CHF', { postingStartsOn: '2026-07-01' })).toBe(
      false,
    )
  })

  /** Barred books keep nothing, whatever day stands in them (`PostingManagement.keepsBooksOn`). */
  it('moneyAccountRequiredWithBarredBooksTest', () => {
    const barred: BooksKept = { ...BOOKS, blocker: 'Die Bücher werden in Franken geführt.' }

    expect(moneyAccountRequired('2026-09-15', 'CHF', barred)).toBe(false)
  })

  /** A day still being typed decides nothing yet. */
  it('moneyAccountRequiredWithAnIncompleteDayTest', () => {
    expect(moneyAccountRequired('', 'CHF', BOOKS)).toBe(false)
    expect(moneyAccountRequired('2026-09', 'CHF', BOOKS)).toBe(false)
  })
})

describe('refundAccountRequired', () => {
  /** A refund out of francs after the changeover day, with 2030 assigned, books. */
  it('refundAccountRequiredTest', () => {
    expect(refundAccountRequired('2026-09-15', 'CHF', BOOKS, true)).toBe(true)
  })

  /**
   * Without an account on 2030 — the chart `OR_MINIMAL` carries none — a refund books nothing
   * and keeps no account for later, so none is required; unknown counts as not required.
   */
  it('refundAccountRequiredWithoutTheAdvancesAccountTest', () => {
    expect(refundAccountRequired('2026-09-15', 'CHF', BOOKS, false)).toBe(false)
    expect(refundAccountRequired('2026-09-15', 'CHF', BOOKS, undefined)).toBe(false)
  })

  /** The receipt's own conditions still hold: before the day nothing books. */
  it('refundAccountRequiredBeforeTheChangeoverDayTest', () => {
    expect(refundAccountRequired('2026-06-30', 'CHF', BOOKS, true)).toBe(false)
  })
})

describe('moneyAccountComplaint', () => {
  /** A typed account number passes whether or not it is required. */
  it('moneyAccountComplaintTest', () => {
    expect(moneyAccountComplaint('1020', true, MISSING)).toBeNull()
    expect(moneyAccountComplaint('1020.01', false, MISSING)).toBeNull()
  })

  /** Empty is the sentence of the caller where the money books, and nothing where it does not. */
  it('moneyAccountComplaintWhenEmptyTest', () => {
    expect(moneyAccountComplaint('', true, MISSING)).toBe(MISSING)
    expect(moneyAccountComplaint('   ', true, MISSING)).toBe(MISSING)
    expect(moneyAccountComplaint('', false, MISSING)).toBeNull()
  })

  /** Spaces around the number are not part of it. */
  it('moneyAccountComplaintTrimsTest', () => {
    expect(moneyAccountComplaint(' 1020 ', true, MISSING)).toBeNull()
  })

  /** Twenty characters are the most the backend takes; the twenty-first is too many. */
  it('moneyAccountComplaintAtTheLengthLimitTest', () => {
    expect(moneyAccountComplaint('1'.repeat(20), true, MISSING)).toBeNull()
    expect(moneyAccountComplaint('1'.repeat(21), true, MISSING)).toBe(NOT_AN_ACCOUNT_NUMBER)
  })

  /** A name, a leading dot or a letter is no account number, required or not. */
  it('moneyAccountComplaintWithSomethingElseTest', () => {
    expect(moneyAccountComplaint('Bank', true, MISSING)).toBe(NOT_AN_ACCOUNT_NUMBER)
    expect(moneyAccountComplaint('.1020', false, MISSING)).toBe(NOT_AN_ACCOUNT_NUMBER)
    expect(moneyAccountComplaint('1020a', false, MISSING)).toBe(NOT_AN_ACCOUNT_NUMBER)
  })

  /** The pattern itself, as the backend checks an account number. */
  it('accountNumberPatternTest', () => {
    expect(ACCOUNT_NUMBER_PATTERN.test('1020')).toBe(true)
    expect(ACCOUNT_NUMBER_PATTERN.test('0')).toBe(true)
    expect(ACCOUNT_NUMBER_PATTERN.test('')).toBe(false)
  })
})
