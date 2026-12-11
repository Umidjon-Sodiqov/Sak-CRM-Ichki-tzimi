import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore'
import { db } from './firebase'
import {
  getAuthBansFromCloud,
  isUserMatchedInBans,
  type AuthBansData,
} from './authAccessControl'
import {
  isValidMigrationEmail,
  normalizeEmail,
  redactSensitiveFields,
  type RawProfileRecord,
  type RawUserRoleRecord,
} from './managerMigration'
import type { UserRole } from '../types'

export type EmployeeRecoveryCause =
  | 'SOFT_DELETED_IN_PROFILES'
  | 'OVERWRITTEN_BY_COLLATERAL_TOMBSTONE'
  | 'BLOCKED_IN_AUTH_BANS'
  | 'COLLATERAL_PREFIX_OR_NAME_BAN'
  | 'LISTED_IN_DELETED_REGISTRY'
  | 'HIDDEN_BY_LOCAL_DELETED_IDS'
  | 'MARKED_INACTIVE'
  | 'MISSING_USER_ROLE_LINK'
  | 'USER_ROLE_PROFILE_MISMATCH'
  | 'PROFILE_DOC_MISSING_HISTORICAL_REFS_EXIST'
  | 'ACTIVE_AND_VISIBLE'

export type EmployeeRoleLinkStatus =
  | 'LINKED_ACTIVE'
  | 'LINKED_INACTIVE_OR_DELETED'
  | 'EMAIL_ROLE_MISMATCH'
  | 'MISSING_ROLE_LINK'

export interface EmployeeHistoricalSummary {
  clientsCount: number
  archivedClientsCount: number
  paymentsCount: number
  expensesCount: number
  commissionsCount: number
  totalCommissionAmount: number
  settlementsCount: number
  activityLogsCount: number
  notificationsCount: number
  clientUsersCount: number
  recoveredNamesFromHistory: string[]
  recoveredEmailsFromHistory: string[]
}

export interface EmployeeRecoveryCandidate {
  profileId: string
  profileDocExists: boolean
  currentEmail: string
  currentFullName: string
  currentPhone: string | null
  currentRole: string
  isActive: boolean
  isDeleted: boolean
  deletedAt: string | null
  blockedAt: string | null
  linkedRoles: RawUserRoleRecord[]
  matchedRolesByEmail: RawUserRoleRecord[]
  roleLinkStatus: EmployeeRoleLinkStatus
  detectedAuthUid: string | null
  causes: EmployeeRecoveryCause[]
  diagnosisNotes: string[]
  isValidEmailFormat: boolean
  isLikelyInvalidDuplicate: boolean
  suggestedEmail: string
  suggestedFullName: string
  suggestedPhone: string
  missingFields: Array<'email' | 'full_name' | 'phone'>
  history: EmployeeHistoricalSummary
  visibleInEmployeesPage: boolean
}

export interface EmployeeRecoveryInvestigationReport {
  query: string
  inspectedAt: string
  totalProfilesScanned: number
  totalUserRolesScanned: number
  inspectedCollections: string[]
  collectionErrors: Array<{ collection: string; code: string; message: string }>
  candidates: EmployeeRecoveryCandidate[]
  rawBackupPayload: Record<string, unknown>
}

export interface RawHistoricalCollectionData {
  profiles: RawProfileRecord[]
  userRoles: RawUserRoleRecord[]
  authBans: AuthBansData
  deletedRegistry: {
    ids?: string[]
    emails?: string[]
    usernames?: string[]
    phones?: string[]
  }
  clients: Array<Record<string, unknown>>
  archivedClients: Array<Record<string, unknown>>
  payments: Array<Record<string, unknown>>
  expenses?: Array<Record<string, unknown>>
  commissions: Array<Record<string, unknown>>
  settlements: Array<Record<string, unknown>>
  activityLogs: Array<Record<string, unknown>>
  notifications: Array<Record<string, unknown>>
  clientUsers?: Array<Record<string, unknown>>
  localDeletedIds: string[]
  collectionErrors?: Array<{ collection: string; code: string; message: string }>
}

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_.-]{1,128}$/

/**
 * Security guard: restoring an employee MUST preserve their existing role and
 * NEVER escalate a non-super_admin account to `super_admin`.
 */
export function assertSafeRestoreRole(
  existingRole: string | null | undefined,
  requestedRole?: UserRole
): UserRole {
  const normalizedExisting = cleanStr(existingRole || 'manager').toLowerCase()
  const allowedRoles: UserRole[] = ['super_admin', 'admin', 'manager', 'cashier', 'employee']
  const safeExisting: UserRole = allowedRoles.includes(normalizedExisting as UserRole)
    ? (normalizedExisting as UserRole)
    : 'manager'

  if (!requestedRole) return safeExisting

  if (requestedRole === 'super_admin' && safeExisting !== 'super_admin') {
    throw new Error(
      `Xavfsizlik cheklovi: "${safeExisting}" rolidagi xodimni tiklashda "super_admin" huquqi berilmaydi.`
    )
  }

  return allowedRoles.includes(requestedRole) ? requestedRole : safeExisting
}

function formatFirestoreWriteError(target: string, err: unknown): Error {
  const code = String((err as any)?.code || '').trim()
  const message = String((err as any)?.message || '').trim()
  if (code === 'permission-denied' || message.toLowerCase().includes('permission')) {
    return new Error(
      `Firestore ruxsati rad etildi (${target}: permission-denied). Faqat faol Super Admin ushbu amalni bajara oladi.`
    )
  }
  if (code === 'unauthenticated') {
    return new Error(
      `Sessiya tasdiqlanmagan (${target}: unauthenticated). Iltimos, Super Admin sifatida qaytadan kiring.`
    )
  }
  return new Error(message || `${target} hujjatini saqlashda xatolik yuz berdi.`)
}

