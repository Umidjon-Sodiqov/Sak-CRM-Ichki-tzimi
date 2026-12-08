import { doc, getDoc, setDoc, updateDoc, onSnapshot, collection, getDocs } from 'firebase/firestore'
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
 * Check if a user matches any entry in auth bans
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

  // 1. Check ID
  if (targetId) {
    if (blockedIds[targetId]) return { banned: true, record: blockedIds[targetId] }
    for (const [bId, rec] of Object.entries(blockedIds)) {
      if (bId.toLowerCase() === targetId.toLowerCase()) return { banned: true, record: rec }
    }
  }

  // 2. Check direct email match
  if (rawEmail) {
    if (blockedEmails[rawEmail]) {
      return { banned: true, record: blockedEmails[rawEmail] }
    }
    const emailPrefix = rawEmail.includes('@') ? rawEmail.split('@')[0] : rawEmail
    if (blockedUsernames[emailPrefix]) {
      return { banned: true, record: blockedUsernames[emailPrefix] }
    }
    if (blockedEmails[`${emailPrefix}@crm.uz`]) {
      return { banned: true, record: blockedEmails[`${emailPrefix}@crm.uz`] }
    }
    if (blockedEmails[`${emailPrefix}@crm.local`]) {
      return { banned: true, record: blockedEmails[`${emailPrefix}@crm.local`] }
    }
    for (const [bannedEmail, rec] of Object.entries(blockedEmails)) {
      if (bannedEmail.toLowerCase() === rawEmail || bannedEmail.split('@')[0] === emailPrefix) {
        return { banned: true, record: rec }
      }
    }
  }

  // 3. Check login username match
  if (rawLogin) {
    const loginPrefix = rawLogin.includes('@') ? rawLogin.split('@')[0] : rawLogin
    if (blockedUsernames[loginPrefix]) {
      return { banned: true, record: blockedUsernames[loginPrefix] }
    }
    if (blockedEmails[rawLogin]) {
      return { banned: true, record: blockedEmails[rawLogin] }
    }
    if (blockedEmails[`${loginPrefix}@crm.uz`]) {
      return { banned: true, record: blockedEmails[`${loginPrefix}@crm.uz`] }
    }
    if (blockedEmails[`${loginPrefix}@crm.local`]) {
      return { banned: true, record: blockedEmails[`${loginPrefix}@crm.local`] }
    }
    for (const [bannedEmail, rec] of Object.entries(blockedEmails)) {
      if (bannedEmail.split('@')[0] === loginPrefix || bannedEmail === `${rawLogin}@crm.uz` || bannedEmail === `${rawLogin}@crm.local`) {
        return { banned: true, record: rec }
      }
    }
    for (const [bId, rec] of Object.entries(blockedIds)) {
      if (bId.toLowerCase() === rawLogin) {
        return { banned: true, record: rec }
      }
    }
  }

  // 4. Check Phone
  if (phoneDigits.length >= 7) {
    if (blockedPhones[phoneDigits]) return { banned: true, record: blockedPhones[phoneDigits] }
    for (const [bannedPhone, rec] of Object.entries(blockedPhones)) {
      const cleanBanned = cleanDigits(bannedPhone)
      if (cleanBanned && (cleanBanned === phoneDigits || cleanBanned.endsWith(phoneDigits) || phoneDigits.endsWith(cleanBanned))) {
        return { banned: true, record: rec }
      }
    }
  }

  // 5. Check Normalized Full Name
  if (rawName && rawName.length >= 3) {
    if (blockedNames[rawName]) return { banned: true, record: blockedNames[rawName] }
    for (const [bannedNormName, rec] of Object.entries(blockedNames)) {
      if (bannedNormName === rawName || (bannedNormName.length >= 4 && (bannedNormName.includes(rawName) || rawName.includes(bannedNormName)))) {
        return { banned: true, record: rec }
      }
    }
  }

  return { banned: false }
}

