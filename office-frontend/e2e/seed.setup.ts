import { mkdirSync } from 'node:fs'
import { test as setup } from '@playwright/test'
import { Api, waitFor } from './support/api'
import { ADMIN_PASSWORD, ADMIN_USERNAME, BACKEND_URL, STATE_DIR } from './support/environment.mjs'
import { randomUid } from './support/uid'
import { saveWorld, sessionFile, type SeededUser, type Trade, type World } from './support/world'

/** One password for every user of a run. At least 12 characters, see CreateUserRequest. */
const PASSWORD = 'webux-e2e-user-2026'

/** Document types the scenarios issue: offer, order, delivery note, invoice, credit note. */
const DOCUMENT_TYPES = ['OF', 'AU', 'LS', 'RE', 'GS']

/** Liable to VAT, effective method, on agreed consideration. */
const VAT_LIABLE = {
  vatLiable: true,
  vatMethod: 'EFFECTIVE',
  vatLiableFrom: '2020-01-01',
  vatAccountingBasis: 'AGREED_CONSIDERATION',
  // MWSTV Art. 45: a liable tenant names how foreign currencies are converted (ADR-0189).
  vatExchangeRateMethod: 'DAILY_RATE',
}

type Created = { id: number }

/**
 * Creates the data of one run through the REST API and stores a browser session per user.
 *
 * <p>A setup project rather than a global setup: it shows up in the report and the trace like
 * any test, so a backend that refuses the data says why in the same place a scenario would.
 */
setup('Mandant, Benutzer und Stammdaten anlegen', async () => {
  mkdirSync(STATE_DIR, { recursive: true })
  const runId = Date.now().toString(36).slice(-6).toUpperCase()
  const superuser = await Api.signIn(BACKEND_URL, ADMIN_USERNAME, ADMIN_PASSWORD)

  const tenant = await createTenant(superuser, {
    code: `E2E-${runId}`,
    name: `E2E Haustechnik GmbH ${runId}`,
    vat: VAT_LIABLE,
  })
  const small = await createTenant(superuser, {
    code: `E2K-${runId}`,
    name: `E2E Kleinbetrieb GmbH ${runId}`,
    vat: { vatLiable: false },
  })
  const measured = await createTenant(superuser, {
    code: `E2S-${runId}`,
    name: `E2E Statistik GmbH ${runId}`,
    vat: VAT_LIABLE,
    invoiceYears: [lastMonthsYear()],
  })
  const roleId = await rolesOf(superuser, tenant.id)
  const roleIdOfSmall = await rolesOf(superuser, small.id)
  const roleIdOfMeasured = await rolesOf(superuser, measured.id)
  const withoutStatistics = await createRole(superuser, measured.id, {
    name: 'Ohne Statistik',
    description: 'Liest Kunden und Rechnungen, aber keine Auswertung.',
    permissions: ['TENANT_READ', 'PARTNER_READ', 'INVOICE_READ'],
  })

  const users: World['users'] = {
    admin: await createUser(superuser, tenant.id, roleId('Administrator'), {
      username: `e2e-admin-${runId}`.toLowerCase(),
      displayName: 'Erika Tester',
    }),
    reader: await createUser(superuser, tenant.id, roleId('Nur lesen'), {
      username: `e2e-leser-${runId}`.toLowerCase(),
      displayName: 'Lea Leser',
    }),
    colleague: await createUser(superuser, tenant.id, roleId('Administrator'), {
      username: `e2e-kollegin-${runId}`.toLowerCase(),
      displayName: 'Nora Nachbar',
    }),
    signIn: await createUser(superuser, tenant.id, roleId('Administrator'), {
      username: `e2e-login-${runId}`.toLowerCase(),
      displayName: 'Anna Anmeldung',
    }),
    twoTenants: await createUser(
      superuser,
      tenant.id,
      roleId('Administrator'),
      { username: `e2e-zwei-${runId}`.toLowerCase(), displayName: 'Zoe Zweifach' },
      { tenantId: small.id, roleId: roleIdOfSmall('Administrator') },
    ),
    untaxed: await createUser(superuser, small.id, roleIdOfSmall('Administrator'), {
      username: `e2e-klein-${runId}`.toLowerCase(),
      displayName: 'Karin Klein',
    }),
    statistics: await createUser(superuser, measured.id, roleIdOfMeasured('Administrator'), {
      username: `e2e-statistik-${runId}`.toLowerCase(),
      displayName: 'Stefan Statistik',
    }),
    statisticsReader: await createUser(superuser, measured.id, roleIdOfMeasured('Nur lesen'), {
      username: `e2e-statistik-leser-${runId}`.toLowerCase(),
      displayName: 'Lina Leser',
    }),
    statisticsWithout: await createUser(superuser, measured.id, withoutStatistics, {
      username: `e2e-statistik-ohne-${runId}`.toLowerCase(),
      displayName: 'Olga Ohne',
    }),
  }

  const trade = await createTrade(superuser, tenant.id, runId)
  const untaxed = { tenant: small, ...(await createTrade(superuser, small.id, runId)) }
  const statistics = { tenant: measured, ...(await createTrade(superuser, measured.id, runId)) }
  await superuser.dispose()

  saveWorld({ runId, tenant, users, ...trade, untaxed, statistics })
  const signedIn = [
    'admin',
    'reader',
    'colleague',
    'untaxed',
    'statistics',
    'statisticsReader',
    'statisticsWithout',
  ] as const
  for (const key of signedIn) {
    const session = await Api.signIn(BACKEND_URL, users[key].username, users[key].password)
    await session.saveSession(sessionFile(key))
    await session.dispose()
  }
})

/**
 * Reads the default roles of a new tenant, which a listener writes after the tenant.
 *
 * @returns the id of a role by its name
 */
