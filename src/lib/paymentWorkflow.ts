import {
  doc,
  getDoc,
  getDocFromServer,
  runTransaction,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import {
  buildManagerStageNotification,
  buildStatusHistoryPayload,
  formatApplicationNumber,
  resolveApplicationStage,
  sanitizeDocIdSegment,
  validateStageTransition,
} from './applicationWorkflow'
import { calculateClientFinancials } from './commission'
import {
  assertSystemTimeValidForWrite,
  SystemTimeBlockedError,
  SystemTimeUnavailableError,
} from './systemTimeValidation'
import type { ApplicationWorkflowStage, Client, Payment, PaymentType } from '../types'

const PRIMARY_SUPER_ADMIN_EMAIL = 'umidjonsodiqov550@gmail.com'
const MAX_PAYMENT_AMOUNT = 10_000_000_000
const MAX_TOTAL_COMMISSION = 100_000_000_000
const MAX_DAILY_COMMISSION = 10_000_000_000
const MAX_DAILY_CLIENTS = 1_000_000
const MAX_TOTAL_CLIENTS = 10_000_000

export const LEGACY_INSECURE_STORAGE_KEYS = [
  'sak_api_session_token',
  'crm_local_users',
  'crm_local_staff',
  'crm_local_session',
  'crm_local_profile',
  'crm_passwords_registry',
] as const

export function scrubLegacyAuthStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    for (const key of LEGACY_INSECURE_STORAGE_KEYS) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage restrictions in sandboxed iframes or SSR/test environments
  }
}

scrubLegacyAuthStorage()

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev-local'

export type WorkflowErrorCategory =
  | 'VERCEL_NOT_FOUND'
  | 'FIREBASE_PERMISSION_DENIED'
  | 'FIREBASE_UNAUTHENTICATED'
  | 'FIRESTORE_NOT_FOUND'
  | 'FIRESTORE_INDEX_REQUIRED'
  | 'NETWORK_FAILURE'
  | 'INVALID_STAGE_TRANSITION'
  | 'TRANSACTION_CONFLICT'
  | 'SECONDARY_SYNC_FAILED'
  | 'WORKFLOW_ERROR'

export class ApiWorkflowError extends Error {
  status: number
  code?: string
  category: WorkflowErrorCategory
  firebaseCode?: string
  constructor(
    message: string,
    status: number,
    code?: string,
    category: WorkflowErrorCategory = 'WORKFLOW_ERROR',
    firebaseCode?: string
  ) {
    super(message)
    this.name = 'ApiWorkflowError'
    this.status = status
    this.code = code
    this.category = category
    this.firebaseCode = firebaseCode
  }
}

/**
 * Secret-safe diagnostic logger: logs ONLY operation name, error category,
 * Firebase error code, safe document ID, and build identifier.
 * NEVER logs passwords, tokens, email addresses, or request bodies.
 */
export function logWorkflowDiagnostic(params: {
  operation: string
  category: WorkflowErrorCategory
  firebaseCode?: string | null
  docId?: string | null
}): void {
  try {
    console.warn('[CRM_WORKFLOW]', {
      operation: params.operation,
      category: params.category,
      firebaseCode: params.firebaseCode || null,
      docId: params.docId ? clampStr(params.docId, 64) : null,
      buildId: APP_BUILD_ID,
    })
  } catch {
    // Ignore console restrictions
  }
}

export function toSafeNonNegativeInt(val: unknown, maxVal = MAX_TOTAL_COMMISSION): number {
  const num = Number(val)
  if (!Number.isFinite(num) || num <= 0) return 0
  return Math.min(maxVal, Math.round(num))
}

export function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen)
}

interface VerifiedSuperAdminActor {
  id: string
  uid: string
  email: string | null
  full_name: string
  role: 'super_admin'
}

async function readDocFresh(ref: DocumentReference): Promise<DocumentSnapshot> {
  try {
    return await getDocFromServer(ref)
  } catch (err: any) {
    const code = String(err?.code || '')
    if (code === 'permission-denied') throw err
    return await getDoc(ref)
  }
}

