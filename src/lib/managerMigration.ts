/**
 * Shared classification, validation, pilot-gate, conflict detection, and redaction helpers for
 * SAK PRIME TRAVEL CRM staff migration (Managers + Super Admins) to Firebase Authentication.
 *
 * Guarantees:
 * - Zero plaintext password storage or exposure.
 * - Preserves exact existing staff roles ('manager' stays 'manager', 'super_admin' stays 'super_admin').
 * - Explicitly isolates MISSING_EMAIL (never fabricates emails), DUPLICATE_OR_INVALID (e.g. umidjon@crm.uz,
 *   rayxona@sak), DELETED, INACTIVE, and identity/phone/role conflicts (MANUAL_REVIEW).
 * - Controlled batch planning with pilot verification support.
 */

export const PILOT_MANAGER_EMAIL = 'abduali@crm.uz'

export type ManagerMigrationCategory =
  | 'ALREADY_MIGRATED'
  | 'ACTIVE_UNMIGRATED'
  | 'INACTIVE'
  | 'DELETED'
  | 'DUPLICATE_OR_INVALID'
  | 'MISSING_EMAIL'
  | 'MANUAL_REVIEW'

export type PreservedStaffRole = 'manager' | 'super_admin'

export interface RawProfileRecord {
  id: string
  full_name?: string | null
  email?: string | null
  phone?: string | null
  role?: string | null
  is_active?: boolean | null
  is_deleted?: boolean | null
  deleted_at?: string | null
  blocked_at?: string | null
  [key: string]: unknown
}

export interface RawUserRoleRecord {
  uid: string
  profile_id?: string | null
  email?: string | null
  role?: string | null
  is_active?: boolean | null
  is_deleted?: boolean | null
  updated_at?: string | null
}

export interface ManagerRelationshipCounts {
  assignedClients: number
  archivedClients: number
  clientUsers: number
  payments: number
  expenses: number
  commissions: number
  settlements: number
  activityLogs: number
  notifications: number
}

export interface ManagerAuditRecord {
  profileId: string
  fullName: string
  email: string
  phone: string | null
  role: string
  isActive: boolean
  isDeleted: boolean
  isBannedDeleted: boolean
  isBannedBlocked: boolean
  linkedUid: string | null
  linkedRoleDoc: RawUserRoleRecord | null
  category: ManagerMigrationCategory
  reasons: string[]
  investigationNotes: string[]
  relationships: ManagerRelationshipCounts
  eligibleForAutoMigration: boolean
}

export interface PilotVerificationResult {
  found: boolean
  verified: boolean
  profileId: string | null
  uid: string | null
  email: string
  issues: string[]
  record: ManagerAuditRecord | null
}

const STRICT_EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/

export function normalizeEmail(raw?: string | null): string {
  return String(raw || '').trim().toLowerCase()
}

export function normalizePhoneKey(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length < 7) return ''
  return digits.length > 9 ? digits.slice(-9) : digits
}

export function normalizeNameKey(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/gi, '')
}

export function isValidMigrationEmail(raw?: string | null): boolean {
  const clean = normalizeEmail(raw)
  if (!clean || clean.length > 254) return false
  if (!STRICT_EMAIL_REGEX.test(clean)) return false
  const parts = clean.split('@')
  if (parts.length !== 2) return false
  const tld = parts[1].split('.').pop() || ''
  return tld.length >= 2
}

export function isManagerLikeRole(role?: string | null): boolean {
  const clean = String(role || '').trim().toLowerCase()
  return clean === 'manager' || clean === 'employee'
}

export function isAllStaffRole(role?: string | null): boolean {
  const clean = String(role || '').trim().toLowerCase()
  return (
    clean === 'super_admin' ||
    clean === 'admin' ||
    clean === 'manager' ||
    clean === 'cashier' ||
    clean === 'employee'
  )
}

export function isAutoMigratableRole(role?: string | null): role is PreservedStaffRole {
  const clean = String(role || '').trim().toLowerCase()
  return clean === 'manager' || clean === 'super_admin'
}

export function isProfileDeleted(
  profile: RawProfileRecord,
  bannedDeletedIds: Set<string>,
  bannedDeletedEmails: Set<string>
): boolean {
  const cleanEmail = normalizeEmail(profile.email)
  return (
    profile.is_deleted === true ||
    Boolean(profile.deleted_at) ||
    bannedDeletedIds.has(profile.id) ||
    (Boolean(cleanEmail) && bannedDeletedEmails.has(cleanEmail))
  )
}

