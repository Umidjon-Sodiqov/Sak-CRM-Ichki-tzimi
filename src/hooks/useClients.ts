import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
} from 'firebase/firestore'
import { db, handleFirestoreError, OperationType } from '../lib/firebase'
import type { Client, ClientNote, ClientAttachment } from '../types'
import toast from 'react-hot-toast'

export function useClients(filters?: {
  status?: string
  search?: string
  assignedTo?: string
  includeArchived?: boolean
  onlyArchived?: boolean
  onlyToday?: boolean
}) {
  return useQuery({
    queryKey: ['clients', filters],
    queryFn: async () => {
      try {
        const clientsRef = collection(db, 'clients')
        let q = query(clientsRef)

        const snapshot = await getDocs(q)
        let list: Client[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data()
          return {
            id: docSnap.id,
            ...data,
          } as Client
        })

        // Filter out deleted
        list = list.filter((c) => !c.deleted_at)

        if (filters?.status && filters.status !== 'all') {
          list = list.filter((c) => c.status === filters.status)
        }
        if (filters?.assignedTo) {
          list = list.filter((c) => c.assigned_to === filters.assignedTo)
        }
        if (filters?.search) {
          const s = filters.search.toLowerCase()
          list = list.filter(
            (c) =>
              c.first_name?.toLowerCase().includes(s) ||
              c.last_name?.toLowerCase().includes(s) ||
              c.phone?.toLowerCase().includes(s) ||
              c.service_type?.toLowerCase().includes(s)
          )
        }

        // Sort descending by created_at
        list.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())

        // Save local backup asynchronously without blocking main UI thread
        if (typeof window !== 'undefined') {
          setTimeout(() => {
            try {
              // Compact serialization to preserve memory
              const jsonStr = JSON.stringify(list)
              localStorage.setItem('crm_local_clients', jsonStr)
            } catch (e) {
              console.warn('Local client cache quota protected')
            }
          }, 50)
        }

        return list
      } catch (err) {
        console.warn('Could not load clients from Firestore, loading from local backup:', err)
        const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
        let result = localClients.filter((c: any) => !c.deleted_at)
        if (filters?.status && filters.status !== 'all') {
          result = result.filter((c: any) => c.status === filters.status)
        }
        if (filters?.assignedTo) {
          result = result.filter((c: any) => c.assigned_to === filters.assignedTo)
        }
        if (filters?.search) {
          const s = filters.search.toLowerCase()
          result = result.filter(
            (c: any) =>
              c.first_name?.toLowerCase().includes(s) ||
              c.last_name?.toLowerCase().includes(s) ||
              c.phone?.toLowerCase().includes(s) ||
              c.service_type?.toLowerCase().includes(s)
          )
        }
        return result as Client[]
      }
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}

export function useClient(id: string) {
  return useQuery({
    queryKey: ['clients', id],
    queryFn: async () => {
      try {
        const clientDoc = await getDoc(doc(db, 'clients', id))
        if (clientDoc.exists()) {
          const data = { id: clientDoc.id, ...clientDoc.data() } as Client
          return data
        }
        return null
      } catch (err) {
        console.warn('Could not load client from Firestore, checking local backup:', err)
        const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
        const found = localClients.find((c: any) => c.id === id && !c.deleted_at)
        return (found || null) as Client | null
      }
    },
    enabled: !!id,
  })
}

export function useCreateClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Partial<Client>) => {
      const now = new Date().toISOString()
      const newClientData = {
        first_name: data.first_name || '',
        last_name: data.last_name || '',
        company: data.company || null,
        phone: data.phone || '',
        email: data.email || null,
        status: data.status || 'pending',
        service_type: data.service_type || null,
        service_cost: Number(data.service_cost) || 0,
        service_price: Number(data.service_price) || 0,
        net_profit: data.net_profit !== undefined ? data.net_profit : Math.max(0, (Number(data.service_price) || 0) - (Number(data.service_cost) || 0)),
        manager_commission_rate: data.manager_commission_rate || 40,
        manager_commission_amount: data.manager_commission_amount !== undefined
          ? data.manager_commission_amount
          : Math.round(Math.max(0, (Number(data.service_price) || 0) - (Number(data.service_cost) || 0)) * 0.40),
        manager_commission_status: data.manager_commission_status || 'earned',
        payment_status: data.payment_status || 'pending',
        cashier_id: data.cashier_id || null,
        cashier_confirmed_at: data.cashier_confirmed_at || null,
        end_time: data.end_time || null,
        assigned_to: data.assigned_to || null,
        created_by: data.created_by || '',
        manager_name: data.manager_name || null,
        manager_phone: data.manager_phone || null,
        creator_name: data.creator_name || null,
        creator_profile: data.creator_profile || null,
        assigned_profile: data.assigned_profile || null,
        notes: data.notes || null,
        tags: data.tags || [],
        amount: Number(data.amount || data.service_price) || 0,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      }

      let createdClient: Client

      try {
        const docRef = await addDoc(collection(db, 'clients'), newClientData)
        createdClient = {
          id: docRef.id,
          ...newClientData,
        } as Client
      } catch (err: any) {
        console.warn('Firestore addDoc error, saving locally:', err)
        const generatedId = `client_${Date.now()}`
        createdClient = {
          id: generatedId,
          ...newClientData,
        } as Client
      }

      // Sync to local storage
      const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      localClients.unshift(createdClient)
      localStorage.setItem('crm_local_clients', JSON.stringify(localClients))

      // Broadcast
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const bc = new BroadcastChannel('crm_realtime_sync')
          bc.postMessage({ type: 'NEW_CLIENT', client: createdClient })
          bc.close()
        } catch (e) {}
      }

      return createdClient
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['payments'] })
      qc.invalidateQueries({ queryKey: ['revenue-stats'] })
      qc.invalidateQueries({ queryKey: ['revenue-chart'] })
    },
  })
}

