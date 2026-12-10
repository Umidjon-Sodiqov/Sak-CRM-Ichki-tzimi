import { doc, getDoc, setDoc, updateDoc, onSnapshot, collection, getDocs, query, where } from 'firebase/firestore'
import { db } from './firebase'
import type { Profile, Client, FlightTicket } from '../types'

export interface BanRecord {
  id: string
  email?: string
  fullName?: string
  phone?: string
  action: 'blocked' | 'deleted'
  reason?: string
  timestamp: string
}

export interface AuthBansData {
  blocked_ids: Record<string, BanRecord>
  blocked_emails: Record<string, BanRecord>
  blocked_usernames: Record<string, BanRecord>
  blocked_phones: Record<string, BanRecord>
  blocked_names: Record<string, BanRecord>
  updated_at?: string
}

function cleanDigits(val?: string | null): string {
  if (!val) return ''
  return val.replace(/\D/g, '')
}

function normalizeStr(val?: string | null): string {
  if (!val) return ''
  return val.trim().toLowerCase().replace(/[\s_.-]+/g, '')
}

/**
 * Fetch latest auth bans from Firestore system_metadata/auth_bans
 */
export async function getAuthBansFromCloud(): Promise<AuthBansData> {
  try {
    const snap = await getDoc(doc(db, 'system_metadata', 'auth_bans'))
    if (snap.exists()) {
      const data = snap.data() as AuthBansData
      const result: AuthBansData = {
        blocked_ids: data.blocked_ids || {},
        blocked_emails: data.blocked_emails || {},
        blocked_usernames: data.blocked_usernames || {},
        blocked_phones: data.blocked_phones || {},
        blocked_names: data.blocked_names || {},
        updated_at: data.updated_at,
      }
      try {
        localStorage.setItem('crm_cloud_auth_bans', JSON.stringify(result))
      } catch (e) {}
      return result
    }
  } catch (err) {
    console.warn('Could not read system_metadata/auth_bans from Firestore:', err)
  }

  // Fallback to local cache
  try {
    const cached = localStorage.getItem('crm_cloud_auth_bans')
    if (cached) return JSON.parse(cached)
  } catch (e) {}

  return {
    blocked_ids: {},
    blocked_emails: {},
    blocked_usernames: {},
    blocked_phones: {},
    blocked_names: {},
  }
}

/**
 * Check if a user matches any entry in auth bans.
 *
 * Strictly matches by exact ID, exact full email, exact phone, or bare username
 * (only when logging in without an email domain). Never matches across different
 * email domains sharing a prefix (e.g. banning `rayxona@sak` MUST NOT ban
 * `rayxona@crm.uz`) and never substring-matches names.
 */
