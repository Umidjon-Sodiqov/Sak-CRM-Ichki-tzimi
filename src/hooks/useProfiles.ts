import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { Profile } from '../types'

export function useProfiles() {
  return useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const deletedIds: string[] = JSON.parse(localStorage.getItem('crm_deleted_user_ids') || '[]')
      try {
        const snapshot = await getDocs(collection(db, 'profiles'))
        const list: Profile[] = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...d.data(),
          } as Profile))
          .filter((p) => !deletedIds.includes(p.id))

        const localUsers = (JSON.parse(localStorage.getItem('crm_local_users') || '[]') as any[])
          .filter((u) => !deletedIds.includes(u.id))
        const localStaff = (JSON.parse(localStorage.getItem('crm_local_staff') || '[]') as any[])
          .filter((s) => !deletedIds.includes(s.id))
        
        // Enrich Firestore profiles with passwords if available locally
        const merged = list.map((p) => {
          const matchedUser = localUsers.find((u: any) => u.id === p.id || (p.email && u.email?.toLowerCase() === p.email.toLowerCase()))
          return {
            ...p,
            email: p.email || matchedUser?.email || null,
            password: p.password || p.raw_password || matchedUser?.password || null,
            raw_password: p.raw_password || p.password || matchedUser?.password || null,
          }
        })

        // Also add any staff that only exists locally
        localStaff.forEach((ls: any) => {
          const existingIdx = merged.findIndex((m) => m.id === ls.id)
          const matchedUser = localUsers.find((u: any) => u.id === ls.id || (ls.email && u.email?.toLowerCase() === ls.email.toLowerCase()))
          if (existingIdx === -1) {
            merged.push({
              id: ls.id,
              full_name: ls.full_name,
              avatar_url: null,
              phone: ls.phone || null,
              email: ls.email || matchedUser?.email || null,
              password: ls.password || matchedUser?.password || null,
              raw_password: ls.raw_password || ls.password || matchedUser?.password || null,
              role: ls.role || 'manager',
              is_active: ls.is_active !== false,
              language: 'uz',
              created_at: ls.created_at || new Date().toISOString(),
              updated_at: ls.created_at || new Date().toISOString(),
            })
          }
        })

        // Add local users if not in list
        localUsers.forEach((lu: any) => {
          const existingIdx = merged.findIndex((m) => m.id === lu.id || (lu.email && m.email?.toLowerCase() === lu.email.toLowerCase()))
          if (existingIdx === -1) {
            merged.push({
              id: lu.id || `user_${Date.now()}`,
              full_name: lu.fullName || lu.email?.split('@')[0] || 'Xodim',
              avatar_url: null,
              phone: lu.phone || null,
              email: lu.email,
              password: lu.password,
              raw_password: lu.password,
              role: lu.role || 'manager',
              is_active: lu.is_active !== false,
              language: 'uz',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
          }
        })

        return merged
      } catch (err) {
        console.warn('Could not load profiles from Firestore, loading from local staff:', err)
        const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
        const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
        return localStaff.map((ls: any) => {
          const matchedUser = localUsers.find((u: any) => u.id === ls.id)
          return {
            id: ls.id,
            full_name: ls.full_name,
            avatar_url: null,
            phone: ls.phone || null,
            email: ls.email || matchedUser?.email || null,
            password: ls.password || matchedUser?.password || null,
            raw_password: ls.raw_password || ls.password || matchedUser?.password || null,
            role: ls.role || 'manager',
            is_active: ls.is_active !== false,
            language: 'uz',
            created_at: ls.created_at || new Date().toISOString(),
            updated_at: ls.created_at || new Date().toISOString(),
          }
        }) as Profile[]
      }
    },
  })
}

export function useProfile(id: string) {
  return useQuery({
    queryKey: ['profiles', id],
    queryFn: async () => {
      try {
        const profileDoc = await getDoc(doc(db, 'profiles', id))
        if (profileDoc.exists()) {
          return { id: profileDoc.id, ...profileDoc.data() } as Profile
        }
        return null
      } catch (err) {
        const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
        const found = localStaff.find((s: any) => s.id === id)
        return (found || null) as Profile | null
      }
    },
    enabled: !!id,
  })
}

export function useUpdateProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Profile> }) => {
      try {
        await setDoc(
          doc(db, 'profiles', id),
          {
            ...data,
            updated_at: new Date().toISOString(),
          },
          { merge: true }
        )
      } catch (err) {
        console.warn('Firestore setDoc profile error:', err)
      }

      // Update in local staff
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const updatedStaff = localStaff.map((s: any) =>
        s.id === id ? { ...s, ...data, updated_at: new Date().toISOString() } : s
      )
      localStorage.setItem('crm_local_staff', JSON.stringify(updatedStaff))

      // Update in local users (for is_active status & passwords)
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const updatedUsers = localUsers.map((u: any) =>
        u.id === id
          ? {
              ...u,
              ...(data.is_active !== undefined ? { is_active: data.is_active } : {}),
              ...(data.role ? { role: data.role } : {}),
              ...(data.full_name ? { fullName: data.full_name, full_name: data.full_name } : {}),
              ...(data.email ? { email: data.email } : {}),
              ...(data.password ? { password: data.password } : {}),
              ...(data.raw_password ? { raw_password: data.raw_password, password: data.raw_password } : {}),
              ...(data.phone !== undefined ? { phone: data.phone } : {}),
            }
          : u
      )
      localStorage.setItem('crm_local_users', JSON.stringify(updatedUsers))

      return { id, ...data }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['profiles'] })
      qc.invalidateQueries({ queryKey: ['staff'] })
    },
  })
}

export function useDeleteProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      try {
        await deleteDoc(doc(db, 'profiles', id))
      } catch (err) {
        console.warn('Firestore delete profile error:', err)
      }

      // Remove from local staff
      const localStaff = JSON.parse(localStorage.getItem('crm_local_staff') || '[]')
      const filteredStaff = localStaff.filter((s: any) => s.id !== id)
      localStorage.setItem('crm_local_staff', JSON.stringify(filteredStaff))

      // Remove from local users
      const localUsers = JSON.parse(localStorage.getItem('crm_local_users') || '[]')
      const filteredUsers = localUsers.filter((u: any) => u.id !== id)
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
    },
  })
}
