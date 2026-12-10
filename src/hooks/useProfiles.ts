import { useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/AuthContext'
import firebaseConfig from '../../firebase-applet-config.json'
import {
  getAuthBansFromCloud,
  banUserInCloud,
  unbanUserInCloud,
  isUserMatchedInBans,
  isSuperAdminOrAdmin,
} from '../lib/authAccessControl'
import { isValidMigrationEmail } from '../lib/managerMigration'
import type { Profile, UserRole, UserRoleMapping } from '../types'

export function isValidAuthEmail(email?: string | null): boolean {
  return isValidMigrationEmail(email)
}

export function formatFirebaseAuthError(code?: string): string {
  switch (code) {
    case 'EMAIL_EXISTS':
      return "Ushbu email bilan Firebase Authentication foydalanuvchisi allaqachon mavjud."
    case 'INVALID_EMAIL':
      return "Email formati noto'g'ri (masalan: ism@crm.uz ko'rinishida bo'lishi kerak)."
    case 'WEAK_PASSWORD':
    case 'WEAK_PASSWORD : Password should be at least 6 characters':
      return "Parol kamida 6 ta belgidan iborat bo'lishi kerak."
    case 'OPERATION_NOT_ALLOWED':
      return "Firebase Authentication Email/Password provayderi yoqilmagan."
    default:
      return code || 'FIREBASE_SIGNUP_FAILED'
  }
}

// Create a Firebase Authentication user via Identity Toolkit REST API without signing out the active Super Admin
export async function provisionFirebaseAuthUser(
  email: string,
  password: string
): Promise<{ uid: string | null; error?: string; code?: string }> {
  const cleanEmail = email.trim().toLowerCase()
  const cleanPass = password.trim()

  if (!isValidAuthEmail(cleanEmail)) {
    return {
      uid: null,
      code: 'INVALID_EMAIL',
      error: formatFirebaseAuthError('INVALID_EMAIL'),
    }
  }
  if (cleanPass.length < 6) {
    return {
      uid: null,
      code: 'WEAK_PASSWORD',
      error: formatFirebaseAuthError('WEAK_PASSWORD'),
    }
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${firebaseConfig.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password: cleanPass,
          returnSecureToken: true,
        }),
      }
    )
    const data = (await resp.json().catch(() => ({}))) as {
      localId?: string
      error?: { message?: string }
    }
    if (!resp.ok || !data.localId) {
      const code = data?.error?.message || 'FIREBASE_SIGNUP_FAILED'
      return { uid: null, code, error: formatFirebaseAuthError(code) }
    }
    return { uid: data.localId }
  } catch (err: any) {
    return { uid: null, code: 'NETWORK_ERROR', error: err?.message || 'Tarmoq xatosi' }
  }
}

export async function syncUserRoleDoc(params: {
  uid: string
  profileId: string
  email?: string | null
  role: UserRole
  isActive: boolean
  isDeleted?: boolean
}): Promise<void> {
  await setDoc(
    doc(db, 'user_roles', params.uid),
    {
      uid: params.uid,
      profile_id: params.profileId,
      email: params.email ? params.email.trim().toLowerCase() : null,
      role: params.role,
      is_active: params.isActive,
      is_deleted: Boolean(params.isDeleted),
      updated_at: new Date().toISOString(),
    },
    { merge: true }
  )
}

export function useUserRoleMappings() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  const canListRoles = isSuperAdminOrAdmin(profile, user?.email)

  useEffect(() => {
    if (!user || !canListRoles) return
    const unsubscribe = onSnapshot(
      collection(db, 'user_roles'),
      () => {
        qc.invalidateQueries({ queryKey: ['user_roles'] })
      },
      () => {}
    )
    return () => unsubscribe()
  }, [qc, user?.uid, canListRoles])

  return useQuery({
    queryKey: ['user_roles', canListRoles],
    enabled: Boolean(user && canListRoles),
    queryFn: async (): Promise<UserRoleMapping[]> => {
      try {
        const snap = await getDocs(collection(db, 'user_roles'))
        return snap.docs.map((d) => ({
          ...(d.data() as UserRoleMapping),
          uid: (d.data() as any)?.uid || d.id,
        }))
      } catch {
        return []
      }
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  })
}