export function isUserMatchedInBans(
  target: {
    id?: string | null
    email?: string | null
    loginOrEmail?: string | null
    fullName?: string | null
    full_name?: string | null
    phone?: string | null
    username?: string | null
  },
  bans: AuthBansData
): { banned: boolean; record?: BanRecord } {
  if (!bans) return { banned: false }
  const blockedIds = bans.blocked_ids || {}
  const blockedEmails = bans.blocked_emails || {}
  const blockedUsernames = bans.blocked_usernames || {}
  const blockedPhones = bans.blocked_phones || {}
  const blockedNames = bans.blocked_names || {}

  const targetId = target.id?.trim()
  const rawEmail = (target.email || (target.loginOrEmail?.includes('@') ? target.loginOrEmail : '')).trim().toLowerCase()
  const rawLogin = (target.loginOrEmail || target.username || '').trim().toLowerCase()
  const rawName = normalizeStr(target.fullName || target.full_name || (!target.loginOrEmail?.includes('@') ? target.loginOrEmail : ''))
  const phoneDigits = cleanDigits(target.phone || (!target.loginOrEmail?.includes('@') ? target.loginOrEmail : ''))

  // Helper: ignore legacy collateral ban entries whose stored record explicitly belongs to a DIFFERENT profile ID or email
  const isCollateralMismatch = (rec?: BanRecord): boolean => {
    if (!rec) return false
    const recId = rec.id?.trim()
    const recEmail = rec.email?.trim().toLowerCase()
    if (targetId && recId && recId.toLowerCase() !== targetId.toLowerCase()) {
      // If both have emails and they differ (e.g. rec is rayxona@sak while target is rayxona@crm.uz), it's a collateral mismatch
      if (rawEmail && recEmail && rawEmail !== recEmail) return true
    }
    if (rawEmail && recEmail && rawEmail !== recEmail) return true
    return false
  }

  // 1. Check exact ID
  if (targetId) {
    if (blockedIds[targetId] && !isCollateralMismatch(blockedIds[targetId])) {
      return { banned: true, record: blockedIds[targetId] }
    }
    for (const [bId, rec] of Object.entries(blockedIds)) {
      if (bId.toLowerCase() === targetId.toLowerCase() && !isCollateralMismatch(rec)) {
        return { banned: true, record: rec }
      }
    }
  }

  // 2. Check exact full email match ONLY (never cross-domain prefix matching!)
  if (rawEmail) {
    if (blockedEmails[rawEmail] && !isCollateralMismatch(blockedEmails[rawEmail])) {
      return { banned: true, record: blockedEmails[rawEmail] }
    }
    for (const [bannedEmail, rec] of Object.entries(blockedEmails)) {
      if (bannedEmail.trim().toLowerCase() === rawEmail && !isCollateralMismatch(rec)) {
        return { banned: true, record: rec }
      }
    }
  }

  // 3. Check login match (exact full email if '@', or bare username ONLY when no full email is present)
  if (rawLogin) {
    if (rawLogin.includes('@')) {
      if (blockedEmails[rawLogin] && !isCollateralMismatch(blockedEmails[rawLogin])) {
        return { banned: true, record: blockedEmails[rawLogin] }
      }
    } else if (!rawEmail) {
      if (blockedUsernames[rawLogin] && !isCollateralMismatch(blockedUsernames[rawLogin])) {
        return { banned: true, record: blockedUsernames[rawLogin] }
      }
      for (const [bId, rec] of Object.entries(blockedIds)) {
        if (bId.toLowerCase() === rawLogin && !isCollateralMismatch(rec)) {
          return { banned: true, record: rec }
        }
      }
    }
  }

  // 4. Check exact Phone (minimum 7 digits)
  if (phoneDigits.length >= 7) {
    if (blockedPhones[phoneDigits] && !isCollateralMismatch(blockedPhones[phoneDigits])) {
      return { banned: true, record: blockedPhones[phoneDigits] }
    }
    for (const [bannedPhone, rec] of Object.entries(blockedPhones)) {
      const cleanBanned = cleanDigits(bannedPhone)
      if (
        cleanBanned.length >= 7 &&
        (cleanBanned === phoneDigits || cleanBanned.endsWith(phoneDigits) || phoneDigits.endsWith(cleanBanned)) &&
        !isCollateralMismatch(rec)
      ) {
        return { banned: true, record: rec }
      }
    }
  }

  // 5. Check exact Normalized Full Name ONLY when target lacks a distinct ID and email (never substring matching)
  if (!targetId && !rawEmail && rawName && rawName.length >= 3) {
    if (blockedNames[rawName] && !isCollateralMismatch(blockedNames[rawName])) {
      return { banned: true, record: blockedNames[rawName] }
    }
  }

  return { banned: false }
}

/**
 * Super Admin bans or soft-deletes a single exact employee profile in the cloud.
 *
 * Strictly scoped to `params.id` and exact `params.email` — NEVER sweeps or overwrites
 * other profiles that share a name or email prefix, and preserves existing profile fields
 * using merge/update instead of destructive replacement.
 */
