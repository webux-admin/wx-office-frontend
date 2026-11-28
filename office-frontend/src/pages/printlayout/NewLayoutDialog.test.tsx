// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseOption, optionText, shownOptions } from '../../components/choiceTesting'
import type { PrintLayout } from '../../lib/types'
import { NewLayoutDialog } from './NewLayoutDialog'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

/** A form, with only what the dialog reads spelled out. */
function layout(fields: Partial<PrintLayout> & { id: number; code: string; name: string }): PrintLayout {
  return { system: false, active: true, designed: true, ...fields }
}

const LAYOUTS = [
  layout({ id: 5, code: 'STANDARD', name: 'Standard' }),
  layout({ id: 6, code: 'OHNE-PREISE', name: 'Ohne Preise' }),
  layout({ id: 7, code: 'ALT', name: 'Alt 2024', active: false }),
]

let container: HTMLDivElement
let root: Root
let posted: { url: string; body: unknown }[]

beforeEach(() => {
  posted = []
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
    posted.push({ url, body: JSON.parse(String(options?.body ?? '{}')) })
    return Promise.resolve(
      new Response(JSON.stringify(layout({ id: 99, code: 'NEU', name: 'Neu' })), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(source?: PrintLayout) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NewLayoutDialog
          tenantId={TENANT}
          open
          source={source}
          layouts={LAYOUTS}
          onClose={() => undefined}
          onCreated={() => undefined}
        />
      </QueryClientProvider>,
    )
  })
  await settle()
}

/** The input a label points at, found the way a user finds it: by its wording. */
function field(label: string): HTMLInputElement {
  const found = [...document.body.querySelectorAll('label')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  const control = found?.htmlFor ? document.getElementById(found.htmlFor) : null
  if (!control) throw new Error(`Kein Feld mit der Beschriftung "${label}"`)
  return control as HTMLInputElement
}

async function press(label: string) {
  const button = [...document.body.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!button) throw new Error(`Kein Knopf "${label}"`)
  await act(async () => button.click())
  await settle()
}

describe('NewLayoutDialog', () => {
  /** A source searched and taken fills code and name in, and the form is copied from it. */
  it('newLayoutDialogCopiesTheSourceChosenTest', async () => {
    await render()

    await chooseOption(field('Vorlage übernehmen von'), 'Ohne Preise', 'Preise')

    expect(field('Code').value).toBe('OHNE-PREISE-2')
    expect(field('Bezeichnung').value).toBe('Ohne Preise (Kopie)')
    await press('Anlegen')
    expect(posted).toEqual([
      {
        url: `/api/tenants/${TENANT}/print-layouts/6/copy`,
        body: { code: 'OHNE-PREISE-2', name: 'Ohne Preise (Kopie)' },
      },
    ])
  })

  /** A retired form may be copied, but it says so. */
  it('newLayoutDialogMarksARetiredFormTest', async () => {
    await render()

    await act(async () => field('Vorlage übernehmen von').focus())

    expect(shownOptions().map(optionText)).toEqual([
      'Leere Standardanordnung',
      'Standard',
      'Ohne Preise',
      'Alt 2024 (deaktiviert)',
    ])
  })

  /** Back to the empty arrangement: a plain create, with what was typed kept. */
  it('newLayoutDialogStartsEmptyAgainTest', async () => {
    await render(LAYOUTS[0])

    expect(field('Vorlage übernehmen von').value).toBe('Standard')
    await chooseOption(field('Vorlage übernehmen von'), 'Leere Standardanordnung', 'Leere')
    await press('Anlegen')

    expect(posted).toEqual([
      {
        url: `/api/tenants/${TENANT}/print-layouts`,
        body: { code: 'STANDARD-2', name: 'Standard (Kopie)' },
      },
    ])
  })
})
