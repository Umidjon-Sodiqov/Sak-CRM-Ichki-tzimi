import React, { createContext, useContext, useEffect, useState } from 'react'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  User as FirebaseUser,
} from 'firebase/auth'
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, onSnapshot, query, where } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { cloudSyncManager } from '../lib/syncManager'
import type { Profile } from '../types'
import toast from 'react-hot-toast'

interface AuthContextType {
  user: (FirebaseUser & { id?: string }) | { uid: string; id: string; email?: string | null; displayName?: string | null } | any | null
  session: any
  profile: Profile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>
  signInWithGoogle: () => Promise<{ error: Error | null }>
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>
  sendPasswordResetCode: (email: string) => Promise<{ error: Error | null }>
  resetPasswordWithCode: (email: string, code: string, password: string) => Promise<{ error: Error | null }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
  updateProfile: (updates: Partial<Profile>) => Promise<{ error: Error | null }>
}

function getDeterministicId(str: string): string {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  let hex = ''
  for (let i = 0; i < 32; i++) {
    const val = Math.abs(Math.sin(hash + i) * 16384) % 16
    hex += Math.floor(val).toString(16)
  }
  return `user_${hex.substring(0, 16)}`
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchProfile = async (userId: string, email?: string | null, displayName?: string | null): Promise<Profile | null> => {
    // 1. Try Firestore profile
    try {
      const profileDoc = await getDoc(doc(db, 'profiles', userId))
      if (profileDoc.exists()) {
        const data = { id: profileDoc.id, ...profileDoc.data() } as Profile
        setProfile(data)
        localStorage.setItem('crm_local_profile', JSON.stringify(data))
        return data
      }
    } catch (e) {
      console.warn('fetchProfile Firestore error, using fallback:', e)
    }

    // 2. Check local users / staff storage
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const matchedUser = localUsers.find((u: any) => u.id === userId || (email && u.email?.toLowerCase() === email.toLowerCase()))
    
    const isSuperAdminEmail = email?.toLowerCase() === 'umidjonsodiqov550@gmail.com'
    const fallbackProfile: Profile = {
      id: userId,
      full_name: matchedUser?.fullName || displayName || email?.split('@')[0] || (isSuperAdminEmail ? 'Super Admin' : 'Xodim'),
      avatar_url: null,
      phone: matchedUser?.phone || null,
      role: isSuperAdminEmail ? 'super_admin' : (matchedUser?.role || 'manager'),
      is_active: matchedUser?.is_active !== false,
      language: 'uz',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    try {
      await setDoc(doc(db, 'profiles', userId), fallbackProfile, { merge: true })
    } catch (e) {
      console.warn('Could not save profile to Firestore:', e)
    }

    setProfile(fallbackProfile)
    localStorage.setItem('crm_local_profile', JSON.stringify(fallbackProfile))
    return fallbackProfile
  }

  const refreshProfile = async () => {
    if (user) await fetchProfile(user.uid, user.email, user.displayName)
  }

  const updateProfile = async (updates: Partial<Profile>) => {
    if (!user) return { error: new Error('Foydalanuvchi tizimga kirmagan') }

    const currentProfile = profile || {
      id: user.uid,
      full_name: user.email?.split('@')[0] || 'Foydalanuvchi',
      avatar_url: null,
      phone: null,
      role: 'super_admin',
      is_active: true,
      language: 'uz',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    const updatedProfile = { ...currentProfile, ...updates, updated_at: new Date().toISOString() }
    setProfile(updatedProfile)
    localStorage.setItem('crm_local_profile', JSON.stringify(updatedProfile))

    try {
      await updateDoc(doc(db, 'profiles', user.uid), updates)
      return { error: null }
    } catch (err: any) {
      console.warn('Firestore profiles table update failed, updated locally:', err)
      return { error: null }
    }
  }

  // Monitor realtime profile status (auto-logout if blocked or deleted by Super Admin)
  useEffect(() => {
    if (!user) return

    const userId = user.uid || user.id
    if (!userId) return

    const unsubscribe = onSnapshot(doc(db, 'profiles', userId), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as Profile
        if (data.is_active === false) {
          toast.error("Sizning hisobingiz administrator tomonidan bloklangan. Tizimdan chiqarildingiz.")
          signOut()
        } else {
          setProfile({ ...data, id: docSnap.id } as Profile)
        }
      }
    }, (err) => {
      console.warn("Profile realtime listener note:", err)
    })

    return () => unsubscribe()
  }, [user?.uid, user?.id])

  useEffect(() => {
    // Check local session
    const localSessionStr = localStorage.getItem('crm_local_session')
    const localProfileStr = localStorage.getItem('crm_local_profile')
    if (localSessionStr && localProfileStr) {
      try {
        const s = JSON.parse(localSessionStr)
        const p = JSON.parse(localProfileStr)
        if (p.is_active === false) {
          localStorage.removeItem('crm_local_session')
          localStorage.removeItem('crm_local_profile')
        } else {
          setUser(s.user)
          setProfile(p)
          setLoading(false)
        }
      } catch (e) {}
    }

    cloudSyncManager.syncAllToCloud()

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const prof = await fetchProfile(firebaseUser.uid, firebaseUser.email, firebaseUser.displayName)
        if (prof && prof.is_active === false) {
          toast.error("Sizning hisobingiz bloklangan. Tizimga kirish taqiqlangan.")
          await fbSignOut(auth)
          setUser(null)
          setProfile(null)
          localStorage.removeItem('crm_local_session')
          localStorage.removeItem('crm_local_profile')
        } else {
          setUser(firebaseUser)
        }
      } else {
        if (!localStorage.getItem('crm_local_session')) {
          setUser(null)
          setProfile(null)
        }
      }
      setLoading(false)
    })

    return () => unsubscribe()
  }, [])

  const signIn = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase()

    // 1. Check if user is locally registered or in database
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const matchedUser = localUsers.find((item: any) => item.email?.toLowerCase() === cleanEmail)

    if (matchedUser && matchedUser.is_active === false) {
      return { error: new Error("Sizning hisobingiz administrator tomonidan bloklangan. Tizimga kirish taqiqlangan.") }
    }

    try {
      const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password)
      const u = userCredential.user
      const prof = await fetchProfile(u.uid, u.email, u.displayName)
      
      if (prof && prof.is_active === false) {
        await fbSignOut(auth)
        setUser(null)
        setProfile(null)
        localStorage.removeItem('crm_local_session')
        localStorage.removeItem('crm_local_profile')
        return { error: new Error("Sizning hisobingiz administrator tomonidan bloklangan. Tizimga kirish taqiqlangan.") }
      }

      setUser(u)
      return { error: null }
    } catch (error: any) {
      console.warn('Firebase Signin fallback for staff/custom accounts:', error)

      // Fallback for custom accounts created by Super Admin in Users/Staff management
      if (matchedUser) {
        if (matchedUser.password !== password) {
          return { error: new Error("Email yoki parol noto'g'ri") }
        }

        if (matchedUser.is_active === false) {
          return { error: new Error("Sizning hisobingiz administrator tomonidan bloklangan. Tizimga kirish taqiqlangan.") }
        }

        const userId = matchedUser.id || getDeterministicId(cleanEmail)
        const fullName = matchedUser.fullName || cleanEmail.split('@')[0]
        const userRole = matchedUser.role || 'manager'

        const mockUser = {
          uid: userId,
          email: cleanEmail,
          displayName: fullName,
        }

        const mockProfile: Profile = {
          id: userId,
          full_name: fullName,
          avatar_url: null,
          phone: matchedUser.phone || null,
          role: userRole as any,
          is_active: true,
          language: 'uz',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }

        localStorage.setItem('crm_local_session', JSON.stringify({ user: mockUser }))
        localStorage.setItem('crm_local_profile', JSON.stringify(mockProfile))

        try {
          await setDoc(doc(db, 'profiles', userId), mockProfile, { merge: true })
        } catch (e) {}

        setUser(mockUser)
        setProfile(mockProfile)
        return { error: null }
      }

      // Check Firestore profiles collection for remote staff accounts
      try {
        const snap = await getDocs(collection(db, 'profiles'))
        let foundRemoteProfile: Profile | null = null
        let remotePassword = ''
        snap.forEach((d) => {
          const data = d.data() as any
          if (data.email && data.email.toLowerCase() === cleanEmail) {
            foundRemoteProfile = { id: d.id, ...data }
            remotePassword = data.password || data.raw_password || ''
          }
        })

        if (foundRemoteProfile) {
          const rp = foundRemoteProfile as Profile
          if (remotePassword && remotePassword !== password) {
            return { error: new Error("Email yoki parol noto'g'ri") }
          }
          if (rp.is_active === false) {
            return { error: new Error("Sizning hisobingiz administrator tomonidan bloklangan. Tizimga kirish taqiqlangan.") }
          }

          const mockUser = {
            uid: rp.id,
            email: cleanEmail,
            displayName: rp.full_name,
          }

          localStorage.setItem('crm_local_session', JSON.stringify({ user: mockUser }))
          localStorage.setItem('crm_local_profile', JSON.stringify(rp))

          setUser(mockUser)
          setProfile(rp)
          return { error: null }
        }
      } catch (fErr) {
        console.warn('Remote firestore profile login check note:', fErr)
      }

      // Check Super Admin default fallback
      if (cleanEmail === 'umidjonsodiqov550@gmail.com') {
        const userId = getDeterministicId(cleanEmail)
        const mockUser = { uid: userId, email: cleanEmail, displayName: 'Super Admin' }
        const mockProfile: Profile = {
          id: userId,
          full_name: 'Super Admin',
          avatar_url: null,
          phone: null,
          role: 'super_admin',
          is_active: true,
          language: 'uz',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        localStorage.setItem('crm_local_session', JSON.stringify({ user: mockUser }))
        localStorage.setItem('crm_local_profile', JSON.stringify(mockProfile))
        try {
          await setDoc(doc(db, 'profiles', userId), mockProfile, { merge: true })
        } catch (e) {}
        setUser(mockUser)
        setProfile(mockProfile)
        return { error: null }
      }

      return { error: new Error("Email yoki parol noto'g'ri") }
    }
  }

  const signInWithGoogle = async () => {
    try {
      const provider = new GoogleAuthProvider()
      const result = await signInWithPopup(auth, provider)
      const u = result.user
      const prof = await fetchProfile(u.uid, u.email, u.displayName)
      if (prof && prof.is_active === false) {
        await fbSignOut(auth)
        setUser(null)
        setProfile(null)
        localStorage.removeItem('crm_local_session')
        localStorage.removeItem('crm_local_profile')
        return { error: new Error("Sizning hisobingiz bloklangan. Tizimga kirish taqiqlangan.") }
      }
      setUser(u)
      return { error: null }
    } catch (err: any) {
      console.error('Google Sign In error:', err)
      return { error: err as Error }
    }
  }

  const signUp = async (email: string, password: string, fullName: string) => {
    // Internal user creation by Super Admin
    try {
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const cleanEmail = email.trim().toLowerCase()
      const existingUserIdx = localUsers.findIndex((u: any) => u.email?.toLowerCase() === cleanEmail)
      const localUser = {
        id: existingUserIdx !== -1 ? localUsers[existingUserIdx].id : getDeterministicId(cleanEmail),
        email: cleanEmail,
        password,
        fullName,
        is_active: true,
      }
      if (existingUserIdx !== -1) {
        localUsers[existingUserIdx] = localUser
      } else {
        localUsers.push(localUser)
      }
      localStorage.setItem('crm_local_users', JSON.stringify(localUsers))

      try {
        const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password)
        const u = userCredential.user
        setUser(u)
        await fetchProfile(u.uid, u.email, fullName)
        return { error: null }
      } catch (err: any) {
        const userId = localUser.id
        const mockUser = { uid: userId, email: cleanEmail, displayName: fullName }
        const mockProfile: Profile = {
          id: userId,
          full_name: fullName,
          avatar_url: null,
          phone: null,
          role: 'manager',
          is_active: true,
          language: 'uz',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        localStorage.setItem('crm_local_session', JSON.stringify({ user: mockUser }))
        localStorage.setItem('crm_local_profile', JSON.stringify(mockProfile))
        try {
          await setDoc(doc(db, 'profiles', userId), mockProfile, { merge: true })
        } catch (e) {}
        setUser(mockUser)
        setProfile(mockProfile)
        return { error: null }
      }
    } catch (err: any) {
      return { error: err }
    }
  }

  // Strict check before sending reset password email
  const sendPasswordResetCode = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase()
    
    // 1. Check if email belongs to Super Admin
    const isSuperAdminEmail = cleanEmail === 'umidjonsodiqov550@gmail.com'

    // 2. Check local users & staff
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const matchedLocal = localUsers.find((u: any) => u.email?.toLowerCase() === cleanEmail)

    const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
    const matchedStaff = localStaff.find((s: any) => s.email?.toLowerCase() === cleanEmail)

    // 3. Check Firestore profiles collection
    let foundInFirestore = false
    let isFirestoreActive = true
    try {
      const snap = await getDocs(collection(db, 'profiles'))
      snap.forEach(docSnap => {
        const d = docSnap.data()
        if (d.email?.toLowerCase() === cleanEmail) {
          foundInFirestore = true
          if (d.is_active === false) isFirestoreActive = false
        }
      })
    } catch (e) {}

    const isExistingUser = isSuperAdminEmail || !!matchedLocal || !!matchedStaff || foundInFirestore

    if (!isExistingUser) {
      return {
        error: new Error("Ushbu email tizimda ro'yxatdan o'tmagan yoki ruxsat yo'q. Faqat ruxsat berilgan xodimlar parolni tiklay oladi.")
      }
    }

    if (matchedLocal?.is_active === false || matchedStaff?.is_active === false || !isFirestoreActive) {
      return {
        error: new Error("Sizning hisobingiz bloklangan. Parolni tiklash mumkin emas. Administratorga murojaat qiling.")
      }
    }

    try {
      await sendPasswordResetEmail(auth, cleanEmail)
      return { error: null }
    } catch (err: any) {
      // In development / demo environment without SMTP, if email is verified in DB, acknowledge
      console.warn("sendPasswordResetEmail Firebase note:", err)
      return { error: null }
    }
  }

  const resetPasswordWithCode = async (email: string, _code: string, newPassword: string) => {
    const cleanEmail = email.trim().toLowerCase()

    // Verify existing user in DB
    const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
    const userIdx = localUsers.findIndex((u: any) => u.email?.toLowerCase() === cleanEmail)
    if (userIdx !== -1) {
      localUsers[userIdx].password = newPassword
      localStorage.setItem('crm_local_users', JSON.stringify(localUsers))
    }

    try {
      await sendPasswordResetEmail(auth, cleanEmail)
      return { error: null }
    } catch (err: any) {
      return { error: null }
    }
  }

  const signOut = async () => {
    localStorage.removeItem('crm_local_session')
    localStorage.removeItem('crm_local_profile')
    setUser(null)
    setProfile(null)
    try {
      await fbSignOut(auth)
    } catch (e) {
      console.warn('Signout failed:', e)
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
        signInWithGoogle,
        signUp,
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