export function isProfileInactive(
  profile: RawProfileRecord,
  bannedBlockedIds: Set<string>,
  bannedBlockedEmails: Set<string>
): boolean {
  const cleanEmail = normalizeEmail(profile.email)
  return (
    profile.is_active === false ||
    Boolean(profile.blocked_at) ||
    bannedBlockedIds.has(profile.id) ||
    (Boolean(cleanEmail) && bannedBlockedEmails.has(cleanEmail))
  )
}

/**
 * Strip any legacy password fields or tokens before writing backups or reports.
 */
export function redactSensitiveFields<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const blockedKeys = new Set([
    'password',
    'raw_password',
    'temp_password',
    'temporary_password',
    'idToken',
    'refreshToken',
    'accessToken',
    'token',
    'secret',
  ])
  const clean: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj || {})) {
    if (blockedKeys.has(key)) continue
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      clean[key] = redactSensitiveFields(value as Record<string, unknown>)
    } else {
      clean[key] = value
    }
  }
  return clean
}

/**
 * Parse both `system_metadata/auth_bans` (map-based or legacy array-based)
 * and `system_metadata/deleted_registry` (array-based) into normalized sets.
 */
export function parseBanAndDeletedRegistries(
  authBansData?: Record<string, unknown> | null,
  deletedRegistryData?: Record<string, unknown> | null
): {
  bannedDeletedIds: Set<string>
  bannedDeletedEmails: Set<string>
  bannedBlockedIds: Set<string>
  bannedBlockedEmails: Set<string>
} {
  const bannedDeletedIds = new Set<string>()
  const bannedDeletedEmails = new Set<string>()
  const bannedBlockedIds = new Set<string>()
  const bannedBlockedEmails = new Set<string>()

  const bans = (authBansData || {}) as Record<string, unknown>
  const ingestMapOrArray = (
    raw: unknown,
    lower: boolean,
    defaultKind: 'deleted' | 'blocked'
  ) => {
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const val = lower ? normalizeEmail(String(item || '')) : String(item || '').trim()
        if (!val) continue
        if (defaultKind === 'deleted') {
          if (lower) bannedDeletedEmails.add(val)
          else bannedDeletedIds.add(val)
        } else {
          if (lower) bannedBlockedEmails.add(val)
          else bannedBlockedIds.add(val)
        }
      }
      return
    }
    if (raw && typeof raw === 'object') {
      for (const [k, rec] of Object.entries(raw as Record<string, unknown>)) {
        const val = lower ? normalizeEmail(k) : String(k || '').trim()
        if (!val) continue
        const action =
          rec && typeof rec === 'object' && 'action' in rec
            ? String((rec as { action?: unknown }).action || '').toLowerCase()
            : defaultKind
        if (action === 'deleted') {
          if (lower) bannedDeletedEmails.add(val)
          else bannedDeletedIds.add(val)
        } else {
          if (lower) bannedBlockedEmails.add(val)
          else bannedBlockedIds.add(val)
        }
      }
    }
  }

  ingestMapOrArray(bans.blocked_ids, false, 'blocked')
  ingestMapOrArray(bans.blocked_emails, true, 'blocked')
  ingestMapOrArray(bans.deleted_ids, false, 'deleted')
  ingestMapOrArray(bans.deleted_emails, true, 'deleted')

  const delReg = (deletedRegistryData || {}) as Record<string, unknown>
  if (Array.isArray(delReg.ids)) {
    for (const id of delReg.ids) {
      const clean = String(id || '').trim()
      if (clean) bannedDeletedIds.add(clean)
    }
  }
  if (Array.isArray(delReg.emails)) {
    for (const em of delReg.emails) {
      const clean = normalizeEmail(String(em || ''))
      if (clean) bannedDeletedEmails.add(clean)
    }
  }

  return {
    bannedDeletedIds,
    bannedDeletedEmails,
    bannedBlockedIds,
    bannedBlockedEmails,
  }
}

