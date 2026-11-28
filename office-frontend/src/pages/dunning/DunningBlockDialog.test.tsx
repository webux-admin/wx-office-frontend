// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseOption } from '../../components/choiceTesting'
import { DunningBlockDialog } from './DunningBlockDialog'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1

const REASONS = [
  { id: 5, code: 'DISPUTE', name: 'Ware beanstandet', active: true },
  { id: 6, code: 'AGREEMENT', name: 'Zahlungsvereinbarung', active: true, isDefault: true },
]

let container: HTMLDivElement
let root: Root
/** Every write the dialog sent: address and body per request. */
let written: { url: string; body: Record<string, unknown> }[]

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

beforeEach(() => {
  written = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      written.push({ url, body: JSON.parse(String(init?.body ?? '{}')) })
      return json({ id: 1 })
    }
    return json(url.includes('/dunning-block-reasons') ? REASONS : [])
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

async function render() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <DunningBlockDialog tenantId={TENANT} partnerId={42} subject="Muster AG" onClose={() => {}} />
      </QueryClientProvider>,
    )
  })
  await settle()
}

/** The field a label points at; the dialog draws in a portal, so the whole page is searched. */
function field(label: string): HTMLInputElement {
  const found = [...document.querySelectorAll('label')].find((entry) => entry.textContent === label)
  if (found === undefined) throw new Error(`no field labelled ${label}`)
  return document.getElementById(found.htmlFor) as HTMLInputElement
}

function button(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find(
    (entry) => entry.textContent?.trim() === text,
  )
  if (found === undefined) throw new Error(`no button «${text}»`)
  return found
}

describe('DunningBlockDialog', () => {
  /** The reason is searched in the catalogue and travels as its id. */
  it('dunningBlockDialogSendsTheReasonChosenTest', async () => {
    await render()

    await chooseOption(field('Grund'), 'Ware beanstandet', 'beanst')
    await act(async () => button('Mahnstopp setzen').click())
    await settle()

    expect(field('Grund').value).toBe('Ware beanstandet')
    expect(written).toEqual([
      {
        url: '/api/tenants/1/dunning/blocks',
        body: { partnerId: 42, reasonId: 5, note: null, validUntil: null },
      },
    ])
  })

  /** Nobody chose a reason yet: none is filled in, not even the default, and nothing goes out. */
  it('dunningBlockDialogStartsWithoutAReasonTest', async () => {
    await render()

    expect(field('Grund').value).toBe('')
    expect(field('Grund').placeholder).toBe('Bitte wählen')
    expect(button('Mahnstopp setzen').disabled).toBe(true)
  })
})
