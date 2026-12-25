import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  where,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { assertSystemTimeValidForWrite } from '../lib/systemTimeValidation'
import { toSafeTimeMs } from '../lib/dateUtils'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin } from '../lib/authAccessControl'
import type { FlightTicket, Client } from '../types'

export function useFlightTickets() {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  return useQuery({
    queryKey: ['flight_tickets', staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      try {
        const q = isPrivileged
          ? query(collection(db, 'flight_tickets'), orderBy('created_at', 'desc'))
          : query(collection(db, 'flight_tickets'), where('manager_id', '==', staffId))
        const snapshot = await getDocs(q)
        const list: FlightTicket[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        } as FlightTicket))

        // Also check if any clients with flight_details exist that aren't yet in flight_tickets
        try {
          let clientDocs: Array<{ id: string; data: Client }> = []
          if (isPrivileged) {
            const clientsSnap = await getDocs(collection(db, 'clients'))
            clientDocs = clientsSnap.docs.map((cd) => ({ id: cd.id, data: cd.data() as Client }))
          } else {
            const clientsRef = collection(db, 'clients')
            const [assignedSnap, createdSnap] = await Promise.all([
              getDocs(query(clientsRef, where('assigned_to', '==', staffId))),
              getDocs(query(clientsRef, where('created_by', '==', staffId))),
            ])
            const seen = new Set<string>()
            ;[...assignedSnap.docs, ...createdSnap.docs].forEach((cd) => {
              if (!seen.has(cd.id)) {
                seen.add(cd.id)
                clientDocs.push({ id: cd.id, data: cd.data() as Client })
              }
            })
          }

          clientDocs.forEach((cd) => {
            const c = { ...cd.data, id: cd.id } as Client
            if (c.flight_details?.iata_route || c.service_type?.toLowerCase().includes('avia')) {
              const alreadyInList = list.some((t) => t.id === c.id || t.client_id === c.id)
              if (!alreadyInList) {
                const passCount = c.flight_details?.passenger_count || 1
                const passengers = c.flight_details?.passengers && c.flight_details.passengers.length > 0
                  ? c.flight_details.passengers
                  : [{ name: `${c.first_name} ${c.last_name || ''}`.trim(), phone: c.phone || undefined }]

                list.push({
                  id: `client_ticket_${c.id}`,
                  client_id: c.id,
                  client_name: `${c.first_name} ${c.last_name || ''}`.trim(),
                  client_phone: c.phone || null,
                  airline: c.flight_details?.airline || 'Aviakompaniya',
                  flight_number: c.flight_details?.flight_number || null,
                  iata_route: c.flight_details?.iata_route || 'TAS - ---',
                  flight_date: c.flight_details?.flight_date || c.created_at?.split('T')[0] || new Date().toISOString().split('T')[0],
                  flight_time: c.flight_details?.flight_time || '00:00',
                  return_flight_date: c.flight_details?.return_flight_date || null,
                  return_flight_time: c.flight_details?.return_flight_time || null,
                  pnr: c.flight_details?.pnr || null,
                  ticket_number: c.flight_details?.ticket_number || null,
                  passenger_count: passCount,
                  passengers: passengers,
                  price: Number(c.service_price || c.amount) || 0,
                  cost: Number(c.service_cost) || 0,
                  net_profit: Number(c.net_profit) || Math.max(0, (Number(c.service_price || c.amount) || 0) - (Number(c.service_cost) || 0)),
                  manager_id: c.assigned_to || c.created_by || null,
                  manager_name: c.manager_name || c.creator_name || null,
                  status: c.status === 'completed' ? 'confirmed' : 'pending',
                  notes: c.notes || null,
                  created_at: c.created_at || new Date().toISOString(),
                  updated_at: c.updated_at || new Date().toISOString(),
                })
              }
            }
          })
        } catch (e) {
          console.warn('Error reading clients for flight tickets:', e)
        }

        // Sort descending by created_at
        list.sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))

        // Cache locally for offline availability
        localStorage.setItem('crm_local_flight_tickets', JSON.stringify(list))
        return list
      } catch (err) {
        console.warn('Firestore flight_tickets error, reading from local storage:', err)
        const local = JSON.parse(localStorage.getItem('crm_local_flight_tickets') || '[]')
        return local as FlightTicket[]
      }
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}

export function useCreateFlightTicket() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ticketData: Omit<FlightTicket, 'id' | 'created_at' | 'updated_at'>) => {
      const { serverIso: nowIso } = await assertSystemTimeValidForWrite('createFlightTicket')
      const dataToSave = {
        ...ticketData,
        created_at: nowIso,
        updated_at: nowIso,
      }

      let newId = `ticket_${Date.now()}`
      try {
        const docRef = await addDoc(collection(db, 'flight_tickets'), dataToSave)
        newId = docRef.id
      } catch (err) {
        console.warn('Firestore addDoc flight_tickets error, saving locally:', err)
      }

      const createdTicket: FlightTicket = {
        id: newId,
        ...dataToSave,
      }

      const local = JSON.parse(localStorage.getItem('crm_local_flight_tickets') || '[]')
      local.unshift(createdTicket)
      localStorage.setItem('crm_local_flight_tickets', JSON.stringify(local))

      return createdTicket
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['flight_tickets'] })
      qc.invalidateQueries({ queryKey: ['clients'] })
    },
  })
}

export function useUpdateFlightTicket() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<FlightTicket> }) => {
      const { serverIso: nowIso } = await assertSystemTimeValidForWrite('updateFlightTicket')
      const updateData = {
        ...data,
        updated_at: nowIso,
      }

      try {
        if (!id.startsWith('client_ticket_')) {
          await updateDoc(doc(db, 'flight_tickets', id), updateData)
        }
      } catch (err) {
        console.warn('Firestore update flight_ticket error:', err)
      }

      const local = JSON.parse(localStorage.getItem('crm_local_flight_tickets') || '[]')
      const updated = local.map((t: FlightTicket) => (t.id === id ? { ...t, ...updateData } : t))
      localStorage.setItem('crm_local_flight_tickets', JSON.stringify(updated))

      return { id, ...updateData }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['flight_tickets'] })
    },
  })
}

export function useDeleteFlightTicket() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      await assertSystemTimeValidForWrite('deleteFlightTicket')
      try {
        if (!id.startsWith('client_ticket_')) {
          await deleteDoc(doc(db, 'flight_tickets', id))
        }
      } catch (err) {
        console.warn('Firestore delete flight_ticket error:', err)
      }

      const local = JSON.parse(localStorage.getItem('crm_local_flight_tickets') || '[]')
      const filtered = local.filter((t: FlightTicket) => t.id !== id)
      localStorage.setItem('crm_local_flight_tickets', JSON.stringify(filtered))

      return id
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['flight_tickets'] })
    },
  })
}
