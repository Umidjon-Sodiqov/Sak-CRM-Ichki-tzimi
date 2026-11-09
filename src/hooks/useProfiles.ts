import { useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import {
  getAuthBansFromCloud,
  banUserInCloud,
  unbanUserInCloud,
  isUserMatchedInBans,
} from '../lib/authAccessControl'
import type { Profile } from '../types'

// Central persistent passwords registry in localStorage & Firestore
export function getRegisteredPassword(
  id?: string | null,
  email?: string | null,
  displayEmail?: string | null,
  fullName?: string | null
): string | null {
  try {
    const registry = JSON.parse(localStorage.getItem('crm_passwords_registry') || '{}')
    if (id && registry[id]) return registry[id]
    if (email && registry[email.toLowerCase()]) return registry[email.toLowerCase()]
    if (displayEmail && registry[displayEmail.toLowerCase()]) return registry[displayEmail.toLowerCase()]
    if (email) {
      const prefix = email.split('@')[0].toLowerCase()
      if (registry[prefix]) return registry[prefix]
      if (registry[`${prefix}@crm.local`]) return registry[`${prefix}@crm.local`]
    }
    if (displayEmail) {
      const prefix = displayEmail.split('@')[0].toLowerCase()
      if (registry[prefix]) return registry[prefix]
      if (registry[`${prefix}@crm.local`]) return registry[`${prefix}@crm.local`]
    }
    if (fullName) {
      const cleanName = fullName.toLowerCase().replace(/\s+/g, '')
      if (registry[cleanName]) return registry[cleanName]
      if (registry[`${cleanName}@crm.local`]) return registry[`${cleanName}@crm.local`]
    }
  } catch (e) {}
  return null
}

export function saveRegisteredPassword(
  id?: string | null,
  email?: string | null,
  newPass?: string | null,
  fullName?: string | null
) {
  if (!newPass) return
  const cleanPass = String(newPass).trim()
  if (!cleanPass) return

  try {
    const registry = JSON.parse(localStorage.getItem('crm_passwords_registry') || '{}')
    if (id) registry[id] = cleanPass
    if (email) {
      const cleanEmail = email.toLowerCase().trim()
      registry[cleanEmail] = cleanPass
      const prefix = cleanEmail.split('@')[0]
      registry[prefix] = cleanPass
      registry[`${prefix}@crm.local`] = cleanPass
      registry[`${prefix}@crm.uz`] = cleanPass
    }
    if (fullName) {
      const cleanName = fullName.toLowerCase().replace(/\s+/g, '')
      registry[cleanName] = cleanPass
      registry[`${cleanName}@crm.local`] = cleanPass
    }
    localStorage.setItem('crm_passwords_registry', JSON.stringify(registry))
  } catch (e) {}

  // Also asynchronously sync to Firestore system_metadata doc
  try {
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    }
    if (id) updatePayload[id] = cleanPass
    if (email) {
      const cleanEmail = email.toLowerCase().trim()
      updatePayload[cleanEmail] = cleanPass
      const prefix = cleanEmail.split('@')[0]
      updatePayload[prefix] = cleanPass
    }
    if (fullName) {
      const cleanName = fullName.toLowerCase().replace(/\s+/g, '')
      updatePayload[cleanName] = cleanPass
    }
    setDoc(doc(db, 'system_metadata', 'passwords_registry'), updatePayload, { merge: true }).catch(() => {})
  } catch (e) {}
}