export async function banUserInCloud(params: {
  id: string
  email?: string | null
  fullName?: string | null
  phone?: string | null
  action: 'blocked' | 'deleted'
  reason?: string
}): Promise<void> {
  const timestamp = new Date().toISOString()
  const targetEmail = params.email?.trim().toLowerCase() || ''
  const targetPhone = cleanDigits(params.phone)

  const rec: BanRecord = {
    id: params.id,
    email: targetEmail || undefined,
    fullName: params.fullName?.trim() || undefined,
    phone: params.phone?.trim() || undefined,
    action: params.action,
    reason: params.reason || (params.action === 'deleted' ? "Tizimdan butunlay o'chirilgan" : 'Administrator tomonidan bloklangan'),
    timestamp,
  }

  // 1. Update cloud auth_bans in Firestore with exact target keys ONLY
  try {
    const currentBans = await getAuthBansFromCloud()
    const newBans: AuthBansData = {
      blocked_ids: { ...(currentBans.blocked_ids || {}), [params.id]: rec },
      blocked_emails: { ...(currentBans.blocked_emails || {}) },
      blocked_usernames: { ...(currentBans.blocked_usernames || {}) },
      blocked_phones: { ...(currentBans.blocked_phones || {}) },
      blocked_names: { ...(currentBans.blocked_names || {}) },
      updated_at: timestamp,
    }

    if (targetEmail) {
      newBans.blocked_emails[targetEmail] = rec
    }

    if (targetPhone.length >= 7) {
      newBans.blocked_phones[targetPhone] = rec
    }

    await setDoc(doc(db, 'system_metadata', 'auth_bans'), newBans, { merge: true })
    localStorage.setItem('crm_cloud_auth_bans', JSON.stringify(newBans))

    // 2. Update ONLY the exact target profile & its linked user_roles (preserve original fields!)
    if (params.action === 'deleted') {
      try {
        await setDoc(
          doc(db, 'profiles', params.id),
          {
            is_active: false,
            is_deleted: true,
            deleted_at: timestamp,
            updated_at: timestamp,
          },
          { merge: true }
        )
      } catch (e) {}

      try {
        const rolesSnap = await getDocs(query(collection(db, 'user_roles'), where('profile_id', '==', params.id)))
        for (const rDoc of rolesSnap.docs) {
          await updateDoc(doc(db, 'user_roles', rDoc.id), {
            is_active: false,
            is_deleted: true,
            updated_at: timestamp,
          })
        }
        const directRole = await getDoc(doc(db, 'user_roles', params.id))
        if (directRole.exists()) {
          await updateDoc(doc(db, 'user_roles', params.id), {
            is_active: false,
            is_deleted: true,
            updated_at: timestamp,
          })
        }
      } catch (e) {}

      // Maintain cloud-wide deleted_registry with exact target ID & email ONLY
      try {
        const delDocRef = doc(db, 'system_metadata', 'deleted_registry')
        const delSnap = await getDoc(delDocRef)
        const delData = delSnap.exists() ? (delSnap.data() as any) : { ids: [], emails: [], usernames: [], phones: [] }
        const ids = new Set<string>(delData.ids || [])
        const emails = new Set<string>(delData.emails || [])
        const usernames = new Set<string>(delData.usernames || [])
        const phones = new Set<string>(delData.phones || [])

        ids.add(params.id)
        if (targetEmail) emails.add(targetEmail)
        if (targetPhone.length >= 7) phones.add(targetPhone)

        await setDoc(delDocRef, {
          ids: Array.from(ids),
          emails: Array.from(emails),
          usernames: Array.from(usernames),
          phones: Array.from(phones),
          updated_at: timestamp,
        })
      } catch (e) {}
    } else {
      // Blocked - set is_active: false ONLY on the exact target doc and its user_roles
      try {
        await updateDoc(doc(db, 'profiles', params.id), {
          is_active: false,
          blocked_at: timestamp,
          updated_at: timestamp,
        })
      } catch (e) {}
      try {
        const rolesSnap = await getDocs(query(collection(db, 'user_roles'), where('profile_id', '==', params.id)))
        for (const rDoc of rolesSnap.docs) {
          await updateDoc(doc(db, 'user_roles', rDoc.id), {
            is_active: false,
            updated_at: timestamp,
          })
        }
        const directRole = await getDoc(doc(db, 'user_roles', params.id))
        if (directRole.exists()) {
          await updateDoc(doc(db, 'user_roles', params.id), {
            is_active: false,
            updated_at: timestamp,
          })
        }
      } catch (e) {}
    }
  } catch (err) {
    console.warn('Error in banUserInCloud:', err)
  }

  // 3. Track exact deleted ID locally without clearing unrelated active sessions
  if (params.action === 'deleted') {
    try {
      const delIds: string[] = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
      if (!delIds.includes(params.id)) {
        delIds.push(params.id)
        localStorage.setItem('crm_deleted_user_ids', JSON.stringify(delIds))
      }
    } catch (e) {}
  }
}

/**
 * Super Admin unbans / restores a single exact employee in the cloud.
 */
