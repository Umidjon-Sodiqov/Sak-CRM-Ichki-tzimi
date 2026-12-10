import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { toSafeTimeMs } from '../lib/dateUtils'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../lib/authAccessControl'
import type { Notification } from '../types'

async function fetchScopedNotifications(
  staffId: string,
  authUid: string,
  isAdmin: boolean
): Promise<Notification[]> {
  const notifRef = collection(db, 'notifications')

  if (isAdmin) {
    try {
      const snap = await getDocs(query(notifRef, orderBy('created_at', 'desc'), limit(100)))
      return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Notification))
    } catch {
      const snap = await getDocs(query(notifRef, limit(100)))
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Notification))
      list.sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
      return list
    }
  }

  if (!staffId && !authUid) return []

  const queries = []
  if (staffId) {
    queries.push(getDocs(query(notifRef, where('user_id', '==', staffId), limit(100))))
  }
  if (authUid && authUid !== staffId) {
    queries.push(getDocs(query(notifRef, where('user_id', '==', authUid), limit(100))))
  }

  const snaps = await Promise.all(queries)
  const seen = new Set<string>()
  const list: Notification[] = []

  snaps.forEach((s) => {
    s.docs.forEach((d) => {
      if (!seen.has(d.id)) {
        seen.add(d.id)
        list.push({ id: d.id, ...d.data() } as Notification)
      }
    })
  })

  list.sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
  return list
}

export function useNotifications() {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const authUid = (user as any)?.uid || ''
  const isAdmin = isSuperAdminOrAdmin(profile, user?.email)

  return useQuery({
    queryKey: ['notifications', staffId, authUid, isAdmin],
    enabled: Boolean(user && profile && (staffId || authUid)),
    queryFn: async () => {
      return fetchScopedNotifications(staffId, authUid, isAdmin)
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}

export function useUnreadCount() {
  const { data: notifications = [], isLoading, error } = useNotifications()
  const count = notifications.filter((n) => n.is_read === false).length
  return {
    data: count,
    isLoading,
    error,
  }
}

export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const nowIso = new Date().toISOString()
      await updateDoc(doc(db, 'notifications', id), {
        is_read: true,
        read_at: nowIso,
      })
      return { id, read_at: nowIso }
    },
    onMutate: async (id: string) => {
      qc.setQueriesData<Notification[]>({ queryKey: ['notifications'] }, (prev) =>
        Array.isArray(prev)
          ? prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
          : prev
      )
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}

export function useMarkAllRead() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const authUid = (user as any)?.uid || ''
  const isAdmin = isSuperAdminOrAdmin(profile, user?.email)

  return useMutation({
    mutationFn: async () => {
      const nowIso = new Date().toISOString()
      const list = await fetchScopedNotifications(staffId, authUid, isAdmin)
      const unread = list.filter((n) => !n.is_read)
      await Promise.allSettled(
        unread.map((n) =>
          updateDoc(doc(db, 'notifications', n.id), {
            is_read: true,
            read_at: nowIso,
          })
        )
      )
    },
    onMutate: async () => {
      qc.setQueriesData<Notification[]>({ queryKey: ['notifications'] }, (prev) =>
        Array.isArray(prev) ? prev.map((n) => ({ ...n, is_read: true })) : prev
      )
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}