/**
 * Super Admin bans or permanently deletes a user in the cloud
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
  const targetEmail = params.email?.trim().toLowerCase()
  const targetPhone = cleanDigits(params.phone)
  const targetNormName = normalizeStr(params.fullName)
  const targetPrefix = targetEmail ? targetEmail.split('@')[0] : ''

  const rec: BanRecord = {
    id: params.id,
    email: targetEmail || undefined,
    fullName: params.fullName?.trim() || undefined,
    phone: params.phone?.trim() || undefined,
    action: params.action,
    reason: params.reason || (params.action === 'deleted' ? "Tizimdan butunlay o'chirilgan" : 'Administrator tomonidan bloklangan'),
    timestamp,
  }

  // 1. Update cloud auth_bans in Firestore with all alias keys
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
      newBans.blocked_emails[`${targetPrefix}@crm.uz`] = rec
      newBans.blocked_emails[`${targetPrefix}@crm.local`] = rec
      if (targetPrefix) newBans.blocked_usernames[targetPrefix] = rec
    }

    if (targetNormName && targetNormName.length >= 2) {
      newBans.blocked_names[targetNormName] = rec
    }

    if (targetPhone) {
      newBans.blocked_phones[targetPhone] = rec
    }

    // 2. Scan ALL documents in Firestore `profiles` collection to find ALL duplicate or related profiles
    const allProfilesSnap = await getDocs(collection(db, 'profiles'))
    const matchingDocs: string[] = []

    allProfilesSnap.forEach((d) => {
      const data = d.data() as any
      const dEmail = (data.email || '').toLowerCase().trim()
      const dPrefix = dEmail ? dEmail.split('@')[0] : ''
      const dPhone = cleanDigits(data.phone)
      const dNormName = normalizeStr(data.full_name || data.fullName)

      const isMatch =
        d.id === params.id ||
        (targetEmail && (dEmail === targetEmail || dEmail === `${targetPrefix}@crm.uz` || dEmail === `${targetPrefix}@crm.local` || dPrefix === targetPrefix)) ||
        (targetPhone && dPhone && (dPhone === targetPhone || dPhone.endsWith(targetPhone) || targetPhone.endsWith(dPhone))) ||
        (targetNormName && dNormName && (dNormName === targetNormName))

      if (isMatch) {
        matchingDocs.push(d.id)
        newBans.blocked_ids[d.id] = rec
        if (dEmail) {
          newBans.blocked_emails[dEmail] = rec
          if (dPrefix) newBans.blocked_usernames[dPrefix] = rec
        }
        if (dPhone) newBans.blocked_phones[dPhone] = rec
        if (dNormName) newBans.blocked_names[dNormName] = rec
      }
    })

    // Write persistent bans to Firestore
    await setDoc(doc(db, 'system_metadata', 'auth_bans'), newBans, { merge: true })
    localStorage.setItem('crm_cloud_auth_bans', JSON.stringify(newBans))

    // 3. For ALL matching profiles in Firestore:
    if (params.action === 'deleted') {
      for (const docId of matchingDocs) {
        // Leave permanent tombstone doc in profiles so no stale cache can revive it
        try {
          await setDoc(doc(db, 'profiles', docId), {
            id: docId,
            full_name: params.fullName || 'O\'chirilgan xodim',
            email: targetEmail || null,
            phone: targetPhone || null,
            is_active: false,
            is_deleted: true,
            deleted_at: timestamp,
            role: 'manager',
            updated_at: timestamp,
          })
        } catch (e) {}
      }

      // Also maintain persistent cloud-wide deleted_registry
      try {
        const delDocRef = doc(db, 'system_metadata', 'deleted_registry')
        const delSnap = await getDoc(delDocRef)
        const delData = delSnap.exists() ? (delSnap.data() as any) : { ids: [], emails: [], usernames: [], phones: [] }
        const ids = new Set<string>(delData.ids || [])
        const emails = new Set<string>(delData.emails || [])
        const usernames = new Set<string>(delData.usernames || [])
        const phones = new Set<string>(delData.phones || [])

        matchingDocs.forEach((dId) => ids.add(dId))
        ids.add(params.id)
        if (targetEmail) {
          emails.add(targetEmail)
          emails.add(`${targetPrefix}@crm.uz`)
          emails.add(`${targetPrefix}@crm.local`)
          if (targetPrefix) usernames.add(targetPrefix)
        }
        if (targetPhone) phones.add(targetPhone)

        await setDoc(delDocRef, {
          ids: Array.from(ids),
          emails: Array.from(emails),
          usernames: Array.from(usernames),
          phones: Array.from(phones),
          updated_at: timestamp,
        })
      } catch (e) {}

      // Purge from passwords_registry
      try {
        const regSnap = await getDoc(doc(db, 'system_metadata', 'passwords_registry'))
        if (regSnap.exists()) {
          const regData = regSnap.data() as Record<string, any>
          matchingDocs.forEach((id) => delete regData[id])
          delete regData[params.id]
          if (targetEmail) {
            delete regData[targetEmail]
            delete regData[`${targetPrefix}@crm.uz`]
            delete regData[`${targetPrefix}@crm.local`]
            if (targetPrefix) delete regData[targetPrefix]
          }
          if (targetNormName) {
            delete regData[targetNormName]
            delete regData[params.fullName?.toLowerCase() || '']
          }
          await setDoc(doc(db, 'system_metadata', 'passwords_registry'), regData)
        }
      } catch (e) {}
    } else {
      // Blocked - set is_active: false on ALL matching docs
      for (const docId of matchingDocs) {
        try {
          await updateDoc(doc(db, 'profiles', docId), {
            is_active: false,
            blocked_at: timestamp,
            updated_at: timestamp,
          })
        } catch (e) {}
      }
    }
  } catch (err) {
    console.warn('Error in banUserInCloud:', err)
  }

  // 4. Purge from local storage on this browser
  try {
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const updatedUsers = localUsers.filter((u: any) => {
      const uEmail = (u.email || '').toLowerCase().trim()
      const uPrefix = uEmail.split('@')[0]
      if (u.id === params.id) return false
      if (targetEmail && (uEmail === targetEmail || uPrefix === targetPrefix)) return false
      return true
    })
    localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

    const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
    const updatedStaff = localStaff.filter((s: any) => {
      const sEmail = (s.email || '').toLowerCase().trim()
      const sPrefix = sEmail.split('@')[0]
      if (s.id === params.id) return false
      if (targetEmail && (sEmail === targetEmail || sPrefix === targetPrefix)) return false
      return true
    })
    localStorage.setItem('crm_local_staff', JSON.stringify(updatedStaff))

    const reg = JSON.parse(localStorage.getItem('crm_passwords_registry') || '{}')
    delete reg[params.id]
    if (targetEmail) {
      delete reg[targetEmail]
      delete reg[`${targetPrefix}@crm.uz`]
      delete reg[`${targetPrefix}@crm.local`]
      if (targetPrefix) delete reg[targetPrefix]
    }
    localStorage.setItem('crm_passwords_registry', JSON.stringify(reg))

    // Track in deleted IDs
    const delIds = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
    if (!delIds.includes(params.id)) {
      delIds.push(params.id)
      localStorage.setItem('crm_deleted_user_ids', JSON.stringify(delIds))
    }
  } catch (e) {}
}

/**
 * Super Admin unbans a user in the cloud
 */