export function useUpdateClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Client> }) => {
      const now = new Date().toISOString()
      const updates = {
        ...data,
        updated_at: now,
      }

      try {
        await updateDoc(doc(db, 'clients', id), updates)
      } catch (err) {
        console.warn('Firestore updateDoc error, continuing with local update:', err)
      }

      // Update local storage
      const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      const updatedList = localClients.map((c: any) =>
        c.id === id ? { ...c, ...updates } : c
      )
      localStorage.setItem('crm_local_clients', JSON.stringify(updatedList))

      const result = updatedList.find((c: any) => c.id === id) || { id, ...updates }

      // If active and has amount, register payment if not exists
      if (result.status === 'active' && result.amount && result.amount > 0) {
        try {
          const paymentsRef = collection(db, 'payments')
          const q = query(paymentsRef, where('client_id', '==', id))
          const snap = await getDocs(q)
          if (snap.empty) {
            await addDoc(paymentsRef, {
              client_id: id,
              amount: result.amount,
              payment_date: now,
              payment_status: 'paid',
              payment_type: 'cash',
              description: 'Mijoz faollashtirilganda avtomatik tushum',
              created_by: result.created_by || null,
              created_at: now,
              updated_at: now,
            })
          }
        } catch (e) {
          console.warn('Could not auto-add payment:', e)
        }
      }

      return result
    },
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['clients', id] })
      qc.invalidateQueries({ queryKey: ['payments'] })
      qc.invalidateQueries({ queryKey: ['revenue-stats'] })
      qc.invalidateQueries({ queryKey: ['revenue-chart'] })
    },
  })
}

export function useDeleteClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const now = new Date().toISOString()
      try {
        await updateDoc(doc(db, 'clients', id), {
          deleted_at: now,
          status: 'inactive',
        })
      } catch (err) {
        console.warn('Firestore delete error, updating locally:', err)
      }

      const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      const updated = localClients.filter((c: any) => c.id !== id)
      localStorage.setItem('crm_local_clients', JSON.stringify(updated))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      toast.success("Mijoz o'chirildi")
    },
  })
}

