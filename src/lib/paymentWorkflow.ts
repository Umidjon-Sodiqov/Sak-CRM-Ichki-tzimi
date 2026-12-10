import { doc, getDoc, runTransaction } from 'firebase/firestore'
import { auth, db } from './firebase'
import {
  buildManagerStageNotification,
  buildStatusHistoryPayload,
  formatApplicationNumber,
  resolveApplicationStage,
  sanitizeDocIdSegment,
  validateStageTransition,
} from './applicationWorkflow'
import type { ApplicationWorkflowStage, Client, Payment, PaymentType } from '../types'

const PRIMARY_SUPER_ADMIN_EMAIL = 'umidjonsodiqov550@gmail.com'
const LEGACY_SESSION_TOKEN_STORAGE_KEY = 'sak_api_session_token'

// Keep any legacy in-memory session token strictly in memory (never localStorage).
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

// No-op compatibility helpers: all privileged workflows now run directly against
// Firebase Auth + Firestore Security Rules so Vercel static deployments need no Express API.
export async function establishBackendSessionFromFirebaseToken(
  _idToken: string
): Promise<{ ok: boolean; error?: string }> {
  return { ok: true }
}

export async function clearBackendSession(): Promise<void> {
  setApiSessionToken(null)
}

interface VerifiedSuperAdminActor {
  id: string
  uid: string
  email: string | null
  full_name: string
  role: 'super_admin'
}

/**
 * Verifies the currently signed-in Firebase Auth user is an active Super Admin
 * directly from Firestore `user_roles/{uid}` / `profiles/{id}` (never trusting client state).
 * Firestore Security Rules also independently enforce `isSuperAdmin()` on every write.
 */
async function resolveVerifiedSuperAdminActor(): Promise<VerifiedSuperAdminActor> {
  const currentUser = auth.currentUser
  if (!currentUser) {
    throw new ApiWorkflowError(
      "Avtorizatsiya talab qilinadi. Iltimos, tizimga qaytadan kiring.",
      401,
      'FIREBASE_AUTH_REQUIRED'
    )
  }

  const uid = currentUser.uid
  const cleanEmail = (currentUser.email || '').trim().toLowerCase()
  const isPrimarySuperAdmin =
    Boolean(currentUser.emailVerified) && cleanEmail === PRIMARY_SUPER_ADMIN_EMAIL

  // 1. Check authoritative user_roles/{uid}
  try {
    const roleSnap = await getDoc(doc(db, 'user_roles', uid))
    if (roleSnap.exists()) {
      const rData = roleSnap.data() as Record<string, unknown>
      if (rData.is_active !== true || rData.is_deleted === true) {
        throw new ApiWorkflowError(
          "Hisobingiz faol emas yoki o'chirilgan.",
          403,
          'ROLE_INACTIVE'
        )
      }
      if (rData.role !== 'super_admin') {
        throw new ApiWorkflowError(
          "Ruxsat rad etildi: Ushbu amalni faqat vakolatli Super Admin bajarishi mumkin.",
          403,
          'FORBIDDEN_SUPER_ADMIN_ONLY'
        )
      }

      const staffId = String(rData.profile_id || uid).trim() || uid
      let fullName = currentUser.displayName || 'Super Admin'
      try {
        const profSnap = await getDoc(doc(db, 'profiles', staffId))
        if (profSnap.exists()) {
          const pData = profSnap.data() as Record<string, unknown>
          if (pData.is_active === false || pData.is_deleted === true || pData.deleted_at) {
            throw new ApiWorkflowError(
              "Xodim profili nofaol yoki o'chirilgan.",
              403,
              'PROFILE_INACTIVE_OR_DELETED'
            )
          }
          if (typeof pData.full_name === 'string' && pData.full_name.trim()) {
            fullName = pData.full_name.trim()
          }
        }
      } catch (err) {
        if (err instanceof ApiWorkflowError) throw err
      }

      return {
        id: staffId,
        uid,
        email: cleanEmail || null,
        full_name: fullName,
        role: 'super_admin',
      }
    }
  } catch (err) {
    if (err instanceof ApiWorkflowError) throw err
  }

  // 2. Fallback to profiles/{uid}
  try {
    const profSnap = await getDoc(doc(db, 'profiles', uid))
    if (profSnap.exists()) {
      const pData = profSnap.data() as Record<string, unknown>
      if (pData.is_active === false || pData.is_deleted === true || pData.deleted_at) {
        throw new ApiWorkflowError(
          "Xodim profili nofaol yoki o'chirilgan.",
          403,
          'PROFILE_INACTIVE_OR_DELETED'
        )
      }
      if (pData.role === 'super_admin') {
        return {
          id: profSnap.id,
          uid,
          email: (typeof pData.email === 'string' ? pData.email : cleanEmail) || null,
          full_name:
            typeof pData.full_name === 'string' && pData.full_name.trim()
              ? pData.full_name.trim()
              : 'Super Admin',
          role: 'super_admin',
        }
      }
      throw new ApiWorkflowError(
        "Ruxsat rad etildi: Ushbu amalni faqat vakolatli Super Admin bajarishi mumkin.",
        403,
        'FORBIDDEN_SUPER_ADMIN_ONLY'
      )
    }
  } catch (err) {
    if (err instanceof ApiWorkflowError) throw err
  }

  // 3. Verified Primary Super Admin fallback
  if (isPrimarySuperAdmin) {
    return {
      id: uid,
      uid,
      email: cleanEmail,
      full_name: currentUser.displayName || 'Super Admin',
      role: 'super_admin',
    }
  }

  throw new ApiWorkflowError(
    "Ruxsat rad etildi: Ushbu amalni faqat vakolatli Super Admin bajarishi mumkin.",
    403,
    'FORBIDDEN_SUPER_ADMIN_ONLY'
  )
}