export function useProfiles() {
  const qc = useQueryClient()

  // Realtime synchronization: automatically invalidate and sync when any profile changes in Firestore
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'profiles'),
      () => {
        qc.invalidateQueries({ queryKey: ['profiles'] })
        qc.invalidateQueries({ queryKey: ['staff'] })
        qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      },
      (err) => {
        console.warn('Profiles collection realtime snapshot note:', err)
      }
    )
    return () => unsubscribe()
  }, [qc])

  return useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const deletedIds: string[] = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
      let registry = JSON.parse(localStorage.getItem('crm_passwords_registry') || '{}')

      // Sync from Firestore system_metadata/passwords_registry if available
      try {
        const regSnap = await getDoc(doc(db, 'system_metadata', 'passwords_registry'))
        if (regSnap.exists()) {
          const cloudReg = regSnap.data() as Record<string, string>
          registry = { ...cloudReg, ...registry }
          localStorage.setItem('crm_passwords_registry', JSON.stringify(registry))
        }
      } catch (e) {}

      try {
        const bans = await getAuthBansFromCloud()
        const snapshot = await getDocs(collection(db, 'profiles'))
        const list: Profile[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...d.data(),
          } as Profile))
          .filter((p) => {
            // If profile is explicitly restored/active in Firestore, do NOT filter by stale localStorage
            if (p.is_deleted === false && !p.deleted_at) {
              return true
            }
            if (p.deleted_at || (p as any).is_deleted) return false
            if (deletedIds.includes(p.id)) return false
            const isBanned = isUserMatchedInBans({ id: p.id, email: p.email, fullName: p.full_name, phone: p.phone }, bans)
            if (isBanned.banned && isBanned.record?.action === 'deleted') return false
            return true
          })
          .map((p) => {
            const isBanned = isUserMatchedInBans({ id: p.id, email: p.email, fullName: p.full_name, phone: p.phone }, bans)
            if (isBanned.banned && isBanned.record?.action === 'blocked') {
              return { ...p, is_active: false }
            }
            return p
          })

        // Clean up any stale entries in localStorage crm_deleted_user_ids for restored profiles
        try {
          const restoredIds = list.map((p) => p.id)
          const updatedDeletedIds = deletedIds.filter((id) => !restoredIds.includes(id))
          if (updatedDeletedIds.length !== deletedIds.length) {
            localStorage.setItem('crm_deleted_user_ids', JSON.stringify(updatedDeletedIds))
          }
        } catch (e) {}

        const localUsers = (JSON.parse(localStorage.getItem('crm_local_users') || '[]') as any[])
          .filter((u) => !deletedIds.includes(u.id) && !isUserMatchedInBans(u, bans).banned)
        
        // Enrich Firestore profiles with passwords
        const merged = list.map((p) => {
          const matchedUser = localUsers.find(
            (u: any) =>
              u.id === p.id ||
              (p.email && u.email?.toLowerCase() === p.email.toLowerCase()) ||
              (p.full_name && (u.fullName?.toLowerCase() === p.full_name.toLowerCase() || u.full_name?.toLowerCase() === p.full_name.toLowerCase()))
          )
          const regPass = getRegisteredPassword(p.id, p.email, undefined, p.full_name)
          const resolvedPass = p.password || p.raw_password || regPass || matchedUser?.password || matchedUser?.raw_password || '123456'
          
          // Keep registry fresh
          if (p.id) registry[p.id] = resolvedPass
          if (p.email) registry[p.email.toLowerCase()] = resolvedPass

          return {
            ...p,
            email: p.email || matchedUser?.email || null,
            password: resolvedPass,
            raw_password: resolvedPass,
          }
        })

        try {
          localStorage.setItem('crm_passwords_registry', JSON.stringify(registry))
        } catch (e) {}

        return merged
      } catch (err) {
        console.warn('Could not load profiles from Firestore, loading from local staff:', err)
        const bans = await getAuthBansFromCloud()
        const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
          .filter((s: any) => !isUserMatchedInBans(s, bans).banned && !s.deleted_at && !s.is_deleted)
        const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
        return localStaff.map((ls: any) => {
          const matchedUser = localUsers.find((u: any) => u.id === ls.id)
          const regPass = getRegisteredPassword(ls.id, ls.email, undefined, ls.full_name)
          const resolvedPass = ls.password || ls.raw_password || regPass || matchedUser?.password || '123456'
          return {
            id: ls.id,
            full_name: ls.full_name,
            avatar_url: null,
            phone: ls.phone || null,
            email: ls.email || matchedUser?.email || null,
            password: resolvedPass,
            raw_password: resolvedPass,
            role: ls.role || 'manager',
            is_active: ls.is_active !== false,
            language: 'uz',
            created_at: ls.created_at || new Date().toISOString(),
            updated_at: ls.created_at || new Date().toISOString(),
          }
        }) as Profile[]
      }
    },
    staleTime: 5_000,
    refetchOnWindowFocus: true,
  })
}

