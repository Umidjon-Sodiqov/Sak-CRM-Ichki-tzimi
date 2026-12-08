import { useQuery } from '@tanstack/react-query'
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { ActivityLog } from '../types'

export function useRecentActivity() {
  return useQuery({
    queryKey: ['recent-activity'],
    queryFn: async () => {
      try {
        const logsRef = collection(db, 'activity_logs')
        const q = query(logsRef, orderBy('created_at', 'desc'), limit(15))
        const snapshot = await getDocs(q)
        return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityLog))
      } catch (err) {
        const localLogs = JSON.parse(localStorage.getItem('crm_local_activity') || '[]')
        return localLogs as ActivityLog[]
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}