async function rolesOf(api: Api, tenantId: number): Promise<(name: string) => number> {
  const roles = await waitFor(
    () => api.get<{ id: number; name: string }[]>(`/api/tenants/${tenantId}/roles`),
    (list) => list.length > 0,
  )
  return (name) => {
    const role = roles.find((candidate) => candidate.name === name)
    if (!role) throw new Error(`Default role «${name}» is missing: ${roles.map((r) => r.name).join(', ')}`)
    return role.id
  }
}

/**
 * The year of the month before this one, in Zurich: the statistics scenario issues an invoice
 * dated there, and in January that is the year before.
 */
function lastMonthsYear(): number {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' })
    .format(new Date())
    .split('-')
    .map(Number)
  return month === 1 ? year - 1 : year
}

/**
 * Creates a role of a tenant's own.
 *
 * @returns the id of the role
 */
async function createRole(
  api: Api,
  tenantId: number,
  role: { name: string; description: string; permissions: string[] },
): Promise<number> {
  const created = await api.post<Created>(`/api/tenants/${tenantId}/roles`, role)
  return created.id
}

/**
 * @param invoiceYears further years that get a number range for invoices, beside every range of
 *     the current year
 */
async function createTenant(
  api: Api,
  {
    code,
    name,
    vat,
    invoiceYears = [],
  }: { code: string; name: string; vat: object; invoiceYears?: number[] },
): Promise<World['tenant']> {
  const tenant = await api.post<Created & { code: string }>('/api/tenants', {
    code,
    name,
    legalForm: 'GMBH',
    uid: randomUid(),
    vat,
    address: {
      street: 'Bahnhofstrasse',
      buildingNumber: '12',
      postalCode: '8001',
      town: 'Zürich',
      country: 'CH',
    },
    contact: { email: 'office@e2e.example', phone: '+41 44 500 12 34' },
    bank: {
      qrIban: 'CH4431999123000889012',
      bankName: 'Zürcher Kantonalbank',
      referenceType: 'QRR',
      qrCustomerId: '123000',
    },
    baseCurrency: 'CHF',
    fiscalYearStartMonth: 1,
    defaultLanguage: 'de',
    defaultPaymentTerm: '30',
    cashRoundingEnabled: true,
    cashRoundingIncrement: 0.05,
    defaultRevenueAccount: '3400',
  })
  const year = new Date().getFullYear()
  for (const type of DOCUMENT_TYPES) {
    await api.put(`/api/tenants/${tenant.id}/number-ranges/${type}/${year}`, {
      prefix: type,
      padding: 4,
    })
  }
  for (const earlier of invoiceYears.filter((candidate) => candidate !== year)) {
    await api.put(`/api/tenants/${tenant.id}/number-ranges/RE/${earlier}`, {
      prefix: 'RE',
      padding: 4,
    })
  }
  return { id: tenant.id, code: tenant.code, name }
}

async function createUser(
  api: Api,
  tenantId: number,
  roleId: number,
  user: Omit<SeededUser, 'password'>,
  alsoIn?: { tenantId: number; roleId: number },
): Promise<SeededUser> {
  const created = await api.post<Created>('/api/users', {
    username: user.username,
    email: `${user.username}@e2e.example`,
    password: PASSWORD,
    displayName: user.displayName,
    language: 'de-CH',
  })
  await api.post(`/api/users/${created.id}/tenants/${tenantId}?isDefault=true`)
  await api.put(`/api/users/${created.id}/tenants/${tenantId}/roles`, [roleId])
  if (alsoIn) {
    await api.post(`/api/users/${created.id}/tenants/${alsoIn.tenantId}`)
    await api.put(`/api/users/${created.id}/tenants/${alsoIn.tenantId}/roles`, [alsoIn.roleId])
  }
  return { ...user, password: PASSWORD }
}

async function createTrade(api: Api, tenantId: number, runId: string): Promise<Trade> {
  return {
    customer: await createCustomer(api, tenantId, runId),
    product: await createProduct(api, tenantId, runId),
  }
}

async function createCustomer(api: Api, tenantId: number, runId: string): Promise<Trade['customer']> {
  const name = `Meier Haustechnik AG ${runId}`
  const town = 'Lenzburg'
  const partner = await api.post<Created & { partnerNumber: string }>(
    `/api/tenants/${tenantId}/partners`,
    {
      partnerNumber: `KD-${runId}`,
      partnerType: 'ORGANISATION',
      isCustomer: true,
      isSupplier: false,
      name,
      legalForm: 'AG',
      uid: randomUid(),
      email: 'buchhaltung@meier.example',
      language: 'de',
      paymentTerm: '30',
    },
  )
  await api.post(`/api/tenants/${tenantId}/partners/${partner.id}/addresses`, {
    label: 'Hauptsitz',
    name,
    street: 'Industriestrasse',
    buildingNumber: '7',
    postalCode: '5600',
    town,
    country: 'CH',
    useAsDefault: true,
    usages: ['OFFER', 'ORDER', 'DELIVERY_NOTE', 'INVOICE', 'DUNNING'],
  })
  return { id: partner.id, number: partner.partnerNumber, name, town }
}

async function createProduct(api: Api, tenantId: number, runId: string): Promise<Trade['product']> {
  const name = `Wärmepumpe WP-450 ${runId}`
  const price = 1250
  const product = await api.post<Created & { productNumber: string }>(
    `/api/tenants/${tenantId}/products`,
    {
      productNumber: `AR-${runId}`,
      productType: 'GOODS',
      name,
      unit: 'PIECE',
      vatCategory: 'STANDARD',
    },
  )
  await api.put(`/api/tenants/${tenantId}/products/${product.id}/prices`, { prices: [{ price }] })
  return { id: product.id, number: product.productNumber, name, price }
}