export function useProfile(id: string) {
  return useQuery({
    queryKey: ['profiles', id],
    queryFn: async () => {
      try {
        const profileDoc = await getDoc(doc(db, 'profiles', id))
        if (profileDoc.exists()) {
          const data = profileDoc.data() as Profile
          const regPass = getRegisteredPassword(id, data.email)
          return {
            ...data,
            id: profileDoc.id,
            password: regPass || data.password || data.raw_password || '123456',
            raw_password: regPass || data.raw_password || data.password || '123456',
          } as Profile
        }
        return null
      } catch (err) {
        const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
        const found = localStaff.find((s: any) => s.id === id)
        if (found) {
          const regPass = getRegisteredPassword(id, found.email)
          return {
            ...found,
            password: regPass || found.password || found.raw_password || '123456',
            raw_password: regPass || found.raw_password || found.password || '123456',
          } as Profile
        }
        return null
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    enabled: !!id,
  })
}

export function useUpdateProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Profile> }) => {
      const newPass = data.password || data.raw_password
      const targetEmail = data.email?.toLowerCase().trim()

      // 1. Save in persistent password registry
      if (newPass) {
        saveRegisteredPassword(id, targetEmail, newPass, data.full_name)
      }

      // 2. Prepare clean sanitized Firestore data (no `undefined` fields)
      const firestoreData: Record<string, any> = {
        updated_at: new Date().toISOString(),
      }
      Object.entries(data).forEach(([key, val]) => {
        if (val !== undefined) {
          firestoreData[key] = val
        }
      })
      if (newPass) {
        firestoreData.password = newPass
        firestoreData.raw_password = newPass
      }
      if (targetEmail) {
        firestoreData.email = targetEmail
      }

      // Save to Firestore
      try {
        await setDoc(doc(db, 'profiles', id), firestoreData, { merge: true })

        // Synchronize cloud ban state if is_active was modified
        if (data.is_active === false) {
          await banUserInCloud({
            id,
            email: targetEmail,
            fullName: data.full_name,
            phone: data.phone,
            action: 'blocked',
          })
        } else if (data.is_active === true) {
          await unbanUserInCloud({
            id,
            email: targetEmail,
            fullName: data.full_name,
            phone: data.phone,
          })
        }
      } catch (err) {
        console.warn('Firestore setDoc profile error:', err)
      }

      // 3. Update in local staff
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      let staffMatched = false
      const updatedStaff = localStaff.map((s: any) => {
        if (
          s.id === id ||
          (targetEmail && s.email?.toLowerCase() === targetEmail) ||
          (data.full_name && s.full_name?.toLowerCase() === data.full_name.toLowerCase())
        ) {
          staffMatched = true
          return {
            ...s,
            ...firestoreData,
            password: newPass || s.password || '123456',
            raw_password: newPass || s.raw_password || '123456',
            updated_at: new Date().toISOString(),
          }
        }
        return s
      })
      if (!staffMatched && (data.full_name || targetEmail)) {
        updatedStaff.push({
          id,
          full_name: data.full_name || 'Xodim',
          email: targetEmail || null,
          role: data.role || 'manager',
          is_active: data.is_active !== false,
          phone: data.phone || null,
          password: newPass || '123456',
          raw_password: newPass || '123456',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
      }
      localStorage.setItem('crm_local_staff', JSON.stringify(updatedStaff))

      // 4. Update in local users (for authentication)
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      let userMatched = false
      const updatedUsers = localUsers.map((u: any) => {
        if (
          u.id === id ||
          (targetEmail && u.email?.toLowerCase() === targetEmail) ||
          (data.full_name && (u.fullName?.toLowerCase() === data.full_name.toLowerCase() || u.full_name?.toLowerCase() === data.full_name.toLowerCase()))
        ) {
          userMatched = true
          return {
            ...u,
            ...(data.is_active !== undefined ? { is_active: data.is_active } : {}),
            ...(data.role ? { role: data.role } : {}),
            ...(data.full_name ? { fullName: data.full_name, full_name: data.full_name } : {}),
            ...(targetEmail ? { email: targetEmail } : {}),
            ...(newPass ? { password: newPass, raw_password: newPass } : {}),
            ...(data.phone !== undefined ? { phone: data.phone } : {}),
          }
        }
        return u
      })
      if (!userMatched && (data.full_name || targetEmail)) {
        updatedUsers.push({
          id,
          email: targetEmail || `${id}@crm.local`,
          password: newPass || '123456',
          raw_password: newPass || '123456',
          fullName: data.full_name || 'Xodim',
          role: data.role || 'manager',
          phone: data.phone || null,
          is_active: data.is_active !== false,
        })
      }
      localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

      // 5. If the updated user is currently logged in in this browser, immediately update crm_local_profile
      try {
        const localProfStr = localStorage.getItem('crm_local_profile')
        if (localProfStr) {
          const localProf = JSON.parse(localProfStr)
          if (
            localProf.id === id ||
            (targetEmail && localProf.email?.toLowerCase() === targetEmail) ||
            (data.full_name && localProf.full_name?.toLowerCase() === data.full_name.toLowerCase())
          ) {
            const updatedActive = {
              ...localProf,
              ...firestoreData,
              ...(data.role ? { role: data.role } : {}),
            }
            localStorage.setItem('crm_local_profile', JSON.stringify(updatedActive))
          }
        }
      } catch (e) {}

      return {
        id,
        ...data,
        ...(newPass ? { password: newPass, raw_password: newPass } : {}),
        email: targetEmail || data.email,
      }
    },
    onSuccess: (updated) => {
      // Immediately update query cache so the UI reflects the new role and password without refresh
      qc.setQueryData(['profiles'], (old: Profile[] | undefined) => {
        if (!old) return []
        return old.map((p) => {
          if (
            p.id === updated.id ||
            (updated.email && p.email?.toLowerCase() === updated.email.toLowerCase()) ||
            (updated.full_name && p.full_name?.toLowerCase() === updated.full_name.toLowerCase())
          ) {
            const finalPass = updated.password || updated.raw_password || p.password || '123456'
            return {
              ...p,
              ...updated,
              password: finalPass,
              raw_password: finalPass,
            }
          }
          return p
        })
      })
      qc.setQueryData(['settings-staff-list'], (old: Profile[] | undefined) => {
        if (!old) return []
        return old.map((p) => {
          if (
            p.id === updated.id ||
            (updated.email && p.email?.toLowerCase() === updated.email.toLowerCase()) ||
            (updated.full_name && p.full_name?.toLowerCase() === updated.full_name.toLowerCase())
          ) {
            const finalPass = updated.password || updated.raw_password || p.password || '123456'
            return {
              ...p,
              ...updated,
              password: finalPass,
              raw_password: finalPass,
            }
          }
          return p
        })
      })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      qc.invalidateQueries({ queryKey: ['clients'] })
    },
  })
}