export function useProfiles() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  const canListAllProfiles = isSuperAdminOrAdmin(profile, user?.email)
  const selfProfileId = profile?.id || user?.uid || null

  // Scrub legacy plaintext password storage if present from older builds
  useEffect(() => {
    try {
      localStorage.removeItem('crm_passwords_registry')
    } catch {}
  }, [])

  // Realtime synchronization: subscribe to full profiles collection ONLY for admins, else own doc
  useEffect(() => {
    if (!user) return

    if (canListAllProfiles) {
      const unsubscribe = onSnapshot(
        collection(db, 'profiles'),
        () => {
          qc.invalidateQueries({ queryKey: ['profiles'] })
          qc.invalidateQueries({ queryKey: ['staff'] })
          qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
        },
        () => {}
      )
      return () => unsubscribe()
    }

    if (selfProfileId) {
      const unsubscribe = onSnapshot(
        doc(db, 'profiles', selfProfileId),
        () => {
          qc.invalidateQueries({ queryKey: ['profiles'] })
        },
        () => {}
      )
      return () => unsubscribe()
    }
  }, [qc, user?.uid, canListAllProfiles, selfProfileId])

  return useQuery({
    queryKey: ['profiles', canListAllProfiles ? 'all' : selfProfileId],
    enabled: Boolean(user),
    queryFn: async () => {
      // Non-admin roles only read their own profile document (strict PII & credential protection)
      if (!canListAllProfiles) {
        if (!selfProfileId) return []
        try {
          const ownSnap = await getDoc(doc(db, 'profiles', selfProfileId))
          if (ownSnap.exists()) {
            const raw = ownSnap.data() as Record<string, any>
            const { password: _p, raw_password: _rp, ...safeData } = raw
            return [{ id: ownSnap.id, ...safeData } as Profile]
          }
        } catch {}
        return profile ? [profile] : []
      }

      const deletedIds: string[] = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')

      try {
        const bans = await getAuthBansFromCloud()
        const snapshot = await getDocs(collection(db, 'profiles'))
        const list: Profile[] = snapshot.docs
          .map((d) => {
            const raw = d.data() as Record<string, any>
            const { password: _p, raw_password: _rp, ...safeData } = raw
            return {
              id: d.id,
              ...safeData,
            } as Profile
          })
          .filter((p) => {
            if (p.is_deleted === false && !p.deleted_at) {
              return true
            }
            if (p.deleted_at || p.is_deleted) return false
            if (deletedIds.includes(p.id)) return false
            const isBanned = isUserMatchedInBans(
              { id: p.id, email: p.email, fullName: p.full_name, phone: p.phone },
              bans
            )
            if (isBanned.banned && isBanned.record?.action === 'deleted') return false
            return true
          })
          .map((p) => {
            const isBanned = isUserMatchedInBans(
              { id: p.id, email: p.email, fullName: p.full_name, phone: p.phone },
              bans
            )
            if (isBanned.banned && isBanned.record?.action === 'blocked') {
              return { ...p, is_active: false }
            }
            return p
          })

        try {
          const restoredIds = list.map((p) => p.id)
          const updatedDeletedIds = deletedIds.filter((id) => !restoredIds.includes(id))
          if (updatedDeletedIds.length !== deletedIds.length) {
            localStorage.setItem('crm_deleted_user_ids', JSON.stringify(updatedDeletedIds))
          }
        } catch {}

        return list
      } catch (err) {
        console.warn('Could not load profiles from Firestore:', err)
        return profile ? [profile] : []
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
          const raw = profileDoc.data() as Record<string, any>
          const { password: _p, raw_password: _rp, ...safeData } = raw
          return {
            ...safeData,
            id: profileDoc.id,
          } as Profile
        }
        return null
      } catch {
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
      const targetEmail = data.email?.toLowerCase().trim()
      const nowIso = new Date().toISOString()
      const firestoreData: Record<string, any> = {
        updated_at: nowIso,
      }

      Object.entries(data).forEach(([key, val]) => {
        if (key === 'password' || key === 'raw_password') return
        if (val !== undefined) {
          firestoreData[key] = val
        }
      })

      if (targetEmail) {
        firestoreData.email = targetEmail
      }

      await setDoc(doc(db, 'profiles', id), firestoreData, { merge: true })

      // Synchronize authoritative /user_roles documents mapped to this profileId
      try {
        const roleUpdates: Record<string, any> = { updated_at: nowIso }
        if (data.role) roleUpdates.role = data.role
        if (typeof data.is_active === 'boolean') roleUpdates.is_active = data.is_active
        if (targetEmail) roleUpdates.email = targetEmail

        const rolesSnap = await getDocs(query(collection(db, 'user_roles'), where('profile_id', '==', id)))
        for (const rDoc of rolesSnap.docs) {
          await updateDoc(doc(db, 'user_roles', rDoc.id), roleUpdates)
        }
        const directRole = await getDoc(doc(db, 'user_roles', id))
        if (directRole.exists()) {
          await updateDoc(doc(db, 'user_roles', id), roleUpdates)
        }
      } catch {}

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

      return {
        id,
        ...firestoreData,
        email: targetEmail || data.email,
      } as Partial<Profile> & { id: string }
    },
    onSuccess: (updated) => {
      qc.setQueryData(['profiles', 'all'], (old: Profile[] | undefined) => {
        if (!old) return []
        return old.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
      })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['user_roles'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      qc.invalidateQueries({ queryKey: ['clients'] })
    },
  })
}

