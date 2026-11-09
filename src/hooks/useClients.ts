import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
} from 'firebase/firestore'
import { db, handleFirestoreError, OperationType } from '../lib/firebase'
import type { Client, ClientNote, ClientAttachment } from '../types'
import { determineClientPartitionBlock, PartitionBlockName } from '../lib/partitionManager'
import toast from 'react-hot-toast'

export function useClients(filters?: {
  status?: string
  search?: string
  assignedTo?: string
  includeArchived?: boolean
  onlyArchived?: boolean
  onlyToday?: boolean
  partitionBlock?: PartitionBlockName
}) {
  return useQuery({
    queryKey: ['clients', filters],
    queryFn: async () => {
      try {
        // Query active clients block (clients)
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

        // If includeArchived is requested, optionally merge from archived_clients block
        if (filters?.includeArchived || filters?.partitionBlock === 'archived_clients') {
          try {
            const archSnap = await getDocs(collection(db, 'archived_clients'))
            const archList = archSnap.docs
              .map((d) => ({ id: d.id, ...d.data() } as Client))
              .filter((c) => !c.deleted_at)
            if (filters?.partitionBlock === 'archived_clients') {
              list = archList
            } else {
              list = [...list, ...archList]
            }
          } catch (e) {}
        } else if (!filters?.onlyArchived) {
          // Normal active queries: exclude archived items to keep active table fast and light
          list = list.filter((c) => !c.is_archived)
        }

        // Partition block filtering
        if (filters?.partitionBlock && filters.partitionBlock !== 'all') {
          const pb = filters.partitionBlock
          list = list.filter((c) => {
            const calculatedBlock = determineClientPartitionBlock(c.service_type, undefined, c.is_archived || false)
            return (c.partition_block || calculatedBlock) === pb
          })
        }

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

        // Protect recently updated clients against stale server queries
        if (typeof window !== 'undefined') {
          try {
            const localRaw = localStorage.getItem('crm_local_clients') || localStorage.getItem('crm_block_active_clients')
            if (localRaw) {
              const localList: Client[] = JSON.parse(localRaw)
              const localMap = new Map<string, Client>()
              localList.forEach((c) => {
                if (c && c.id) localMap.set(c.id, c)
              })

              list = list.map((serverItem) => {
                const local = localMap.get(serverItem.id)
                if (!local) return serverItem

                const serverTime = new Date(serverItem.updated_at || serverItem.created_at || 0).getTime()
                const localTime = new Date(local.updated_at || local.created_at || 0).getTime()

                const hasLocalNewerTime = localTime >= serverTime
                const hasFreshFinancials =
                  (Number(local.service_cost) > 0 && Number(serverItem.service_cost) === 0) ||
                  (Number(local.service_price) > 0 && Number(serverItem.service_price) === 0)

                if (hasLocalNewerTime || hasFreshFinancials) {
                  return {
                    ...serverItem,
                    ...local,
                    service_price: local.service_price !== undefined ? Number(local.service_price) : serverItem.service_price,
                    service_cost: local.service_cost !== undefined ? Number(local.service_cost) : serverItem.service_cost,
                    amount: local.amount !== undefined ? Number(local.amount) : serverItem.amount,
                    net_profit: local.net_profit !== undefined ? Number(local.net_profit) : serverItem.net_profit,
                    manager_commission_amount: local.manager_commission_amount !== undefined ? Number(local.manager_commission_amount) : serverItem.manager_commission_amount,
                  }
                }
                return serverItem
              })
            }
          } catch (e) {}
        }

        // Sort descending by created_at
        list.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())

        // Save local active block backup asynchronously
        if (typeof window !== 'undefined') {
          setTimeout(() => {
            try {
              const jsonStr = JSON.stringify(list)
              localStorage.setItem('crm_block_active_clients', jsonStr)
              localStorage.setItem('crm_local_clients', jsonStr)
            } catch (e) {}
          }, 50)
        }

        return list
      } catch (err) {
        console.warn('Could not load clients from Firestore, loading from local backup:', err)
        const localClients = JSON.parse(
          localStorage.getItem('crm_block_active_clients') ||
          localStorage.getItem('crm_local_clients') ||
          '[]'
        )
        let result = localClients.filter((c: any) => !c.deleted_at)
        if (!filters?.includeArchived && !filters?.onlyArchived) {
          result = result.filter((c: any) => !c.is_archived)
        }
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

/**
 * Dedicated hook for Archived Block (`archived_clients`)
 * Loads historical data on-demand without overloading active workspace!
 */
export function useArchivedClients(filters?: {
  search?: string
  status?: string
}) {
  return useQuery({
    queryKey: ['archived_clients', filters],
    queryFn: async () => {
      try {
        const archSnap = await getDocs(collection(db, 'archived_clients'))
        let list: Client[] = archSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Client))
          .filter((c) => !c.deleted_at)

        // In case any legacy archived record still exists in clients collection, merge safely
        try {
          const activeSnap = await getDocs(collection(db, 'clients'))
          const legacyArchived = activeSnap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Client))
            .filter((c) => c.is_archived === true && !c.deleted_at)
          
          const existingIds = new Set(list.map((c) => c.id))
          legacyArchived.forEach((c) => {
            if (!existingIds.has(c.id)) {
              list.push(c)
            }
          })
        } catch (e) {}

        if (filters?.status && filters.status !== 'all') {
          list = list.filter((c) => c.status === filters.status)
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

        // Protect recently updated clients against stale server queries
        if (typeof window !== 'undefined') {
          try {
            const localRaw = localStorage.getItem('crm_block_archived_clients') || localStorage.getItem('crm_local_clients')
            if (localRaw) {
              const localList: Client[] = JSON.parse(localRaw)
              const localMap = new Map<string, Client>()
              localList.forEach((c) => {
                if (c && c.id) localMap.set(c.id, c)
              })

              list = list.map((serverItem) => {
                const local = localMap.get(serverItem.id)
                if (!local) return serverItem

                const serverTime = new Date(serverItem.updated_at || serverItem.created_at || 0).getTime()
                const localTime = new Date(local.updated_at || local.created_at || 0).getTime()

                const hasLocalNewerTime = localTime >= serverTime
                const hasFreshFinancials =
                  (Number(local.service_cost) > 0 && Number(serverItem.service_cost) === 0) ||
                  (Number(local.service_price) > 0 && Number(serverItem.service_price) === 0)

                if (hasLocalNewerTime || hasFreshFinancials) {
                  return {
                    ...serverItem,
                    ...local,
                    service_price: local.service_price !== undefined ? Number(local.service_price) : serverItem.service_price,
                    service_cost: local.service_cost !== undefined ? Number(local.service_cost) : serverItem.service_cost,
                    amount: local.amount !== undefined ? Number(local.amount) : serverItem.amount,
                    net_profit: local.net_profit !== undefined ? Number(local.net_profit) : serverItem.net_profit,
                    manager_commission_amount: local.manager_commission_amount !== undefined ? Number(local.manager_commission_amount) : serverItem.manager_commission_amount,
                  }
                }
                return serverItem
              })
            }
          } catch (e) {}
        }

        // Sort descending by created_at / archived_at
        list.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())

        // Save local archive block backup
        if (typeof window !== 'undefined') {
          setTimeout(() => {
            try {
              localStorage.setItem('crm_block_archived_clients', JSON.stringify(list))
            } catch (e) {}
          }, 50)
        }

        return list
      } catch (err) {
        console.warn('Could not load archived clients from Firestore, loading from local backup:', err)
        const localArch = JSON.parse(localStorage.getItem('crm_block_archived_clients') || '[]')
        return localArch as Client[]
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

export function useClient(id: string) {
  return useQuery({
    queryKey: ['clients', id],
    queryFn: async () => {
      try {
        let data: Client | null = null
        const clientDoc = await getDoc(doc(db, 'clients', id))
        if (clientDoc.exists()) {
          data = { id: clientDoc.id, ...clientDoc.data() } as Client
        } else {
          const archDoc = await getDoc(doc(db, 'archived_clients', id))
          if (archDoc.exists()) {
            data = { id: archDoc.id, ...archDoc.data() } as Client
          }
        }

        if (data && typeof window !== 'undefined') {
          try {
            const localClients = JSON.parse(
              localStorage.getItem('crm_local_clients') ||
              localStorage.getItem('crm_block_active_clients') ||
              localStorage.getItem('crm_block_archived_clients') ||
              '[]'
            )
            const local = localClients.find((c: any) => c.id === id)
            if (local) {
              const serverTime = new Date(data.updated_at || data.created_at || 0).getTime()
              const localTime = new Date(local.updated_at || local.created_at || 0).getTime()
              if (localTime >= serverTime || (Number(local.service_cost) > 0 && Number(data.service_cost) === 0)) {
                data = {
                  ...data,
                  ...local,
                  service_price: local.service_price !== undefined ? Number(local.service_price) : data.service_price,
                  service_cost: local.service_cost !== undefined ? Number(local.service_cost) : data.service_cost,
                  amount: local.amount !== undefined ? Number(local.amount) : data.amount,
                  net_profit: local.net_profit !== undefined ? Number(local.net_profit) : data.net_profit,
                  manager_commission_amount: local.manager_commission_amount !== undefined ? Number(local.manager_commission_amount) : data.manager_commission_amount,
                }
              }
            }
          } catch (e) {}
        }

        if (data) return data
        return null
      } catch (err) {
        console.warn('Could not load client from Firestore, checking local backup:', err)
        const localClients = JSON.parse(
          localStorage.getItem('crm_local_clients') ||
          localStorage.getItem('crm_block_active_clients') ||
          localStorage.getItem('crm_block_archived_clients') ||
          '[]'
        )
        const found = localClients.find((c: any) => c.id === id && !c.deleted_at)
        return (found || null) as Client | null
      }
    },
    enabled: !!id,
  })
}

export function sanitizeForFirestore<T>(data: T): T {
  if (data === undefined) {
    return null as any
  }
  if (data === null || typeof data !== 'object') {
    return data
  }
  if (data instanceof Date) {
    return data.toISOString() as any
  }
  if (Array.isArray(data)) {
    return data.map((item) => sanitizeForFirestore(item)) as any
  }
  const clean: Record<string, any> = {}
  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    if (value !== undefined) {
      clean[key] = sanitizeForFirestore(value)
    }
  }
  return clean as T
}

export function useCreateClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Partial<Client>) => {
      const now = new Date().toISOString()
      const newClientData = sanitizeForFirestore({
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
        partition_block: determineClientPartitionBlock(data.service_type, undefined, data.is_archived || false),
      })

      let createdClient: Client

      try {
        const docRef = await addDoc(collection(db, 'clients'), newClientData)
        createdClient = {
          id: docRef.id,
          ...newClientData,
        } as Client

        // If SIM order, mirror to dedicated sim_orders block
        if (newClientData.partition_block === 'sim_orders') {
          try {
            await setDoc(doc(db, 'sim_orders', docRef.id), {
              ...newClientData,
              id: docRef.id,
            }, { merge: true })
          } catch (e) {}
        }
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

      // Read current record from local stores to have baseline for calculations
      const allLocal = [
        ...JSON.parse(localStorage.getItem('crm_local_clients') || '[]'),
        ...JSON.parse(localStorage.getItem('crm_block_active_clients') || '[]'),
        ...JSON.parse(localStorage.getItem('crm_block_archived_clients') || '[]'),
      ]
      const existing = allLocal.find((c: any) => c.id === id) || {}

      const hasPriceUpdate = data.service_price !== undefined || data.amount !== undefined
      const hasCostUpdate = data.service_cost !== undefined

      let finalPrice = Number(existing.service_price !== undefined ? existing.service_price : (existing.amount ?? 0))
      if (data.service_price !== undefined) {
        finalPrice = Number(data.service_price) || 0
      } else if (data.amount !== undefined) {
        finalPrice = Number(data.amount) || 0
      }

      let finalCost = Number(existing.service_cost ?? 0)
      if (data.service_cost !== undefined) {
        finalCost = Number(data.service_cost) || 0
      }

      const updates: any = {
        ...data,
        updated_at: now,
      }

      if (hasPriceUpdate || hasCostUpdate) {
        const netProfit = Math.max(0, finalPrice - finalCost)
        const managerCommission = Math.round(netProfit * 0.40)

        updates.service_price = finalPrice
        updates.amount = finalPrice
        updates.service_cost = finalCost
        updates.net_profit = netProfit
        updates.manager_commission_amount = managerCommission
      }

      // Sanitize recursively so NO undefined fields ever reach Firestore
      const cleanUpdates = sanitizeForFirestore(updates)

      // 1. Write to Firestore 'clients' collection with merge: true
      let writeSuccess = false
      try {
        await setDoc(doc(db, 'clients', id), cleanUpdates, { merge: true })
        writeSuccess = true
      } catch (err) {
        console.error('Firestore setDoc clients error:', err)
      }

      // 2. Also check and update 'archived_clients' collection if the item is archived
      try {
        const archRef = doc(db, 'archived_clients', id)
        const archSnap = await getDoc(archRef)
        if (archSnap.exists()) {
          await setDoc(archRef, cleanUpdates, { merge: true })
          writeSuccess = true
        }
      } catch (err) {
        console.error('Firestore update archived_clients note:', err)
      }

      // If not written yet, attempt setDoc in clients
      if (!writeSuccess) {
        try {
          await setDoc(doc(db, 'clients', id), cleanUpdates, { merge: true })
        } catch (e) {
          console.error('Firestore fallback client write error:', e)
        }
      }

      // 3. Update TanStack React Query in-memory caches SYNCHRONOUSLY
      // This immediately updates the table, cards, and detail page in 0ms!
      qc.setQueriesData({ queryKey: ['clients'] }, (old: any) => {
        if (!old || !Array.isArray(old)) return old
        return old.map((c: any) => (c.id === id ? { ...c, ...cleanUpdates } : c))
      })
      qc.setQueriesData({ queryKey: ['archived_clients'] }, (old: any) => {
        if (!old || !Array.isArray(old)) return old
        return old.map((c: any) => (c.id === id ? { ...c, ...cleanUpdates } : c))
      })
      qc.setQueryData(['clients', id], (old: any) => {
        return old ? { ...old, ...cleanUpdates } : { id, ...cleanUpdates }
      })

      // 4. Update all local caches consistently
      const updateStore = (key: string) => {
        try {
          const list = JSON.parse(localStorage.getItem(key) || '[]')
          const updated = list.map((c: any) => (c.id === id ? { ...c, ...cleanUpdates } : c))
          localStorage.setItem(key, JSON.stringify(updated))
          return updated
        } catch (e) {
          return []
        }
      }

      const updatedList = updateStore('crm_local_clients')
      updateStore('crm_block_active_clients')
      updateStore('crm_block_archived_clients')

      const result = updatedList.find((c: any) => c.id === id) || { id, ...cleanUpdates }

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
    onSuccess: (savedClient, { id }) => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['archived_clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      qc.invalidateQueries({ queryKey: ['clients', id] })
      qc.invalidateQueries({ queryKey: ['payments'] })
      qc.invalidateQueries({ queryKey: ['revenue-stats'] })
      qc.invalidateQueries({ queryKey: ['revenue-chart'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['flight_tickets'] })
      qc.invalidateQueries({ queryKey: ['partition_stats'] })

      // Realtime event dispatch across window and broadcast channel
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('crm:client_updated', { detail: { id, client: savedClient } }))
        try {
          const bc = new BroadcastChannel('crm_realtime_sync')
          bc.postMessage({ type: 'CLIENT_UPDATED', id, client: savedClient })
          bc.close()
        } catch (e) {}
      }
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

// Toggle archive single client (Moves document between Active `clients` and Archive `archived_clients` blocks)
export function useArchiveClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, is_archived = true }: { id: string; is_archived?: boolean }) => {
      const now = new Date().toISOString()

      try {
        if (is_archived) {
          // Move from clients to archived_clients
          const clientDocSnap = await getDoc(doc(db, 'clients', id))
          if (clientDocSnap.exists()) {
            const clientData = clientDocSnap.data()
            await setDoc(doc(db, 'archived_clients', id), {
              ...clientData,
              id,
              is_archived: true,
              partition_block: 'archived_clients',
              archived_at: now,
              updated_at: now,
            }, { merge: true })
            await deleteDoc(doc(db, 'clients', id))
          } else {
            // Document might already be in archive or local
            await updateDoc(doc(db, 'archived_clients', id), {
              is_archived: true,
              archived_at: now,
              updated_at: now,
            })
          }
        } else {
          // Unarchive: Move from archived_clients back to clients
          const archDocSnap = await getDoc(doc(db, 'archived_clients', id))
          if (archDocSnap.exists()) {
            const archData = archDocSnap.data()
            await setDoc(doc(db, 'clients', id), {
              ...archData,
              id,
              is_archived: false,
              partition_block: 'clients',
              updated_at: now,
            }, { merge: true })
            await deleteDoc(doc(db, 'archived_clients', id))
          }
        }
      } catch (err) {
        console.warn('Partition move archive client error:', err)
      }

      // Update local storage partitions
      const localClients = JSON.parse(localStorage.getItem('crm_block_active_clients') || localStorage.getItem('crm_local_clients') || '[]')
      const localArch = JSON.parse(localStorage.getItem('crm_block_archived_clients') || '[]')

      if (is_archived) {
        const itemToArchive = localClients.find((c: any) => c.id === id)
        const filteredActive = localClients.filter((c: any) => c.id !== id)
        localStorage.setItem('crm_block_active_clients', JSON.stringify(filteredActive))
        localStorage.setItem('crm_local_clients', JSON.stringify(filteredActive))

        if (itemToArchive) {
          const updatedItem = { ...itemToArchive, is_archived: true, archived_at: now }
          localArch.unshift(updatedItem)
          localStorage.setItem('crm_block_archived_clients', JSON.stringify(localArch))
        }
      } else {
        const itemToRestore = localArch.find((c: any) => c.id === id)
        const filteredArch = localArch.filter((c: any) => c.id !== id)
        localStorage.setItem('crm_block_archived_clients', JSON.stringify(filteredArch))

        if (itemToRestore) {
          const restoredItem = { ...itemToRestore, is_archived: false }
          localClients.unshift(restoredItem)
          localStorage.setItem('crm_block_active_clients', JSON.stringify(localClients))
          localStorage.setItem('crm_local_clients', JSON.stringify(localClients))
        }
      }
    },
    onSuccess: (_, { is_archived }) => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['archived_clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      qc.invalidateQueries({ queryKey: ['partition_stats'] })
      toast.success(is_archived ? "Ariza Arxiv blokiga muvaffaqiyatli o'tkazildi" : "Ariza Faol arizalar blokiga qaytarildi")
    },
  })
}