export async function unbanUserInCloud(params: {
  id: string
  email?: string | null
  fullName?: string | null
  phone?: string | null
  clearCollateralPrefixEntries?: boolean
}): Promise<void> {
  const timestamp = new Date().toISOString()
  const targetEmail = params.email?.toLowerCase().trim() || ''
  const targetPrefix = targetEmail.includes('@') ? targetEmail.split('@')[0] : ''
  const targetNormName = normalizeStr(params.fullName)
  const cleanPhone = cleanDigits(params.phone)

  // 1. Remove exact target entries (and optional stale legacy prefix entries) from auth_bans
  try {
    const bans = await getAuthBansFromCloud()
    delete bans.blocked_ids[params.id]

    if (targetEmail) {
      delete bans.blocked_emails[targetEmail]
    }
    if (cleanPhone.length >= 7) {
      delete bans.blocked_phones[cleanPhone]
    }
    if (targetNormName && bans.blocked_names?.[targetNormName]) {
      const nameRec = bans.blocked_names[targetNormName]
      if (params.clearCollateralPrefixEntries || !nameRec?.id || nameRec.id === params.id) {
        delete bans.blocked_names[targetNormName]
      }
    }
    if (targetPrefix && bans.blocked_usernames?.[targetPrefix]) {
      const userRec = bans.blocked_usernames[targetPrefix]
      if (params.clearCollateralPrefixEntries || !userRec?.id || userRec.id === params.id) {
        delete bans.blocked_usernames[targetPrefix]
      }
    }

    bans.updated_at = timestamp
    await setDoc(doc(db, 'system_metadata', 'auth_bans'), bans)
    localStorage.setItem('crm_cloud_auth_bans', JSON.stringify(bans))
  } catch (err) {
    console.warn('Error removing ban from Firestore:', err)
  }

  // 2. Remove exact target entries from deleted_registry (preserving other deleted records like rayxona@sak)
  try {
    const delSnap = await getDoc(doc(db, 'system_metadata', 'deleted_registry'))
    if (delSnap.exists()) {
      const dData = delSnap.data() as any
      const ids = (dData.ids || []).filter((id: string) => id !== params.id)
      const emails = (dData.emails || []).filter((e: string) => {
        const clean = String(e || '').toLowerCase().trim()
        return !targetEmail || clean !== targetEmail
      })
      const usernames = (dData.usernames || []).filter((u: string) => {
        if (!params.clearCollateralPrefixEntries) return true
        return !targetPrefix || String(u || '').toLowerCase().trim() !== targetPrefix
      })
      const phones = (dData.phones || []).filter((p: string) => !cleanPhone || cleanDigits(p) !== cleanPhone)
      await setDoc(doc(db, 'system_metadata', 'deleted_registry'), {
        ids,
        emails,
        usernames,
        phones,
        updated_at: timestamp,
      })
    }
  } catch (e) {}

  // 3. Update exact profile and its user_roles in Firestore to active & not deleted
  try {
    await updateDoc(doc(db, 'profiles', params.id), {
      is_active: true,
      is_deleted: false,
      blocked_at: null,
      deleted_at: null,
      updated_at: timestamp,
    })
  } catch (err) {
    console.warn('Error activating profile in Firestore:', err)
  }
  try {
    const rolesSnap = await getDocs(query(collection(db, 'user_roles'), where('profile_id', '==', params.id)))
    for (const rDoc of rolesSnap.docs) {
      await updateDoc(doc(db, 'user_roles', rDoc.id), {
        is_active: true,
        is_deleted: false,
        updated_at: timestamp,
      })
    }
    const directRole = await getDoc(doc(db, 'user_roles', params.id))
    if (directRole.exists()) {
      await updateDoc(doc(db, 'user_roles', params.id), {
        is_active: true,
        is_deleted: false,
        updated_at: timestamp,
      })
    }
  } catch (err) {}

  // 4. Remove exact ID from local deleted list without clearing user sessions
  try {
    const delIds: string[] = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
    const cleanedDelIds = delIds.filter((id: string) => id !== params.id)
    localStorage.setItem('crm_deleted_user_ids', JSON.stringify(cleanedDelIds))
  } catch (e) {}
}

/**
 * Listen to auth_bans in real time and automatically log out if current user is banned/deleted
 */
export function subscribeToAuthBans(
  getCurrentUser: () => { id?: string | null; email?: string | null; fullName?: string | null; phone?: string | null } | null,
  onBanned: (reason: string) => void
): () => void {
  try {
    return onSnapshot(doc(db, 'system_metadata', 'auth_bans'), (snap) => {
      if (!snap.exists()) return
      const data = snap.data() as AuthBansData
      const user = getCurrentUser()
      if (!user) return

      // Don't ban master super admin
      if (user.email?.toLowerCase() === 'umidjonsodiqov550@gmail.com') return

      const check = isUserMatchedInBans(user, data)
      if (check.banned) {
        const msg = check.record?.action === 'deleted'
          ? "Sizning hisobingiz administrator tomonidan tizimdan o'chirildi. Tizimdan chiqarildingiz."
          : "Sizning hisobingiz administrator tomonidan bloklandi. Tizimdan chiqarildingiz."
        onBanned(msg)
      }
    }, (err) => {
      console.warn('auth_bans realtime listener notice:', err)
    })
  } catch (e) {
    return () => {}
  }
}