/**
 * Validates the currently signed-in Firebase Auth user's live ID token and verifies
 * active Super Admin role directly from Firestore `user_roles/{uid}` / `profiles/{id}`.
 * Firestore Security Rules also independently enforce `isSuperAdmin()` on every write.
 * Never calls `/api/auth/login`, never changes the active auth session, and never sends passwords.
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

  // Validate live Firebase ID token before reading roles or executing privileged transactions
  try {
    const idToken = await currentUser.getIdToken()
    if (!idToken || !idToken.trim()) {
      throw new ApiWorkflowError(
        "Firebase sessiya tokeni yaroqsiz. Iltimos, tizimga qaytadan kiring.",
        401,
        'FIREBASE_TOKEN_INVALID'
      )
    }
  } catch (err) {
    if (err instanceof ApiWorkflowError) throw err
    throw new ApiWorkflowError(
      "Firebase autentifikatsiya sessiyasini tasdiqlab bo'lmadi. Qaytadan kiring.",
      401,
      'FIREBASE_TOKEN_VALIDATION_FAILED'
    )
  }

  const uid = currentUser.uid
  const cleanEmail = (currentUser.email || '').trim().toLowerCase()
  const isPrimarySuperAdmin =
    Boolean(currentUser.emailVerified) && cleanEmail === PRIMARY_SUPER_ADMIN_EMAIL

  // 1. Check authoritative user_roles/{uid}
  try {
    const roleSnap = await readDocFresh(doc(db, 'user_roles', uid))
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

      const staffId = clampStr(rData.profile_id || uid, 128) || uid
      let fullName = clampStr(currentUser.displayName || 'Super Admin', 120) || 'Super Admin'
      try {
        const profSnap = await readDocFresh(doc(db, 'profiles', staffId))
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
            fullName = clampStr(pData.full_name, 120)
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
    const profSnap = await readDocFresh(doc(db, 'profiles', uid))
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
          id: clampStr(profSnap.id, 128),
          uid,
          email: (typeof pData.email === 'string' ? pData.email : cleanEmail) || null,
          full_name:
            typeof pData.full_name === 'string' && pData.full_name.trim()
              ? clampStr(pData.full_name, 120)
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
      id: clampStr(uid, 128),
      uid,
      email: cleanEmail,
      full_name: clampStr(currentUser.displayName || 'Super Admin', 120) || 'Super Admin',
      role: 'super_admin',
    }
  }

  throw new ApiWorkflowError(
    "Ruxsat rad etildi: Ushbu amalni faqat vakolatli Super Admin bajarishi mumkin.",
    403,
    'FORBIDDEN_SUPER_ADMIN_ONLY'
  )
}

interface TrustedManagerResolution {
  managerId: string
  profileRef: DocumentReference | null
  profileSnap: DocumentSnapshot | null
}

/**
 * Resolves manager ownership strictly from trusted existing Firestore `profiles`
 * (and `user_roles/{uid}.profile_id` when a client references a Firebase Auth UID).
 * Performs READ-ONLY `tx.get` calls and MUST be called before any transaction writes.
 */
async function resolveTrustedManagerInTransaction(
  tx: Transaction,
  clientData: Record<string, unknown>
): Promise<TrustedManagerResolution> {
  const candidates: string[] = []
  const assigned = typeof clientData.assigned_to === 'string' ? clientData.assigned_to.trim() : ''
  const createdBy = typeof clientData.created_by === 'string' ? clientData.created_by.trim() : ''
  if (assigned) candidates.push(assigned)
  if (createdBy && createdBy !== assigned) candidates.push(createdBy)

  for (const candidateId of candidates) {
    if (candidateId.length > 128) continue
    const directRef = doc(db, 'profiles', candidateId)
    const directSnap = await tx.get(directRef)
    if (directSnap.exists()) {
      return {
        managerId: directSnap.id,
        profileRef: directRef,
        profileSnap: directSnap,
      }
    }

    // Legacy UID -> profile_id resolution via trusted user_roles/{uid}
    const roleRef = doc(db, 'user_roles', candidateId)
    const roleSnap = await tx.get(roleRef)
    if (roleSnap.exists()) {
      const linkedProfileId = String((roleSnap.data() as Record<string, unknown>)?.profile_id || '').trim()
      if (linkedProfileId && linkedProfileId.length <= 128 && linkedProfileId !== candidateId) {
        const linkedRef = doc(db, 'profiles', linkedProfileId)
        const linkedSnap = await tx.get(linkedRef)
        if (linkedSnap.exists()) {
          return {
            managerId: linkedSnap.id,
            profileRef: linkedRef,
            profileSnap: linkedSnap,
          }
        }
      }
    }
  }

  return { managerId: '', profileRef: null, profileSnap: null }
}