export function useDeleteProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      let targetEmail: string | undefined
      let targetName: string | undefined
      let targetPhone: string | undefined

      try {
        const snap = await getDoc(doc(db, 'profiles', id))
        if (snap.exists()) {
          const d = snap.data()
          targetEmail = d.email
          targetName = d.full_name || d.fullName
          targetPhone = d.phone
        }
      } catch (e) {}

      // Ban/delete permanently in cloud auth_bans & mark permanent tombstone in Firestore
      try {
        await banUserInCloud({
          id,
          email: targetEmail,
          fullName: targetName,
          phone: targetPhone,
          action: 'deleted',
        })
      } catch (err) {
        console.warn('Error recording deletion in cloud auth_bans:', err)
      }

      // Remove from local staff
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const filteredStaff = localStaff.filter((s: any) => s.id !== id && (!targetEmail || s.email?.toLowerCase() !== targetEmail.toLowerCase()))
      localStorage.setItem('crm_local_staff', JSON.stringify(filteredStaff))

      // Remove from local users
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const filteredUsers = localUsers.filter((u: any) => u.id !== id && (!targetEmail || u.email?.toLowerCase() !== targetEmail.toLowerCase()))
      localStorage.setItem('crm_local_users', JSON.stringify(filteredUsers))

      // Track deleted profile IDs so it never reappears
      const deletedIds = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
      if (!deletedIds.includes(id)) {
        deletedIds.push(id)
        localStorage.setItem('crm_deleted_user_ids', JSON.stringify(deletedIds))
      }

      return id
    },
    onSuccess: (deletedId) => {
      qc.setQueryData(['profiles'], (old: Profile[] | undefined) => {
        if (!old) return []
        return old.filter((p) => p.id !== deletedId)
      })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
  })
}