// Bulk archive clients by IDs or day (Partitions batch of clients to `archived_clients` block)
export function useArchiveDayClients() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (clientIds: string[]) => {
      const now = new Date().toISOString()

      try {
        const promises = clientIds.map(async (id) => {
          const clientDocSnap = await getDoc(doc(db, 'clients', id))
          if (clientDocSnap.exists()) {
            const clientData = clientDocSnap.data()
            await setDoc(doc(db, 'archived_clients', id), {
              ...clientData,
              id,
              is_archived: true,
              partition_block: 'archived_clients',
              archived_at: now,
              updated_at: now,
            }, { merge: true })
            await deleteDoc(doc(db, 'clients', id))
          }
        })
        await Promise.allSettled(promises)
      } catch (err) {
        console.warn('Firestore bulk archive partition error:', err)
      }

      // Local storage partition update
      const localClients = JSON.parse(localStorage.getItem('crm_block_active_clients') || localStorage.getItem('crm_local_clients') || '[]')
      const localArch = JSON.parse(localStorage.getItem('crm_block_archived_clients') || '[]')

      const remainingActive = localClients.filter((c: any) => !clientIds.includes(c.id))
      const archivedItems = localClients.filter((c: any) => clientIds.includes(c.id)).map((c: any) => ({ ...c, is_archived: true, archived_at: now }))

      localStorage.setItem('crm_block_active_clients', JSON.stringify(remainingActive))
      localStorage.setItem('crm_local_clients', JSON.stringify(remainingActive))
      localStorage.setItem('crm_block_archived_clients', JSON.stringify([...archivedItems, ...localArch]))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['archived_clients'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
      qc.invalidateQueries({ queryKey: ['partition_stats'] })
      toast.success("Kunlik arizalar Arxiv blokiga muhrlandi")
    },
  })
}

// Hook to get real-time stats of all partition blocks
export function usePartitionStats() {
  return useQuery({
    queryKey: ['partition_stats'],
    queryFn: async () => {
      const { DatabasePartitionManager } = await import('../lib/partitionManager')
      return DatabasePartitionManager.getPartitionStats()
    },
    staleTime: 15_000,
  })
}

// Hook to trigger smart partition sweep
export function useRunPartitionSweep() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { DatabasePartitionManager } = await import('../lib/partitionManager')
      return DatabasePartitionManager.runPartitionSweep()
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['clients'] })
      qc.invalidateQueries({ queryKey: ['archived_clients'] })
      qc.invalidateQueries({ queryKey: ['partition_stats'] })
      qc.invalidateQueries({ queryKey: ['sim_orders'] })
      toast.success(`Baza bloklari optimallashtirildi! ${res.migrated} ta ariza Arxivga, ${res.simSynced} ta SIM arizasi maxsus blokga ajratildi.`)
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

