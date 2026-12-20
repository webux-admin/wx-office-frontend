import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, vi } from 'vitest'
import { AuthContext, type AuthState } from '../../auth/authContext'

/** What the server answers, undefined while it takes its time. */
type Answer = { status: number; body: unknown } | undefined

/**
 * For tests: one widget of the overview alone on a page, with a server that answers what the test
 * says. Called once at the top of a test file, it sets itself up and clears away around each test.
 *
 * @returns the stage: what was asked, what the server answers, and what stands on the page
 */
export function widgetStage() {
  let container: HTMLDivElement
  let root: Root
  let client: QueryClient
  let asked: string[] = []
  let answer: Answer

  beforeEach(() => {
    asked = []
    answer = undefined
    vi.stubGlobal('fetch', (path: string) => {
      asked.push(path)
      if (answer === undefined) return new Promise(() => {})
      return Promise.resolve(
        new Response(JSON.stringify(answer.body), {
          status: answer.status,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    })
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  /** Lets the answer of the server arrive and be drawn. */
  async function settle() {
    for (let round = 0; round < 3; round += 1) {
      await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
    }
  }

  return {
    /** The requests so far, in their order. */
    asked: () => asked,

    answerWith(body: unknown) {
      answer = { status: 200, body }
    },

    fail() {
      answer = { status: 500, body: {} }
    },

    async render(widget: ReactNode) {
      const auth = { can: () => true } as unknown as AuthState
      await act(async () => {
        root.render(
          <MemoryRouter>
            <AuthContext.Provider value={auth}>
              <QueryClientProvider client={client}>{widget}</QueryClientProvider>
            </AuthContext.Provider>
          </MemoryRouter>,
        )
      })
      await settle()
    },

    async click(name: string) {
      await act(async () => {
        ;[...container.querySelectorAll('button')]
          .find((button) => button.textContent === name)
          ?.click()
      })
      await settle()
    },

    /** What the widget is drawn into. */
    page: () => container,

    find: (selector: string) => container.querySelector(selector),

    /** Everything on the page, what only a screen reader reaches included. */
    text: () => plain(container.textContent),

    /** What a sighted user reads: without the tables and hints for the screen reader. */
    visible() {
      const copy = container.cloneNode(true) as HTMLElement
      copy.querySelectorAll('.sr-only, [hidden]').forEach((element) => element.remove())
      return plain(copy.textContent)
    },

    /** The rows of a table, cell by cell; cells hidden from the screen reader left out. */
    rows(part: 'tbody' | 'tfoot' = 'tbody', table = 0): string[][] {
      const rows = container.querySelectorAll('table')[table]?.querySelectorAll(`${part} tr`) ?? []
      return [...rows].map((row) =>
        [...row.children]
          .filter((cell) => cell.getAttribute('aria-hidden') === null)
          .map((cell) => plain(cell.textContent)),
      )
    },
  }
}

/** The thousands separator depends on the ICU version of the runtime; here it is always `'`. */
function plain(text: string | null): string {
  return (text ?? '').replaceAll('’', "'")
}