function mapFirestoreWorkflowError(err: unknown, fallbackMessage: string): ApiWorkflowError {
  if (err instanceof ApiWorkflowError) return err
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : ''
  const rawMsg = err instanceof Error ? err.message : ''

  if (code === 'permission-denied' || rawMsg.includes('PERMISSION_DENIED')) {
    return new ApiWorkflowError(
      "Ruxsat rad etildi (Firestore Rules): Faqat faol Super Admin ushbu amalni bajara oladi.",
      403,
      'FIRESTORE_PERMISSION_DENIED'
    )
  }
  if (code === 'unavailable' || rawMsg.toLowerCase().includes('offline')) {
    return new ApiWorkflowError(
      "Internet yoki Firestore bilan aloqa uzildi. Qaytadan urinib ko'ring.",
      503,
      'FIRESTORE_UNAVAILABLE'
    )
  }
  return new ApiWorkflowError(rawMsg || fallbackMessage, 500, code || 'WORKFLOW_ERROR')
}

/**
 * Super Admin ONLY: Atomically advance an application workflow stage ('review' | 'awaiting_payment')
 * directly inside a Firestore ACID transaction (works identically on Vercel, local dev, and preview).
 */
export async function advanceApplicationStage(
  clientId: string,
  stage: Extract<ApplicationWorkflowStage, 'review' | 'awaiting_payment'>
): Promise<Client> {
  const cleanId = String(clientId || '').trim()
  if (!cleanId) {
    throw new ApiWorkflowError("Ariza ID ko'rsatilmagan.", 400, 'INVALID_CLIENT_ID')
  }

  const caller = await resolveVerifiedSuperAdminActor()

  try {
    return await runTransaction(db, async (tx) => {
      const clientsRef = doc(db, 'clients', cleanId)
      const archivedRef = doc(db, 'archived_clients', cleanId)

      let targetRef = clientsRef
      let snap = await tx.get(clientsRef)
      if (!snap.exists()) {
        snap = await tx.get(archivedRef)
        targetRef = archivedRef
      }

      if (!snap.exists()) {
        throw new ApiWorkflowError('Ariza topilmadi.', 404, 'NOT_FOUND')
      }

      const data = snap.data() as Record<string, unknown>
      if (data.deleted_at) {
        throw new ApiWorkflowError("Ariza o'chirilgan.", 404, 'DELETED')
      }
      if (data.status === 'blocked' || data.status === 'inactive' || data.status === 'expired') {
        throw new ApiWorkflowError(
          "Nofaol yoki bloklangan arizaning bosqichini o'zgartirib bo'lmaydi.",
          409,
          'INVALID_APPLICATION_STATUS'
        )
      }

      const currentStage = resolveApplicationStage(data)
      const validation = validateStageTransition(currentStage, stage)
      if (!validation.ok) {
        throw new ApiWorkflowError(
          validation.error || "Ariza bosqichini o'zgartirib bo'lmaydi.",
          validation.status || 409,
          validation.code || 'INVALID_TRANSITION'
        )
      }

      if (validation.idempotent) {
        return { id: cleanId, ...data } as Client
      }

      const nowIso = new Date().toISOString()
      const appNumber = formatApplicationNumber(cleanId)
      const recipientManagerId = String(data.assigned_to || data.created_by || '').trim()

      const historyEntry = buildStatusHistoryPayload({
        clientId: cleanId,
        previousStatus: currentStage,
        newStatus: stage,
        actorId: caller.id,
        actorRole: caller.role,
        actorName: caller.full_name,
        managerId: recipientManagerId || null,
        createdAt: nowIso,
        description:
          stage === 'review'
            ? `Ariza ${appNumber} ko'rib chiqishga qabul qilindi (${caller.full_name})`
            : `Ariza ${appNumber} ko'rib chiqildi. To'lov kutilmoqda (${caller.full_name})`,
      })

      const notifEntry = recipientManagerId
        ? buildManagerStageNotification({
            clientId: cleanId,
            recipientManagerId,
            stage,
            createdAt: nowIso,
          })
        : null

      const isSimOrder =
        data.partition_block === 'sim_orders' ||
        String(data.service_type || '').toLowerCase().includes('sim')

      // All transaction reads MUST happen before any writes
      const historyRef = doc(db, 'activity_logs', historyEntry.docId)
      const existingHistorySnap = await tx.get(historyRef)
      const notifRef = notifEntry ? doc(db, 'notifications', notifEntry.docId) : null
      const existingNotifSnap = notifRef ? await tx.get(notifRef) : null
      const simOrderRef = isSimOrder ? doc(db, 'sim_orders', cleanId) : null
      const existingSimSnap = simOrderRef ? await tx.get(simOrderRef) : null

      const updates: Record<string, unknown> = {
        workflow_stage: stage,
        updated_at: nowIso,
      }
      if (stage === 'review') {
        updates.review_started_at = nowIso
        updates.review_started_by = caller.id
        updates.review_started_by_name = caller.full_name
      } else {
        updates.reviewed_at = nowIso
        updates.reviewed_by = caller.id
        updates.reviewed_by_name = caller.full_name
      }

      tx.update(targetRef, updates)

      if (!existingHistorySnap.exists()) {
        tx.set(historyRef, historyEntry.payload)
      }
      if (notifRef && notifEntry && existingNotifSnap && !existingNotifSnap.exists()) {
        tx.set(notifRef, notifEntry.payload)
      }
      if (simOrderRef && existingSimSnap?.exists()) {
        tx.update(simOrderRef, updates)
      }

      return { id: cleanId, ...data, ...updates } as Client
    })
  } catch (err) {
    throw mapFirestoreWorkflowError(err, "Ariza bosqichini yangilashda xatolik yuz berdi.")
  }
}