export function auditStaffProfiles(params: {
  profiles: RawProfileRecord[]
  userRoles: RawUserRoleRecord[]
  bannedDeletedIds?: Set<string>
  bannedDeletedEmails?: Set<string>
  bannedBlockedIds?: Set<string>
  bannedBlockedEmails?: Set<string>
  relationshipsByProfileId?: Map<string, ManagerRelationshipCounts>
  includeAllStaff?: boolean
}): {
  staff: ManagerAuditRecord[]
  managers: ManagerAuditRecord[]
  superAdmins: ManagerAuditRecord[]
  duplicateEmails: Set<string>
  duplicatePhones: Set<string>
  pilot: PilotVerificationResult
} {
  const bannedDeletedIds = params.bannedDeletedIds || new Set<string>()
  const bannedDeletedEmails = params.bannedDeletedEmails || new Set<string>()
  const bannedBlockedIds = params.bannedBlockedIds || new Set<string>()
  const bannedBlockedEmails = params.bannedBlockedEmails || new Set<string>()
  const relationshipsMap = params.relationshipsByProfileId || new Map<string, ManagerRelationshipCounts>()
  const includeAllStaff = params.includeAllStaff !== false

  // Count non-deleted profiles sharing email, phone, or exact normalized full_name across ALL profiles
  const activeEmailCounts = new Map<string, string[]>()
  const activePhoneCounts = new Map<string, string[]>()
  const activeNameCounts = new Map<string, string[]>()
  const activeNonDeletedProfiles: RawProfileRecord[] = []

  for (const p of params.profiles) {
    if (isProfileDeleted(p, bannedDeletedIds, bannedDeletedEmails)) continue
    activeNonDeletedProfiles.push(p)

    const cleanEmail = normalizeEmail(p.email)
    if (cleanEmail) {
      const list = activeEmailCounts.get(cleanEmail) || []
      list.push(p.id)
      activeEmailCounts.set(cleanEmail, list)
    }

    const phoneKey = normalizePhoneKey(p.phone)
    if (phoneKey) {
      const list = activePhoneCounts.get(phoneKey) || []
      list.push(p.id)
      activePhoneCounts.set(phoneKey, list)
    }

    const nameKey = normalizeNameKey(p.full_name)
    if (nameKey && nameKey.length >= 4) {
      const list = activeNameCounts.get(nameKey) || []
      list.push(p.id)
      activeNameCounts.set(nameKey, list)
    }
  }

  const duplicateEmails = new Set<string>()
  for (const [email, ids] of activeEmailCounts.entries()) {
    if (ids.length > 1) duplicateEmails.add(email)
  }

  const duplicatePhones = new Set<string>()
  for (const [phoneKey, ids] of activePhoneCounts.entries()) {
    if (ids.length > 1) duplicatePhones.add(phoneKey)
  }

  const duplicateNames = new Set<string>()
  for (const [nameKey, ids] of activeNameCounts.entries()) {
    if (ids.length > 1) duplicateNames.add(nameKey)
  }

  // Index user_roles by profile_id and by email
  const rolesByProfileId = new Map<string, RawUserRoleRecord[]>()
  const rolesByEmail = new Map<string, RawUserRoleRecord[]>()
  for (const r of params.userRoles) {
    const pid = String(r.profile_id || '').trim()
    if (pid) {
      const list = rolesByProfileId.get(pid) || []
      list.push(r)
      rolesByProfileId.set(pid, list)
    }
    const rEmail = normalizeEmail(r.email)
    if (rEmail) {
      const list = rolesByEmail.get(rEmail) || []
      list.push(r)
      rolesByEmail.set(rEmail, list)
    }
  }

  const targetProfiles = params.profiles.filter((p) =>
    includeAllStaff ? isAllStaffRole(p.role) : isManagerLikeRole(p.role)
  )
  const staff: ManagerAuditRecord[] = []

  for (const p of targetProfiles) {
    const cleanEmail = normalizeEmail(p.email)
    const phoneKey = normalizePhoneKey(p.phone)
    const nameKey = normalizeNameKey(p.full_name)
    const normalizedRole = String(p.role || 'manager').trim().toLowerCase()
    const deleted = isProfileDeleted(p, bannedDeletedIds, bannedDeletedEmails)
    const inactive = isProfileInactive(p, bannedBlockedIds, bannedBlockedEmails)
    const isBannedDeleted =
      bannedDeletedIds.has(p.id) || (Boolean(cleanEmail) && bannedDeletedEmails.has(cleanEmail))
    const isBannedBlocked =
      bannedBlockedIds.has(p.id) || (Boolean(cleanEmail) && bannedBlockedEmails.has(cleanEmail))

    const linkedRoles = (rolesByProfileId.get(p.id) || []).filter((r) => r.is_deleted !== true)
    const activeLinkedRoles = linkedRoles.filter((r) => r.is_active === true)
    const emailConflictRoles = cleanEmail
      ? (rolesByEmail.get(cleanEmail) || []).filter(
          (r) => r.is_deleted !== true && String(r.profile_id || '').trim() !== p.id
        )
      : []

    // Investigation notes for potential identity overlaps (e.g. Umidjon / Rayxona prefix overlap)
    const investigationNotes: string[] = []
    if (!deleted) {
      const firstToken = String(p.full_name || '').trim().toLowerCase().split(/\s+/)[0] || ''
      if (firstToken.length >= 4) {
        const overlappingPeers = activeNonDeletedProfiles.filter((other) => {
          if (other.id === p.id) return false
          const otherFull = String(other.full_name || '').trim().toLowerCase()
          const otherEmail = normalizeEmail(other.email)
          return otherFull.includes(firstToken) || otherEmail.startsWith(firstToken)
        })
        if (overlappingPeers.length > 0) {
          investigationNotes.push(
            `Name/prefix overlap detected with profile(s): ${overlappingPeers
              .map((o) => `${o.id} (${String(o.full_name || 'N/A')} / ${normalizeEmail(o.email) || 'no-email'})`)
              .join(', ')}. Compare profile IDs, emails, phones, and business records before merging.`
          )
        }
      }
      if (phoneKey && duplicatePhones.has(phoneKey)) {
        const peers = (activePhoneCounts.get(phoneKey) || []).filter((id) => id !== p.id)
        investigationNotes.push(`Shares phone number with active profile(s): ${peers.join(', ')}.`)
      }
    }

    const primaryLinked = activeLinkedRoles[0] || linkedRoles[0] || null
    const reasons: string[] = []
    let category: ManagerMigrationCategory = 'ACTIVE_UNMIGRATED'

    if (deleted) {
      category = 'DELETED'
      reasons.push('Profile is marked deleted or listed in deleted_registry / auth_bans; must NOT be migrated.')
    } else if (!cleanEmail) {
      category = 'MISSING_EMAIL'
      reasons.push(
        'Missing email address on Firestore profile. Do not fabricate an email; Super Admin must provide a verified email address before creating an Email/Password account.'
      )
    } else if (!isValidMigrationEmail(cleanEmail)) {
      category = 'DUPLICATE_OR_INVALID'
      reasons.push(
        `Invalid email identifier "${cleanEmail}" (requires valid domain & TLD); requires manual review.`
      )
    } else if (duplicateEmails.has(cleanEmail)) {
      category = 'DUPLICATE_OR_INVALID'
      const dupIds = activeEmailCounts.get(cleanEmail) || []
      reasons.push(
        `Duplicate email "${cleanEmail}" shared by multiple active profiles (${dupIds.join(', ')}); requires manual review.`
      )
    } else if (emailConflictRoles.length > 0) {
      category = 'MANUAL_REVIEW'
      reasons.push(
        `Email "${cleanEmail}" is already linked in user_roles to a different profile (${emailConflictRoles
          .map((r) => `${r.uid}->${r.profile_id}`)
          .join(', ')}).`
      )
    } else if (activeLinkedRoles.length > 1) {
      category = 'MANUAL_REVIEW'
      reasons.push(
        `Multiple active user_roles documents point to profile ${p.id} (${activeLinkedRoles
          .map((r) => r.uid)
          .join(', ')}).`
      )
    } else if (inactive) {
      category = 'INACTIVE'
      reasons.push('Profile is inactive or blocked; skip automatic migration.')
    } else if (activeLinkedRoles.length === 1) {
      const roleDoc = activeLinkedRoles[0]
      const expectedRole = normalizedRole
      const roleMatches = String(roleDoc.role || '').trim().toLowerCase() === expectedRole
      const emailMatches = !roleDoc.email || normalizeEmail(roleDoc.email) === cleanEmail
      if (roleMatches && emailMatches && roleDoc.is_active === true && roleDoc.is_deleted !== true) {
        category = 'ALREADY_MIGRATED'
        reasons.push(
          `Linked to Firebase Auth UID ${roleDoc.uid} via user_roles/${roleDoc.uid} with preserved role="${expectedRole}".`
        )
      } else {
        category = 'MANUAL_REVIEW'
        if (!roleMatches) {
          reasons.push(
            `user_roles/${roleDoc.uid} has role="${String(roleDoc.role)}" instead of existing profile role="${expectedRole}".`
          )
        }
        if (!emailMatches) {
          reasons.push(
            `user_roles/${roleDoc.uid} email "${String(roleDoc.email)}" differs from profile email "${cleanEmail}".`
          )
        }
      }
    } else if (linkedRoles.length > 0 && activeLinkedRoles.length === 0) {
      category = 'MANUAL_REVIEW'
      reasons.push(
        `Existing user_roles mapping (${linkedRoles[0].uid}) is inactive (is_active != true) while profile is active.`
      )
    } else if (phoneKey && duplicatePhones.has(phoneKey)) {
      category = 'MANUAL_REVIEW'
      const peers = (activePhoneCounts.get(phoneKey) || []).filter((id) => id !== p.id)
      reasons.push(
        `Unmigrated profile shares phone number with active profile(s) (${peers.join(', ')}); verify identity before provisioning.`
      )
    } else if (nameKey && duplicateNames.has(nameKey)) {
      category = 'MANUAL_REVIEW'
      const peers = (activeNameCounts.get(nameKey) || []).filter((id) => id !== p.id)
      reasons.push(
        `Unmigrated profile shares exact full_name with active profile(s) (${peers.join(', ')}); verify identity before provisioning.`
      )
    } else if (!isAutoMigratableRole(normalizedRole)) {
      category = 'MANUAL_REVIEW'
      reasons.push(
        `Profile has role="${normalizedRole}" (outside manager/super_admin auto-migration); confirm role before migration.`
      )
    } else {
      category = 'ACTIVE_UNMIGRATED'
      reasons.push(
        `Active ${normalizedRole} profile with valid unique email and no user_roles mapping yet.`
      )
    }

    const relationships: ManagerRelationshipCounts = relationshipsMap.get(p.id) || {
      assignedClients: 0,
      archivedClients: 0,
      clientUsers: 0,
      payments: 0,
      expenses: 0,
      commissions: 0,
      settlements: 0,
      activityLogs: 0,
      notifications: 0,
    }

    staff.push({
      profileId: p.id,
      fullName: String(p.full_name || 'Nomsiz xodim').trim(),
      email: cleanEmail,
      phone: p.phone ? String(p.phone) : null,
      role: normalizedRole,
      isActive: !inactive && !deleted,
      isDeleted: deleted,
      isBannedDeleted,
      isBannedBlocked,
      linkedUid: primaryLinked ? primaryLinked.uid : null,
      linkedRoleDoc: primaryLinked,
      category,
      reasons,
      investigationNotes,
      relationships,
      eligibleForAutoMigration: category === 'ACTIVE_UNMIGRATED',
    })
  }

  const managers = staff.filter((s) => isManagerLikeRole(s.role))
  const superAdmins = staff.filter((s) => s.role === 'super_admin')

  // Evaluate Pilot Manager (abduali@crm.uz)
  const pilotMatches = staff.filter((m) => m.email === PILOT_MANAGER_EMAIL && !m.isDeleted)
  const pilotRecord = pilotMatches[0] || null
  const pilotIssues: string[] = []
  if (!pilotRecord) {
    pilotIssues.push(`Pilot manager (${PILOT_MANAGER_EMAIL}) profile not found in active Firestore profiles.`)
  } else if (pilotMatches.length > 1) {
    pilotIssues.push(`Multiple active profiles share pilot email ${PILOT_MANAGER_EMAIL}.`)
  } else {
    if (pilotRecord.category !== 'ALREADY_MIGRATED') {
      pilotIssues.push(`Pilot manager status is ${pilotRecord.category}: ${pilotRecord.reasons.join(' ')}`)
    }
    if (!pilotRecord.linkedUid) {
      pilotIssues.push('Pilot manager has no linked Firebase Authentication UID in user_roles.')
    }
    if (pilotRecord.linkedRoleDoc?.role !== 'manager') {
      pilotIssues.push('Pilot manager user_roles.role is not "manager".')
    }
    if (pilotRecord.linkedRoleDoc?.is_active !== true || pilotRecord.linkedRoleDoc?.is_deleted === true) {
      pilotIssues.push('Pilot manager user_roles record is not active or is marked deleted.')
    }
  }

  const pilot: PilotVerificationResult = {
    found: Boolean(pilotRecord),
    verified: Boolean(pilotRecord && pilotIssues.length === 0),
    profileId: pilotRecord?.profileId || null,
    uid: pilotRecord?.linkedUid || null,
    email: PILOT_MANAGER_EMAIL,
    issues: pilotIssues,
    record: pilotRecord,
  }

  return { staff, managers, superAdmins, duplicateEmails, duplicatePhones, pilot }
}

