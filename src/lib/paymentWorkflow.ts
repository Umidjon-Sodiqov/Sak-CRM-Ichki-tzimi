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

export async function clearBackendSession(): Promise<void> {
  setApiSessionToken(null)
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    })
  } catch {}
}

export async function advanceApplicationStage(
  clientId: string,
  stage: Extract<ApplicationWorkflowStage, 'review' | 'awaiting_payment'>
): Promise<Client> {
  const resp = await fetch(`/api/applications/${encodeURIComponent(clientId)}/stage`, {
    method: 'POST',
    headers: buildAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ stage }),
  })
  const data = await resp.json().catch(() => ({}))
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
  const resp = await fetch('/api/payments/confirm', {
    method: 'POST',
    headers: buildAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({
      clientId: params.clientId,
      paymentType: params.paymentType,
    }),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok || !data?.ok || !data?.client) {
    throw new Error(
      data?.error ||
        "To'lovni tasdiqlab bo'lmadi. Iltimos, qayta urinib ko'ring."
    )
  }
  return data as ConfirmPaymentBackendResponse
}