function cleanStr(val: unknown): string {
  return String(val ?? '').trim()
}

function addUnique(list: string[], value: string): void {
  const clean = value.trim()
  if (!clean) return
  if (!list.some((item) => item.toLowerCase() === clean.toLowerCase())) {
    list.push(clean)
  }
}

function matchesSearchText(text: string, q: string): boolean {
  if (!q) return true
  return text.toLowerCase().includes(q.toLowerCase())
}

/**
 * Pure investigation engine that inspects live Firestore collections (without writing)
 * to diagnose why an employee (such as `rayxona@crm.uz`) disappeared, distinguish separate
 * records (such as `rayxona@sak`), and recover verified original fields from existing data.
 */
export function analyzeEmployeeRecoveryCandidates(
  data: RawHistoricalCollectionData,
  searchQuery = 'rayxona'
): EmployeeRecoveryInvestigationReport {
  const q = searchQuery.trim().toLowerCase()
  const nowIso = new Date().toISOString()

  const profilesById = new Map<string, RawProfileRecord>()
  for (const p of data.profiles) {
    profilesById.set(p.id, p)
  }

  const rolesByProfileId = new Map<string, RawUserRoleRecord[]>()
  const rolesByEmail = new Map<string, RawUserRoleRecord[]>()
  for (const r of data.userRoles) {
    const pid = cleanStr(r.profile_id || r.uid)
    if (pid) {
      const arr = rolesByProfileId.get(pid) || []
      arr.push(r)
      rolesByProfileId.set(pid, arr)
    }
    const rEmail = normalizeEmail(r.email)
    if (rEmail) {
      const arr = rolesByEmail.get(rEmail) || []
      arr.push(r)
      rolesByEmail.set(rEmail, arr)
    }
  }

  // Collect candidate profile IDs from profiles, user_roles, auth_bans, deleted_registry, and historical refs
  const candidateIds = new Set<string>()

  for (const p of data.profiles) {
    const email = normalizeEmail(p.email)
    const name = cleanStr(p.full_name)
    const isHidden =
      p.is_deleted === true ||
      Boolean(p.deleted_at) ||
      p.is_active === false ||
      data.localDeletedIds.includes(p.id)
    if (
      (q && (matchesSearchText(email, q) || matchesSearchText(name, q) || matchesSearchText(p.id, q))) ||
      (!q && isHidden)
    ) {
      candidateIds.add(p.id)
    }
  }

  for (const r of data.userRoles) {
    const pid = cleanStr(r.profile_id || r.uid)
    const email = normalizeEmail(r.email)
    if (q && (matchesSearchText(email, q) || matchesSearchText(pid, q) || matchesSearchText(r.uid, q))) {
      if (pid) candidateIds.add(pid)
    }
  }

  const scanHistoricalId = (idRaw: unknown, nameRaw?: unknown, emailRaw?: unknown) => {
    const id = cleanStr(idRaw)
    if (!id) return
    const name = cleanStr(nameRaw)
    const email = normalizeEmail(emailRaw as string)
    if (
      q &&
      (matchesSearchText(id, q) || matchesSearchText(name, q) || matchesSearchText(email, q))
    ) {
      candidateIds.add(id)
    }
  }

  for (const c of [...data.clients, ...data.archivedClients]) {
    scanHistoricalId(c.assigned_to, c.manager_name)
    scanHistoricalId(c.created_by, c.creator_name)
  }
  for (const cu of data.clientUsers || []) {
    scanHistoricalId(cu.manager_id)
  }
  for (const ex of data.expenses || []) {
    scanHistoricalId(ex.manager_id, ex.created_by_name)
    scanHistoricalId(ex.created_by, ex.created_by_name)
  }
  for (const log of data.activityLogs) {
    const desc = cleanStr(log.description)
    const entId = cleanStr(log.entity_id)
    const mgrId = cleanStr(log.manager_id)
    if (q && matchesSearchText(desc, q)) {
      if (cleanStr(log.entity_type) === 'user' && entId) candidateIds.add(entId)
      if (mgrId) candidateIds.add(mgrId)
    }
  }

  // Also inspect auth_bans for matching records
  const banBuckets = [
    data.authBans.blocked_ids || {},
    data.authBans.blocked_emails || {},
    data.authBans.blocked_usernames || {},
    data.authBans.blocked_names || {},
  ]
  for (const bucket of banBuckets) {
    for (const [key, rec] of Object.entries(bucket)) {
      const recEmail = normalizeEmail(rec?.email)
      const recName = cleanStr(rec?.fullName)
      const recId = cleanStr(rec?.id)
      if (
        q &&
        (matchesSearchText(key, q) ||
          matchesSearchText(recEmail, q) ||
          matchesSearchText(recName, q) ||
          matchesSearchText(recId, q))
      ) {
        if (recId) candidateIds.add(recId)
      }
    }
  }

  const deletedRegistryIds = new Set((data.deletedRegistry.ids || []).map((v) => cleanStr(v)))
  const deletedRegistryEmails = new Set((data.deletedRegistry.emails || []).map((v) => normalizeEmail(v)))
  const deletedRegistryUsernames = new Set(
    (data.deletedRegistry.usernames || []).map((v) => cleanStr(v).toLowerCase())
  )

  const candidates: EmployeeRecoveryCandidate[] = []

  for (const profileId of Array.from(candidateIds)) {
    const profile = profilesById.get(profileId) || null
    const linkedRoles = rolesByProfileId.get(profileId) || []

    // Aggregate exact historical business records referencing this exact profileId across ALL 11 collections
    const history: EmployeeHistoricalSummary = {
      clientsCount: 0,
      archivedClientsCount: 0,
      paymentsCount: 0,
      expensesCount: 0,
      commissionsCount: 0,
      totalCommissionAmount: 0,
      settlementsCount: 0,
      activityLogsCount: 0,
      notificationsCount: 0,
      clientUsersCount: 0,
      recoveredNamesFromHistory: [],
      recoveredEmailsFromHistory: [],
    }

    for (const r of linkedRoles) {
      if (r.email) addUnique(history.recoveredEmailsFromHistory, normalizeEmail(r.email))
    }

    for (const c of data.clients) {
      const assigned = cleanStr(c.assigned_to)
      const created = cleanStr(c.created_by)
      if (assigned === profileId || created === profileId) {
        history.clientsCount += 1
        if (assigned === profileId && cleanStr(c.manager_name)) {
          addUnique(history.recoveredNamesFromHistory, cleanStr(c.manager_name))
        }
        if (created === profileId && cleanStr(c.creator_name)) {
          addUnique(history.recoveredNamesFromHistory, cleanStr(c.creator_name))
        }
      }
    }

    for (const c of data.archivedClients) {
      const assigned = cleanStr(c.assigned_to)
      const created = cleanStr(c.created_by)
      if (assigned === profileId || created === profileId) {
        history.archivedClientsCount += 1
        if (assigned === profileId && cleanStr(c.manager_name)) {
          addUnique(history.recoveredNamesFromHistory, cleanStr(c.manager_name))
        }
        if (created === profileId && cleanStr(c.creator_name)) {
          addUnique(history.recoveredNamesFromHistory, cleanStr(c.creator_name))
        }
      }
    }

    for (const p of data.payments) {
      if (cleanStr(p.manager_id) === profileId || cleanStr(p.created_by) === profileId) {
        history.paymentsCount += 1
      }
    }

    for (const ex of data.expenses || []) {
      if (
        cleanStr(ex.manager_id) === profileId ||
        cleanStr(ex.created_by) === profileId ||
        cleanStr(ex.paid_by) === profileId
      ) {
        history.expensesCount += 1
      }
    }

    for (const mc of data.commissions) {
      if (cleanStr(mc.manager_id) === profileId) {
        history.commissionsCount += 1
        history.totalCommissionAmount += Number(mc.commission_amount || 0)
      }
    }

    for (const s of data.settlements) {
      if (cleanStr(s.manager_id) === profileId) {
        history.settlementsCount += 1
        if (cleanStr(s.manager_name)) {
          addUnique(history.recoveredNamesFromHistory, cleanStr(s.manager_name))
        }
      }
    }

    for (const l of data.activityLogs) {
      if (
        cleanStr(l.user_id) === profileId ||
        cleanStr(l.manager_id) === profileId ||
        (cleanStr(l.entity_type) === 'user' && cleanStr(l.entity_id) === profileId)
      ) {
        history.activityLogsCount += 1
      }
    }

    for (const n of data.notifications) {
      if (
        cleanStr(n.user_id) === profileId ||
        cleanStr(n.recipient_manager_id) === profileId ||
        cleanStr(n.recipient_user_id) === profileId
      ) {
        history.notificationsCount += 1
      }
    }

    for (const cu of data.clientUsers || []) {
      if (
        cleanStr(cu.manager_id) === profileId ||
        cleanStr(cu.created_by) === profileId ||
        cleanStr(cu.assigned_to) === profileId
      ) {
        history.clientUsersCount += 1
      }
    }

    const currentEmail = normalizeEmail(profile?.email)
    const currentFullName = cleanStr(profile?.full_name)
    const currentPhone = cleanStr(profile?.phone) || null
    const currentRole = cleanStr(profile?.role || linkedRoles[0]?.role || 'manager') || 'manager'
    const isActive = profile ? profile.is_active !== false : false
    const isDeleted = Boolean(profile?.is_deleted === true || profile?.deleted_at)
    const deletedAt = profile?.deleted_at ? String(profile.deleted_at) : null
    const blockedAt = profile?.blocked_at ? String(profile.blocked_at) : null

    const causes: EmployeeRecoveryCause[] = []
    const diagnosisNotes: string[] = []

    if (!profile) {
      causes.push('PROFILE_DOC_MISSING_HISTORICAL_REFS_EXIST')
      diagnosisNotes.push(
        `profiles/${profileId} hujjati mavjud emas, lekin tarixiy mijozlar/komissiyalar/loglar ushbu asl profileId ga bog'langan.`
      )
    }

    if (isDeleted) {
      causes.push('SOFT_DELETED_IN_PROFILES')
      diagnosisNotes.push(
        `profiles/${profileId} hujjatida is_deleted=true yoki deleted_at=${deletedAt || 'belgilangan'}.`
      )
    }

    // Detect collateral overwrite: e.g. profile doc was overwritten with email='rayxona@sak' while user_roles has 'rayxona@crm.uz'
    const validRecoveredEmail = history.recoveredEmailsFromHistory.find((e) => isValidMigrationEmail(e)) || ''
    if (
      isDeleted &&
      currentEmail &&
      !isValidMigrationEmail(currentEmail) &&
      validRecoveredEmail &&
      validRecoveredEmail !== currentEmail
    ) {
      causes.push('OVERWRITTEN_BY_COLLATERAL_TOMBSTONE')
      diagnosisNotes.push(
        `Eski banUserInCloud() xatoligi boshqa o'chirilgan yozuv (${currentEmail}) bilan ushbu asl profilni (${validRecoveredEmail}) ustidan yozib yuborgan.`
      )
    } else if (
      isDeleted &&
      currentEmail &&
      !isValidMigrationEmail(currentEmail) &&
      (history.clientsCount > 0 || history.archivedClientsCount > 0 || history.commissionsCount > 0)
    ) {
      causes.push('OVERWRITTEN_BY_COLLATERAL_TOMBSTONE')
      diagnosisNotes.push(
        `Ushbu profil tarixiy mijozlar/komissiyalarga ega (${history.clientsCount + history.archivedClientsCount} mijoz, ${history.commissionsCount} komissiya), lekin tombstone yozuvida email "${currentEmail}" bo'lib qolgan. Asl emailni (masalan rayxona@crm.uz) tekshirib tasdiqlang.`
      )
    }

    if (profile && !isActive && !isDeleted) {
      causes.push('MARKED_INACTIVE')
      diagnosisNotes.push(`profiles/${profileId} da is_active=false (bloklangan/nofaol).`)
    }

    // Check auth_bans
    const exactIdBan = data.authBans.blocked_ids?.[profileId]
    const exactEmailBan = currentEmail ? data.authBans.blocked_emails?.[currentEmail] : undefined
    const prefix = currentEmail.includes('@')
      ? currentEmail.split('@')[0]
      : validRecoveredEmail.includes('@')
      ? validRecoveredEmail.split('@')[0]
      : ''
    const prefixBan = prefix ? data.authBans.blocked_usernames?.[prefix] : undefined

    if (exactIdBan || (exactEmailBan && (!exactEmailBan.id || exactEmailBan.id === profileId))) {
      causes.push('BLOCKED_IN_AUTH_BANS')
      diagnosisNotes.push(`system_metadata/auth_bans ichida aniq ID yoki email bo'yicha yozuv mavjud.`)
    }
    if (
      (exactEmailBan && exactEmailBan.id && exactEmailBan.id !== profileId) ||
      (prefixBan && prefixBan.id && prefixBan.id !== profileId)
    ) {
      causes.push('COLLATERAL_PREFIX_OR_NAME_BAN')
      diagnosisNotes.push(
        `Boshqa o'chirilgan profil (${prefixBan?.email || exactEmailBan?.email || 'prefix'}) sababli auth_bans da "${prefix}" umumiy prefiks bloki qolib ketgan.`
      )
    }

    // Check deleted_registry
    if (
      deletedRegistryIds.has(profileId) ||
      (currentEmail && deletedRegistryEmails.has(currentEmail)) ||
      (validRecoveredEmail && deletedRegistryEmails.has(validRecoveredEmail)) ||
      (prefix && deletedRegistryUsernames.has(prefix))
    ) {
      causes.push('LISTED_IN_DELETED_REGISTRY')
      diagnosisNotes.push(`system_metadata/deleted_registry ichida ushbu profil yoki email/prefiks mavjud.`)
    }

    if (data.localDeletedIds.includes(profileId)) {
      causes.push('HIDDEN_BY_LOCAL_DELETED_IDS')
      diagnosisNotes.push(`Brauzer localStorage (crm_deleted_user_ids) ichida ushbu ID yashirilgan.`)
    }

    // Recover best verified values strictly from Firestore evidence (never invent!)
    const suggestedEmail = isValidMigrationEmail(currentEmail)
      ? currentEmail
      : validRecoveredEmail || currentEmail
    const isRealName = (n: string) =>
      Boolean(n) && n.toLowerCase() !== "o'chirilgan xodim" && n.toLowerCase() !== 'xodim'
    const suggestedFullName =
      (isRealName(currentFullName) ? currentFullName : '') ||
      history.recoveredNamesFromHistory.find((n) => isRealName(n)) ||
      currentFullName
    const suggestedPhone = currentPhone || ''

    // Check Firebase Auth UID <-> user_roles/{uid} linkage by profile_id AND exact email
    const matchedRolesByEmail = suggestedEmail
      ? rolesByEmail.get(suggestedEmail) || []
      : currentEmail
      ? rolesByEmail.get(currentEmail) || []
      : []

    const activeLinkedRole = linkedRoles.find(
      (r) => r.is_active === true && r.is_deleted !== true
    )
    const mismatchedEmailRole = matchedRolesByEmail.find(
      (r) => cleanStr(r.profile_id || r.uid) !== profileId
    )
    let roleLinkStatus: EmployeeRoleLinkStatus = 'MISSING_ROLE_LINK'
    if (activeLinkedRole) {
      roleLinkStatus = 'LINKED_ACTIVE'
    } else if (linkedRoles.length > 0) {
      roleLinkStatus = 'LINKED_INACTIVE_OR_DELETED'
      if (!causes.includes('MARKED_INACTIVE') && !causes.includes('SOFT_DELETED_IN_PROFILES')) {
        causes.push('USER_ROLE_PROFILE_MISMATCH')
      }
      diagnosisNotes.push(
        `user_roles/${linkedRoles[0].uid} hujjati mavjud, lekin is_active=${String(linkedRoles[0].is_active)} yoki is_deleted=${String(linkedRoles[0].is_deleted)}.`
      )
    } else if (mismatchedEmailRole) {
      roleLinkStatus = 'EMAIL_ROLE_MISMATCH'
      causes.push('USER_ROLE_PROFILE_MISMATCH')
      diagnosisNotes.push(
        `user_roles/${mismatchedEmailRole.uid} (${suggestedEmail}) boshqa profile_id="${cleanStr(mismatchedEmailRole.profile_id)}" ga bog'langan; asl profileId="${profileId}" ga to'g'rilash kerak.`
      )
    } else if (isValidMigrationEmail(suggestedEmail)) {
      roleLinkStatus = 'MISSING_ROLE_LINK'
      causes.push('MISSING_USER_ROLE_LINK')
      diagnosisNotes.push(
        `user_roles kolleksiyasida "${suggestedEmail}" / "${profileId}" uchun faol UID bog'lanishi topilmadi. Mavjud Firebase Auth UID orqali bog'lash mumkin.`
      )
    }

    const detectedAuthUid =
      activeLinkedRole?.uid ||
      linkedRoles[0]?.uid ||
      mismatchedEmailRole?.uid ||
      null

    const banCheckNow = isUserMatchedInBans(
      {
        id: profileId,
        email: currentEmail || validRecoveredEmail,
        fullName: currentFullName,
        phone: currentPhone,
      },
      data.authBans
    )
    const visibleInEmployeesPage =
      Boolean(profile) &&
      !isDeleted &&
      !data.localDeletedIds.includes(profileId) &&
      !(banCheckNow.banned && banCheckNow.record?.action === 'deleted')

    if (causes.length === 0 && visibleInEmployeesPage) {
      causes.push('ACTIVE_AND_VISIBLE')
      diagnosisNotes.push(`Profil faol, user_roles ulangan va Xodimlar sahifasida ko'rinmoqda.`)
    }

    const missingFields: Array<'email' | 'full_name' | 'phone'> = []
    if (!isValidMigrationEmail(suggestedEmail)) missingFields.push('email')
    if (!isRealName(suggestedFullName)) missingFields.push('full_name')
    if (!suggestedPhone) missingFields.push('phone')

    const isValidEmailFormat = isValidMigrationEmail(suggestedEmail)
    const isLikelyInvalidDuplicate =
      !isValidEmailFormat &&
      history.clientsCount === 0 &&
      history.archivedClientsCount === 0 &&
      history.paymentsCount === 0 &&
      history.expensesCount === 0 &&
      history.commissionsCount === 0 &&
      history.clientUsersCount === 0 &&
      linkedRoles.length === 0

    candidates.push({
      profileId,
      profileDocExists: Boolean(profile),
      currentEmail,
      currentFullName,
      currentPhone,
      currentRole,
      isActive,
      isDeleted,
      deletedAt,
      blockedAt,
      linkedRoles,
      matchedRolesByEmail,
      roleLinkStatus,
      detectedAuthUid,
      causes,
      diagnosisNotes,
      isValidEmailFormat,
      isLikelyInvalidDuplicate,
      suggestedEmail,
      suggestedFullName,
      suggestedPhone,
      missingFields,
      history,
      visibleInEmployeesPage,
    })
  }

  // Sort real/historical candidates first, invalid empty duplicates last
  candidates.sort((a, b) => {
    const scoreA =
      (a.isValidEmailFormat ? 100 : 0) +
      a.history.clientsCount * 10 +
      a.history.commissionsCount * 10 +
      a.linkedRoles.length * 20
    const scoreB =
      (b.isValidEmailFormat ? 100 : 0) +
      b.history.clientsCount * 10 +
      b.history.commissionsCount * 10 +
      b.linkedRoles.length * 20
    return scoreB - scoreA
  })

  const rawBackupPayload = {
    exportedAt: nowIso,
    query: searchQuery,
    auth_bans: redactSensitiveFields((data.authBans || {}) as unknown as Record<string, unknown>),
    deleted_registry: redactSensitiveFields(
      (data.deletedRegistry || {}) as unknown as Record<string, unknown>
    ),
    matched_profiles: data.profiles
      .filter((p) => candidateIds.has(p.id))
      .map((p) => redactSensitiveFields(p as Record<string, unknown>)),
    matched_user_roles: data.userRoles
      .filter((r) => candidateIds.has(cleanStr(r.profile_id || r.uid)))
      .map((r) => redactSensitiveFields(r as unknown as Record<string, unknown>)),
    candidatesSummary: candidates.map((c) => ({
      profileId: c.profileId,
      currentEmail: c.currentEmail,
      currentFullName: c.currentFullName,
      currentRole: c.currentRole,
      causes: c.causes,
      history: c.history,
    })),
  }

  return {
    query: searchQuery,
    inspectedAt: nowIso,
    totalProfilesScanned: data.profiles.length,
    totalUserRolesScanned: data.userRoles.length,
    inspectedCollections: [
      'profiles',
      'user_roles',
      'clients',
      'archived_clients',
      'payments',
      'expenses',
      'manager_commissions',
      'daily_settlements',
      'activity_logs',
      'notifications',
      'client_users',
    ],
    collectionErrors: data.collectionErrors || [],
    candidates,
    rawBackupPayload,
  }
}

