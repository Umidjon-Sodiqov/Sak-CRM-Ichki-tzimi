import { useQuery } from '@tanstack/react-query'
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { startOfDay, endOfDay, addDays } from 'date-fns'
import type { DashboardStats, Client, Task, ActivityLog } from '../types'

export function useDashboardStats() {
  return useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: async (): Promise<DashboardStats> => {
      try {
        const clientsSnap = await getDocs(collection(db, 'clients'))
        const tasksSnap = await getDocs(collection(db, 'tasks'))
        const profilesSnap = await getDocs(collection(db, 'profiles'))

        const clients: Client[] = clientsSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Client))
          .filter((c) => !c.deleted_at)

        const tasks: Task[] = tasksSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Task))
          .filter((t) => !t.deleted_at)

        const profiles = profilesSnap.docs.map((d) => d.data()).filter((p: any) => p.is_active !== false)

        const now = new Date()
        const in3Days = addDays(now, 3).toISOString()
        const nowIso = now.toISOString()

        const total_clients = clients.length
        const active_clients = clients.filter((c) => c.status === 'active').length
        const expiring_soon = clients.filter(
          (c) => c.end_time && c.end_time <= in3Days && c.end_time >= nowIso
        ).length

        const total_tasks = tasks.length
        const pending_tasks = tasks.filter((t) => t.status === 'new' || t.status === 'in_progress').length
        const overdue_tasks = tasks.filter((t) => t.status === 'overdue').length
        const total_users = Math.max(profiles.length, 1)

        return {
          total_clients,
          active_clients,
          expiring_soon,
          total_tasks,
          pending_tasks,
          overdue_tasks,
          total_users,
          sms_sent_today: 0,
        }
      } catch (err) {
        console.warn('Firestore stats error, falling back to local storage:', err)
        const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]').filter(
          (c: any) => !c.deleted_at
        )
        const localTasks = JSON.parse(localStorage.getItem('crm_local_tasks') || '[]').filter(
          (t: any) => !t.deleted_at
        )
        const localProfiles = JSON.parse(localStorage.getItem('crm_local_users') || '[]')

        return {
          total_clients: localClients.length,
          active_clients: localClients.filter((c: any) => c.status === 'active').length,
          expiring_soon: 0,
          total_tasks: localTasks.length,
          pending_tasks: localTasks.filter((t: any) => t.status === 'new' || t.status === 'in_progress').length,
          overdue_tasks: localTasks.filter((t: any) => t.status === 'overdue').length,
          total_users: Math.max(localProfiles.length, 1),
          sms_sent_today: 0,
        }
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

export function useExpiringClients() {
  return useQuery({
    queryKey: ['expiring-clients'],
    queryFn: async () => {
      try {
        const clientsSnap = await getDocs(collection(db, 'clients'))
        const now = new Date()
        const in7Days = addDays(now, 7).toISOString()
        const nowIso = now.toISOString()

        const list: Client[] = clientsSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Client))
          .filter((c) => !c.deleted_at && c.end_time && c.end_time <= in7Days && c.end_time >= nowIso)
          .sort((a, b) => (a.end_time || '').localeCompare(b.end_time || ''))
          .slice(0, 10)

        return list
      } catch (err) {
        const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
        return localClients.slice(0, 5)
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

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

export function useTodayTasks() {
  return useQuery({
    queryKey: ['today-tasks'],
    queryFn: async () => {
      try {
        const tasksSnap = await getDocs(collection(db, 'tasks'))
        const todayEnd = endOfDay(new Date()).toISOString()

        const list: Task[] = tasksSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Task))
          .filter(
            (t) =>
              !t.deleted_at &&
              (t.status === 'new' || t.status === 'in_progress') &&
              (!t.deadline || t.deadline <= todayEnd)
          )
          .sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''))
          .slice(0, 10)

        return list
      } catch (err) {
        const localTasks = JSON.parse(localStorage.getItem('crm_local_tasks') || '[]')
        return localTasks.slice(0, 5) as Task[]
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}
