import type { BootstrapPayload } from '@jualinaja/db'
import type { SyncCommandEnvelope } from '@jualinaja/shared'

export class SyncApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'SyncApiError'
    this.status = status
    this.body = body
  }
}

interface RequestOptions {
  readonly method?: string
  readonly token?: string
  readonly body?: unknown
}

async function request<T>(
  serverUrl: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const response = await fetch(`${serverUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  })

  const text = await response.text()
  const parsed = text.length > 0 ? (JSON.parse(text) as unknown) : null
  if (!response.ok) {
    const body = parsed as { error?: string } | null
    throw new SyncApiError(
      body?.error ?? `Request gagal (${response.status})`,
      response.status,
      parsed,
    )
  }
  return parsed as T
}

export interface OwnerAccount {
  readonly token: string
  readonly user: { readonly id: string; readonly name: string; readonly email: string }
}

export function registerOwner(
  serverUrl: string,
  input: { name: string; email: string; password: string },
): Promise<OwnerAccount> {
  return request(serverUrl, '/v1/auth/register', { method: 'POST', body: input })
}

export function loginOwner(
  serverUrl: string,
  input: { email: string; password: string },
): Promise<OwnerAccount> {
  return request(serverUrl, '/v1/auth/login', { method: 'POST', body: input })
}

export interface OwnerMe {
  readonly user: { id: string; name: string; email: string }
  readonly onboarding: {
    businessId: string
    outletId: string | null
    role: string
  } | null
}

export function getOwnerMe(serverUrl: string, token: string): Promise<OwnerMe> {
  return request(serverUrl, '/v1/me', { token })
}

export interface OnboardingResult {
  readonly userId: string
  readonly businessId: string
  readonly outletId: string
  readonly role: string
}

export function onboardOwner(
  serverUrl: string,
  token: string,
  input: { businessName: string; outletCode: string; outletName: string },
): Promise<OnboardingResult> {
  return request(serverUrl, '/v1/onboarding', { method: 'POST', token, body: input })
}

export interface PairingCode {
  readonly code: string
  readonly expiresAt: number
  readonly qrPayload: string
}

export function createPairing(
  serverUrl: string,
  ownerToken: string,
  input: { name: string; platform?: 'web' | 'tauri' | 'capacitor' },
): Promise<PairingCode> {
  return request(serverUrl, '/v1/devices/pairings', {
    method: 'POST',
    token: ownerToken,
    body: input,
  })
}

export interface PairedDevice {
  readonly deviceId: string
  readonly deviceName: string
  readonly businessId: string
  readonly outletId: string
  readonly token: string
}

export function claimPairing(
  serverUrl: string,
  input: { code: string; name: string; platform?: 'web' | 'tauri' | 'capacitor' },
): Promise<PairedDevice> {
  return request(serverUrl, '/v1/devices/pair', { method: 'POST', body: input })
}

export interface PushResult {
  readonly id: string
  readonly status: 'applied' | 'duplicate' | 'conflict' | 'rejected' | 'unsupported'
  readonly code?: string
  readonly message?: string
  readonly data?: Record<string, unknown>
}

export function pushMutations(
  serverUrl: string,
  deviceToken: string,
  mutations: readonly SyncCommandEnvelope[],
): Promise<{ results: PushResult[] }> {
  return request(serverUrl, '/v1/sync/push', {
    method: 'POST',
    token: deviceToken,
    body: { mutations },
  })
}

export interface PullChange {
  readonly seq: number
  readonly entity: string
  readonly rowId: string
  readonly op: string
  readonly version: number | null
  readonly payload: unknown
  readonly createdAt: number
}

export function pullChanges(
  serverUrl: string,
  deviceToken: string,
  since: number,
  limit = 100,
): Promise<{ changes: PullChange[]; nextCursor: number; hasMore: boolean }> {
  return request(serverUrl, `/v1/sync/pull?since=${since}&limit=${limit}`, {
    token: deviceToken,
  })
}

export interface BootstrapResponse extends BootstrapPayload {
  readonly device: { id: string; name: string; outletId: string }
  readonly cursor: number
}

export function fetchBootstrap(serverUrl: string, deviceToken: string): Promise<BootstrapResponse> {
  return request(serverUrl, '/v1/sync/bootstrap', { token: deviceToken })
}

export interface CatalogProductResponse {
  readonly id: string
  readonly name: string
  readonly sku: string | null
  readonly barcode: string | null
  readonly unit: string
  readonly price: number
  readonly costPrice: number
  readonly stock: number
  readonly trackStock: boolean
  readonly categoryId: string | null
  readonly version: number
  readonly variants: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly sku: string | null
    readonly barcode: string | null
    readonly price: number
    readonly costPrice: number
    readonly stock: number
    readonly isDefault: boolean
  }>
}

export function fetchCatalog(
  serverUrl: string,
  deviceToken: string,
  outletId?: string,
): Promise<{ products: CatalogProductResponse[] }> {
  const query = outletId ? `?outletId=${encodeURIComponent(outletId)}` : ''
  return request(serverUrl, `/v1/catalog${query}`, { token: deviceToken })
}
