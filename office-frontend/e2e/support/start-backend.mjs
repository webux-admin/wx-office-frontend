/**
 * Starts a throwaway backend for the end-to-end tests.
 *
 * <p>A database of its own, so a test run never touches the development data and always
 * starts from the same empty state: a PostgreSQL container on a RAM disk, removed and created
 * anew on every start. The backend is built into `build-e2e/` with its own Gradle cache, so a
 * `./gradlew test` running in the backend at the same time keeps its build directory (two
 * builds in one directory delete each other's test results). Then the jar runs on port 8083,
 * next to a development backend on 8082.
 *
 * <p>Playwright starts this script as a web server and kills it after the run. On Windows that
 * kill gives the script no chance to clean up, so the container is removed by the global
 * teardown, and again here before the next start.
 *
 * Usage:  npm run e2e:backend      (keeps running until Ctrl+C, `npm run e2e` reuses it)
 * Environment variables:
 *   E2E_BACKEND_DIR   backend checkout    (default ../../wx-office, seen from office-frontend)
 *   E2E_BACKEND_PORT  port of the backend (default 8083)
 *   E2E_SKIP_BUILD    1 runs the jar that is there, without asking Gradle first
 */

import { spawn, spawnSync } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ADMIN_PASSWORD,
  BACKEND_PORT,
  DB_CONTAINER,
  DB_NAME,
  DB_PASSWORD,
  DB_USER,
  STATE_DIR,
} from './environment.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const frontendDir = path.resolve(here, '..', '..')
const backendDir = path.resolve(frontendDir, process.env.E2E_BACKEND_DIR ?? '../../wx-office')
const buildDir = path.join(backendDir, 'build-e2e', 'build')
const windows = process.platform === 'win32'

/** Runs a command to its end and fails loudly, with its output, when it does not succeed. */
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.status}):\n${result.stdout}\n${result.stderr}`)
  }
  return result.stdout
}

function removeDatabase() {
  spawnSync('docker', ['rm', '-f', DB_CONTAINER], { stdio: 'ignore' })
}

/**
 * A fresh PostgreSQL 19, the major version of the backend's compose.yaml.
 *
 * <p>On a tmpfs, mounted where the image keeps its data since version 18: nothing of a run survives it, and Flyway's hundred and seventy migrations run
 * noticeably faster in memory than on the disk of a Docker Desktop VM. Docker picks the host
 * port: Windows reserves changing port ranges for Hyper-V after every restart, and a fixed
 * port lands in one of them sooner or later.
 *
 * @returns the host port the database listens on
 */
function startDatabase() {
  removeDatabase()
  run('docker', [
    'run', '-d', '--rm',
    '--name', DB_CONTAINER,
    '-e', `POSTGRES_DB=${DB_NAME}`,
    '-e', `POSTGRES_USER=${DB_USER}`,
    '-e', `POSTGRES_PASSWORD=${DB_PASSWORD}`,
    '-p', '127.0.0.1::5432',
    '--tmpfs', '/var/lib/postgresql',
    'postgres:19',
  ])
  const binding = run('docker', ['port', DB_CONTAINER, '5432/tcp']).trim().split(/\r?\n/)[0]
  return Number(binding.slice(binding.lastIndexOf(':') + 1))
}

/**
 * Waits until the database accepts TCP connections.
 *
 * <p>Over TCP on purpose: during its first initialisation the image runs a temporary server
 * on the Unix socket only and restarts afterwards. A socket check would answer «ready» to
 * that temporary server, and the backend would meet the restart.
 */
async function waitForDatabase() {
  for (let attempt = 0; attempt < 120; attempt++) {
    const probe = spawnSync(
      'docker',
      ['exec', DB_CONTAINER, 'pg_isready', '-h', '127.0.0.1', '-U', DB_USER, '-d', DB_NAME],
      { stdio: 'ignore' },
    )
    if (probe.status === 0) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`Database container ${DB_CONTAINER} did not become ready within a minute`)
}

/** Builds the executable jar into the separate build directory. */
function buildBackend() {
  if (process.env.E2E_SKIP_BUILD === '1') return
  const task = ['bootJar', '-q', '--no-daemon', '-PwxBuildDir=build-e2e/build', '--project-cache-dir=.gradle-e2e']
  console.log(`[e2e] Building the backend in ${buildDir}`)
  // Windows runs a .bat only through cmd.exe. It is called by name and not with the `shell`
  // option, which Node deprecates together with an argument list (DEP0190). `.\` because cmd.exe
  // does not look in the working directory where NoDefaultCurrentDirectoryInExePath is set.
  const [command, args] = windows
    ? ['cmd.exe', ['/d', '/c', '.\\gradlew.bat', ...task]]
    : [path.join(backendDir, 'gradlew'), task]
  const result = spawnSync(command, args, { cwd: backendDir, stdio: 'inherit' })
  if (result.status !== 0) throw new Error(`Building the backend failed (${result.status})`)
}

function findJar() {
  const libs = path.join(buildDir, 'libs')
  const jar = existsSync(libs)
    ? readdirSync(libs).find((name) => name.endsWith('.jar') && !name.endsWith('-plain.jar'))
    : undefined
  if (!jar) throw new Error(`No executable jar in ${libs}`)
  return path.join(libs, jar)
}

/**
 * Starts the backend and hands its output to a log file.
 *
 * <p>The outbox runner is off: no test sends mail, and a runner polling every fifteen seconds
 * only adds noise to the log. The heap is capped because the run shares the machine with a
 * browser, Vite and the database.
 */
function startBackend(jar, databasePort) {
  mkdirSync(STATE_DIR, { recursive: true })
  const logFile = path.join(STATE_DIR, 'backend.log')
  const log = createWriteStream(logFile)
  console.log(`[e2e] Backend on port ${BACKEND_PORT}, log in ${logFile}`)
  const backend = spawn(
    'java',
    [
      '-Xmx1g',
      '-jar', jar,
      `--server.port=${BACKEND_PORT}`,
      '--spring.docker.compose.enabled=false',
      `--spring.datasource.url=jdbc:postgresql://127.0.0.1:${databasePort}/${DB_NAME}`,
      `--spring.datasource.username=${DB_USER}`,
      `--spring.datasource.password=${DB_PASSWORD}`,
      `--webux.security.initial-admin.password=${ADMIN_PASSWORD}`,
      '--webux.outbox.enabled=false',
    ],
    { cwd: backendDir, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  backend.stdout.pipe(log)
  backend.stderr.pipe(log)
  return backend
}

async function main() {
  const databasePort = startDatabase()
  // Marks the database as one this script made, for the global teardown to remove.
  mkdirSync(STATE_DIR, { recursive: true })
  writeFileSync(path.join(STATE_DIR, 'database-owner'), process.env.E2E_RUN_TOKEN ?? 'manual')
  buildBackend()
  await waitForDatabase()
  const backend = startBackend(findJar(), databasePort)

  const stop = () => {
    backend.kill()
    removeDatabase()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  backend.on('exit', (code) => {
    console.error(`[e2e] Backend stopped with code ${code}, see ${path.join(STATE_DIR, 'backend.log')}`)
    removeDatabase()
    process.exit(code ?? 1)
  })
}

main().catch((error) => {
  console.error(`[e2e] ${error.message}`)
  removeDatabase()
  process.exit(1)
})
