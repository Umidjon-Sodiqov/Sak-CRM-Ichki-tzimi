/**
 * SAK PRIME TRAVEL CRM — Pure Client-Side Firebase Auth Employee Migration Service
 *
 * Uses:
 *  - Primary authenticated Super Admin Firestore session (`db`) for authorized reads,
 *    `user_roles/{uid}` linking, verification, and `activity_logs` audit trail.
 *  - Isolated secondary Firebase App + in-memory Auth (`inMemoryPersistence`) for
 *    `createUserWithEmailAndPassword` and `sendPasswordResetEmail` so the active
 *    Super Admin session is NEVER interrupted or replaced.
 *
 * Guarantees:
 *  - Zero plaintext passwords stored, logged, or displayed in UI.
 *  - Zero backend server / Render / Docker dependencies.
 *  - Never alters `profiles/{profileId}` document IDs or roles (`manager` stays
 *    `manager`, `super_admin` stays `super_admin`).
 *  - Never weakens `firestore.rules`.
 *  - Never fabricates emails (`MISSING_EMAIL`) or merges duplicates (`MANUAL_REVIEW`).
 */

import { deleteApp, initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  initializeAuth,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore'
import firebaseConfig from '../../firebase-applet-config.json'
import { auth, db } from './firebase'
import {
  auditStaffProfiles,
  isAutoMigratableRole,
  normalizeEmail,
  parseBanAndDeletedRegistries,
  planAllEligibleMigration,
  redactSensitiveFields,
  type ManagerAuditRecord,
  type ManagerRelationshipCounts,
  type PreservedStaffRole,
  type RawProfileRecord,
  type RawUserRoleRecord,
} from './managerMigration'

export type ClientMigrationItemStatus =
  | 'ALREADY_REGISTERED'
  | 'REUSED_AND_LINKED'
  | 'NEWLY_REGISTERED_AND_LINKED'
  | 'MISSING_EMAIL'
  | 'MANUAL_REVIEW'
  | 'SKIPPED_INACTIVE_OR_DELETED'
  | 'FAILED'

export interface ClientMigrationItemResult {
  profileId: string
  fullName: string
  email: string
  role: string
  status: ClientMigrationItemStatus
  uid: string | null
  verified: boolean
  resetEmailSent: boolean
  resetEmailNote?: string
  errorCode?: string
  message: string
}

export interface LiveStaffMigrationPlan {
  activeStaff: ManagerAuditRecord[]
  allStaff: ManagerAuditRecord[]
  alreadyRegistered: ManagerAuditRecord[]
  awaitingRegistration: ManagerAuditRecord[]
  missingEmail: ManagerAuditRecord[]
  duplicateOrConflicting: ManagerAuditRecord[]
  inactiveOrDeleted: ManagerAuditRecord[]
  duplicateEmails: string[]
  duplicatePhones: string[]
  rawProfilesSnapshot: RawProfileRecord[]
  rawUserRolesSnapshot: RawUserRoleRecord[]
  currentAdminUid: string | null
  currentAdminEmail: string
}

export interface ClientMigrationReportMetrics {
  totalEmployees: number
  managers: number
  superAdmins: number
  alreadyRegistered: number
  newlyRegistered: number
  successfullyLinked: number
  missingEmail: number
  duplicateOrConflicting: number
  failed: number
}

function generateEphemeralMemoryPassword(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  let b64 = ''
  for (let i = 0; i < bytes.length; i++) {
    b64 += String.fromCharCode(bytes[i])
  }
  const safe = btoa(b64).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${safe}Aa1!`
}

export function extractFirebaseErrorInfo(err: unknown): { code: string; message: string } {
  const rawCode =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : ''
  const rawMessage =
    err instanceof Error ? err.message : typeof err === 'string' ? err : "Noma'lum Firebase xatoligi"
  return {
    code: rawCode || 'UNKNOWN_ERROR',
    message: rawMessage,
  }
}

/**
 * Inspect live Firestore `profiles`, `user_roles`, `system_metadata/auth_bans`,
 * and `system_metadata/deleted_registry` using the signed-in Super Admin session.
 */
export async function fetchLiveStaffMigrationPlan(
  relationshipsByProfileId?: Map<string, ManagerRelationshipCounts>
): Promise<LiveStaffMigrationPlan> {
  const currentUser = auth.currentUser
  if (!currentUser) {
    throw new Error("Tizimga Super Admin sifatida kirilmagan. Avval autentifikatsiyadan o'ting.")
  }

  const [profilesSnap, rolesSnap, authBansSnap, deletedRegSnap] = await Promise.all([
    getDocs(collection(db, 'profiles')),
    getDocs(collection(db, 'user_roles')),
    getDoc(doc(db, 'system_metadata', 'auth_bans')).catch(() => null),
    getDoc(doc(db, 'system_metadata', 'deleted_registry')).catch(() => null),
  ])

  const rawProfilesSnapshot: RawProfileRecord[] = profilesSnap.docs.map((d) => ({
    id: d.id,
    ...(redactSensitiveFields(d.data() as Record<string, unknown>) as Record<string, unknown>),
  }))

  const rawUserRolesSnapshot: RawUserRoleRecord[] = rolesSnap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>
    return {
      uid: String(data.uid || d.id),
      profile_id: data.profile_id ? String(data.profile_id) : null,
      email: data.email ? String(data.email) : null,
      role: data.role ? String(data.role) : null,
      is_active: typeof data.is_active === 'boolean' ? data.is_active : null,
      is_deleted: typeof data.is_deleted === 'boolean' ? data.is_deleted : null,
      updated_at: data.updated_at ? String(data.updated_at) : null,
    }
  })

  const { bannedDeletedIds, bannedDeletedEmails, bannedBlockedIds, bannedBlockedEmails } =
    parseBanAndDeletedRegistries(
      authBansSnap?.exists() ? (authBansSnap.data() as Record<string, unknown>) : null,
      deletedRegSnap?.exists() ? (deletedRegSnap.data() as Record<string, unknown>) : null
    )

  const audit = auditStaffProfiles({
    profiles: rawProfilesSnapshot,
    userRoles: rawUserRolesSnapshot,
    bannedDeletedIds,
    bannedDeletedEmails,
    bannedBlockedIds,
    bannedBlockedEmails,
    relationshipsByProfileId,
    includeAllStaff: true,
  })

  const activeStaff = audit.staff.filter((s) => !s.isDeleted)
  const batchPlan = planAllEligibleMigration(activeStaff, 20)

  return {
    activeStaff,
    allStaff: audit.staff,
    alreadyRegistered: batchPlan.alreadyMigrated,
    awaitingRegistration: batchPlan.orderedEligible,
    missingEmail: batchPlan.missingEmail,
    duplicateOrConflicting: batchPlan.manualReview,
    inactiveOrDeleted: audit.staff.filter(
      (s) => s.category === 'INACTIVE' || s.category === 'DELETED'
    ),
    duplicateEmails: Array.from(audit.duplicateEmails),
    duplicatePhones: Array.from(audit.duplicatePhones),
    rawProfilesSnapshot,
    rawUserRolesSnapshot,
    currentAdminUid: currentUser.uid,
    currentAdminEmail: normalizeEmail(currentUser.email),
  }
}

/**
 * Process a single employee record safely using:
 * 1. Live duplicate/link verification against Firestore `user_roles`.
 * 2. Reuse of the current Super Admin UID when migrating their own unlinked Super Admin profile.
 * 3. Isolated in-memory secondary Firebase App/Auth for creating a missing Email/Password account
 *    + triggering Firebase password reset email (never storing or returning any password).
 * 4. Primary Super Admin Firestore session to write `user_roles/{uid}` (preserving exact
 *    `profile_id` and `role`) and read-back verification before reporting success.
 */
export async function migrateSingleEmployeeClientSide(params: {
  record: ManagerAuditRecord
  actorProfileId: string
}): Promise<ClientMigrationItemResult> {
  const { record, actorProfileId } = params
  const primaryUser = auth.currentUser

  if (!primaryUser) {
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: record.email,
      role: record.role,
      status: 'FAILED',
      uid: null,
      verified: false,
      resetEmailSent: false,
      errorCode: 'AUTH_SESSION_MISSING',
      message: "Super Admin sessiyasi faol emas. Qaytadan kiring.",
    }
  }

  if (record.category === 'ALREADY_MIGRATED') {
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: record.email,
      role: record.role,
      status: 'ALREADY_REGISTERED',
      uid: record.linkedUid,
      verified: Boolean(record.linkedUid),
      resetEmailSent: false,
      message: `Allaqachon Firebase Auth'ga bog'langan (UID: ${record.linkedUid || 'noma‘lum'}).`,
    }
  }

  if (record.category === 'MISSING_EMAIL') {
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: '',
      role: record.role,
      status: 'MISSING_EMAIL',
      uid: null,
      verified: false,
      resetEmailSent: false,
      message: 'MISSING_EMAIL: Profilga haqiqiy email kiritilmagan (email to‘qilmaydi).',
    }
  }

  if (record.category === 'DUPLICATE_OR_INVALID' || record.category === 'MANUAL_REVIEW') {
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: record.email,
      role: record.role,
      status: 'MANUAL_REVIEW',
      uid: record.linkedUid,
      verified: false,
      resetEmailSent: false,
      message: record.reasons.join(' '),
    }
  }

  if (record.category === 'DELETED' || record.category === 'INACTIVE') {
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: record.email,
      role: record.role,
      status: 'SKIPPED_INACTIVE_OR_DELETED',
      uid: record.linkedUid,
      verified: false,
      resetEmailSent: false,
      message: record.reasons.join(' '),
    }
  }

  if (!isAutoMigratableRole(record.role)) {
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: record.email,
      role: record.role,
      status: 'MANUAL_REVIEW',
      uid: null,
      verified: false,
      resetEmailSent: false,
      message: `Rol ("${record.role}") qo‘lda tasdiqlashni talab qiladi.`,
    }
  }

  const preservedRole: PreservedStaffRole = record.role
  const cleanEmail = normalizeEmail(record.email)

  // Live pre-flight check against Firestore `user_roles` right before any write
  try {
    const [existingByProfile, existingByEmail] = await Promise.all([
      getDocs(query(collection(db, 'user_roles'), where('profile_id', '==', record.profileId))),
      getDocs(query(collection(db, 'user_roles'), where('email', '==', cleanEmail))),
    ])

    const activeExisting = existingByProfile.docs.find((d) => {
      const r = d.data() as Record<string, unknown>
      return r.is_active === true && r.is_deleted !== true
    })
    if (activeExisting) {
      return {
        profileId: record.profileId,
        fullName: record.fullName,
        email: cleanEmail,
        role: preservedRole,
        status: 'ALREADY_REGISTERED',
        uid: activeExisting.id,
        verified: true,
        resetEmailSent: false,
        message: `Allaqachon user_roles/${activeExisting.id} bilan bog'langan.`,
      }
    }

    const emailConflict = existingByEmail.docs.find((d) => {
      const r = d.data() as Record<string, unknown>
      return r.is_deleted !== true && String(r.profile_id || '').trim() !== record.profileId
    })
    if (emailConflict) {
      return {
        profileId: record.profileId,
        fullName: record.fullName,
        email: cleanEmail,
        role: preservedRole,
        status: 'MANUAL_REVIEW',
        uid: null,
        verified: false,
        resetEmailSent: false,
        message: `MANUAL_REVIEW: ${cleanEmail} boshqa profil bilan user_roles/${emailConflict.id} da bog'langan.`,
      }
    }
  } catch (err) {
    const { code, message } = extractFirebaseErrorInfo(err)
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: cleanEmail,
      role: preservedRole,
      status: 'FAILED',
      uid: null,
      verified: false,
      resetEmailSent: false,
      errorCode: code,
      message: `Firestore tekshiruvi rad etildi (${code}): ${message}`,
    }
  }

  // Case 1: Reuse the currently signed-in Super Admin Firebase Auth account if this is their unlinked profile
  const currentEmail = normalizeEmail(primaryUser.email)
  let targetUid: string | null = null
  let reusedExisting = false
  let resetEmailSent = false
  let resetEmailNote: string | undefined

  if (currentEmail && currentEmail === cleanEmail) {
    targetUid = primaryUser.uid
    reusedExisting = true
  } else {
    // Case 2: Provision via isolated in-memory secondary Firebase App/Auth so Super Admin session is untouched
    const appName = `sak-migrator-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const secondaryApp = initializeApp(firebaseConfig, appName)
    const secondaryAuth = initializeAuth(secondaryApp, { persistence: inMemoryPersistence })

    try {
      const ephemeralPassword = generateEphemeralMemoryPassword()
      const credential = await createUserWithEmailAndPassword(
        secondaryAuth,
        cleanEmail,
        ephemeralPassword
      )
      targetUid = credential.user.uid

      // Trigger Firebase password reset email so employee sets their own password (never display/store passwords)
      try {
        await sendPasswordResetEmail(secondaryAuth, cleanEmail)
        resetEmailSent = true
        resetEmailNote = "Parol o'rnatish xati (Firebase Password Reset) yuborildi."
      } catch (resetErr) {
        const info = extractFirebaseErrorInfo(resetErr)
        resetEmailSent = false
        resetEmailNote = `Parol tiklash xati yuborilmadi (${info.code}): ${info.message}`
      }
    } catch (authErr) {
      const { code, message } = extractFirebaseErrorInfo(authErr)
      if (code === 'auth/email-already-in-use') {
        return {
          profileId: record.profileId,
          fullName: record.fullName,
          email: cleanEmail,
          role: preservedRole,
          status: 'MANUAL_REVIEW',
          uid: null,
          verified: false,
          resetEmailSent: false,
          errorCode: code,
          message:
            "MANUAL_REVIEW: Ushbu email Firebase Authentication'da allaqachon mavjud (auth/email-already-in-use). Dublikat yaratilmadi — Firebase Client SDK xavfsizlik sababli boshqa foydalanuvchi UID sini email bo'yicha o'qiy olmaydi; mavjud UID ni Firebase Console → Authentication → Users dan tekshiring.",
        }
      }
      return {
        profileId: record.profileId,
        fullName: record.fullName,
        email: cleanEmail,
        role: preservedRole,
        status: 'FAILED',
        uid: null,
        verified: false,
        resetEmailSent: false,
        errorCode: code,
        message: `Firebase Authentication hisobi yaratilmadi (${code}): ${message}`,
      }
    } finally {
      await signOut(secondaryAuth).catch(() => {})
      await deleteApp(secondaryApp).catch(() => {})
    }
  }

  if (!targetUid) {
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: cleanEmail,
      role: preservedRole,
      status: 'FAILED',
      uid: null,
      verified: false,
      resetEmailSent: false,
      errorCode: 'MISSING_UID',
      message: 'Firebase Authentication UID olinmadi.',
    }
  }

  // Write `user_roles/{uid}` via primary authenticated Super Admin session (exact firestore.rules schema)
  // NEVER touches `profiles/{record.profileId}` so profile ID, role, and historical records stay 100% intact.
  const nowIso = new Date().toISOString()
  try {
    await setDoc(doc(db, 'user_roles', targetUid), {
      uid: targetUid,
      profile_id: record.profileId,
      email: cleanEmail,
      role: preservedRole,
      is_active: true,
      is_deleted: false,
      updated_at: nowIso,
    })

    // Verify by reading back both `user_roles/{uid}` and untouched `profiles/{profileId}`
    const [verifyRoleSnap, verifyProfileSnap] = await Promise.all([
      getDoc(doc(db, 'user_roles', targetUid)),
      getDoc(doc(db, 'profiles', record.profileId)),
    ])

    const roleData = verifyRoleSnap.exists() ? (verifyRoleSnap.data() as Record<string, unknown>) : null
    const verified = Boolean(
      roleData &&
        roleData.uid === targetUid &&
        roleData.profile_id === record.profileId &&
        roleData.role === preservedRole &&
        roleData.is_active === true &&
        roleData.is_deleted !== true &&
        verifyProfileSnap.exists() &&
        verifyProfileSnap.id === record.profileId
    )

    if (!verified) {
      return {
        profileId: record.profileId,
        fullName: record.fullName,
        email: cleanEmail,
        role: preservedRole,
        status: 'FAILED',
        uid: targetUid,
        verified: false,
        resetEmailSent,
        resetEmailNote,
        errorCode: 'LINK_VERIFICATION_FAILED',
        message: "user_roles bog'lanishi saqlandi, lekin qayta o'qib tekshirish tasdiqlanmadi.",
      }
    }

    // Record immutable audit trail in activity_logs (zero passwords)
    await addDoc(collection(db, 'activity_logs'), {
      user_id: actorProfileId || primaryUser.uid,
      manager_id: record.profileId,
      action: 'migrate_auth',
      entity_type: 'user',
      entity_id: record.profileId,
      description: reusedExisting
        ? `Super Admin mavjud Firebase Auth hisobini (${cleanEmail}, role=${preservedRole}) profil ${record.profileId} bilan bog'ladi`
        : `Super Admin ${record.fullName} (${cleanEmail}, role=${preservedRole}) uchun Firebase Auth hisobini yaratdi va profil ${record.profileId} bilan bog'ladi`,
      created_at: nowIso,
    }).catch(() => {})

    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: cleanEmail,
      role: preservedRole,
      status: reusedExisting ? 'REUSED_AND_LINKED' : 'NEWLY_REGISTERED_AND_LINKED',
      uid: targetUid,
      verified: true,
      resetEmailSent,
      resetEmailNote,
      message: reusedExisting
        ? `Mavjud Firebase Auth hisobi qayta ishlatildi va user_roles/${targetUid} → ${record.profileId} tasdiqlandi.`
        : `Firebase Auth hisobi yaratildi, user_roles/${targetUid} → ${record.profileId} tasdiqlandi.${
            resetEmailSent ? ' Parol tiklash xati yuborildi.' : ''
          }`,
    }
  } catch (fsErr) {
    const { code, message } = extractFirebaseErrorInfo(fsErr)
    return {
      profileId: record.profileId,
      fullName: record.fullName,
      email: cleanEmail,
      role: preservedRole,
      status: 'FAILED',
      uid: targetUid,
      verified: false,
      resetEmailSent,
      resetEmailNote,
      errorCode: code,
      message: `Firestore user_roles/${targetUid} yozishda xatolik (${code}): ${message}`,
    }
  }
}

