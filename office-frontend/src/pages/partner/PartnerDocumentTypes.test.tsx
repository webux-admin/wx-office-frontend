// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseOption, optionText, shownOptions } from '../../components/choiceTesting'
import type { DocumentType, PartnerDocumentType } from '../../lib/types'
import { PartnerDocumentTypes } from './PartnerDocumentTypes'

// React refuses to run act() without this flag; jsdom has no bundler that would set it.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TENANT = 1
const PARTNER = 42
const BASE = `/api/tenants/${TENANT}/partners/${PARTNER}/document-types`

const TYPES: DocumentType[] = [
  { id: 1, code: 'OF', category: 'OFFER', name: 'Offerte', active: true, categoryDefault: true },
  { id: 4, code: 'RE', category: 'INVOICE', name: 'Rechnung', active: true, categoryDefault: true },
  {
    id: 9,
    code: 'RE2',
    category: 'INVOICE',
    name: 'Behördenrechnung',
    active: true,
    categoryDefault: false,
  },
]

const ASSIGNED: PartnerDocumentType[] = [
  {
    category: 'OFFER',
    documentTypeId: 1,
    documentTypeCode: 'OF',
    documentTypeName: 'Offerte',
    overridden: false,
    active: true,
  },
  {
    category: 'INVOICE',
    documentTypeId: 4,
    documentTypeCode: 'RE',
    documentTypeName: 'Rechnung',
    overridden: false,
    active: true,
  },
]

let container: HTMLDivElement
let root: Root
let sent: { url: string; method: string; body: unknown }[]
let assigned: PartnerDocumentType[]

/** Answers the assignment and the catalogue, and records what the register writes. */
function stubFetch() {
  sent = []
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => {
    sent.push({
      url,
      method: options?.method ?? 'GET',
      body: options?.body === undefined ? undefined : JSON.parse(String(options.body)),
    })
    // The catalogue and the assignment sit on paths that share a suffix, so the longer one
    // is asked about first.
    const body = url.includes('/partners/') ? assigned : TYPES
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
}

beforeEach(() => {
  assigned = ASSIGNED
  stubFetch()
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

async function render(mayWrite = true): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <PartnerDocumentTypes tenantId={TENANT} partnerId={PARTNER} mayWrite={mayWrite} />
      </QueryClientProvider>,
    )
  })
  await settle()
}

function text(): string {
  return container.textContent ?? ''
}

/** The search fields of the steps, one per row, in the order of the rows. */
function steps(): HTMLInputElement[] {
  return [...container.querySelectorAll<HTMLInputElement>('[role="combobox"]')]
}

/** The input a label points at, found the way a user finds it: by its wording. */
function fieldNamed(label: string): HTMLInputElement {
  const found = [...container.querySelectorAll('label')].find(
    (element) => element.textContent?.trim() === label,
  )
  if (found === undefined) throw new Error(`no field labelled ${label}`)
  return document.getElementById(found.htmlFor) as HTMLInputElement
}

