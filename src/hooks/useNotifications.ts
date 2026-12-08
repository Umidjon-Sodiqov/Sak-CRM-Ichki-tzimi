import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  updateDoc,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { toSafeTimeMs } from '../lib/dateUtils'
import type { Notification } from '../types'

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      try {
        const snap = await getDocs(collection(db, 'notifications'))
        const list: Notification[] = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        } as Notification))

        list.sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
        localStorage.setItem('crm_local_notifications', JSON.stringify(list))
        return list
      } catch (e) {
        const local = JSON.parse(localStorage.getItem('crm_local_notifications') || '[]')
        return local as Notification[]
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

export function useUnreadCount() {
  return useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: async () => {
      try {
        const snap = await getDocs(collection(db, 'notifications'))
        const unread = snap.docs.filter((d) => d.data().is_read === false).length
        return unread
      } catch (e) {
        const local: Notification[] = JSON.parse(localStorage.getItem('crm_local_notifications') || '[]')
        return local.filter((n) => !n.is_read).length
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      try {
        await updateDoc(doc(db, 'notifications', id), { is_read: true })
      } catch (e) {}

      const local = JSON.parse(localStorage.getItem('crm_local_notifications') || '[]')
      const updated = local.map((n: any) => (n.id === id ? { ...n, is_read: true } : n))
      localStorage.setItem('crm_local_notifications', JSON.stringify(updated))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}

export function useMarkAllRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      try {
        const snap = await getDocs(collection(db, 'notifications'))
        for (const d of snap.docs) {
          if (!d.data().is_read) {
            await updateDoc(doc(db, 'notifications', d.id), { is_read: true })
          }
        }
      } catch (e) {}

      const local = JSON.parse(localStorage.getItem('crm_local_notifications') || '[]')
      const updated = local.map((n: any) => ({ ...n, is_read: true }))
      localStorage.setItem('crm_local_notifications', JSON.stringify(updated))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}
