import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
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
  | 'PROFILE_DOC_MISSING_HISTORICAL_REFS_EXIST'
  | 'ACTIVE_AND_VISIBLE'

export interface EmployeeHistoricalSummary {
  clientsCount: number
  archivedClientsCount: number
  paymentsCount: number
  commissionsCount: number
  totalCommissionAmount: number
  settlementsCount: number
  activityLogsCount: number
  notificationsCount: number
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
  commissions: Array<Record<string, unknown>>
  settlements: Array<Record<string, unknown>>
  activityLogs: Array<Record<string, unknown>>
  notifications: Array<Record<string, unknown>>
  localDeletedIds: string[]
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
  for (const r of data.userRoles) {
    const pid = cleanStr(r.profile_id || r.uid)
    if (!pid) continue
    const arr = rolesByProfileId.get(pid) || []
    arr.push(r)
    rolesByProfileId.set(pid, arr)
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
    if (q && (matchesSearchText(email, q) || matchesSearchText(pid, q))) {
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

    // Aggregate exact historical business records referencing this exact profileId
    const history: EmployeeHistoricalSummary = {
      clientsCount: 0,
      archivedClientsCount: 0,
      paymentsCount: 0,
      commissionsCount: 0,
      totalCommissionAmount: 0,
      settlementsCount: 0,
      activityLogsCount: 0,
      notificationsCount: 0,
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
      if (cleanStr(n.recipient_user_id) === profileId) {
        history.notificationsCount += 1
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
      diagnosisNotes.push(`Profil faol va Xodimlar sahifasida ko'rinmoqda.`)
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
      history.commissionsCount === 0 &&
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
    candidates,
    rawBackupPayload,
  }
}

/**
 * Live Super Admin read-only investigation across Firestore collections.
 */
export async function investigateMissingEmployeeLive(
  searchQuery = 'rayxona'
): Promise<EmployeeRecoveryInvestigationReport> {
  const [
    profilesSnap,
    userRolesSnap,
    authBans,
    deletedRegistrySnap,
    clientsSnap,
    archivedClientsSnap,
    paymentsSnap,
    commissionsSnap,
    settlementsSnap,
    activityLogsSnap,
    notificationsSnap,
  ] = await Promise.all([
    getDocs(collection(db, 'profiles')),
    getDocs(collection(db, 'user_roles')).catch(() => null),
    getAuthBansFromCloud(),
    getDoc(doc(db, 'system_metadata', 'deleted_registry')).catch(() => null),
    getDocs(collection(db, 'clients')).catch(() => null),
    getDocs(collection(db, 'archived_clients')).catch(() => null),
    getDocs(collection(db, 'payments')).catch(() => null),
    getDocs(collection(db, 'manager_commissions')).catch(() => null),
    getDocs(collection(db, 'daily_settlements')).catch(() => null),
    getDocs(collection(db, 'activity_logs')).catch(() => null),
    getDocs(collection(db, 'notifications')).catch(() => null),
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
      commissions: mapDocs(commissionsSnap),
      settlements: mapDocs(settlementsSnap),
      activityLogs: mapDocs(activityLogsSnap),
      notifications: mapDocs(notificationsSnap),
      localDeletedIds,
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
  actorProfileId: string
  backupDownloaded: boolean
}): Promise<RestoreEmployeeInPlaceResult> {
  if (!params.backupDownloaded) {
    throw new Error("Tiklashdan oldin avval xavfsiz JSON zaxira nusxasini yuklab oling.")
  }

  const profileId = params.candidate.profileId.trim()
  if (!profileId) {
    throw new Error("Asl profileId topilmadi. Tasodifiy ID yaratishga ruxsat berilmaydi.")
  }

  const cleanEmail = normalizeEmail(params.confirmedEmail)
  if (!isValidMigrationEmail(cleanEmail)) {
    throw new Error("Tiklash uchun yaroqli email kiriting (masalan: rayxona@crm.uz).")
  }

  const cleanFullName = params.confirmedFullName.trim()
  if (cleanFullName.length < 2) {
    throw new Error("Xodimning to'liq ism-familiyasini kiriting.")
  }

  // Guard: refuse to overwrite or conflict with a different active profile using the same email
  const allProfilesSnap = await getDocs(collection(db, 'profiles'))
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

  const nowIso = new Date().toISOString()
  const preservedRole = (params.confirmedRole || params.candidate.currentRole || 'manager') as UserRole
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
  await setDoc(doc(db, 'profiles', profileId), profilePayload, { merge: true })

  // 2. Clean exact target + stale collateral prefix entries from system_metadata/auth_bans
  //    WITHOUT unbanning other distinct deleted profiles (such as rayxona@sak)!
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

  // 3. Remove exact target ID & exact restored email (+ collateral prefix) from deleted_registry
  //    while keeping any unrelated deleted emails like rayxona@sak intact!
  const delRef = doc(db, 'system_metadata', 'deleted_registry')
  const delSnap = await getDoc(delRef)
  if (delSnap.exists()) {
    const d = delSnap.data() as Record<string, unknown>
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

  // 4. Reactivate existing user_roles/{uid} mapped to this exact profileId (no duplicate Auth creation)
  const reactivatedRoleUids: string[] = []
  try {
    const rolesSnap = await getDocs(
      query(collection(db, 'user_roles'), where('profile_id', '==', profileId))
    )
    for (const rDoc of rolesSnap.docs) {
      await updateDoc(doc(db, 'user_roles', rDoc.id), {
        email: cleanEmail,
        role: preservedRole,
        is_active: true,
        is_deleted: false,
        updated_at: nowIso,
      })
      reactivatedRoleUids.push(rDoc.id)
    }
    const directRole = await getDoc(doc(db, 'user_roles', profileId))
    if (directRole.exists() && !reactivatedRoleUids.includes(profileId)) {
      await updateDoc(doc(db, 'user_roles', profileId), {
        email: cleanEmail,
        role: preservedRole,
        is_active: true,
        is_deleted: false,
        updated_at: nowIso,
      })
      reactivatedRoleUids.push(profileId)
    }
  } catch {}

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
      description: `Super Admin ${cleanFullName} (${cleanEmail}) xodimini asl profileId (${profileId}) bilan qayta tikladi`,
      created_at: nowIso,
    })
  } catch {}

  // 7. Immediate live Firestore read-back verification
  const [verifyProfSnap, verifyBans, verifyDelSnap] = await Promise.all([
    getDoc(doc(db, 'profiles', profileId)),
    getAuthBansFromCloud(),
    getDoc(doc(db, 'system_metadata', 'deleted_registry')),
  ])

  const verifyProfData = verifyProfSnap.exists()
    ? (verifyProfSnap.data() as Record<string, unknown>)
    : null
  const profileExistsAndActive = Boolean(
    verifyProfData &&
      verifyProfData.is_active === true &&
      verifyProfData.is_deleted === false &&
      !verifyProfData.deleted_at &&
      normalizeEmail(String(verifyProfData.email || '')) === cleanEmail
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

  let userRolesActive = true
  for (const uid of reactivatedRoleUids) {
    const rSnap = await getDoc(doc(db, 'user_roles', uid))
    if (!rSnap.exists() || rSnap.data()?.is_active !== true || rSnap.data()?.is_deleted === true) {
      userRolesActive = false
    }
  }

  return {
    restored:
      profileExistsAndActive &&
      removedFromAuthBans &&
      removedFromDeletedRegistry &&
      userRolesActive,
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
