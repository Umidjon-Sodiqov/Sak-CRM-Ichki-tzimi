import { useQuery } from '@tanstack/react-query'
import { collection, getDocs, query, orderBy, limit, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../lib/authAccessControl'
import { toSafeTimeMs } from '../lib/dateUtils'
import type { ActivityLog } from '../types'

export function useRecentActivity() {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isAdmin = isSuperAdminOrAdmin(profile, user?.email)

  return useQuery({
    queryKey: ['recent-activity', staffId, isAdmin],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      try {
        const logsRef = collection(db, 'activity_logs')
        if (isAdmin) {
          const q = query(logsRef, orderBy('created_at', 'desc'), limit(15))
          const snapshot = await getDocs(q)
          return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityLog))
        }
        const q = query(logsRef, where('user_id', '==', staffId))
        const snapshot = await getDocs(q)
        return snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as ActivityLog))
          .sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
          .slice(0, 15)
      } catch (err) {
        const localLogs = JSON.parse(localStorage.getItem('crm_local_activity') || '[]')
        return localLogs as ActivityLog[]
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}
