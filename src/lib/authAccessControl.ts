import { doc, getDoc, setDoc, updateDoc, onSnapshot } from 'firebase/firestore'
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
    phone?: string | null
  },
  bans: AuthBansData
): { banned: boolean; record?: BanRecord } {
  const targetId = target.id?.trim()
  const rawEmail = (target.email || target.loginOrEmail || '').trim().toLowerCase()
  const rawLogin = (target.loginOrEmail || '').trim().toLowerCase()
  const rawName = normalizeStr(target.fullName)
  const phoneDigits = cleanDigits(target.phone)

  // 1. Check ID
  if (targetId && bans.blocked_ids[targetId]) {
    return { banned: true, record: bans.blocked_ids[targetId] }
  }

  // 2. Check Email directly
  if (rawEmail && bans.blocked_emails[rawEmail]) {
    return { banned: true, record: bans.blocked_emails[rawEmail] }
  }

  // Check username prefix as email (e.g. target typed "maftuna" and banned email is "maftuna@crm.uz" or "maftuna@crm.local")
  if (rawLogin) {
    const loginPrefix = rawLogin.includes('@') ? rawLogin.split('@')[0] : rawLogin
    if (bans.blocked_usernames[loginPrefix]) {
      return { banned: true, record: bans.blocked_usernames[loginPrefix] }
    }

    for (const [bannedEmail, rec] of Object.entries(bans.blocked_emails)) {
      if (bannedEmail.split('@')[0] === loginPrefix || bannedEmail === `${rawLogin}@crm.uz` || bannedEmail === `${rawLogin}@crm.local`) {
        return { banned: true, record: rec }
      }
    }
  }

  // 3. Check Phone
  if (phoneDigits.length >= 7) {
    for (const [bannedPhone, rec] of Object.entries(bans.blocked_phones)) {
      const cleanBanned = cleanDigits(bannedPhone)
      if (cleanBanned && (cleanBanned.endsWith(phoneDigits) || phoneDigits.endsWith(cleanBanned))) {
        return { banned: true, record: rec }
      }
    }
  }

  // 4. Check Normalized Full Name
  if (rawName && rawName.length >= 3) {
    for (const [bannedNormName, rec] of Object.entries(bans.blocked_names)) {
      if (bannedNormName === rawName || bannedNormName.includes(rawName) || rawName.includes(bannedNormName)) {
        return { banned: true, record: rec }
      }
    }
  }

  return { banned: false }
}

