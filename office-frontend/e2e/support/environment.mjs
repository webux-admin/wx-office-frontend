/**
 * Ports, names and credentials of the end-to-end environment, shared by the start script
 * (plain Node) and the Playwright configuration (TypeScript).
 *
 * <p>Different ports from development on purpose — backend 8083 instead of 8082, Vite 5174
 * instead of 5173 — so a test run and a development session can be up at the same time
 * without one answering for the other.
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

export const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT ?? 8083)
export const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT ?? 5174)

export const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`
export const FRONTEND_URL = `http://127.0.0.1:${FRONTEND_PORT}`

export const DB_CONTAINER = 'wx-office-e2e-postgres'
export const DB_NAME = 'webux_e2e'
export const DB_USER = 'webux'
export const DB_PASSWORD = 'webux-e2e-2026'

/**
 * The superuser the backend creates on its empty database.
 *
 * <p>Not a secret: it only ever opens a throwaway database on the loopback address. Against a
 * backend that runs elsewhere, `E2E_ADMIN_PASSWORD` names the real one.
 */
export const ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME ?? 'admin'
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'webux-e2e-admin-2026'

/** Run state, sessions and the backend log. Ignored by Git. */
export const STATE_DIR = path.resolve(here, '..', '.state')
