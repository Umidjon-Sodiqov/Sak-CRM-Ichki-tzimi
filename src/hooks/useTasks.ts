import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  query,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { Task } from '../types'

export function useTasks(filters?: {
  status?: string
  priority?: string
  assignedTo?: string
  search?: string
}) {
  return useQuery({
    queryKey: ['tasks', filters],
    queryFn: async () => {
      try {
        const tasksRef = collection(db, 'tasks')
        const snapshot = await getDocs(query(tasksRef))
        let list: Task[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        } as Task))

        list = list.filter((t) => !t.deleted_at)

        if (filters?.status && filters.status !== 'all') {
          list = list.filter((t) => t.status === filters.status)
        }
        if (filters?.priority && filters.priority !== 'all') {
          list = list.filter((t) => t.priority === filters.priority)
        }
        if (filters?.assignedTo) {
          list = list.filter((t) => t.assigned_to === filters.assignedTo)
        }
        if (filters?.search) {
          const s = filters.search.toLowerCase()
          list = list.filter(
            (t) =>
              t.title?.toLowerCase().includes(s) ||
              t.description?.toLowerCase().includes(s)
          )
        }

        list.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        localStorage.setItem('crm_local_tasks', JSON.stringify(list))
        return list
      } catch (err) {
        console.warn('Could not load tasks from Firestore, loading from local backup:', err)
        const localTasks = JSON.parse(localStorage.getItem('crm_local_tasks') || '[]')
        let result = localTasks.filter((t: any) => !t.deleted_at)

        if (filters?.status && filters.status !== 'all') {
          result = result.filter((t: any) => t.status === filters.status)
        }
        if (filters?.priority && filters.priority !== 'all') {
          result = result.filter((t: any) => t.priority === filters.priority)
        }
        if (filters?.assignedTo) {
          result = result.filter((t: any) => t.assigned_to === filters.assignedTo)
        }
        if (filters?.search) {
          const s = filters.search.toLowerCase()
          result = result.filter(
            (t: any) =>
              t.title?.toLowerCase().includes(s) ||
              t.description?.toLowerCase().includes(s)
          )
        }
        return result as Task[]
      }
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
  })
}

export function useTask(id: string) {
  return useQuery({
    queryKey: ['tasks', id],
    queryFn: async () => {
      try {
        const taskDoc = await getDoc(doc(db, 'tasks', id))
        if (taskDoc.exists()) {
          return { id: taskDoc.id, ...taskDoc.data() } as Task
        }
        return null
      } catch (err) {
        const localTasks = JSON.parse(localStorage.getItem('crm_local_tasks') || '[]')
        const found = localTasks.find((t: any) => t.id === id && !t.deleted_at)
        return (found || null) as Task | null
      }
    },
    enabled: !!id,
  })
}

export function useCreateTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Partial<Task>) => {
      const now = new Date().toISOString()
      const taskData = {
        title: data.title || '',
        description: data.description || null,
        status: data.status || 'new',
        priority: data.priority || 'medium',
        deadline: data.deadline || null,
        assigned_to: data.assigned_to || null,
        client_id: data.client_id || null,
        tags: data.tags || [],
        deleted_at: null,
        created_at: now,
        updated_at: now,
      }

      let result: Task
      try {
        const docRef = await addDoc(collection(db, 'tasks'), taskData)
        result = { id: docRef.id, ...taskData } as Task
      } catch (err) {
        result = { id: `task_${Date.now()}`, ...taskData } as Task
      }

      const localTasks = JSON.parse(localStorage.getItem('crm_local_tasks') || '[]')
      localTasks.unshift(result)
      localStorage.setItem('crm_local_tasks', JSON.stringify(localTasks))
      return result
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['today-tasks'] })
    },
  })
}

export function useUpdateTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Task> }) => {
      const now = new Date().toISOString()
      const updates = { ...data, updated_at: now }

      try {
        await updateDoc(doc(db, 'tasks', id), updates)
      } catch (err) {
        console.warn('Firestore update task error:', err)
      }

      const localTasks = JSON.parse(localStorage.getItem('crm_local_tasks') || '[]')
      const updated = localTasks.map((t: any) =>
        t.id === id ? { ...t, ...updates } : t
      )
      localStorage.setItem('crm_local_tasks', JSON.stringify(updated))
      return updated.find((t: any) => t.id === id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['today-tasks'] })
    },
  })
}

export function useDeleteTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const now = new Date().toISOString()
      try {
        await updateDoc(doc(db, 'tasks', id), { deleted_at: now })
      } catch (err) {
        console.warn('Firestore delete task error:', err)
      }

      const localTasks = JSON.parse(localStorage.getItem('crm_local_tasks') || '[]')
      const updated = localTasks.filter((t: any) => t.id !== id)
      localStorage.setItem('crm_local_tasks', JSON.stringify(updated))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['today-tasks'] })
    },
  })
}
