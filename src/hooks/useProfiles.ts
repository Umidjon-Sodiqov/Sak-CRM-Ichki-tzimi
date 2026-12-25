import { useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { deleteApp, initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  initializeAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import {
  collection,
  doc,
  getDocs,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  addDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { useAuth } from '../contexts/AuthContext'
import firebaseConfig from '../../firebase-applet-config.json'
import {
  getAuthBansFromCloud,
  banUserInCloud,
  unbanUserInCloud,
  isSuperAdminOrAdmin,
} from '../lib/authAccessControl'
import { isValidMigrationEmail } from '../lib/managerMigration'
import { assertSystemTimeValidForWrite } from '../lib/systemTimeValidation'
import { filterVisibleProfiles } from '../components/managers/managerTypes'
import type { Profile, UserRole, UserRoleMapping } from '../types'

export function isValidAuthEmail(email?: string | null): boolean {
  return isValidMigrationEmail(email)
}

export function formatFirebaseAuthError(code?: string): string {
  switch (code) {
    case 'auth/email-already-in-use':
    case 'EMAIL_EXISTS':
      return "Ushbu email bilan Firebase Authentication foydalanuvchisi allaqachon mavjud."
    case 'auth/invalid-email':
    case 'INVALID_EMAIL':
      return "Email formati noto'g'ri (masalan: ism@crm.uz ko'rinishida bo'lishi kerak)."
    case 'auth/weak-password':
    case 'WEAK_PASSWORD':
    case 'WEAK_PASSWORD : Password should be at least 6 characters':
      return "Parol kamida 6 ta belgidan iborat bo'lishi kerak."
    case 'auth/operation-not-allowed':
    case 'OPERATION_NOT_ALLOWED':
      return "Firebase Authentication Email/Password provayderi yoqilmagan."
    case 'auth/network-request-failed':
      return "Firebase Authentication serveri bilan tarmoq aloqasi uzildi. Qayta urinib ko'ring."
    case 'auth/too-many-requests':
      return "Juda ko'p urinish. Bir necha daqiqadan so'ng qayta urinib ko'ring."
    default:
      return code || 'FIREBASE_SIGNUP_FAILED'
  }
}

// Create or verify an existing Firebase Authentication user via an isolated secondary Firebase App
// with inMemoryPersistence so the active Super Admin primary Firebase session is NEVER replaced or interrupted.
export async function provisionFirebaseAuthUser(
  email: string,
  password: string
): Promise<{ uid: string | null; reusedExisting?: boolean; error?: string; code?: string }> {
  const cleanEmail = email.trim().toLowerCase()
  const cleanPass = password.trim()

  if (!isValidAuthEmail(cleanEmail)) {
    return {
      uid: null,
      code: 'auth/invalid-email',
      error: formatFirebaseAuthError('auth/invalid-email'),
    }
  }
  if (cleanPass.length < 6) {
    return {
      uid: null,
      code: 'auth/weak-password',
      error: formatFirebaseAuthError('auth/weak-password'),
    }
  }

  const secondaryAppName = `sak-create-staff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const secondaryApp = initializeApp(firebaseConfig, secondaryAppName)
  const secondaryAuth = initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  })

  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, cleanPass)
    const uid = credential.user?.uid || null
    if (!uid) {
      return {
        uid: null,
        code: 'FIREBASE_SIGNUP_FAILED',
        error: "Hisob UID si qaytmadi.",
      }
    }
    return { uid, reusedExisting: false }
  } catch (err: any) {
    const code = typeof err?.code === 'string' ? err.code : 'FIREBASE_SIGNUP_FAILED'
    if (code === 'auth/email-already-in-use') {
      try {
        const existingCred = await signInWithEmailAndPassword(secondaryAuth, cleanEmail, cleanPass)
        const existingUid = existingCred.user?.uid || null
        if (existingUid) {
          return { uid: existingUid, reusedExisting: true }
        }
      } catch (signInErr: any) {
        const signInCode = typeof signInErr?.code === 'string' ? signInErr.code : code
        if (
          signInCode === 'auth/invalid-credential' ||
          signInCode === 'auth/wrong-password' ||
          signInCode === 'auth/invalid-login-credentials'
        ) {
          return {
            uid: null,
            code: signInCode,
            error:
              "Ushbu email tizimda allaqachon mavjud, ammo kiritilgan parol mos kelmadi. Mavjud hisobning amaldagi parolini kiriting (yoki UID orqali ulang).",
          }
        }
        return {
          uid: null,
          code: signInCode,
          error: formatFirebaseAuthError(signInCode),
        }
      }
    }
    return {
      uid: null,
      code,
      error: formatFirebaseAuthError(code),
    }
  } finally {
    try {
      await signOut(secondaryAuth)
    } catch {}
    try {
      await deleteApp(secondaryApp)
    } catch {}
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

let sharedRolesUnsub: (() => void) | null = null
let sharedRolesCount = 0
let sharedRolesKey = ''

let sharedProfilesUnsub: (() => void) | null = null
let sharedProfilesCount = 0
let sharedProfilesKey = ''

export function useUserRoleMappings() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  const canListRoles = isSuperAdminOrAdmin(profile, user?.email)
  const uid = (user as any)?.uid || ''

  useEffect(() => {
    if (!uid || !canListRoles) return
    const key = `${uid}:roles`
    if (sharedRolesUnsub && sharedRolesKey !== key) {
      sharedRolesUnsub()
      sharedRolesUnsub = null
      sharedRolesCount = 0
    }
    sharedRolesCount += 1
    if (sharedRolesCount === 1) {
      sharedRolesKey = key
      let isFirst = true
      sharedRolesUnsub = onSnapshot(
        collection(db, 'user_roles'),
        () => {
          if (isFirst) {
            isFirst = false
            return
          }
          qc.invalidateQueries({ queryKey: ['user_roles'] })
        },
        () => {}
      )
    }
    return () => {
      sharedRolesCount = Math.max(0, sharedRolesCount - 1)
      if (sharedRolesCount === 0 && sharedRolesUnsub) {
        sharedRolesUnsub()
        sharedRolesUnsub = null
        sharedRolesKey = ''
      }
    }
  }, [qc, uid, canListRoles])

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
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}

export function useProfiles() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  const canListAllProfiles = isSuperAdminOrAdmin(profile, user?.email)
  const selfProfileId = profile?.id || (user as any)?.uid || null
  const uid = (user as any)?.uid || ''

  // Scrub legacy plaintext password storage if present from older builds
  useEffect(() => {
    try {
      localStorage.removeItem('crm_passwords_registry')
    } catch {}
  }, [])

  // Deduplicated shared realtime synchronization: at most 1 Firestore listener app-wide
  useEffect(() => {
    if (!uid) return
    const scopeKey = canListAllProfiles ? `${uid}:all` : selfProfileId ? `${uid}:${selfProfileId}` : ''
    if (!scopeKey) return

    if (sharedProfilesUnsub && sharedProfilesKey !== scopeKey) {
      sharedProfilesUnsub()
      sharedProfilesUnsub = null
      sharedProfilesCount = 0
    }

    sharedProfilesCount += 1
    if (sharedProfilesCount === 1) {
      sharedProfilesKey = scopeKey
      let isFirst = true
      if (canListAllProfiles) {
        sharedProfilesUnsub = onSnapshot(
          collection(db, 'profiles'),
          () => {
            if (isFirst) {
              isFirst = false
              return
            }
            qc.invalidateQueries({ queryKey: ['profiles'] })
            qc.invalidateQueries({ queryKey: ['staff'] })
            qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
          },
          () => {}
        )
      } else if (selfProfileId) {
        sharedProfilesUnsub = onSnapshot(
          doc(db, 'profiles', selfProfileId),
          () => {
            if (isFirst) {
              isFirst = false
              return
            }
            qc.invalidateQueries({ queryKey: ['profiles'] })
          },
          () => {}
        )
      }
    }

    return () => {
      sharedProfilesCount = Math.max(0, sharedProfilesCount - 1)
      if (sharedProfilesCount === 0 && sharedProfilesUnsub) {
        sharedProfilesUnsub()
        sharedProfilesUnsub = null
        sharedProfilesKey = ''
      }
    }
  }, [qc, uid, canListAllProfiles, selfProfileId])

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
        const rawProfiles: Profile[] = snapshot.docs.map((d) => {
          const raw = d.data() as Record<string, any>
          const { password: _p, raw_password: _rp, ...safeData } = raw
          return {
            id: d.id,
            ...safeData,
          } as Profile
        })
        const list = filterVisibleProfiles(rawProfiles, bans, deletedIds)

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
      const { serverIso: nowIso } = await assertSystemTimeValidForWrite('updateProfile')
      const targetEmail = data.email?.toLowerCase().trim()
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
      qc.setQueriesData<Profile[]>({ queryKey: ['profiles'] }, (old) =>
        Array.isArray(old)
          ? old.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
          : old
      )
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['user_roles'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      qc.invalidateQueries({ queryKey: ['clients'] })
    },
  })
}

export function useCreateProfile() {
  const qc = useQueryClient()
  const { user, profile: currentProfile } = useAuth()

  return useMutation({
    mutationFn: async (params: {
      full_name: string
      email: string
      password: string
      phone?: string
      role: UserRole
    }): Promise<{ profile: Profile; roleMapping: UserRoleMapping }> => {
      if (!auth.currentUser) {
        throw new Error("Super Admin Firebase sessiyasi topilmadi. Qayta tizimga kiring.")
      }
      await assertSystemTimeValidForWrite('createProfile')

      const fullName = params.full_name.trim()
      const cleanPassword = params.password.trim()
      const normalizedEmail = params.email.includes('@')
        ? params.email.trim().toLowerCase()
        : `${params.email.trim().toLowerCase()}@crm.uz`
      const cleanPhone = params.phone?.trim() || null

      if (!fullName || !normalizedEmail || !cleanPassword) {
        throw new Error("Barcha majburiy maydonlarni to'ldiring")
      }
      if (cleanPassword.length < 6) {
        throw new Error("Parol kamida 6 ta belgidan iborat bo'lishi kerak")
      }
      if (!isValidAuthEmail(normalizedEmail)) {
        throw new Error("Email formati noto'g'ri (masalan: sardor@crm.uz ko'rinishida kiriting)")
      }

      // 1. Check Firestore BEFORE creating a Firebase Auth user to prevent duplicate/orphan accounts
      const [existingRolesSnap, allProfilesSnap] = await Promise.all([
        getDocs(query(collection(db, 'user_roles'), where('email', '==', normalizedEmail))),
        getDocs(collection(db, 'profiles')),
      ])

      const activeConflictingRole = existingRolesSnap.docs.find((d) => {
        const r = d.data() as Record<string, unknown>
        return r.is_deleted !== true
      })
      if (activeConflictingRole) {
        throw new Error(
          `Ushbu email (${normalizedEmail}) allaqachon tizimda (user_roles) ro'yxatdan o'tgan.`
        )
      }

      const activeDuplicateProfile = allProfilesSnap.docs.find((d) => {
        const p = d.data() as Record<string, unknown>
        if (p.is_deleted === true || Boolean(p.deleted_at)) return false
        return String(p.email || '').trim().toLowerCase() === normalizedEmail
      })
      if (activeDuplicateProfile) {
        throw new Error(
          `Ushbu email (${normalizedEmail}) bilan faol xodim profili allaqachon mavjud.`
        )
      }

      // 2. Provision Firebase Auth user in isolated secondary app (never replaces Super Admin session)
      const provisioned = await provisionFirebaseAuthUser(normalizedEmail, cleanPassword)
      if (!provisioned.uid) {
        throw new Error(provisioned.error || "Firebase Auth foydalanuvchisi yaratilmadi")
      }
      const authUserId = provisioned.uid
      const nowIso = new Date().toISOString()
      const welcomeUntilIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

      const profileDocPayload = {
        full_name: fullName,
        role: params.role,
        phone: cleanPhone,
        email: normalizedEmail,
        is_active: true,
        is_deleted: false,
        deleted_at: null,
        language: 'uz' as const,
        welcome_until: welcomeUntilIso,
        created_at: nowIso,
        updated_at: nowIso,
      }

      // 3. Persist authoritative profile & user_roles documents to Firestore
      try {
        await setDoc(doc(db, 'profiles', authUserId), profileDocPayload)
        await syncUserRoleDoc({
          uid: authUserId,
          profileId: authUserId,
          email: normalizedEmail,
          role: params.role,
          isActive: true,
          isDeleted: false,
        })
      } catch (writeErr: any) {
        const code = String(writeErr?.code || '')
        if (code === 'permission-denied') {
          throw new Error(
            "Firestore ruxsati rad etildi: Faqat faol Super Admin yangi xodim qo'sha oladi. Firebase Auth hisobi yaratildi, ammo Firestore profili saqlanmadi."
          )
        }
        throw new Error(
          writeErr?.message ||
            "Firestore ga xodim profilini yozishda xatolik yuz berdi."
        )
      }

      // 4. Verify BOTH documents genuinely exist on Firestore server before reporting success
      const [verifiedProfileSnap, verifiedRoleSnap] = await Promise.all([
        getDocFromServer(doc(db, 'profiles', authUserId)),
        getDocFromServer(doc(db, 'user_roles', authUserId)),
      ])
      if (!verifiedProfileSnap.exists() || !verifiedRoleSnap.exists()) {
        throw new Error(
          "Xodim ma'lumotlari Firestore serverida tasdiqlanmadi. Iltimos, sahifani yangilab tekshiring."
        )
      }

      const verifiedProfile: Profile = {
        id: verifiedProfileSnap.id,
        ...(verifiedProfileSnap.data() as Omit<Profile, 'id'>),
      }
      const verifiedRole: UserRoleMapping = {
        ...(verifiedRoleSnap.data() as UserRoleMapping),
        uid: verifiedRoleSnap.id,
      }

      // 4b. Clear any stale ban / deleted_registry entries for this email/UID so login succeeds immediately
      try {
        await unbanUserInCloud({
          id: authUserId,
          email: normalizedEmail,
          fullName,
          phone: cleanPhone,
          clearCollateralPrefixEntries: true,
        })
      } catch {}

      // 5. Audit log (best-effort; never blocks an already-verified creation)
      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: currentProfile?.id || user?.uid || '',
          action: 'create',
          entity_type: 'user',
          entity_id: authUserId,
          description: `Super Admin yangi xodim qo'shdi: ${fullName} (${params.role})`,
          created_at: nowIso,
        })
      } catch {}

      return { profile: verifiedProfile, roleMapping: verifiedRole }
    },
    onSuccess: ({ profile: createdProfile, roleMapping }) => {
      qc.setQueriesData<Profile[]>({ queryKey: ['profiles'] }, (old) => {
        if (!Array.isArray(old)) return [createdProfile]
        const withoutDup = old.filter((p) => p.id !== createdProfile.id)
        return [createdProfile, ...withoutDup]
      })
      qc.setQueriesData<UserRoleMapping[]>({ queryKey: ['user_roles'] }, (old) => {
        if (!Array.isArray(old)) return [roleMapping]
        const withoutDup = old.filter((r) => r.uid !== roleMapping.uid)
        return [roleMapping, ...withoutDup]
      })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['user_roles'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
      qc.invalidateQueries({ queryKey: ['settings-staff-list'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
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
      tempPassword?: string
      existingAuthUid?: string
      deactivateDuplicates?: boolean
    }) => {
      const {
        targetProfile,
        email,
        tempPassword = '',
        existingAuthUid = '',
        deactivateDuplicates = false,
      } = params
      const cleanEmail = email.trim().toLowerCase()
      const cleanPass = tempPassword.trim()
      const cleanManualUid = existingAuthUid.trim()

      await assertSystemTimeValidForWrite('linkLegacyProfileToAuth')

      if (targetProfile.is_deleted || targetProfile.deleted_at || targetProfile.is_active === false) {
        throw new Error("Faqat faol holatdagi (o'chirilmagan va bloklanmagan) xodimni ulash mumkin.")
      }
      if (!isValidAuthEmail(cleanEmail)) {
        throw new Error("Email noto'g'ri formatda. Masalan: ism@crm.uz ko'rinishida kiriting.")
      }
      if (!cleanManualUid && cleanPass.length < 6) {
        throw new Error("Parol kamida 6 ta belgidan iborat bo'lishi kerak (yoki mavjud UID kiriting).")
      }
      if (cleanManualUid && !/^[a-zA-Z0-9_.-]{4,128}$/.test(cleanManualUid)) {
        throw new Error("UID formati noto'g'ri.")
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
      if (activeExisting && (!cleanManualUid || activeExisting.id === cleanManualUid)) {
        // Ensure profile is active & not blocked in auth_bans/deleted_registry even if role doc already exists
        await unbanUserInCloud({
          id: targetProfile.id,
          email: cleanEmail,
          fullName: targetProfile.full_name,
          phone: targetProfile.phone,
          clearCollateralPrefixEntries: true,
        })
        return {
          uid: activeExisting.id,
          profileId: targetProfile.id,
          email: cleanEmail,
          reusedExisting: true,
        }
      }

      const conflictingEmailRole = existingRolesByEmail.docs.find((d) => {
        const r = d.data() as any
        return r.is_deleted !== true && String(r.profile_id || '').trim() !== targetProfile.id
      })
      if (conflictingEmailRole) {
        throw new Error("Ushbu email boshqa profil bilan user_roles da bog'langan. Qo'lda tekshiring.")
      }

      const duplicateProfiles = allProfilesSnap.docs.filter((d) => {
        if (d.id === targetProfile.id) return false
        const p = d.data() as any
        if (p.is_deleted === true || Boolean(p.deleted_at)) return false
        return String(p.email || '').trim().toLowerCase() === cleanEmail
      })
      if (duplicateProfiles.length > 0 && !deactivateDuplicates) {
        throw new Error(
          `Ushbu email (${cleanEmail}) boshqa faol profil (${duplicateProfiles[0].id}) bilan takrorlangan. Dublikatni nofaol qilish bandini belgilab qayta urinib ko'ring.`
        )
      }

      let resolvedUid = cleanManualUid
      let reusedExisting = Boolean(cleanManualUid)

      if (cleanManualUid) {
        const manualRoleSnap = await getDoc(doc(db, 'user_roles', cleanManualUid))
        if (manualRoleSnap.exists()) {
          const rData = manualRoleSnap.data() as Record<string, unknown>
          const linkedPid = String(rData.profile_id || '').trim()
          const linkedEmail = String(rData.email || '').trim().toLowerCase()
          if (
            linkedPid &&
            linkedPid !== targetProfile.id &&
            rData.is_active === true &&
            rData.is_deleted !== true &&
            linkedEmail &&
            linkedEmail !== cleanEmail
          ) {
            throw new Error(
              `Ushbu UID (${cleanManualUid}) allaqachon boshqa faol xodim (${linkedEmail}) bilan bog'langan.`
            )
          }
        }
      } else {
        const provisioned = await provisionFirebaseAuthUser(cleanEmail, cleanPass)
        if (!provisioned.uid) {
          throw new Error(provisioned.error || "Hisob yaratilmadi yoki tasdiqlanmadi.")
        }
        resolvedUid = provisioned.uid
        reusedExisting = Boolean(provisioned.reusedExisting)
      }

      const nowIso = new Date().toISOString()

      // Soft-deactivate duplicate unlinked profiles with the same email WITHOUT banning the shared email
      if (duplicateProfiles.length > 0 && deactivateDuplicates) {
        for (const dupDoc of duplicateProfiles) {
          await setDoc(
            doc(db, 'profiles', dupDoc.id),
            {
              is_active: false,
              is_deleted: true,
              deleted_at: nowIso,
              updated_at: nowIso,
            },
            { merge: true }
          )
        }
      }

      // Link Auth UID to exact legacy profile_id without altering historical records
      await syncUserRoleDoc({
        uid: resolvedUid,
        profileId: targetProfile.id,
        email: cleanEmail,
        role: targetProfile.role,
        isActive: true,
        isDeleted: false,
      })

      await setDoc(
        doc(db, 'profiles', targetProfile.id),
        {
          email: cleanEmail,
          is_active: true,
          is_deleted: false,
          deleted_at: null,
          blocked_at: null,
          updated_at: nowIso,
        },
        { merge: true }
      )

      // Remove any stale bans or deleted_registry entries blocking this email/profile from signing in
      await unbanUserInCloud({
        id: targetProfile.id,
        email: cleanEmail,
        fullName: targetProfile.full_name,
        phone: targetProfile.phone,
        clearCollateralPrefixEntries: true,
      })

      // Verify server-side persistence before reporting success
      const [verifiedProfileSnap, verifiedRoleSnap] = await Promise.all([
        getDocFromServer(doc(db, 'profiles', targetProfile.id)).catch(() =>
          getDoc(doc(db, 'profiles', targetProfile.id))
        ),
        getDocFromServer(doc(db, 'user_roles', resolvedUid)).catch(() =>
          getDoc(doc(db, 'user_roles', resolvedUid))
        ),
      ])
      if (!verifiedProfileSnap.exists() || !verifiedRoleSnap.exists()) {
        throw new Error("Bog'lanish bazada tasdiqlanmadi. Sahifani yangilab qayta urinib ko'ring.")
      }

      try {
        await addDoc(collection(db, 'activity_logs'), {
          user_id: profile?.id || user?.uid || '',
          manager_id: targetProfile.id,
          action: 'migrate_auth',
          entity_type: 'user',
          entity_id: targetProfile.id,
          description: `Super Admin ${targetProfile.full_name} (${cleanEmail}) profilini bazaga uladi (profile_id saqlandi)`,
          created_at: nowIso,
        })
      } catch {}

      return {
        uid: resolvedUid,
        profileId: targetProfile.id,
        email: cleanEmail,
        reusedExisting,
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
      await assertSystemTimeValidForWrite('deleteProfile')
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

        // Prevent deleting a duplicate profile from banning a shared email that still belongs to another active profile
        if (targetEmail) {
          const normalizedEmail = targetEmail.trim().toLowerCase()
          const allProfilesSnap = await getDocs(collection(db, 'profiles'))
          const hasOtherActiveWithSameEmail = allProfilesSnap.docs.some((otherDoc) => {
            if (otherDoc.id === id) return false
            const p = otherDoc.data() as Record<string, unknown>
            if (p.is_deleted === true || Boolean(p.deleted_at)) return false
            return String(p.email || '').trim().toLowerCase() === normalizedEmail
          })
          if (hasOtherActiveWithSameEmail) {
            targetEmail = undefined
          }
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