/**
 * Super Admin bans or deletes a user in the cloud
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
  const rec: BanRecord = {
    id: params.id,
    email: params.email?.trim().toLowerCase() || undefined,
    fullName: params.fullName?.trim() || undefined,
    phone: params.phone?.trim() || undefined,
    action: params.action,
    reason: params.reason || (params.action === 'deleted' ? "Tizimdan o'chirilgan" : 'Administrator tomonidan bloklangan'),
    timestamp,
  }

  // 1. Update cloud auth_bans in Firestore
  try {
    const currentBans = await getAuthBansFromCloud()
    const newBans: AuthBansData = {
      blocked_ids: { ...currentBans.blocked_ids, [params.id]: rec },
      blocked_emails: { ...currentBans.blocked_emails },
      blocked_usernames: { ...currentBans.blocked_usernames },
      blocked_phones: { ...currentBans.blocked_phones },
      blocked_names: { ...currentBans.blocked_names },
      updated_at: timestamp,
    }

    if (rec.email) {
      newBans.blocked_emails[rec.email] = rec
      const prefix = rec.email.split('@')[0]
      if (prefix) newBans.blocked_usernames[prefix] = rec
    }

    if (rec.fullName) {
      const norm = normalizeStr(rec.fullName)
      if (norm) newBans.blocked_names = { ...currentBans.blocked_names, [norm]: rec }
    }

    const cleanPhone = cleanDigits(rec.phone)
    if (cleanPhone) {
      newBans.blocked_phones[cleanPhone] = rec
    }

    await setDoc(doc(db, 'system_metadata', 'auth_bans'), newBans, { merge: true })
    localStorage.setItem('crm_cloud_auth_bans', JSON.stringify(newBans))
  } catch (err) {
    console.warn('Error updating system_metadata/auth_bans:', err)
  }

  // 2. Update/mark the profile in Firestore
  try {
    if (params.action === 'deleted') {
      // Mark as deleted and inactive in Firestore
      await updateDoc(doc(db, 'profiles', params.id), {
        is_active: false,
        is_deleted: true,
        deleted_at: timestamp,
        updated_at: timestamp,
      }).catch(async () => {
        // If update failed (e.g. document deleted), set explicit tombstone
        await setDoc(doc(db, 'profiles', params.id), {
          id: params.id,
          full_name: params.fullName || 'O\'chirilgan xodim',
          email: params.email || null,
          is_active: false,
          is_deleted: true,
          deleted_at: timestamp,
          role: 'manager',
          updated_at: timestamp,
        }, { merge: true })
      })

      // Also clean password registry in Firestore
      try {
        const regSnap = await getDoc(doc(db, 'system_metadata', 'passwords_registry'))
        if (regSnap.exists()) {
          const regData = regSnap.data() as Record<string, any>
          delete regData[params.id]
          if (params.email) delete regData[params.email.toLowerCase()]
          if (params.fullName) {
            delete regData[params.fullName.toLowerCase()]
            delete regData[params.fullName.toLowerCase().replace(/\s+/g, '_')]
          }
          await setDoc(doc(db, 'system_metadata', 'passwords_registry'), regData)
        }
      } catch (e) {}
    } else {
      // Blocked
      await updateDoc(doc(db, 'profiles', params.id), {
        is_active: false,
        blocked_at: timestamp,
        updated_at: timestamp,
      }).catch(async () => {
        await setDoc(doc(db, 'profiles', params.id), {
          id: params.id,
          is_active: false,
          blocked_at: timestamp,
          updated_at: timestamp,
        }, { merge: true })
      })
    }
  } catch (err) {
    console.warn('Error updating profile status in Firestore:', err)
  }

  // 3. Purge from local storage on this browser
  try {
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const updatedUsers = localUsers.filter((u: any) => u.id !== params.id && (!params.email || u.email?.toLowerCase() !== params.email.toLowerCase()))
    localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

    const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
    const updatedStaff = localStaff.filter((s: any) => s.id !== params.id && (!params.email || s.email?.toLowerCase() !== params.email.toLowerCase()))
    localStorage.setItem('crm_local_staff', JSON.stringify(updatedStaff))

    const reg = JSON.parse(localStorage.getItem('crm_passwords_registry') || '{}')
    delete reg[params.id]
    if (params.email) delete reg[params.email.toLowerCase()]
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

  // 2. Update profile in Firestore to is_active: true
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
    const updatedUsers = localUsers.map((u: any) => (u.id === params.id ? { ...u, is_active: true } : u))
    localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

    const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
    const updatedStaff = localStaff.map((s: any) => (s.id === params.id ? { ...s, is_active: true } : s))
    localStorage.setItem('crm_local_staff', JSON.stringify(updatedStaff))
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
  if (!profile && !userEmail) return false
  const role = profile?.role
  const email = (profile?.email || userEmail || '').toLowerCase().trim()
  return role === 'super_admin' || email === 'umidjonsodiqov550@gmail.com'
}

/**
 * Check if the user is a Super Admin or Admin
 */
export function isSuperAdminOrAdmin(profile: Profile | null): boolean {
  if (!profile) return false
  const role = profile.role
  const email = (profile.email || '').toLowerCase().trim()
  return (
    role === 'super_admin' ||
    role === 'admin' ||
    email === 'umidjonsodiqov550@gmail.com'
  )
}

/**
 * Check if the user is authorized to manage/edit system data:
 * (company settings, service definitions & prices, staff members, database wipes)
 */
export function canUserManageSystemData(profile: Profile | null): boolean {
  return isSuperAdminOrAdmin(profile)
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
  client: Client | null | undefined
): boolean {
  if (!profile || !client) return false

  // Super admin and admin have full access to edit and delete all clients
  if (isSuperAdminOrAdmin(profile)) return true

  const myId = String(profile.id || '').trim().toLowerCase()
  const myEmail = (profile.email || '').toLowerCase().trim()
  const myName = (profile.full_name || '').toLowerCase().trim()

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
