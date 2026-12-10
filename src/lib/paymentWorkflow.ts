import { auth } from './firebase'
import type { ApplicationWorkflowStage, Client, Payment, PaymentType } from '../types'

const LEGACY_SESSION_TOKEN_STORAGE_KEY = 'sak_api_session_token'

// Keep backend HMAC session token strictly in memory (never localStorage) so XSS/stale storage cannot leak or poison auth.
let inMemorySessionToken: string | null = null

try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_SESSION_TOKEN_STORAGE_KEY)
  }
} catch {
  // Ignore storage restrictions in sandboxed iframes or SSR/test environments
}

export class ApiWorkflowError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiWorkflowError'
    this.status = status
    this.code = code
  }
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return normalizedPath === '/api' || normalizedPath.startsWith('/api/')
    ? normalizedPath
    : `/api${normalizedPath}`
}

export function getApiSessionToken(): string | null {
  return inMemorySessionToken
}

export function setApiSessionToken(token: string | null): void {
  inMemorySessionToken = token && token.trim() ? token.trim() : null
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGACY_SESSION_TOKEN_STORAGE_KEY)
    }
  } catch {
    // Ignore storage access errors
  }
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  const token = getApiSessionToken()
  if (token) {
    headers['x-session-token'] = token
  }
  return headers
}

function buildNonJsonHttpError(status: number, fallbackAction: string): ApiWorkflowError {
  return new ApiWorkflowError(
    `${fallbackAction} Serverdan noto'g'ri javob keldi (HTTP ${status}).`,
    status
  )
}

export async function fetchApiHealth(): Promise<{
  ok: boolean
  status: number
  runtime?: string
  projectId?: string
  databaseId?: string
  error?: string
}> {
  try {
    const resp = await fetch(buildApiUrl('/api/health'), {
      method: 'GET',
      credentials: 'include',
    })
    const { parsed, isJson } = await parseJsonSafe(resp)
    if (!isJson) {
      const err = buildNonJsonHttpError(resp.status, "API serveriga ulanib bo'lmadi.")
      return { ok: false, status: resp.status, error: err.message }
    }
    return {
      ok: Boolean(resp.ok && parsed?.ok),
      status: resp.status,
      runtime: typeof parsed?.runtime === 'string' ? parsed.runtime : undefined,
      projectId: typeof parsed?.projectId === 'string' ? parsed.projectId : undefined,
      databaseId: typeof parsed?.databaseId === 'string' ? parsed.databaseId : undefined,
      error: typeof parsed?.error === 'string' ? parsed.error : undefined,
    }
  } catch {
    return { ok: false, status: 0, error: "Server bilan aloqa o'rnatilmadi." }
  }
}

export async function establishBackendSessionFromCredentials(
  identifier: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch(buildApiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ identifier, password }),
    })
    const { parsed: data, isJson } = await parseJsonSafe(resp)
    if (!isJson) {
      return {
        ok: false,
        error: buildNonJsonHttpError(resp.status, 'Server sessiyasi ochilmadi.').message,
      }
    }
    if (!resp.ok || !data?.ok || !data?.token) {
      return { ok: false, error: data?.error || 'Server sessiyasi ochilmadi.' }
    }
    setApiSessionToken(data.token)
    return { ok: true }
  } catch {
    return { ok: false, error: "Server bilan aloqa o'rnatilmadi." }
  }
}

export async function establishBackendSessionFromFirebaseToken(
  idToken: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch(buildApiUrl('/api/auth/firebase-session'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ idToken }),
    })
    const { parsed: data, isJson } = await parseJsonSafe(resp)
    if (!isJson) {
      return {
        ok: false,
        error: buildNonJsonHttpError(resp.status, 'Firebase sessiyasi tasdiqlanmadi.').message,
      }
    }
    if (!resp.ok || !data?.ok || !data?.token) {
      return { ok: false, error: data?.error || 'Firebase sessiyasi tasdiqlanmadi.' }
    }
    setApiSessionToken(data.token)
    return { ok: true }
  } catch {
    return { ok: false, error: "Server bilan aloqa o'rnatilmadi." }
  }
}