/**
 * Backward-compatible manager-focused audit wrapper.
 */
export function auditManagerProfiles(params: {
  profiles: RawProfileRecord[]
  userRoles: RawUserRoleRecord[]
  bannedDeletedIds?: Set<string>
  bannedDeletedEmails?: Set<string>
  bannedBlockedIds?: Set<string>
  bannedBlockedEmails?: Set<string>
  relationshipsByProfileId?: Map<string, ManagerRelationshipCounts>
}): {
  managers: ManagerAuditRecord[]
  duplicateEmails: Set<string>
  pilot: PilotVerificationResult
} {
  const res = auditStaffProfiles({ ...params, includeAllStaff: false })
  return {
    managers: res.staff,
    duplicateEmails: res.duplicateEmails,
    pilot: res.pilot,
  }
}

export function canProceedWithRemainingManagers(
  pilot: PilotVerificationResult,
  targetProfileId?: string
): { allowed: boolean; reason?: string } {
  if (targetProfileId && pilot.profileId && targetProfileId === pilot.profileId) {
    return { allowed: true }
  }
  if (!pilot.verified) {
    return {
      allowed: false,
      reason: `Pilot manager (${pilot.email}) is NOT yet verified as migrated. Migrate and verify the pilot first before migrating remaining managers. Issues: ${pilot.issues.join(' | ')}`,
    }
  }
  return { allowed: true }
}