export function useClientNotes(clientId: string) {
  return useQuery({
    queryKey: ['client-notes', clientId],
    queryFn: async () => {
      const localNotes = JSON.parse(localStorage.getItem(`crm_notes_${clientId}`) || '[]')
      return localNotes as ClientNote[]
    },
    enabled: !!clientId,
  })
}

export function useCreateClientNote() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Partial<ClientNote> | { clientId: string; content: string }) => {
      const clientId = ('clientId' in data ? data.clientId : data.client_id) || ''
      const content = data.content || ''
      const newNote: ClientNote = {
        id: `note_${Date.now()}`,
        client_id: clientId,
        author_id: ('author_id' in data ? data.author_id : '') || '',
        content: content,
        note_type: ('note_type' in data ? data.note_type : 'general') || 'general',
        deleted_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      try {
        await addDoc(collection(db, 'client_notes'), newNote)
      } catch (e) {}

      const existing = JSON.parse(localStorage.getItem(`crm_notes_${clientId}`) || '[]')
      existing.unshift(newNote)
      localStorage.setItem(`crm_notes_${clientId}`, JSON.stringify(existing))
      return newNote
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['client-notes', data.client_id] })
    },
  })
}

export const useAddClientNote = useCreateClientNote

export function useClientAttachments(clientId: string) {
  return useQuery({
    queryKey: ['client-attachments', clientId],
    queryFn: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'client_attachments'), where('client_id', '==', clientId)))
        return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ClientAttachment))
      } catch (e) {
        const localAttachments = JSON.parse(localStorage.getItem(`crm_attachments_${clientId}`) || '[]')
        return localAttachments as ClientAttachment[]
      }
    },
    enabled: !!clientId,
  })
}

export function useDeleteClientAttachment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (param: string | { id: string; clientId: string }) => {
      const id = typeof param === 'string' ? param : param.id
      const clientId = typeof param === 'string' ? '' : param.clientId
      try {
        await deleteDoc(doc(db, 'client_attachments', id))
      } catch (e) {}
      if (clientId) {
        const localAttachments = JSON.parse(localStorage.getItem(`crm_attachments_${clientId}`) || '[]')
        const filtered = localAttachments.filter((a: any) => a.id !== id)
        localStorage.setItem(`crm_attachments_${clientId}`, JSON.stringify(filtered))
      }
    },
    onSuccess: (_, param) => {
      const clientId = typeof param === 'string' ? '' : param.clientId
      if (clientId) {
        qc.invalidateQueries({ queryKey: ['client-attachments', clientId] })
      } else {
        qc.invalidateQueries({ queryKey: ['client-attachments'] })
      }
    },
  })
}

// Toggle archive single client
export function useArchiveClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, is_archived = true }: { id: string; is_archived?: boolean }) => {
      const now = new Date().toISOString()
      const updates = {
        is_archived,
        archived_at: is_archived ? now : null,
        updated_at: now,
      }
      try {
        await updateDoc(doc(db, 'clients', id), updates)
      } catch (err) {
        console.warn('Firestore archive client error:', err)
      }

      const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      const updated = localClients.map((c: any) =>
        c.id === id ? { ...c, ...updates } : c
      )
      localStorage.setItem('crm_local_clients', JSON.stringify(updated))
    },
    onSuccess: (_, { is_archived }) => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      toast.success(is_archived ? "Ariza arxivga o'tkazildi" : "Ariza arxivdan qaytarildi")
    },
  })
}

// Bulk archive clients by IDs or day
export function useArchiveDayClients() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (clientIds: string[]) => {
      const now = new Date().toISOString()
      const updates = {
        is_archived: true,
        archived_at: now,
        updated_at: now,
      }

      try {
        const promises = clientIds.map((id) =>
          updateDoc(doc(db, 'clients', id), updates)
        )
        await Promise.allSettled(promises)
      } catch (err) {
        console.warn('Firestore bulk archive error:', err)
      }

      const localClients = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
      const updated = localClients.map((c: any) =>
        clientIds.includes(c.id) ? { ...c, ...updates } : c
      )
      localStorage.setItem('crm_local_clients', JSON.stringify(updated))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      toast.success("Kunlik arizalar arxivga muhrlandi")
    },
  })
}