export async function tryRefreshBackendSession(): Promise<boolean> {
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken(true)
      const res = await establishBackendSessionFromFirebaseToken(idToken)
      if (res.ok) return true
    } catch {}
  }

  const existingToken = getApiSessionToken()
  if (existingToken && auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken(true)
      const resp = await fetch(buildApiUrl('/api/auth/refresh'), {
        method: 'POST',
        headers: {
          ...buildAuthHeaders(),
          Authorization: `Bearer ${idToken}`,
          'x-firebase-id-token': idToken,
        },
        credentials: 'include',
      })
      if (resp.ok) {
        const data = await resp.json().catch(() => null)
        if (data?.ok && data?.token) {
          setApiSessionToken(data.token)
          return true
        }
      }
    } catch {}
  }

  return false
}

export async function clearBackendSession(): Promise<void> {
  setApiSessionToken(null)
  try {
    await fetch(buildApiUrl('/api/auth/logout'), {
      method: 'POST',
      credentials: 'include',
    })
  } catch {}
}

async function parseJsonSafe(resp: Response): Promise<{ parsed: any; isJson: boolean }> {
  const contentType = resp.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try {
      return { parsed: await resp.json(), isJson: true }
    } catch {
      return { parsed: null, isJson: false }
    }
  }
  const text = await resp.text().catch(() => '')
  try {
    return { parsed: JSON.parse(text), isJson: true }
  } catch {
    return { parsed: null, isJson: false }
  }
}

async function buildRequestHeaders(
  extraHeaders?: Record<string, string>,
  forceRefreshToken = false
): Promise<Record<string, string>> {
  const headers = { ...buildAuthHeaders(), ...(extraHeaders || {}) }
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken(forceRefreshToken)
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`
        headers['x-firebase-id-token'] = idToken
      }
    } catch {}
  } else {
    const sessionToken = getApiSessionToken()
    if (sessionToken && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${sessionToken}`
    }
  }
  return headers
}

async function fetchWithSessionRetry(path: string, init: RequestInit): Promise<Response> {
  const targetUrl = buildApiUrl(path)
  if (!getApiSessionToken() && auth.currentUser) {
    await tryRefreshBackendSession()
  }

  let resp = await fetch(targetUrl, {
    ...init,
    headers: await buildRequestHeaders(init.headers as Record<string, string> | undefined, false),
    credentials: 'include',
  })

  if (resp.status === 401) {
    setApiSessionToken(null)
    await tryRefreshBackendSession()
    resp = await fetch(targetUrl, {
      ...init,
      headers: await buildRequestHeaders(init.headers as Record<string, string> | undefined, true),
      credentials: 'include',
    })
  }

  return resp
}

export async function advanceApplicationStage(
  clientId: string,
  stage: Extract<ApplicationWorkflowStage, 'review' | 'awaiting_payment'>
): Promise<Client> {
  const resp = await fetchWithSessionRetry(
    `/api/applications/${encodeURIComponent(clientId)}/stage`,
    {
      method: 'POST',
      body: JSON.stringify({ stage }),
    }
  )
  const { parsed: data, isJson } = await parseJsonSafe(resp)
  if (!isJson) {
    throw buildNonJsonHttpError(resp.status, "Ariza bosqichini yangilab bo'lmadi.")
  }
  if (!resp.ok || !data?.ok || !data?.client) {
    throw new ApiWorkflowError(
      data?.error || "Ariza bosqichini yangilashda xatolik yuz berdi.",
      resp.status,
      data?.code
    )
  }
  return data.client as Client
}

export interface ConfirmPaymentBackendResponse {
  ok: boolean
  alreadyConfirmed: boolean
  client: Client
  payment: Payment | null
}

export async function confirmApplicationPaymentBackend(params: {
  clientId: string
  paymentType: PaymentType
}): Promise<ConfirmPaymentBackendResponse> {
  const resp = await fetchWithSessionRetry('/api/payments/confirm', {
    method: 'POST',
    body: JSON.stringify({
      clientId: params.clientId,
      paymentType: params.paymentType,
    }),
  })
  const { parsed: data, isJson } = await parseJsonSafe(resp)
  if (!isJson) {
    throw buildNonJsonHttpError(resp.status, "To'lovni tasdiqlab bo'lmadi.")
  }
  if (!resp.ok || !data?.ok || !data?.client) {
    throw new ApiWorkflowError(
      data?.error ||
        (resp.status === 401
          ? "Server sessiyasi muddati tugagan. Iltimos, tizimdan chiqib qaytadan kiring."
          : "To'lovni tasdiqlab bo'lmadi. Iltimos, qayta urinib ko'ring."),
      resp.status,
      data?.code
    )
  }
  return data as ConfirmPaymentBackendResponse
}