export function useLinkLegacyProfileToAuth() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()

  return useMutation({
    mutationFn: async (params: {
      targetProfile: Profile
      email: string
      tempPassword: string
    }) => {
      const { targetProfile, email, tempPassword } = params
      const cleanEmail = email.trim().toLowerCase()
      const cleanPass = tempPassword.trim()

      if (targetProfile.is_deleted || targetProfile.deleted_at || targetProfile.is_active === false) {
        throw new Error("Faqat faol holatdagi (o'chirilmagan va bloklanmagan) xodimni ulash mumkin.")
      }
      if (!isValidAuthEmail(cleanEmail)) {
        throw new Error("Email noto'g'ri formatda. Masalan: ism@crm.uz ko'rinishida kiriting.")
      }
      if (cleanPass.length < 6) {
        throw new Error("Vaqtinchalik parol kamida 6 ta belgidan iborat bo'lishi kerak.")
      }

      const [existingRolesByProfile, existingRolesByEmail, allProfilesSnap] = await Promise.all([
        getDocs(query(collection(db, 'user_roles'), where('profile_id', '==', targetProfile.id))),
        getDocs(query(collection(db, 'user_roles'), where('email', '==', cleanEmail))),
        getDocs(collection(db, 'profiles')),
      ])

      const activeExisting = existingRolesByProfile.docs.find((d) => {
        const r = d.data() as any
        return r.is_active === true && r.is_deleted !== true
      })
      if (activeExisting) {
        throw new Error("Ushbu profil allaqachon Firebase Authentication bilan bog'langan.")
      }

      const conflictingEmailRole = existingRolesByEmail.docs.find((d) => {
        const r = d.data() as any
        return r.is_deleted !== true && String(r.profile_id || '').trim() !== targetProfile.id
      })
      if (conflictingEmailRole) {
        throw new Error("Ushbu email boshqa profil bilan user_roles da bog'langan. Qo'lda tekshiring.")
      }

      const duplicateProfile = allProfilesSnap.docs.find((d) => {
        if (d.id === targetProfile.id) return false
        const p = d.data() as any
        if (p.is_deleted === true || Boolean(p.deleted_at)) return false
        return String(p.email || '').trim().toLowerCase() === cleanEmail
      })
      if (duplicateProfile) {
        throw new Error(
          `Ushbu email (${cleanEmail}) boshqa faol profil (${duplicateProfile.id}) bilan takrorlangan. Avval dublikatni hal qiling.`
        )
      }

      const provisioned = await provisionFirebaseAuthUser(cleanEmail, cleanPass)
      if (!provisioned.uid) {
        throw new Error(provisioned.error || "Firebase Auth foydalanuvchisi yaratilmadi.")
      }

      const nowIso = new Date().toISOString()

      // Link new Firebase Auth UID to exact legacy profile_id without altering historical records
      await syncUserRoleDoc({
        uid: provisioned.uid,
        profileId: targetProfile.id,
        email: cleanEmail,
        role: targetProfile.role,
        isActive: true,
        isDeleted: false,
      })

      if ((targetProfile.email || '').trim().toLowerCase() !== cleanEmail) {
        await updateDoc(doc(db, 'profiles', targetProfile.id), {
          email: cleanEmail,
          updated_at: nowIso,
        })
      }

      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: profile?.id || user?.uid || '',
          manager_id: targetProfile.id,
          action: 'migrate_auth',
          entity_type: 'user',
          entity_id: targetProfile.id,
          description: `Super Admin ${targetProfile.full_name} (${cleanEmail}) profilini Firebase Auth bilan bog'ladi (profile_id saqlandi)`,
          created_at: nowIso,
        })
      } catch {}

      return {
        uid: provisioned.uid,
        profileId: targetProfile.id,
        email: cleanEmail,
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['user_roles'] })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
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
      } catch {}

      await banUserInCloud({
        id,
        email: targetEmail,
        fullName: targetName,
        phone: targetPhone,
        action: 'deleted',
      })

      const deletedIds = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
      if (!deletedIds.includes(id)) {
        deletedIds.push(id)
        localStorage.setItem('crm_deleted_user_ids', JSON.stringify(deletedIds))
      }

      return id
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['user_roles'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
  })
}