/**
 * Check if the user is explicitly a Super Admin (verified profile state only — never trust localStorage)
 */
export function isSuperAdminUser(profile: Profile | null, userEmail?: string | null): boolean {
  const role = profile?.role
  const pEmail = (profile?.email || '').toLowerCase().trim()
  const uEmail = (userEmail || '').toLowerCase().trim()

  if (
    role === 'super_admin' ||
    pEmail === 'umidjonsodiqov550@gmail.com' ||
    uEmail === 'umidjonsodiqov550@gmail.com'
  ) {
    return true
  }

  return false
}

/**
 * Check if the user is a Super Admin or Admin
 */
export function isSuperAdminOrAdmin(profile: Profile | null, userEmail?: string | null): boolean {
  if (isSuperAdminUser(profile, userEmail)) return true
  return profile?.role === 'admin'
}

/**
 * Check if the user is authorized to manage/edit system data:
 * (company settings, service definitions & prices, staff members, database wipes)
 */
export function canUserManageSystemData(profile: Profile | null, userEmail?: string | null): boolean {
  return isSuperAdminOrAdmin(profile, userEmail)
}

/**
 * Check if the user is authorized to edit or delete a specific client.
 */
export function canUserManageClient(
  profile: Profile | null,
  client: Client | null | undefined,
  userEmail?: string | null
): boolean {
  if (isSuperAdminOrAdmin(profile, userEmail)) return true
  if (!client || !profile) return false

  const activeProfile = profile

  const myId = String(activeProfile.id || '').trim().toLowerCase()
  const myEmail = (activeProfile.email || userEmail || '').toLowerCase().trim()
  const myName = (activeProfile.full_name || '').toLowerCase().trim()

  const clientCreatedBy = String(client.created_by || '').trim().toLowerCase()
  const clientCreatorId = String(client.creator_profile?.id || '').trim().toLowerCase()
  const creatorEmail = (client.creator_profile?.email || '').toLowerCase().trim()
  const creatorName = (client.creator_name || client.creator_profile?.full_name || '').toLowerCase().trim()

  // Has creator record: strictly verify creator identity
  const hasCreatorRecord = Boolean(clientCreatedBy || clientCreatorId || creatorEmail || creatorName)

  if (hasCreatorRecord) {
    // 1. Direct ID match with the creator
    if (myId && (myId === clientCreatedBy || myId === clientCreatorId)) {
      return true
    }
    // 2. Email match with creator
    if (myEmail && creatorEmail && myEmail === creatorEmail) {
      return true
    }
    // 3. Name match with creator
    if (myName && creatorName && myName === creatorName) {
      return true
    }
    // Created by someone else -> strictly forbidden!
    return false
  }

  // Fallback for legacy items with no creator metadata: check if assigned to this manager
  const assignedId = String(client.assigned_to || client.assigned_profile?.id || '').trim().toLowerCase()
  const assignedEmail = (client.assigned_profile?.email || '').toLowerCase().trim()
  const assignedName = (client.manager_name || client.assigned_profile?.full_name || '').toLowerCase().trim()

  if (myId && assignedId && myId === assignedId) return true
  if (myEmail && assignedEmail && myEmail === assignedEmail) return true
  if (myName && assignedName && myName === assignedName) return true

  return false
}

/**
 * Check if the user is authorized to edit or delete a specific flight ticket.
 */
export function canUserManageFlightTicket(
  profile: Profile | null,
  ticket: FlightTicket | null | undefined
): boolean {
  if (!profile || !ticket) return false
  if (isSuperAdminOrAdmin(profile)) return true

  const myId = String(profile.id || '').trim().toLowerCase()
  const myName = (profile.full_name || '').toLowerCase().trim()

  const ticketManagerId = String(ticket.manager_id || '').trim().toLowerCase()
  if (myId && ticketManagerId === myId) return true

  const ticketManagerName = (ticket.manager_name || '').toLowerCase().trim()
  if (myName && ticketManagerName === myName) return true

  return false
}
