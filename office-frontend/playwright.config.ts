import { randomUUID } from 'node:crypto'
import { defineConfig, devices } from '@playwright/test'
import { BACKEND_URL, FRONTEND_PORT, FRONTEND_URL } from './e2e/support/environment.mjs'
import { sessionFile } from './e2e/support/world'

// Names this run, so the teardown removes only a database the run itself started and never
// one a developer keeps up with `npm run e2e:backend`. Workers load this file again and
// inherit the variable, so they see the same token.
process.env.E2E_RUN_TOKEN ??= randomUUID()

/**
 * End-to-end tests: the real backend on a throwaway database, the real frontend, Chromium.
 *
 * <p>Both servers are started unless something already answers on their port, so a backend
 * kept running with `npm run e2e:backend` saves the build and the start on every run.
 * See docs/adr/ADR-0112-e2e-tests-mit-playwright.md.
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  // One worker: backend, database, Vite and the browser share one machine, and a second
  // browser made every answer slower rather than the run shorter — a sign-in took twelve
  // seconds. Every test makes its own records, so `--workers=2` stays safe on a larger machine.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: './e2e/.report', open: 'never' }]],
  globalTeardown: './e2e/support/teardown.ts',
  // A scenario walks a whole process — an invoice from draft to payment is some twenty steps
  // against a real backend — so it gets more than the default thirty seconds.
  timeout: 90_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: FRONTEND_URL,
    locale: 'de-CH',
    timezoneId: 'Europe/Zurich',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /seed\.setup\.ts/ },
    {
      name: 'chromium',
      testMatch: /.*\.e2e\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], storageState: sessionFile('admin') },
    },
  ],
  webServer: [
    {
      command: 'node e2e/support/start-backend.mjs',
      url: `${BACKEND_URL}/actuator/health`,
      reuseExistingServer: true,
      // The first run builds the backend from scratch.
      timeout: 600_000,
      stdout: 'pipe',
    },
    {
      command: `npx vite --host 127.0.0.1 --port ${FRONTEND_PORT} --strictPort`,
      url: FRONTEND_URL,
      reuseExistingServer: true,
      timeout: 60_000,
      env: { API_TARGET: BACKEND_URL },
    },
  ],
})