export function buildClientMigrationReport(
  activeStaff: ManagerAuditRecord[],
  resultsByProfileId: Map<string, ClientMigrationItemResult>
): ClientMigrationReportMetrics {
  let alreadyRegistered = 0
  let newlyRegistered = 0
  let successfullyLinked = 0
  let missingEmail = 0
  let duplicateOrConflicting = 0
  let failed = 0

  for (const staff of activeStaff) {
    const res = resultsByProfileId.get(staff.profileId)
    if (res) {
      if (res.status === 'ALREADY_REGISTERED') {
        alreadyRegistered++
      } else if (res.status === 'REUSED_AND_LINKED') {
        alreadyRegistered++
        if (res.verified) successfullyLinked++
      } else if (res.status === 'NEWLY_REGISTERED_AND_LINKED') {
        newlyRegistered++
        if (res.verified) successfullyLinked++
      } else if (res.status === 'MISSING_EMAIL') {
        missingEmail++
      } else if (res.status === 'MANUAL_REVIEW') {
        duplicateOrConflicting++
      } else if (res.status === 'FAILED') {
        failed++
      }
      continue
    }

    if (staff.category === 'ALREADY_MIGRATED') {
      alreadyRegistered++
    } else if (staff.category === 'MISSING_EMAIL') {
      missingEmail++
    } else if (staff.category === 'DUPLICATE_OR_INVALID' || staff.category === 'MANUAL_REVIEW') {
      duplicateOrConflicting++
    }
  }

  return {
    totalEmployees: activeStaff.length,
    managers: activeStaff.filter((s) => s.role === 'manager').length,
    superAdmins: activeStaff.filter((s) => s.role === 'super_admin').length,
    alreadyRegistered,
    newlyRegistered,
    successfullyLinked,
    missingEmail,
    duplicateOrConflicting,
    failed,
  }
}