export interface ConfirmPaymentBackendResponse {
  ok: boolean
  alreadyConfirmed: boolean
  client: Client
  payment: Payment | null
}

/**
 * Super Admin ONLY: Atomic & idempotent payment confirmation + 40% manager commission ledger
 * + immutable status history + manager notification directly via Firestore ACID transaction.
 * Works identically on Vercel production, local dev, and preview without an external backend.
 */
export async function confirmApplicationPaymentBackend(params: {
  clientId: string
  paymentType: PaymentType
}): Promise<ConfirmPaymentBackendResponse> {
  const clientId = String(params.clientId || '').trim()
  const paymentType = (['cash', 'card', 'transfer', 'other'].includes(params.paymentType)
    ? params.paymentType
    : 'cash') as PaymentType

  if (!clientId) {
    throw new ApiWorkflowError("Ariza ID ko'rsatilmagan.", 400, 'INVALID_CLIENT_ID')
  }

  const caller = await resolveVerifiedSuperAdminActor()

  try {
    return await runTransaction(db, async (tx) => {
      const nowIso = new Date().toISOString()
      const todayStr = nowIso.slice(0, 10)

      const clientsRef = doc(db, 'clients', clientId)
      const archivedRef = doc(db, 'archived_clients', clientId)

      let targetRef = clientsRef
      let clientSnap = await tx.get(clientsRef)
      if (!clientSnap.exists()) {
        clientSnap = await tx.get(archivedRef)
        targetRef = archivedRef
      }

      if (!clientSnap.exists()) {
        throw new ApiWorkflowError('Ariza bazadan topilmadi.', 404, 'NOT_FOUND')
      }

      const cData = clientSnap.data() as Record<string, unknown>
      if (cData.deleted_at) {
        throw new ApiWorkflowError(
          "O'chirilgan ariza uchun to'lovni tasdiqlab bo'lmaydi.",
          404,
          'DELETED'
        )
      }
      if (cData.status === 'blocked' || cData.status === 'inactive' || cData.status === 'expired') {
        throw new ApiWorkflowError(
          "Bloklangan yoki muddati o'tgan ariza uchun to'lov tasdiqlanmaydi.",
          409,
          'INVALID_STATUS'
        )
      }

      const paymentDocId = `pay_${sanitizeDocIdSegment(clientId)}`
      const paymentRef = doc(db, 'payments', paymentDocId)
      const paymentSnap = await tx.get(paymentRef)

      const alreadyCompleted =
        cData.status === 'completed' ||
        cData.payment_status === 'completed' ||
        cData.workflow_stage === 'completed'

      if (alreadyCompleted) {
        const existingPaymentData = paymentSnap.exists()
          ? ({ id: paymentSnap.id, ...paymentSnap.data() } as Payment)
          : null
        return {
          ok: true,
          alreadyConfirmed: true,
          client: { id: clientId, ...cData } as Client,
          payment: existingPaymentData,
        }
      }

      const existingPay = paymentSnap.exists() ? (paymentSnap.data() as Record<string, unknown>) : null
      if (existingPay?.client_id && String(existingPay.client_id) !== clientId) {
        throw new ApiWorkflowError(
          "To'lov yozuvi ushbu arizaga tegishli emas.",
          409,
          'PAYMENT_CLIENT_MISMATCH'
        )
      }

      const mgrId = String(cData.assigned_to || cData.created_by || '').trim()
      const commKey = mgrId ? sanitizeDocIdSegment(`${mgrId}_${clientId}`) : ''
      const commRef = commKey ? doc(db, 'manager_commissions', commKey) : null
      const mgrProfRef = mgrId ? doc(db, 'profiles', mgrId) : null

      const amount = Math.max(0, Math.round(Number(cData.service_price ?? cData.amount ?? 0)))
      const cost = Math.max(0, Math.round(Number(cData.service_cost ?? 0)))
      const netProfit = Math.max(0, amount - cost)
      const commissionAmount = Math.round(netProfit * 0.4)

      const previousStage = resolveApplicationStage(cData)
      const appNumber = formatApplicationNumber(clientId)

      const historyEntry = buildStatusHistoryPayload({
        clientId,
        previousStatus: previousStage,
        newStatus: 'completed',
        actorId: caller.id,
        actorRole: caller.role,
        actorName: caller.full_name,
        managerId: mgrId || null,
        createdAt: nowIso,
        description: `To'lov Super Admin (${caller.full_name}) tomonidan tasdiqlandi (${amount} so'm). Ariza ${appNumber} yakunlandi.`,
        extraMetadata: {
          payment_type: paymentType,
          payment_reference: paymentDocId,
          amount,
          confirmed_by: caller.id,
        },
      })

      const notifEntry = mgrId
        ? buildManagerStageNotification({
            clientId,
            recipientManagerId: mgrId,
            stage: 'completed',
            createdAt: nowIso,
          })
        : null

      const isSimOrder =
        cData.partition_block === 'sim_orders' ||
        String(cData.service_type || '').toLowerCase().includes('sim')

      // Execute ALL remaining transaction reads before ANY writes
      const existingCommSnap = commRef ? await tx.get(commRef) : null
      const mgrProfSnap = mgrProfRef ? await tx.get(mgrProfRef) : null
      const historyRef = doc(db, 'activity_logs', historyEntry.docId)
      const existingHistorySnap = await tx.get(historyRef)
      const notifRef = notifEntry ? doc(db, 'notifications', notifEntry.docId) : null
      const existingNotifSnap = notifRef ? await tx.get(notifRef) : null
      const simOrderRef = isSimOrder ? doc(db, 'sim_orders', clientId) : null
      const existingSimSnap = simOrderRef ? await tx.get(simOrderRef) : null

      const clientUpdates: Record<string, unknown> = {
        status: 'completed',
        payment_status: 'completed',
        workflow_stage: 'completed',
        payment_reference: paymentDocId,
        cashier_id: caller.id,
        confirmed_by: caller.id,
        confirmed_by_name: caller.full_name,
        cashier_confirmed_at: nowIso,
        completed_at: nowIso,
        reviewed_at: cData.reviewed_at || nowIso,
        reviewed_by: cData.reviewed_by || caller.id,
        updated_at: nowIso,
      }

      const paymentPayload: Record<string, unknown> = {
        client_id: clientId,
        manager_id: mgrId || null,
        amount: Math.max(1, amount),
        payment_type: paymentType,
        payment_status: 'paid',
        payment_date: nowIso,
        description: `Kassa to'lovi: ${String(cData.service_type || 'Xizmat')} (${String(cData.first_name || '')} ${String(cData.last_name || '')})`.trim(),
        confirmed_by: caller.id,
        confirmed_by_name: caller.full_name,
        confirmed_at: nowIso,
        created_by: caller.id,
        deleted_at: null,
        updated_at: nowIso,
      }

      // 1. Update client/application status atomically
      tx.update(targetRef, clientUpdates)

      // 2. Create or update deterministic payment doc (preserve immutable created_at on update)
      if (paymentSnap.exists()) {
        tx.update(paymentRef, paymentPayload)
      } else {
        tx.set(paymentRef, { ...paymentPayload, created_at: nowIso })
      }

      // 3. Create idempotent 40% manager commission ledger entry & increment manager counters
      if (commRef && existingCommSnap && !existingCommSnap.exists()) {
        tx.set(commRef, {
          manager_id: mgrId,
          client_id: clientId,
          client_name: `${String(cData.first_name || '')} ${String(cData.last_name || '')}`.trim(),
          service_type: String(cData.service_type || 'Xizmat'),
          revenue: amount,
          cost,
          net_profit: netProfit,
          commission_rate: 40,
          commission_amount: commissionAmount,
          date: todayStr,
          created_at: nowIso,
        })

        if (mgrProfRef && mgrProfSnap && mgrProfSnap.exists()) {
          const pData = mgrProfSnap.data() as Record<string, unknown>
          if (pData.is_active !== false && !pData.is_deleted && !pData.deleted_at) {
            const prevTotal = Number(pData.total_commission || 0)
            const prevDaily =
              pData.last_commission_date === todayStr ? Number(pData.daily_commission || 0) : 0
            const prevDailyCount =
              pData.last_commission_date === todayStr ? Number(pData.daily_clients_count || 0) : 0
            const prevTotalCount = Number(pData.clients_count || 0)

            tx.update(mgrProfRef, {
              total_commission: prevTotal + commissionAmount,
              daily_commission: prevDaily + commissionAmount,
              daily_clients_count: prevDailyCount + 1,
              clients_count: prevTotalCount + 1,
              last_commission_date: todayStr,
              commission_rate: 40,
              updated_at: nowIso,
            })
          }
        }
      }

      // 4. Write immutable status history
      if (!existingHistorySnap.exists()) {
        tx.set(historyRef, historyEntry.payload)
      }

      // 5. Notify assigned manager once (idempotent)
      if (notifRef && notifEntry && existingNotifSnap && !existingNotifSnap.exists()) {
        tx.set(notifRef, notifEntry.payload)
      }

      // 6. Sync SIM order partition if present
      if (simOrderRef && existingSimSnap?.exists()) {
        tx.update(simOrderRef, clientUpdates)
      }

      return {
        ok: true,
        alreadyConfirmed: false,
        client: { id: clientId, ...cData, ...clientUpdates } as Client,
        payment: {
          id: paymentDocId,
          ...paymentPayload,
          created_at: (existingPay?.created_at as string) || nowIso,
        } as Payment,
      }
    })
  } catch (err) {
    throw mapFirestoreWorkflowError(
      err,
      "To'lovni tasdiqlab bo'lmadi. Ariza holati o'zgarmadi, qayta urinib ko'ring."
    )
  }
}