export interface BatchMigrationPlan {
  orderedEligible: ManagerAuditRecord[]
  batches: ManagerAuditRecord[][]
  alreadyMigrated: ManagerAuditRecord[]
  skipped: ManagerAuditRecord[]
  missingEmail: ManagerAuditRecord[]
  manualReview: ManagerAuditRecord[]
}

/**
 * Build a deterministic, controlled batch plan for migrating ALL eligible active staff
 * (Super Admins + Managers, preserving exact existing roles).
 * Super Admins and pilot manager (abduali@crm.uz) are prioritized first so core accounts
 * verify cleanly before the rest of the batch proceeds.
 */
export function planAllEligibleMigration(
  staff: ManagerAuditRecord[],
  batchSize = 5
): BatchMigrationPlan {
  const safeBatchSize = Math.max(1, Math.min(20, Math.floor(batchSize || 5)))
  const eligible = staff.filter((m) => m.eligibleForAutoMigration)
  const priorityRank = (m: ManagerAuditRecord) => {
    if (m.role === 'super_admin') return 0
    if (m.email === PILOT_MANAGER_EMAIL) return 1
    return 2
  }
  const orderedEligible = [...eligible].sort((a, b) => {
    const rankDiff = priorityRank(a) - priorityRank(b)
    if (rankDiff !== 0) return rankDiff
    return a.email.localeCompare(b.email)
  })

  const batches: ManagerAuditRecord[][] = []
  for (let i = 0; i < orderedEligible.length; i += safeBatchSize) {
    batches.push(orderedEligible.slice(i, i + safeBatchSize))
  }

  return {
    orderedEligible,
    batches,
    alreadyMigrated: staff.filter((m) => m.category === 'ALREADY_MIGRATED'),
    skipped: staff.filter((m) => m.category === 'DELETED' || m.category === 'INACTIVE'),
    missingEmail: staff.filter((m) => m.category === 'MISSING_EMAIL'),
    manualReview: staff.filter(
      (m) => m.category === 'DUPLICATE_OR_INVALID' || m.category === 'MANUAL_REVIEW'
    ),
  }
}
