import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { DB_CONTAINER, STATE_DIR } from './environment.mjs'

/**
 * Removes the throwaway database after a run, but only one this run started.
 *
 * <p>On Windows Playwright ends the start script without a signal it could react to, so the
 * container would outlive the run. A database somebody keeps up with `npm run e2e:backend`
 * carries another token and stays.
 */
export default function teardown(): void {
  const marker = path.join(STATE_DIR, 'database-owner')
  if (!existsSync(marker)) return
  if (readFileSync(marker, 'utf8') !== process.env.E2E_RUN_TOKEN) return
  spawnSync('docker', ['rm', '-f', DB_CONTAINER], { stdio: 'ignore' })
  rmSync(marker)
}
