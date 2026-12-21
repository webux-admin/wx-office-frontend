import { request, type APIRequestContext, type APIResponse } from '@playwright/test'

/**
 * A signed-in connection to the backend, for test data and for checks the screen cannot make.
 *
 * <p>Goes through the REST API only, like `scripts/seed.mjs`, and never into the database:
 * the data a test stands on has passed the same rules as data typed by hand. The session
 * lives in a cookie, and a write carries the CSRF token from the `XSRF-TOKEN` cookie, as in
 * `src/lib/api.ts`.
 */
export class Api {
  private readonly context: APIRequestContext

  private constructor(context: APIRequestContext) {
    this.context = context
  }

  /**
   * Signs in and returns the connection.
   *
   * @throws Error if the backend refuses the credentials or asks for a second factor
   */
  static async signIn(baseURL: string, username: string, password: string): Promise<Api> {
    // Without cookies on purpose: within a test Playwright passes on those of its page, and signing
    // in on top of them would end the session the page is using.
    const context = await request.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    })
    const api = new Api(context)
    const user = await api.post<{ username: string; secondFactorRequired?: boolean }>(
      '/api/auth/login',
      { username, password },
    )
    if (user.secondFactorRequired) {
      throw new Error(`${username} needs a second factor, which the end-to-end tests do not enter`)
    }
    return api
  }

  get<T>(path: string): Promise<T> {
    return this.send<T>('GET', path)
  }

  post<T>(path: string, body: unknown = {}): Promise<T> {
    return this.send<T>('POST', path, body)
  }

  put<T>(path: string, body: unknown = {}): Promise<T> {
    return this.send<T>('PUT', path, body)
  }

  /** Writes cookies of this session to a file a browser context can start from. */
  async saveSession(path: string): Promise<void> {
    await this.context.storageState({ path })
  }

  async dispose(): Promise<void> {
    await this.context.dispose()
  }

  /**
   * Sends one request and returns the parsed answer.
   *
   * <p>The retry covers the first write of a session: the backend hands out the CSRF cookie
   * with the answer that rejects a write without it.
   */
  private async send<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
    const token = await this.csrfToken()
    const response = await this.context.fetch(path, {
      method,
      data: body,
      headers: token && method !== 'GET' ? { 'X-XSRF-TOKEN': token } : {},
    })
    if (response.status() === 403 && retry && token === undefined) {
      return this.send<T>(method, path, body, false)
    }
    return parse<T>(method, path, response)
  }

  private async csrfToken(): Promise<string | undefined> {
    const { cookies } = await this.context.storageState()
    return cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')?.value
  }
}

async function parse<T>(method: string, path: string, response: APIResponse): Promise<T> {
  const text = await response.text()
  if (!response.ok()) {
    throw new Error(`${method} ${path} → ${response.status()}\n${text}`)
  }
  // An empty answer (204) has nothing to return; the callers that expect one type it as void.
  return (text === '' ? undefined : JSON.parse(text)) as T
}

/**
 * Polls until the condition holds, for state that a listener writes after an event.
 *
 * <p>Roles and price groups of a new tenant are such state: they arrive asynchronously after
 * `TenantCreatedEvent`.
 */
export async function waitFor<T>(
  fetch: () => Promise<T>,
  holds: (value: T) => boolean,
  attempts = 50,
): Promise<T> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = await fetch()
    if (holds(value)) return value
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('The expected state never arrived')
}
