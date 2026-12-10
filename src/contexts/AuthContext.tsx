import React, { createContext, useContext, useEffect, useState, useRef } from 'react'
import {
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  sendPasswordResetEmail,
  confirmPasswordReset,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth'
import {
  doc,
  getDoc,
  getDocs,
  collection,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { cloudSyncManager } from '../lib/syncManager'
import {
  getAuthBansFromCloud,
  isUserMatchedInBans,
  subscribeToAuthBans,
} from '../lib/authAccessControl'
import {
  clearBackendSession,
  establishBackendSessionFromFirebaseToken,
} from '../lib/paymentWorkflow'
import type { Profile } from '../types'
import toast from 'react-hot-toast'

const PRIMARY_SUPER_ADMIN_EMAIL = 'umidjonsodiqov550@gmail.com'

function sanitizeProfileData(id: string, rawData: Record<string, any>): Profile {
  const { password: _p, raw_password: _rp, ...safe } = rawData
  return { id, ...safe } as Profile
}

interface AuthContextType {
  user: (FirebaseUser & { id?: string }) | { uid: string; id: string; email?: string | null; displayName?: string | null } | any | null
  session: any
  profile: Profile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>
  claimFirstSuperAdmin: (email: string, password: string) => Promise<{ error: Error | null }>
  checkSuperAdminBootstrapNeeded: () => Promise<boolean>
  sendPasswordResetCode: (email: string) => Promise<{ error: Error | null }>
  resetPasswordWithCode: (email: string, code: string, password: string) => Promise<{ error: Error | null }>
  signOut: (reason?: string) => Promise<void>
  refreshProfile: () => Promise<void>
  updateProfile: (updates: Partial<Profile>) => Promise<{ error: Error | null }>
}

export const SESSION_MAX_DURATION_MS = 15 * 60 * 1000 // 15 minutes in ms

export function recordSessionLoginTime(): void {
  try {
    localStorage.setItem('crm_session_login_time', String(Date.now()))
  } catch {}
}

export function getSessionRemainingMs(): number {
  try {
    const loginTimeStr = localStorage.getItem('crm_session_login_time')
    if (!loginTimeStr) return SESSION_MAX_DURATION_MS
    const loginTime = parseInt(loginTimeStr, 10)
    if (isNaN(loginTime)) return 0
    const elapsed = Date.now() - loginTime
    return Math.max(0, SESSION_MAX_DURATION_MS - elapsed)
  } catch {
    return SESSION_MAX_DURATION_MS
  }
}

export function isSessionExpired(): boolean {
  try {
    const loginTimeStr = localStorage.getItem('crm_session_login_time')
    if (!loginTimeStr) {
      if (auth.currentUser) {
        recordSessionLoginTime()
        return false
      }
      return true
    }
    const loginTime = parseInt(loginTimeStr, 10)
    if (isNaN(loginTime)) return true
    return Date.now() - loginTime > SESSION_MAX_DURATION_MS
  } catch {
    return false
  }
}

export function clearSessionLoginTime(): void {
  try {
    localStorage.removeItem('crm_session_login_time')
  } catch {}
}

export function clearWelcomeSessionFlags(): void {
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith('crm_welcome_shown_'))
      .forEach((k) => sessionStorage.removeItem(k))
  } catch {}
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  const userRef = useRef<{ id?: string; email?: string; fullName?: string; phone?: string } | null>(null)
  useEffect(() => {
    userRef.current = {
      id: profile?.id || user?.uid || user?.id || undefined,
      email: user?.email || profile?.email || undefined,
      fullName: user?.displayName || profile?.full_name || undefined,
      phone: profile?.phone || undefined,
    }
  }, [user, profile])

  const fetchProfile = async (
    userId: string,
    email?: string | null,
    displayName?: string | null,
    emailVerified?: boolean
  ): Promise<Profile | null> => {
    const cleanEmail = (email || '').trim().toLowerCase()
    const isVerifiedSuperAdmin =
      Boolean(emailVerified) && cleanEmail === PRIMARY_SUPER_ADMIN_EMAIL

    // 0. Check bans and deleted registry (post-auth)
    if (!isVerifiedSuperAdmin) {
      const bans = await getAuthBansFromCloud()
      const isBanned = isUserMatchedInBans({ id: userId, email, fullName: displayName }, bans)
      if (isBanned.banned) {
        return null
      }

      try {
        const delSnap = await getDoc(doc(db, 'system_metadata', 'deleted_registry'))
        if (delSnap.exists()) {
          const dData = delSnap.data() as any
          const dIds: string[] = dData.ids || []
          const dEmails: string[] = dData.emails || []
          if (dIds.includes(userId) || (cleanEmail && dEmails.includes(cleanEmail))) {
            return null
          }
        }
      } catch {}
    }

    // 1. Check authoritative UID-keyed role doc first (maps Firebase Auth UID -> legacy profile_id)
    try {
      const roleSnap = await getDoc(doc(db, 'user_roles', userId))
      if (roleSnap.exists()) {
        const rData = roleSnap.data() as any
        if (rData.is_active !== true || rData.is_deleted === true) {
          return null
        }
        const linkedProfileId = String(rData.profile_id || userId).trim() || userId
        const profSnap = await getDoc(doc(db, 'profiles', linkedProfileId))
        if (profSnap.exists()) {
          const data = sanitizeProfileData(profSnap.id, profSnap.data() as Record<string, any>)
          if (data.is_active === false || data.deleted_at || data.is_deleted) {
            return null
          }
          setProfile(data)
          return data
        }
      }
    } catch (e) {
      console.warn('fetchProfile user_roles error:', e)
    }

    // 2. Fallback to Firestore profiles/{uid} (for newly created UID-keyed accounts)
    try {
      const profileDoc = await getDoc(doc(db, 'profiles', userId))
      if (profileDoc.exists()) {
        const data = sanitizeProfileData(profileDoc.id, profileDoc.data() as Record<string, any>)
        if (data.is_active === false || data.deleted_at || data.is_deleted) {
          return null
        }
        setProfile(data)
        return data
      }
    } catch (e) {
      console.warn('fetchProfile Firestore error:', e)
    }

    // 3. Verified Primary Super Admin auto-link (only when already authorized by verified email)
    // Note: superadmin@crm.local and all other Email/Password Super Admins are provisioned
    // administratively via scripts/bootstrap_super_admin.ts -> user_roles/{uid}, never self-escalated.
    if (isVerifiedSuperAdmin) {
      try {
        let resolvedProfile: Profile | null = null
        const qSnap = await getDocs(query(collection(db, 'profiles'), where('email', '==', cleanEmail)))
        if (!qSnap.empty) {
          const activeDoc = qSnap.docs.find((d) => {
            const data = d.data() as any
            return (
              data.role === 'super_admin' &&
              data.is_active !== false &&
              !data.deleted_at &&
              !data.is_deleted
            )
          })
          if (activeDoc) {
            resolvedProfile = sanitizeProfileData(activeDoc.id, activeDoc.data() as Record<string, any>)
          }
        }

        const nowIso = new Date().toISOString()
        if (!resolvedProfile) {
          resolvedProfile = {
            id: userId,
            full_name: 'Super Admin',
            avatar_url: null,
            phone: null,
            email: PRIMARY_SUPER_ADMIN_EMAIL,
            role: 'super_admin',
            is_active: true,
            language: 'uz',
            created_at: nowIso,
            updated_at: nowIso,
          }
          await setDoc(doc(db, 'profiles', userId), resolvedProfile, { merge: true }).catch(() => {})
        }

        await setDoc(
          doc(db, 'user_roles', userId),
          {
            uid: userId,
            profile_id: resolvedProfile.id,
            email: cleanEmail,
            role: 'super_admin',
            is_active: true,
            is_deleted: false,
            updated_at: nowIso,
          },
          { merge: true }
        ).catch(() => {})

        setProfile(resolvedProfile)
        return resolvedProfile
      } catch (e) {
        console.warn('Super Admin bootstrap link failed:', e)
      }
    }

    return null
  }

  const refreshProfile = async () => {
    if (user) {
      await fetchProfile(user.uid || user.id, user.email, user.displayName, user.emailVerified)
    }
  }

  // Strictly allowlist self-editable non-privileged profile fields
  const updateProfile = async (updates: Partial<Profile>) => {
    const activeId = profile?.id || user?.uid || user?.id
    if (!activeId || !auth.currentUser) {
      return { error: new Error('Foydalanuvchi tizimga kirmagan') }
    }

    const safeUpdates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }
    if (typeof updates.full_name === 'string' && updates.full_name.trim()) {
      safeUpdates.full_name = updates.full_name.trim().slice(0, 120)
    }
    if (updates.phone !== undefined) {
      safeUpdates.phone = updates.phone ? String(updates.phone).trim().slice(0, 40) : null
    }
    if (updates.avatar_url !== undefined) {
      safeUpdates.avatar_url = updates.avatar_url ? String(updates.avatar_url).slice(0, 2000) : null
    }
    if (typeof updates.language === 'string' && updates.language.trim()) {
      safeUpdates.language = updates.language.trim().slice(0, 20)
    }

    try {
      await updateDoc(doc(db, 'profiles', activeId), safeUpdates)
      setProfile((prev) => (prev ? ({ ...prev, ...safeUpdates } as Profile) : prev))
      return { error: null }
    } catch (err: any) {
      return { error: err instanceof Error ? err : new Error("Profilni yangilab bo'lmadi") }
    }
  }

  // Monitor realtime profile status (auto-logout immediately if blocked or deleted by Super Admin)
  useEffect(() => {
    if (!user || !auth.currentUser) return

    const targetDocId = profile?.id || user.uid || user.id
    if (!targetDocId) return

    const unsubscribeProfile = onSnapshot(
      doc(db, 'profiles', targetDocId),
      (docSnap) => {
        if (!docSnap.exists() || (docSnap.data() as any)?.is_deleted || (docSnap.data() as any)?.deleted_at) {
          if (!(user?.emailVerified && user?.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL)) {
            toast.error("Sizning hisobingiz administrator tomonidan tizimdan o'chirildi. Tizimdan chiqarildingiz.")
            signOut()
          }
          return
        }

        const data = sanitizeProfileData(docSnap.id, docSnap.data() as Record<string, any>)
        if (data.is_active === false) {
          toast.error("Sizning hisobingiz administrator tomonidan bloklangan. Tizimdan chiqarildingiz.")
          signOut()
        } else {
          setProfile((prev) => {
            if (prev && prev.role !== data.role) {
              toast(`Sizning tizimdagi rolingiz yangilandi: ${data.role}`, {
                icon: '🔄',
                duration: 4000,
              })
            }
            return data
          })
        }
      },
      () => {}
    )

    const unsubscribeBans = subscribeToAuthBans(
      () => userRef.current,
      (reason) => {
        toast.error(reason)
        signOut()
      }
    )

    const unsubscribeDeletedRegistry = onSnapshot(
      doc(db, 'system_metadata', 'deleted_registry'),
      (snap) => {
        if (!snap.exists()) return
        const d = snap.data() as any
        const u = userRef.current
        if (!u) return
        if (user?.emailVerified && u.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL) return

        const uId = u.id
        const uEmail = u.email?.toLowerCase().trim()
        const uPhone = (u.phone || '').replace(/\D/g, '')

        const ids: string[] = Array.isArray(d.ids) ? d.ids : []
        const emails: string[] = Array.isArray(d.emails)
          ? d.emails.map((e: string) => String(e || '').toLowerCase().trim())
          : []
        const phones: string[] = Array.isArray(d.phones) ? d.phones : []

        if (
          (uId && ids.includes(uId)) ||
          (uEmail && emails.includes(uEmail)) ||
          (uPhone && uPhone.length >= 7 && phones.some((p) => {
            const pd = String(p || '').replace(/\D/g, '')
            return pd.length >= 7 && (pd === uPhone || pd.endsWith(uPhone) || uPhone.endsWith(pd))
          }))
        ) {
          toast.error("Sizning hisobingiz administrator tomonidan tizimdan o'chirildi. Tizimdan chiqarildingiz.")
          signOut()
        }
      },
      () => {}
    )

    return () => {
      unsubscribeProfile()
      unsubscribeBans()
      unsubscribeDeletedRegistry()
    }
  }, [user?.uid, user?.id, user?.email, profile?.id])

  // Periodic 15-minute session check
  useEffect(() => {
    if (!user) return

    let warned1Min = false

    const verifySession = () => {
      const remainingMs = getSessionRemainingMs()
      const expired = isSessionExpired() || remainingMs <= 0
      if (expired) {
        toast.error("Login vaqti (15 daqiqa) tugadi. Iltimos, xavfsizlik uchun tizimga qaytadan kiring.", {
          id: 'session-expired-toast',
          duration: 6000,
        })
        signOut('session_expired')
      } else if (remainingMs <= 60_000 && !warned1Min) {
        warned1Min = true
        toast("Sessiya xavfsizligi: Tizimdan chiqishga 1 daqiqa qoldi.", {
          icon: '⏱️',
          id: 'session-warning-1m',
          duration: 5000,
        })
      }
    }

    const checkSessionInterval = setInterval(verifySession, 10_000)
    window.addEventListener('focus', verifySession)
    document.addEventListener('visibilitychange', verifySession)

    return () => {
      clearInterval(checkSessionInterval)
      window.removeEventListener('focus', verifySession)
      document.removeEventListener('visibilitychange', verifySession)
    }
  }, [user])

  // Authoritative Firebase Auth state observer — never trust spoofable localStorage sessions
  useEffect(() => {
    try {
      localStorage.removeItem('crm_local_session')
      localStorage.removeItem('crm_local_profile')
      localStorage.removeItem('crm_passwords_registry')
    } catch {}

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        if (isSessionExpired()) {
          toast.error("Login vaqti (15 daqiqa) tugadi. Iltimos, xavfsizlik uchun tizimga qaytadan kiring.")
          await fbSignOut(auth)
          clearSessionLoginTime()
          setUser(null)
          setProfile(null)
          setLoading(false)
          return
        }

        const prof = await fetchProfile(
          firebaseUser.uid,
          firebaseUser.email,
          firebaseUser.displayName,
          firebaseUser.emailVerified
        )

        if (!prof || prof.is_active === false || prof.deleted_at || prof.is_deleted) {
          toast.error("Sizning hisobingiz faol emas, bloklangan yoki Firebase Auth bilan bog'lanmagan.")
          await fbSignOut(auth)
          setUser(null)
          setProfile(null)
        } else {
          setUser(firebaseUser)
          firebaseUser
            .getIdToken()
            .then((t) => establishBackendSessionFromFirebaseToken(t))
            .catch(() => {})
          cloudSyncManager.syncAllToCloud().catch(() => {})
        }
      } else {
        setUser(null)
        setProfile(null)
      }
      setLoading(false)
    })

    return () => unsubscribe()
  }, [])

  const signIn = async (loginOrEmail: string, password: string) => {
    const cleanInput = (loginOrEmail || '').trim().toLowerCase()
    const cleanPassword = (password || '').trim()

    if (!cleanInput || !cleanPassword) {
      return { error: new Error("Login va parol kiritilishi shart.") }
    }

    const candidateEmails = cleanInput.includes('@')
      ? [cleanInput]
      : [`${cleanInput}@crm.uz`, `${cleanInput}@crm.local`]

    let signedInUser: FirebaseUser | null = null
    let lastError: any = null

    for (const emailCandidate of candidateEmails) {
      try {
        const cred = await signInWithEmailAndPassword(auth, emailCandidate, cleanPassword)
        signedInUser = cred.user
        break
      } catch (err: any) {
        lastError = err
      }
    }

    if (!signedInUser) {
      const code = lastError?.code || ''
      if (code === 'auth/too-many-requests') {
        return { error: new Error("Juda ko'p urinishlar. Biroz kuting va qaytadan urinib ko'ring.") }
      }
      if (code === 'auth/user-disabled') {
        return { error: new Error("Sizning hisobingiz bloklangan.") }
      }
      return { error: new Error("Login yoki parol noto'g'ri, yoki hisob Firebase Authentication'da faollashtirilmagan.") }
    }

    const prof = await fetchProfile(
      signedInUser.uid,
      signedInUser.email,
      signedInUser.displayName,
      signedInUser.emailVerified
    )

    if (!prof || prof.is_active === false || prof.deleted_at || prof.is_deleted) {
      await fbSignOut(auth)
      setUser(null)
      setProfile(null)
      clearSessionLoginTime()
      return {
        error: new Error("Sizning hisobingiz faol emas, bloklangan yoki tizimdagi roli biriktirilmagan."),
      }
    }

    clearWelcomeSessionFlags()
    recordSessionLoginTime()
    try {
      const idToken = await signedInUser.getIdToken()
      await establishBackendSessionFromFirebaseToken(idToken)
    } catch {}
    setUser(signedInUser)
    return { error: null }
  }

  const checkSuperAdminBootstrapNeeded = async (): Promise<boolean> => {
    // Never run unauthenticated reads against /user_roles; initial Super Admin
    // provisioning is performed administratively via scripts/bootstrap_super_admin.ts
    // or Firebase Console before deploying locked security rules.
    if (!auth.currentUser) return false
    try {
      const snap = await getDoc(doc(db, 'user_roles', auth.currentUser.uid))
      return !snap.exists()
    } catch {
      return false
    }
  }

  const claimFirstSuperAdmin = async (_email: string, _password: string) => {
    return {
      error: new Error(
        "Super Admin hisobi faqat tizim administratori tomonidan Firebase Console yoki scripts/bootstrap_super_admin.ts orqali bog'lanadi."
      ),
    }
  }

  const sendPasswordResetCode = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { error: new Error("To'g'ri email manzilini kiriting.") }
    }
    if (cleanEmail.endsWith('.local') || cleanEmail.endsWith('@crm.uz')) {
      return {
        error: new Error("Ichki CRM loginlari (@crm.uz / @crm.local) pochta orqali tiklanmaydi."),
      }
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail)
      return { error: null }
    } catch (err: any) {
      return { error: new Error(err?.message || "Parolni tiklash xatini yuborib bo'lmadi.") }
    }
  }

  const resetPasswordWithCode = async (_email: string, code: string, newPassword: string) => {
    const cleanCode = code.trim()

    if (!cleanCode || cleanCode.length < 6) {
      return { error: new Error("Parolni tiklash kodi noto'g'ri yoki kiritilmagan.") }
    }
    if (!newPassword || newPassword.length < 6) {
      return { error: new Error("Yangi parol kamida 6 ta belgidan iborat bo'lishi kerak.") }
    }

    try {
      await confirmPasswordReset(auth, cleanCode, newPassword)
      return { error: null }
    } catch (err: any) {
      return {
        error: new Error(err?.message || "Tasdiqlash kodi yaroqsiz yoki muddati o'tgan."),
      }
    }
  }

  const signOut = async (_reason?: string) => {
    try {
      localStorage.removeItem('crm_local_session')
      localStorage.removeItem('crm_local_profile')
      localStorage.removeItem('crm_passwords_registry')
      sessionStorage.removeItem('crm_last_route')
      clearSessionLoginTime()
      clearWelcomeSessionFlags()
    } catch {}

    clearBackendSession().catch(() => {})

    setUser(null)
    setProfile(null)
    setLoading(false)

    try {
      await fbSignOut(auth)
    } catch (e) {
      console.warn('Signout failed:', e)
    }

    if (window.location.pathname !== '/' && window.location.pathname !== '/index.html') {
      window.location.replace('/#/auth')
    } else {
      window.location.hash = '#/auth'
    }
  }

  const session = user ? { access_token: 'firebase_token_active', user } : null

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        signIn,
        claimFirstSuperAdmin,
        checkSuperAdminBootstrapNeeded,
        sendPasswordResetCode,
        resetPasswordWithCode,
        signOut,
        refreshProfile,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