/**
 * Live Super Admin read-only investigation across all 11 CRM Firestore collections.
 * Explicitly reports any per-collection permission errors instead of silently ignoring them.
 */
export async function investigateMissingEmployeeLive(
  searchQuery = 'rayxona'
): Promise<EmployeeRecoveryInvestigationReport> {
  const collectionErrors: Array<{ collection: string; code: string; message: string }> = []

  const safeGetCollection = async (name: string) => {
    try {
      return await getDocs(collection(db, name))
    } catch (err: any) {
      collectionErrors.push({
        collection: name,
        code: String(err?.code || 'read-error'),
        message: String(err?.message || `Failed to read ${name}`),
      })
      return null
    }
  }

  const [
    profilesSnap,
    userRolesSnap,
    authBans,
    deletedRegistrySnap,
    clientsSnap,
    archivedClientsSnap,
    paymentsSnap,
    expensesSnap,
    commissionsSnap,
    settlementsSnap,
    activityLogsSnap,
    notificationsSnap,
    clientUsersSnap,
  ] = await Promise.all([
    getDocs(collection(db, 'profiles')),
    safeGetCollection('user_roles'),
    getAuthBansFromCloud(),
    getDoc(doc(db, 'system_metadata', 'deleted_registry')).catch((err: any) => {
      collectionErrors.push({
        collection: 'system_metadata/deleted_registry',
        code: String(err?.code || 'read-error'),
        message: String(err?.message || 'Failed to read deleted_registry'),
      })
      return null
    }),
    safeGetCollection('clients'),
    safeGetCollection('archived_clients'),
    safeGetCollection('payments'),
    safeGetCollection('expenses'),
    safeGetCollection('manager_commissions'),
    safeGetCollection('daily_settlements'),
    safeGetCollection('activity_logs'),
    safeGetCollection('notifications'),
    safeGetCollection('client_users'),
  ])

  const profiles: RawProfileRecord[] = profilesSnap.docs.map((d) => ({
    id: d.id,
    ...redactSensitiveFields(d.data() as Record<string, unknown>),
  }))

  const userRoles: RawUserRoleRecord[] = (userRolesSnap?.docs || []).map((d) => {
    const raw = d.data() as Record<string, unknown>
    return {
      uid: d.id,
      profile_id: raw.profile_id ? String(raw.profile_id) : null,
      email: raw.email ? String(raw.email) : null,
      role: raw.role ? String(raw.role) : null,
      is_active: typeof raw.is_active === 'boolean' ? raw.is_active : null,
      is_deleted: typeof raw.is_deleted === 'boolean' ? raw.is_deleted : null,
      updated_at: raw.updated_at ? String(raw.updated_at) : null,
    }
  })

  const deletedRegistry = deletedRegistrySnap?.exists()
    ? (deletedRegistrySnap.data() as RawHistoricalCollectionData['deletedRegistry'])
    : {}

  let localDeletedIds: string[] = []
  try {
    localDeletedIds = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
  } catch {}

  const mapDocs = (snap: Awaited<ReturnType<typeof getDocs>> | null) =>
    (snap?.docs || []).map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))

  return analyzeEmployeeRecoveryCandidates(
    {
      profiles,
      userRoles,
      authBans,
      deletedRegistry,
      clients: mapDocs(clientsSnap),
      archivedClients: mapDocs(archivedClientsSnap),
      payments: mapDocs(paymentsSnap),
      expenses: mapDocs(expensesSnap),
      commissions: mapDocs(commissionsSnap),
      settlements: mapDocs(settlementsSnap),
      activityLogs: mapDocs(activityLogsSnap),
      notifications: mapDocs(notificationsSnap),
      clientUsers: mapDocs(clientUsersSnap),
      localDeletedIds,
      collectionErrors,
    },
    searchQuery
  )
}