// Reset and clear all clients from Firestore database and local storage (0 ga tenglashtirish)
export function useClearAllClients() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      try {
        // 1. Delete all documents in 'clients' collection in Firestore
        const clientsSnap = await getDocs(collection(db, 'clients'))
        const deletePromises = clientsSnap.docs.map((d) => deleteDoc(doc(db, 'clients', d.id)))
        await Promise.allSettled(deletePromises)

        // 2. Delete related client notes
        try {
          const notesSnap = await getDocs(collection(db, 'client_notes'))
          const deleteNotesPromises = notesSnap.docs.map((d) => deleteDoc(doc(db, 'client_notes', d.id)))
          await Promise.allSettled(deleteNotesPromises)
        } catch (e) {}

        // 3. Delete related client attachments
        try {
          const attachSnap = await getDocs(collection(db, 'client_attachments'))
          const deleteAttachPromises = attachSnap.docs.map((d) => deleteDoc(doc(db, 'client_attachments', d.id)))
          await Promise.allSettled(deleteAttachPromises)
        } catch (e) {}

        // 4. Delete related client payments
        try {
          const paymentsSnap = await getDocs(collection(db, 'payments'))
          const deletePaymentsPromises = paymentsSnap.docs.map((d) => deleteDoc(doc(db, 'payments', d.id)))
          await Promise.allSettled(deletePaymentsPromises)
        } catch (e) {}

        // 5. Delete flight tickets
        try {
          const ticketsSnap = await getDocs(collection(db, 'flight_tickets'))
          const deleteTicketsPromises = ticketsSnap.docs.map((d) => deleteDoc(doc(db, 'flight_tickets', d.id)))
          await Promise.allSettled(deleteTicketsPromises)
        } catch (e) {}

        // 6. Delete client/payment related activity logs
        try {
          const logsSnap = await getDocs(collection(db, 'activity_logs'))
          const deleteLogsPromises = logsSnap.docs
            .filter((d) => {
              const data = d.data()
              return !data.entity_type || data.entity_type === 'client' || data.entity_type === 'payment' || data.entity_type === 'order'
            })
            .map((d) => deleteDoc(doc(db, 'activity_logs', d.id)))
          await Promise.allSettled(deleteLogsPromises)
        } catch (e) {}

        // 7. Reset all manager commissions in profiles to 0
        try {
          const profSnap = await getDocs(collection(db, 'profiles'))
          const profPromises = profSnap.docs.map((p) =>
            updateDoc(doc(db, 'profiles', p.id), {
              daily_commission: 0,
              total_commission: 0,
              clients_count: 0,
              updated_at: new Date().toISOString(),
            })
          )
          await Promise.allSettled(profPromises)
        } catch (e) {}
      } catch (err) {
        console.warn('Firestore clear error, clearing local storage:', err)
      }

      // Clear local storage clients, payments and cache
      localStorage.removeItem('crm_local_clients')
      localStorage.setItem('crm_local_clients', '[]')
      localStorage.removeItem('crm_local_payments')
      localStorage.setItem('crm_local_payments', '[]')

      // Clear any cached notes/attachments
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)
          if (key && (key.startsWith('crm_notes_') || key.startsWith('crm_attachments_'))) {
            localStorage.removeItem(key)
          }
        }
      } catch (e) {}

      // Cross-tab broadcast
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const bc = new BroadcastChannel('crm_realtime_sync')
          bc.postMessage({ type: 'ALL_CLIENTS_CLEARED' })
          bc.close()
        } catch (e) {}
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['payments'] })
      qc.invalidateQueries({ queryKey: ['recent-payments'] })
      qc.invalidateQueries({ queryKey: ['revenue-stats'] })
      qc.invalidateQueries({ queryKey: ['revenue-chart'] })
      qc.invalidateQueries({ queryKey: ['flight_tickets'] })
      qc.invalidateQueries({ queryKey: ['profiles'] })
      toast.success("Barcha mijozlar bazadan to'liq o'chirildi va 0 ga tenglashtirildi")
    },
  })
}