export function mapFirestoreWorkflowError(
  err: unknown,
  fallbackMessage: string,
  operation = 'firestore_workflow',
  docId?: string
): ApiWorkflowError {
  if (err instanceof SystemTimeBlockedError) {
    return new ApiWorkflowError(err.message, 423, err.code, 'WORKFLOW_ERROR')
  }
  if (err instanceof SystemTimeUnavailableError) {
    return new ApiWorkflowError(err.message, 503, err.code, 'NETWORK_FAILURE')
  }
  if (err instanceof ApiWorkflowError) {
    let category: WorkflowErrorCategory = err.category
    if (category === 'WORKFLOW_ERROR') {
      if (err.status === 401 || String(err.code || '').startsWith('FIREBASE_AUTH') || String(err.code || '').startsWith('FIREBASE_TOKEN')) {
        category = 'FIREBASE_UNAUTHENTICATED'
      } else if (err.status === 403 && err.code !== 'PAYMENT_CONFIRMATION_REQUIRED') {
        category = 'FIREBASE_PERMISSION_DENIED'
      } else if (err.status === 404 || err.code === 'NOT_FOUND' || err.code === 'DELETED') {
        category = 'FIRESTORE_NOT_FOUND'
      } else if (
        err.code === 'INVALID_TRANSITION' ||
        err.code === 'REVIEW_REQUIRED_FIRST' ||
        err.code === 'ALREADY_COMPLETED' ||
        err.code === 'PAYMENT_CONFIRMATION_REQUIRED' ||
        err.code === 'INVALID_STAGE' ||
        err.code === 'INVALID_APPLICATION_STATUS' ||
        err.code === 'INVALID_STATUS'
      ) {
        category = 'INVALID_STAGE_TRANSITION'
      }
    }
    const mapped = new ApiWorkflowError(err.message, err.status, err.code, category, err.firebaseCode)
    logWorkflowDiagnostic({ operation, category, firebaseCode: err.firebaseCode || err.code, docId })
    return mapped
  }

  const firebaseCode =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : ''
  const rawMsg = err instanceof Error ? err.message : ''
  const lowerMsg = rawMsg.toLowerCase()

  let mapped: ApiWorkflowError
  if (firebaseCode === 'permission-denied' || rawMsg.includes('PERMISSION_DENIED')) {
    mapped = new ApiWorkflowError(
      "Ruxsat rad etildi (Firebase permission-denied): Faqat faol Super Admin ushbu amalni bajara oladi.",
      403,
      'FIRESTORE_PERMISSION_DENIED',
      'FIREBASE_PERMISSION_DENIED',
      firebaseCode || 'permission-denied'
    )
  } else if (firebaseCode === 'unauthenticated' || lowerMsg.includes('unauthenticated')) {
    mapped = new ApiWorkflowError(
      "Firebase sessiyasi tugagan yoki tasdiqlanmagan. Iltimos, tizimga qaytadan kiring.",
      401,
      'FIREBASE_UNAUTHENTICATED',
      'FIREBASE_UNAUTHENTICATED',
      firebaseCode || 'unauthenticated'
    )
  } else if (firebaseCode === 'not-found') {
    mapped = new ApiWorkflowError(
      "Hujjat Firestore bazasida topilmadi. Sahifani yangilab tekshiring.",
      404,
      'FIRESTORE_NOT_FOUND',
      'FIRESTORE_NOT_FOUND',
      firebaseCode
    )
  } else if (
    firebaseCode === 'failed-precondition' &&
    (lowerMsg.includes('index') || lowerMsg.includes('create it here'))
  ) {
    mapped = new ApiWorkflowError(
      "Firestore indeksi talab qilinadi. Administratorga murojaat qiling.",
      412,
      'FIRESTORE_INDEX_REQUIRED',
      'FIRESTORE_INDEX_REQUIRED',
      firebaseCode
    )
  } else if (firebaseCode === 'aborted' || firebaseCode === 'failed-precondition') {
    mapped = new ApiWorkflowError(
      "Bir vaqtda boshqa o'zgarish sodir bo'ldi (tranzaksiya ziddiyati). Qayta urinib ko'ring.",
      409,
      'TRANSACTION_CONFLICT',
      'TRANSACTION_CONFLICT',
      firebaseCode
    )
  } else if (
    firebaseCode === 'unavailable' ||
    firebaseCode === 'deadline-exceeded' ||
    lowerMsg.includes('offline') ||
    lowerMsg.includes('network') ||
    lowerMsg.includes('failed to fetch')
  ) {
    mapped = new ApiWorkflowError(
      "Tarmoq yoki Firestore bilan aloqa uzildi. Internetni tekshirib qayta urinib ko'ring.",
      503,
      'NETWORK_FAILURE',
      'NETWORK_FAILURE',
      firebaseCode || 'unavailable'
    )
  } else if (lowerMsg.includes('vercel') || lowerMsg.includes('http 404') || lowerMsg.includes('not_found')) {
    mapped = new ApiWorkflowError(
      "Eski versiya yoki noto'g'ri marshrut (Vercel 404). Brauzerni to'liq yangilang (Ctrl+Shift+R).",
      404,
      'VERCEL_NOT_FOUND',
      'VERCEL_NOT_FOUND',
      firebaseCode || undefined
    )
  } else {
    mapped = new ApiWorkflowError(
      rawMsg || fallbackMessage,
      500,
      firebaseCode || 'WORKFLOW_ERROR',
      'WORKFLOW_ERROR',
      firebaseCode || undefined
    )
  }

  logWorkflowDiagnostic({
    operation,
    category: mapped.category,
    firebaseCode: mapped.firebaseCode || mapped.code,
    docId,
  })
  return mapped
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
  const { serverIso: trustedServerIso } = await assertSystemTimeValidForWrite('advanceApplicationStage')

  try {
    return await runTransaction(db, async (tx) => {
      // === READ PHASE (ALL tx.get calls occur strictly before any write) ===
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

      const trustedManager = await resolveTrustedManagerInTransaction(tx, data)
      const recipientManagerId = trustedManager.managerId

      const nowIso = trustedServerIso
      const appNumber = formatApplicationNumber(cleanId)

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

      const historyRef = doc(db, 'activity_logs', historyEntry.docId)
      const existingHistorySnap = await tx.get(historyRef)
      const notifRef = notifEntry ? doc(db, 'notifications', notifEntry.docId) : null
      const existingNotifSnap = notifRef ? await tx.get(notifRef) : null
      const simOrderRef = isSimOrder ? doc(db, 'sim_orders', cleanId) : null
      const existingSimSnap = simOrderRef ? await tx.get(simOrderRef) : null

      // === WRITE PHASE (ALL writes execute atomically after ALL reads complete) ===
      const updates: Record<string, unknown> = {
        workflow_stage: stage,
        updated_at: nowIso,
      }
      if (stage === 'review') {
        updates.review_started_at = nowIso
        updates.review_started_by = caller.id
        updates.review_started_by_name = clampStr(caller.full_name, 120)
      } else {
        updates.reviewed_at = nowIso
        updates.reviewed_by = caller.id
        updates.reviewed_by_name = clampStr(caller.full_name, 120)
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
    throw mapFirestoreWorkflowError(
      err,
      "Ariza bosqichini yangilashda xatolik yuz berdi.",
      'advanceApplicationStage',
      cleanId
    )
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
  const { serverIso: trustedServerIso } = await assertSystemTimeValidForWrite('confirmApplicationPayment')

  try {
    return await runTransaction(db, async (tx) => {
      // === READ PHASE (ALL tx.get calls occur strictly before any write) ===
      const nowIso = trustedServerIso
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
        cData.payment_status === 'paid' ||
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

      // Resolve canonical manager ownership from trusted existing Firestore profile records
      const trustedManager = await resolveTrustedManagerInTransaction(tx, cData)
      const mgrId = trustedManager.managerId
      const mgrProfRef = trustedManager.profileRef
      const mgrProfSnap = trustedManager.profileSnap

      const commKey = mgrId ? sanitizeDocIdSegment(`${mgrId}_${clientId}`) : ''
      const commRef = commKey ? doc(db, 'manager_commissions', commKey) : null

      // Use single-source-of-truth 40% net profit commission formula from commission.ts
      const financials = calculateClientFinancials({
        service_price: cData.service_price as number | null | undefined,
        service_cost: cData.service_cost as number | null | undefined,
        amount: cData.amount as number | null | undefined,
      })
      const amount = Math.min(MAX_PAYMENT_AMOUNT, financials.revenue)
      const cost = Math.min(MAX_PAYMENT_AMOUNT, financials.cost)
      const netProfit = Math.max(0, amount - cost)
      const commissionAmount = Math.round(netProfit * 0.4)

      const previousStage = resolveApplicationStage(cData)
      const appNumber = formatApplicationNumber(clientId)
      const safeActorName = clampStr(caller.full_name, 120)

      const historyEntry = buildStatusHistoryPayload({
        clientId,
        previousStatus: previousStage,
        newStatus: 'completed',
        actorId: caller.id,
        actorRole: caller.role,
        actorName: safeActorName,
        managerId: mgrId || null,
        createdAt: nowIso,
        description: `To'lov Super Admin (${safeActorName}) tomonidan tasdiqlandi (${amount} so'm). Ariza ${appNumber} yakunlandi.`,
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
      const historyRef = doc(db, 'activity_logs', historyEntry.docId)
      const existingHistorySnap = await tx.get(historyRef)
      const notifRef = notifEntry ? doc(db, 'notifications', notifEntry.docId) : null
      const existingNotifSnap = notifRef ? await tx.get(notifRef) : null
      const simOrderRef = isSimOrder ? doc(db, 'sim_orders', clientId) : null
      const existingSimSnap = simOrderRef ? await tx.get(simOrderRef) : null

      // === WRITE PHASE (ALL writes execute atomically after ALL reads complete) ===
      const clientUpdates: Record<string, unknown> = {
        status: 'completed',
        payment_status: 'completed',
        workflow_stage: 'completed',
        payment_reference: paymentDocId,
        cashier_id: caller.id,
        confirmed_by: caller.id,
        confirmed_by_name: safeActorName,
        cashier_confirmed_at: nowIso,
        completed_at: nowIso,
        updated_at: nowIso,
      }
      // Preserve existing legacy reviewed_at/reviewed_by (including Timestamp values) without touching them
      if (!cData.reviewed_at) {
        clientUpdates.reviewed_at = nowIso
      }
      if (!cData.reviewed_by) {
        clientUpdates.reviewed_by = caller.id
      }

      const rawDescription = `Kassa to'lovi: ${String(cData.service_type || 'Xizmat')} (${String(cData.first_name || '')} ${String(cData.last_name || '')})`.trim()
      const existingCreatedBy =
        typeof existingPay?.created_by === 'string' && existingPay.created_by.trim()
          ? clampStr(existingPay.created_by, 128)
          : caller.id

      const paymentPayload: Record<string, unknown> = {
        client_id: clampStr(clientId, 128),
        manager_id: mgrId ? clampStr(mgrId, 128) : null,
        amount: Math.min(MAX_PAYMENT_AMOUNT, Math.max(1, amount)),
        payment_type: paymentType,
        payment_status: 'paid',
        payment_date: nowIso,
        description: clampStr(rawDescription, 1000),
        confirmed_by: caller.id,
        confirmed_by_name: safeActorName,
        confirmed_at: nowIso,
        created_by: existingCreatedBy,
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

      // 3. Create idempotent 40% manager commission ledger entry & increment verified manager profile counters
      if (commRef && existingCommSnap && !existingCommSnap.exists() && mgrId) {
        tx.set(commRef, {
          manager_id: clampStr(mgrId, 128),
          client_id: clampStr(clientId, 128),
          client_name: clampStr(`${String(cData.first_name || '')} ${String(cData.last_name || '')}`, 240),
          service_type: clampStr(cData.service_type || 'Xizmat', 250),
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
            const prevTotal = toSafeNonNegativeInt(pData.total_commission, MAX_TOTAL_COMMISSION)
            const prevDaily =
              pData.last_commission_date === todayStr
                ? toSafeNonNegativeInt(pData.daily_commission, MAX_DAILY_COMMISSION)
                : 0
            const prevDailyCount =
              pData.last_commission_date === todayStr
                ? toSafeNonNegativeInt(pData.daily_clients_count, MAX_DAILY_CLIENTS)
                : 0
            const prevTotalCount = toSafeNonNegativeInt(pData.clients_count, MAX_TOTAL_CLIENTS)

            tx.update(mgrProfRef, {
              total_commission: Math.min(MAX_TOTAL_COMMISSION, prevTotal + commissionAmount),
              daily_commission: Math.min(MAX_DAILY_COMMISSION, prevDaily + commissionAmount),
              daily_clients_count: Math.min(MAX_DAILY_CLIENTS, prevDailyCount + 1),
              clients_count: Math.min(MAX_TOTAL_CLIENTS, prevTotalCount + 1),
              last_commission_date: todayStr,
              commission_rate: 40,
              updated_at: nowIso,
            })
          }
        }
      }

      // 4. Write immutable status history (idempotent deterministic docId)
      if (!existingHistorySnap.exists()) {
        tx.set(historyRef, historyEntry.payload)
      }

      // 5. Notify assigned verified manager once (idempotent deterministic docId)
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
      "To'lovni tasdiqlab bo'lmadi. Ariza holati o'zgarmadi, qayta urinib ko'ring.",
      'confirmApplicationPayment',
      clientId
    )
  }
}