export interface RestoreEmployeeInPlaceResult {
  restored: boolean
  profileId: string
  email: string
  fullName: string
  role: string
  reactivatedRoleUids: string[]
  verification: {
    profileExistsAndActive: boolean
    removedFromAuthBans: boolean
    removedFromDeletedRegistry: boolean
    userRolesActive: boolean
  }
}

/**
 * Safely restore an employee in-place preserving their exact original `profileId`.
 *
 * Guarantees:
 * - Requires pre-restore backup confirmation (`backupDownloaded === true`).
 * - Never invents a new profileId or merges two distinct profiles.
 * - Never creates duplicate profiles or duplicate Firebase Auth accounts.
 * - Preserves all linked clients, payments, commissions, settlements, notifications, and logs.
 * - Verifies Firestore state immediately after write.
 */
export async function restoreEmployeeInPlace(params: {
  candidate: EmployeeRecoveryCandidate
  confirmedEmail: string
  confirmedFullName: string
  confirmedPhone?: string | null
  confirmedRole?: UserRole
  confirmedAuthUid?: string | null
  actorProfileId: string
  backupDownloaded: boolean
}): Promise<RestoreEmployeeInPlaceResult> {
  if (!params.backupDownloaded) {
    throw new Error("Tiklashdan oldin avval xavfsiz JSON zaxira nusxasini yuklab oling.")
  }

  const profileId = params.candidate.profileId.trim()
  if (!profileId || !VALID_DOC_ID_REGEX.test(profileId)) {
    throw new Error("Asl profileId topilmadi yoki noto'g'ri formatda. Tasodifiy ID yaratishga ruxsat berilmaydi.")
  }

  const cleanEmail = normalizeEmail(params.confirmedEmail)
  if (!isValidMigrationEmail(cleanEmail)) {
    throw new Error("Tiklash uchun yaroqli email kiriting (masalan: rayxona@crm.uz).")
  }

  const cleanFullName = params.confirmedFullName.trim()
  if (cleanFullName.length < 2) {
    throw new Error("Xodimning to'liq ism-familiyasini kiriting.")
  }

  const cleanAuthUid = cleanStr(params.confirmedAuthUid)
  if (cleanAuthUid && !VALID_DOC_ID_REGEX.test(cleanAuthUid)) {
    throw new Error("Firebase Auth UID formati noto'g'ri (faqat harf, raqam va _ . - belgilariga ruxsat beriladi).")
  }

  // Enforce strict role preservation — NEVER allow elevating a manager to super_admin
  const preservedRole = assertSafeRestoreRole(params.candidate.currentRole, params.confirmedRole)

  // Guard: refuse to overwrite or conflict with a different active profile using the same email
  let allProfilesSnap
  try {
    allProfilesSnap = await getDocs(collection(db, 'profiles'))
  } catch (err) {
    throw formatFirestoreWriteError('profiles', err)
  }
  const duplicateActive = allProfilesSnap.docs.find((d) => {
    if (d.id === profileId) return false
    const p = d.data() as Record<string, unknown>
    if (p.is_deleted === true || Boolean(p.deleted_at)) return false
    return normalizeEmail(String(p.email || '')) === cleanEmail
  })
  if (duplicateActive) {
    throw new Error(
      `Email (${cleanEmail}) allaqachon boshqa faol profil (${duplicateActive.id}) da mavjud. Dublikat yaratilmaydi.`
    )
  }

  // Guard: if a manual existing Firebase Auth UID is provided, ensure it does NOT belong to another active staff profile
  if (cleanAuthUid) {
    try {
      const existingUidRoleSnap = await getDoc(doc(db, 'user_roles', cleanAuthUid))
      if (existingUidRoleSnap.exists()) {
        const existingRoleData = existingUidRoleSnap.data() as Record<string, unknown>
        const linkedPid = cleanStr(existingRoleData.profile_id)
        const linkedEmail = normalizeEmail(String(existingRoleData.email || ''))
        if (
          linkedPid &&
          linkedPid !== profileId &&
          existingRoleData.is_active === true &&
          existingRoleData.is_deleted !== true &&
          linkedEmail &&
          linkedEmail !== cleanEmail
        ) {
          throw new Error(
            `Firebase Auth UID (${cleanAuthUid}) allaqachon boshqa faol xodim (${linkedEmail} / ${linkedPid}) bilan bog'langan.`
          )
        }
      }
    } catch (err: any) {
      if (String(err?.message || '').includes('allaqachon boshqa faol xodim')) throw err
      throw formatFirestoreWriteError(`user_roles/${cleanAuthUid}`, err)
    }
  }

  const nowIso = new Date().toISOString()
  const cleanPhone = params.confirmedPhone?.trim() || params.candidate.currentPhone || null

  // 1. Restore exact profiles/{profileId} in-place (preserving existing fields via merge)
  const profilePayload: Record<string, unknown> = {
    full_name: cleanFullName,
    email: cleanEmail,
    role: preservedRole,
    is_active: true,
    is_deleted: false,
    deleted_at: null,
    blocked_at: null,
    updated_at: nowIso,
  }
  if (cleanPhone !== null) {
    profilePayload.phone = cleanPhone
  }
  if (!params.candidate.profileDocExists) {
    profilePayload.created_at = nowIso
    profilePayload.language = 'uz'
  }
  try {
    await setDoc(doc(db, 'profiles', profileId), profilePayload, { merge: true })
  } catch (err) {
    throw formatFirestoreWriteError(`profiles/${profileId}`, err)
  }

  // 2. Clean exact target + stale collateral prefix entries from system_metadata/auth_bans
  //    WITHOUT unbanning other distinct deleted profiles (such as rayxona@sak)!
  try {
    const bans = await getAuthBansFromCloud()
    const emailPrefix = cleanEmail.split('@')[0]
    delete bans.blocked_ids[profileId]
    delete bans.blocked_emails[cleanEmail]
    if (emailPrefix && bans.blocked_usernames?.[emailPrefix]) {
      delete bans.blocked_usernames[emailPrefix]
    }
    if (bans.blocked_names) {
      const normRestoredName = cleanFullName.toLowerCase().replace(/[\s_.-]+/g, '')
      delete bans.blocked_names[normRestoredName]
      if (emailPrefix) delete bans.blocked_names[emailPrefix]
    }
    bans.updated_at = nowIso
    await setDoc(doc(db, 'system_metadata', 'auth_bans'), bans)
    try {
      localStorage.setItem('crm_cloud_auth_bans', JSON.stringify(bans))
    } catch {}
  } catch (err) {
    throw formatFirestoreWriteError('system_metadata/auth_bans', err)
  }

  // 3. Remove exact target ID & exact restored email (+ collateral prefix) from deleted_registry
  //    while keeping any unrelated deleted emails like rayxona@sak intact!
  try {
    const delRef = doc(db, 'system_metadata', 'deleted_registry')
    const delSnap = await getDoc(delRef)
    if (delSnap.exists()) {
      const d = delSnap.data() as Record<string, unknown>
      const emailPrefix = cleanEmail.split('@')[0]
      const ids = (Array.isArray(d.ids) ? d.ids : []).filter((v) => String(v) !== profileId)
      const emails = (Array.isArray(d.emails) ? d.emails : []).filter(
        (v) => normalizeEmail(String(v)) !== cleanEmail
      )
      const usernames = (Array.isArray(d.usernames) ? d.usernames : []).filter(
        (v) => String(v).trim().toLowerCase() !== emailPrefix
      )
      const phones = Array.isArray(d.phones) ? d.phones : []
      await setDoc(delRef, {
        ids,
        emails,
        usernames,
        phones,
        updated_at: nowIso,
      })
    }
  } catch (err) {
    throw formatFirestoreWriteError('system_metadata/deleted_registry', err)
  }

  // 4. Reactivate or repair user_roles/{uid} mapped to this exact profileId or cleanEmail
  //    Strictly conforms to firestore.rules isValidUserRole schema — NEVER creates duplicate Auth users
  const reactivatedRoleUids: string[] = []
  try {
    const [rolesByProfileSnap, rolesByEmailSnap, directRoleSnap] = await Promise.all([
      getDocs(query(collection(db, 'user_roles'), where('profile_id', '==', profileId))),
      getDocs(query(collection(db, 'user_roles'), where('email', '==', cleanEmail))),
      getDoc(doc(db, 'user_roles', profileId)),
    ])

    const uidsToSync = new Set<string>()
    for (const rDoc of rolesByProfileSnap.docs) uidsToSync.add(rDoc.id)
    for (const rDoc of rolesByEmailSnap.docs) uidsToSync.add(rDoc.id)
    if (directRoleSnap.exists()) uidsToSync.add(profileId)
    if (cleanAuthUid) uidsToSync.add(cleanAuthUid)

    for (const targetUid of Array.from(uidsToSync)) {
      await setDoc(
        doc(db, 'user_roles', targetUid),
        {
          uid: targetUid,
          profile_id: profileId,
          email: cleanEmail,
          role: preservedRole,
          is_active: true,
          is_deleted: false,
          updated_at: nowIso,
        },
        { merge: true }
      )
      reactivatedRoleUids.push(targetUid)
    }
  } catch (err) {
    throw formatFirestoreWriteError('user_roles', err)
  }

  // 5. Remove exact profileId from browser crm_deleted_user_ids
  try {
    const delIds: string[] = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
    const cleaned = delIds.filter((id) => id !== profileId)
    localStorage.setItem('crm_deleted_user_ids', JSON.stringify(cleaned))
  } catch {}

  // 6. Write immutable audit log
  try {
    await addDoc(collection(db, 'activity_logs'), {
      user_id: params.actorProfileId || '',
      manager_id: profileId,
      action: 'restore_employee',
      entity_type: 'user',
      entity_id: profileId,
      description: `Super Admin ${cleanFullName} (${cleanEmail}) xodimini asl profileId (${profileId}) va role="${preservedRole}" bilan qayta tikladi`,
      created_at: nowIso,
    })
  } catch {}

  // 7. Immediate live Firestore server read-back verification
  const readDocLive = async (ref: ReturnType<typeof doc>) => {
    try {
      return await getDocFromServer(ref)
    } catch {
      return await getDoc(ref)
    }
  }

  const [verifyProfSnap, verifyBans, verifyDelSnap] = await Promise.all([
    readDocLive(doc(db, 'profiles', profileId)),
    getAuthBansFromCloud(),
    readDocLive(doc(db, 'system_metadata', 'deleted_registry')),
  ])

  const verifyProfData = verifyProfSnap.exists()
    ? (verifyProfSnap.data() as Record<string, unknown>)
    : null
  const profileExistsAndActive = Boolean(
    verifyProfData &&
      verifyProfData.is_active === true &&
      verifyProfData.is_deleted === false &&
      !verifyProfData.deleted_at &&
      normalizeEmail(String(verifyProfData.email || '')) === cleanEmail &&
      cleanStr(verifyProfData.role) === preservedRole
  )
  const removedFromAuthBans = !isUserMatchedInBans(
    { id: profileId, email: cleanEmail, fullName: cleanFullName, phone: cleanPhone },
    verifyBans
  ).banned

  const delVerifyData = verifyDelSnap.exists()
    ? (verifyDelSnap.data() as Record<string, unknown>)
    : {}
  const delIdsAfter = Array.isArray(delVerifyData.ids) ? delVerifyData.ids.map(String) : []
  const delEmailsAfter = Array.isArray(delVerifyData.emails)
    ? delVerifyData.emails.map((e) => normalizeEmail(String(e)))
    : []
  const removedFromDeletedRegistry =
    !delIdsAfter.includes(profileId) && !delEmailsAfter.includes(cleanEmail)

  let userRolesActive = reactivatedRoleUids.length > 0
  for (const uid of reactivatedRoleUids) {
    const rSnap = await readDocLive(doc(db, 'user_roles', uid))
    const rData = rSnap.exists() ? (rSnap.data() as Record<string, unknown>) : null
    if (
      !rData ||
      rData.is_active !== true ||
      rData.is_deleted === true ||
      cleanStr(rData.profile_id) !== profileId ||
      cleanStr(rData.role) !== preservedRole
    ) {
      userRolesActive = false
    }
  }

  return {
    restored:
      profileExistsAndActive &&
      removedFromAuthBans &&
      removedFromDeletedRegistry &&
      (reactivatedRoleUids.length === 0 || userRolesActive),
    profileId,
    email: cleanEmail,
    fullName: cleanFullName,
    role: preservedRole,
    reactivatedRoleUids,
    verification: {
      profileExistsAndActive,
      removedFromAuthBans,
      removedFromDeletedRegistry,
      userRolesActive,
    },
  }
}