/** Types into a field the way a browser does: set the value, then fire the native event. */
function type(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setValue?.call(input, value)
  act(() => {
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** One invoice step whose kind of document prints two copies. */
const WITH_COPIES: PartnerDocumentType[] = [
  {
    category: 'INVOICE',
    documentTypeId: 4,
    documentTypeCode: 'RE',
    documentTypeName: 'Rechnung',
    overridden: false,
    active: true,
    copies: [
      { position: 1, label: 'Original', defaultCopies: 1, copies: 1, overridden: false },
      { position: 2, label: 'Ablage', defaultCopies: 1, copies: 1, overridden: false },
    ],
  },
]

function buttonNamed(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === label,
  )
  if (found === undefined) throw new Error(`no button named ${label}`)
  return found as HTMLButtonElement
}

function click(element: HTMLElement) {
  act(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('PartnerDocumentTypes', () => {
  it('partnerDocumentTypesShowsOneRowPerStepTest', async () => {
    await render()

    expect(steps()).toHaveLength(2)
    expect(steps()[0].value).toBe('Standardbelegart (Offerte)')
  })

  /** A step nobody overrode says so, and names the kind it falls back to. */
  it('partnerDocumentTypesNamesTheFallbackTest', async () => {
    await render()

    expect(text()).toContain('Es gilt die Standardbelegart: Rechnung')
    expect(steps()[1].value).toBe('Standardbelegart (Rechnung)')
  })

  it('partnerDocumentTypesMarksAnAgreementOfItsOwnTest', async () => {
    assigned = [
      {
        category: 'INVOICE',
        documentTypeId: 9,
        documentTypeCode: 'RE2',
        documentTypeName: 'Behördenrechnung',
        overridden: true,
        active: true,
      },
    ]

    await render()

    expect(text()).toContain('Fest für diesen Kunden.')
    expect(steps()[0].value).toBe('RE2 · Behördenrechnung')
  })

  it('partnerDocumentTypesSavesOnlyTheOverriddenStepsTest', async () => {
    await render()

    await chooseOption(steps()[1], 'RE2 · Behördenrechnung', 'Behörde')
    click(buttonNamed('Übernehmen'))
    await settle()

    const written = sent.find((request) => request.method === 'PUT')
    expect(written?.url).toBe(BASE)
    expect(written?.body).toEqual({
      assignments: [{ category: 'INVOICE', documentTypeId: 9, copies: [] }],
    })
  })

  /** Going back to the default is how a step loses its assignment: it drops out of the body. */
  it('partnerDocumentTypesClearsAnAgreementTest', async () => {
    assigned = [
      {
        category: 'INVOICE',
        documentTypeId: 9,
        documentTypeCode: 'RE2',
        documentTypeName: 'Behördenrechnung',
        overridden: true,
        active: true,
      },
    ]

    await render()

    await chooseOption(steps()[0], 'Standardbelegart (Rechnung)', 'Standard')
    click(buttonNamed('Übernehmen'))
    await settle()

    expect(sent.find((request) => request.method === 'PUT')?.body).toEqual({ assignments: [] })
  })

  /** The search offers only the kinds of the row's own step, behind the default. */
  it('partnerDocumentTypesOffersTheKindsOfTheStepTest', async () => {
    await render()

    await act(async () => steps()[1].focus())

    expect(shownOptions().map(optionText)).toEqual([
      'Standardbelegart (Rechnung)',
      'RE · Rechnung',
      'RE2 · Behördenrechnung',
    ])
  })

  /** A kind is taken by a part of its name, and nothing is sent before «Übernehmen». */
  it('partnerDocumentTypesChoosesAKindByItsNameTest', async () => {
    await render()

    await chooseOption(steps()[1], 'RE · Rechnung', 'rechnung')

    expect(steps()[1].value).toBe('RE · Rechnung')
    expect(sent.some((request) => request.method === 'PUT')).toBe(false)
  })

  /** A kind switched off since stays where the customer carries it, marked as such and last. */
  it('partnerDocumentTypesKeepsADeactivatedKindTest', async () => {
    const retired: DocumentType = {
      id: 12,
      code: 'RE3',
      category: 'INVOICE',
      name: 'Alte Rechnung',
      active: false,
      categoryDefault: false,
    }
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url.includes('/partners/')
              ? [
                  ASSIGNED[0],
                  {
                    category: 'INVOICE',
                    documentTypeId: 12,
                    documentTypeCode: 'RE3',
                    documentTypeName: 'Alte Rechnung',
                    overridden: true,
                    active: false,
                  },
                ]
              : [...TYPES, retired],
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    )

    await render()

    expect(steps()[1].value).toBe('RE3 · Alte Rechnung (deaktiviert)')
    await act(async () => steps()[1].focus())
    expect(shownOptions().map(optionText)).toEqual([
      'Standardbelegart (Rechnung)',
      'RE · Rechnung',
      'RE2 · Behördenrechnung',
      'RE3 · Alte Rechnung (deaktiviert)',
    ])
  })

  it('partnerDocumentTypesWithoutTheRightToWriteTest', async () => {
    await render(false)

    expect(steps().every((step) => step.disabled)).toBe(true)
    expect(
      [...container.querySelectorAll('button')].some(
        (button) => button.textContent?.trim() === 'Übernehmen',
      ),
    ).toBe(false)
  })

  it('partnerDocumentTypesWithoutAnyKindTest', async () => {
    assigned = []

    await render()

    expect(text()).toContain('führt noch keine Belegart')
  })

  it('partnerDocumentTypesShowsTheCopiesOfTheKindTest', async () => {
    assigned = WITH_COPIES

    await render()

    expect(fieldNamed('Original').value).toBe('1')
    expect(fieldNamed('Ablage').value).toBe('1')
    expect(text()).toContain('Wie die Belegart: 1.')
  })

  /** The point of the register: only the copy that differs travels. */
  it('partnerDocumentTypesSendsOnlyTheDeviatingCopyTest', async () => {
    assigned = WITH_COPIES

    await render()
    type(fieldNamed('Ablage'), '3')
    click(buttonNamed('Übernehmen'))
    await settle()

    expect(sent.find((request) => request.method === 'PUT')?.body).toEqual({
      assignments: [
        { category: 'INVOICE', documentTypeId: undefined, copies: [{ position: 2, copies: 3 }] },
      ],
    })
  })

  it('partnerDocumentTypesSaysWhenACopyIsSwitchedOffTest', async () => {
    assigned = WITH_COPIES

    await render()
    type(fieldNamed('Ablage'), '0')

    expect(text()).toContain('Wird für diesen Kunden nicht gedruckt.')
  })

  it('partnerDocumentTypesRefusesAnUnreadableCountTest', async () => {
    assigned = WITH_COPIES

    await render()
    type(fieldNamed('Ablage'), 'zwei')
    click(buttonNamed('Übernehmen'))
    await settle()

    expect(text()).toContain('Die Anzahl bei «Ablage» ist keine Zahl.')
    expect(sent.some((request) => request.method === 'PUT')).toBe(false)
  })

  /** Original and Kopie stand side by side, and the copies travel on their own. */
  it('partnerDocumentTypesSendsTheExtraCopiesTest', async () => {
    assigned = WITH_COPIES

    await render()
    type(fieldNamed('Kopie'), '2')
    click(buttonNamed('Übernehmen'))
    await settle()

    expect(sent.find((request) => request.method === 'PUT')?.body).toEqual({
      assignments: [
        { category: 'INVOICE', documentTypeId: undefined, copies: [], extraCopies: 2 },
      ],
    })
  })

  it('partnerDocumentTypesWithAKindThatIsNotPrintedTest', async () => {
    assigned = [{ ...WITH_COPIES[0], copies: [] }]

    await render()

    expect(text()).toContain('wird nicht gedruckt, also gibt es nichts einzustellen')
  })
})
