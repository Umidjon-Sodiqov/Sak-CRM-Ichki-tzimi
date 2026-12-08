import { auth } from './firebase'
import type { ApplicationWorkflowStage, Client, Payment, PaymentType } from '../types'

const SESSION_TOKEN_STORAGE_KEY = 'sak_api_session_token'

export function getApiSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setApiSessionToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token)
    } else {
      localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY)
    }
  } catch {}
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  const token = getApiSessionToken()
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
    headers['x-session-token'] = token
  }
  return headers
}

export async function establishBackendSessionFromCredentials(
  identifier: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ identifier, password }),
    })
    const data = await resp.json().catch(() => ({}))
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
    const resp = await fetch('/api/auth/firebase-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ idToken }),
    })
    const data = await resp.json().catch(() => ({}))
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
  // 1. Try existing signed session refresh endpoint
  const existingToken = getApiSessionToken()
  if (existingToken) {
    try {
      const resp = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: buildAuthHeaders(),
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

  // 2. Try Firebase Auth ID token if signed in via Firebase / Google
  if (auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken(true)
      const res = await establishBackendSessionFromFirebaseToken(idToken)
      if (res.ok) return true
    } catch {}
  }

  // 3. Try restoring from active local CRM staff session if matching verified credentials exist
  try {
    const localSess = JSON.parse(localStorage.getItem('crm_local_session') || 'null')
    const localProf = JSON.parse(localStorage.getItem('crm_local_profile') || 'null')
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const activeId = localSess?.user?.uid || localSess?.user?.id || localProf?.id
    const activeEmail = (localSess?.user?.email || localProf?.email || '').toLowerCase().trim()

    if (activeId || activeEmail) {
      const matched = Array.isArray(localUsers)
        ? localUsers.find(
            (u: any) =>
              (activeId && u.id === activeId) ||
              (activeEmail && String(u.email || '').toLowerCase().trim() === activeEmail)
          )
        : null
      if (matched?.password) {
        const identifier = activeEmail || matched.email || activeId
        const res = await establishBackendSessionFromCredentials(identifier, matched.password)
        if (res.ok) return true
      }
    }
  } catch {}

  return false
}

export async function clearBackendSession(): Promise<void> {
  setApiSessionToken(null)
  try {
    await fetch('/api/auth/logout', {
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

async function fetchWithSessionRetry(url: string, init: RequestInit): Promise<Response> {
  if (!getApiSessionToken()) {
    await tryRefreshBackendSession()
  }

  let resp = await fetch(url, {
    ...init,
    headers: { ...buildAuthHeaders(), ...(init.headers as Record<string, string> | undefined) },
    credentials: 'include',
  })

  if (resp.status === 401) {
    const refreshed = await tryRefreshBackendSession()
    if (refreshed) {
      resp = await fetch(url, {
        ...init,
        headers: { ...buildAuthHeaders(), ...(init.headers as Record<string, string> | undefined) },
        credentials: 'include',
      })
    }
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
    throw new Error(
      `Serverdan noto'g'ri javob keldi (HTTP ${resp.status}). Sahifani yangilab qayta urinib ko'ring.`
    )
  }
  if (!resp.ok || !data?.ok || !data?.client) {
    throw new Error(data?.error || "Ariza bosqichini yangilashda xatolik yuz berdi.")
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
    throw new Error(
      `Serverdan noto'g'ri javob keldi (HTTP ${resp.status}). Sahifani yangilab qayta urinib ko'ring.`
    )
  }
  if (!resp.ok || !data?.ok || !data?.client) {
    throw new Error(
      data?.error ||
        (resp.status === 401
          ? "Server sessiyasi muddati tugagan. Iltimos, tizimdan chiqib qaytadan kiring."
          : "To'lovni tasdiqlab bo'lmadi. Iltimos, qayta urinib ko'ring.")
    )
  }
  return data as ConfirmPaymentBackendResponse
}
