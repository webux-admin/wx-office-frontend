import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { STATE_DIR } from './environment.mjs'

/** A user the setup created, with the password the tests sign in with. */
export type SeededUser = {
  username: string
  password: string
  displayName: string
}

/** Whom a tenant sells to and what, enough to write any document. */
export type Trade = {
  /** A company customer with an address, ready to be invoiced. */
  customer: { id: number; number: string; name: string; town: string }
  /** Goods at the standard rate with a base price. */
  product: { id: number; number: string; name: string; price: number }
}

/**
 * Everything the setup created for one run, by role in the scenarios.
 *
 * <p>Every run creates a tenant of its own. The tests therefore never depend on what else
 * the database holds, and two runs against the same backend do not see each other's data.
 */
export type World = Trade & {
  runId: string
  tenant: { id: number; code: string; name: string }
  users: {
    /** Role «Administrator»; the browser sessions of most tests belong to them. */
    admin: SeededUser
    /** Role «Nur lesen», for the scenarios about rights. */
    reader: SeededUser
    /**
     * Role «Administrator», who is given a ticket by the first one.
     *
     * <p>Only that scenario gives them any, so the number in their menu is the one it made.
     */
    colleague: SeededUser
    /**
     * Role «Administrator», signed in and out by the login scenarios only.
     *
     * <p>A user of its own because a wrong password counts towards the lock after five
     * attempts, and that lock must never reach the user every other test works as.
     */
    signIn: SeededUser
    /**
     * Role «Administrator» in both tenants, starting in the one liable to VAT.
     *
     * <p>Only the scenario about the default tenant signs in as them, because it changes where
     * their next login starts.
     */
    twoTenants: SeededUser
    /** Role «Administrator» in the tenant without VAT, and in no other. */
    untaxed: SeededUser
    /** Role «Administrator» in the tenant of the statistics scenario, and in no other. */
    statistics: SeededUser
    /** Role «Nur lesen» there: sees the statistics, but holds no `DATA_EXPORT`. */
    statisticsReader: SeededUser
    /** A role of its own there, «Ohne Statistik»: reads invoices, but holds no `REPORT_VIEW`. */
    statisticsWithout: SeededUser
  }
  /**
   * A second tenant that is not liable to VAT, with a customer and a product of its own.
   *
   * <p>Only there may a prepayment be recorded without an invoice; a liable tenant has to state
   * the rate and is sent to the Akontorechnung (MWSTG Art. 40 Abs. 1 Bst. c).
   */
  untaxed: Trade & { tenant: World['tenant'] }
  /**
   * A third tenant, liable to VAT, with a customer and a product of its own.
   *
   * <p>Only the statistics scenario issues invoices there, so every figure of the statistics is
   * one the scenario made — in a tenant other scenarios write to, the totals would depend on
   * which of them ran before.
   */
  statistics: Trade & { tenant: World['tenant'] }
}

const WORLD_FILE = path.join(STATE_DIR, 'world.json')

let cached: World | undefined

/**
 * The data of the current run.
 *
 * <p>Read on first use inside a test, never at import: Playwright loads every test file before
 * the setup project has written the file.
 */
export function world(): World {
  cached ??= JSON.parse(readFileSync(WORLD_FILE, 'utf8')) as World // written by seed.setup.ts
  return cached
}

export function saveWorld(value: World): void {
  writeFileSync(WORLD_FILE, JSON.stringify(value, null, 2))
}

/** The stored browser session of a seeded user, for `test.use({ storageState })`. */
export function sessionFile(user: keyof World['users']): string {
  return path.join(STATE_DIR, `session-${user}.json`)
}