export async function unbanUserInCloud(params: {
  id: string
  email?: string | null
  fullName?: string | null
  phone?: string | null
}): Promise<void> {
  const timestamp = new Date().toISOString()

  // 1. Remove from auth_bans in Firestore
  try {
    const bans = await getAuthBansFromCloud()
    delete bans.blocked_ids[params.id]
    if (params.email) {
      delete bans.blocked_emails[params.email.toLowerCase()]
      const prefix = params.email.split('@')[0]
      if (prefix) delete bans.blocked_usernames[prefix]
    }
    if (params.fullName) {
      const norm = normalizeStr(params.fullName)
      if (norm && bans.blocked_names) delete bans.blocked_names[norm]
    }
    const cleanPhone = cleanDigits(params.phone)
    if (cleanPhone) delete bans.blocked_phones[cleanPhone]

    bans.updated_at = timestamp
    await setDoc(doc(db, 'system_metadata', 'auth_bans'), bans)
    localStorage.setItem('crm_cloud_auth_bans', JSON.stringify(bans))
  } catch (err) {
    console.warn('Error removing ban from Firestore:', err)
  }

  // Also remove from deleted_registry if user was previously deleted
  try {
    const delSnap = await getDoc(doc(db, 'system_metadata', 'deleted_registry'))
    if (delSnap.exists()) {
      const dData = delSnap.data() as any
      const ids = (dData.ids || []).filter((id: string) => id !== params.id)
      const targetEmail = params.email?.toLowerCase().trim()
      const prefix = targetEmail ? targetEmail.split('@')[0] : ''
      const emails = (dData.emails || []).filter(
        (e: string) => e !== targetEmail && (!prefix || !e.startsWith(`${prefix}@`))
      )
      const usernames = (dData.usernames || []).filter((u: string) => !prefix || u !== prefix)
      const targetPhone = cleanDigits(params.phone)
      const phones = (dData.phones || []).filter((p: string) => !targetPhone || p !== targetPhone)
      await setDoc(doc(db, 'system_metadata', 'deleted_registry'), {
        ids,
        emails,
        usernames,
        phones,
        updated_at: timestamp,
      })
    }
  } catch (e) {}

  // 2. Update profile in Firestore to is_active: true, is_deleted: false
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

  // 3. Update local caches
  try {
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const updatedUsers = localUsers.map((u: any) =>
      u.id === params.id ? { ...u, is_active: true, is_deleted: false } : u
    )
    localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

    const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
    const updatedStaff = localStaff.map((s: any) =>
      s.id === params.id ? { ...s, is_active: true, is_deleted: false } : s
    )
    localStorage.setItem('crm_local_staff', JSON.stringify(updatedStaff))

    const delIds = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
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
 * Check if the user is explicitly a Super Admin
 */
export function isSuperAdminUser(profile: Profile | null, userEmail?: string | null): boolean {
  const role = profile?.role
  const pEmail = (profile?.email || '').toLowerCase().trim()
  const uEmail = (userEmail || '').toLowerCase().trim()

  if (
    role === 'super_admin' ||
    pEmail === 'umidjonsodiqov550@gmail.com' ||
    pEmail === 'superadmin@crm.local' ||
    uEmail === 'umidjonsodiqov550@gmail.com' ||
    uEmail === 'superadmin@crm.local'
  ) {
    return true
  }

  // Fallback to local session / profile in browser environment
  if (typeof window !== 'undefined') {
    try {
      const localProf = JSON.parse(localStorage.getItem('crm_local_profile') || '{}')
      const localRole = localProf.role
      const localEmail = (localProf.email || '').toLowerCase().trim()
      if (
        localRole === 'super_admin' ||
        localEmail === 'umidjonsodiqov550@gmail.com' ||
        localEmail === 'superadmin@crm.local'
      ) {
        return true
      }
      const localSession = JSON.parse(localStorage.getItem('crm_local_session') || '{}')
      const sessEmail = (localSession?.user?.email || localSession?.email || '').toLowerCase().trim()
      if (
        sessEmail === 'umidjonsodiqov550@gmail.com' ||
        sessEmail === 'superadmin@crm.local'
      ) {
        return true
      }
    } catch (e) {}
  }

  return false
}

/**
 * Check if the user is a Super Admin or Admin
 */
export function isSuperAdminOrAdmin(profile: Profile | null, userEmail?: string | null): boolean {
  if (isSuperAdminUser(profile, userEmail)) return true
  const role = profile?.role
  if (role === 'admin') return true

  if (typeof window !== 'undefined') {
    try {
      const localProf = JSON.parse(localStorage.getItem('crm_local_profile') || '{}')
      if (localProf.role === 'admin' || localProf.role === 'super_admin') return true
    } catch (e) {}
  }

  return false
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
 * Strict Rule:
 * - Super admin and admin have full access to edit and delete all clients
 * - Ordinary managers can ONLY edit or delete clients that they themselves added ("o'zi qo'shgan")!
 * - Ordinary managers CANNOT edit or delete other managers' clients!
 */
export function canUserManageClient(
  profile: Profile | null,
  client: Client | null | undefined,
  userEmail?: string | null
): boolean {
  // Super admin and admin have full access to edit and delete all clients in the system
  if (isSuperAdminOrAdmin(profile, userEmail)) return true
  if (!client) return false

  let activeProfile = profile
  if (!activeProfile && typeof window !== 'undefined') {
    try {
      activeProfile = JSON.parse(localStorage.getItem('crm_local_profile') || 'null')
    } catch (e) {}
  }
  if (!activeProfile) return false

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
