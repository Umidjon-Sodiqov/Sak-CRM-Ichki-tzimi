import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  addDoc,
  deleteDoc,
  updateDoc,
  query,
  orderBy,
  onSnapshot
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../lib/firebase'
import type { ManagerPayout } from '../types'
import toast from 'react-hot-toast'
import { soundNotifier } from '../lib/sound'

const LOCAL_STORAGE_KEY = 'crm_local_manager_payouts'

export function getLocalPayouts(): ManagerPayout[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '[]')
  } catch {
    return []
  }
}

export function saveLocalPayouts(list: ManagerPayout[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list))
    window.dispatchEvent(new CustomEvent('crm_payouts_changed'))
  } catch {}
}

export function useManagerPayouts() {
  const queryClient = useQueryClient()
  const [localList, setLocalList] = useState<ManagerPayout[]>(getLocalPayouts)

  useEffect(() => {
    const handleLocal = () => setLocalList(getLocalPayouts())
    window.addEventListener('crm_payouts_changed', handleLocal)

    let unsubscribe: (() => void) | null = null
    try {
      const q = query(collection(db, 'manager_payouts'), orderBy('created_at', 'desc'))
      unsubscribe = onSnapshot(
        q,
        (snap) => {
          const items: ManagerPayout[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
          saveLocalPayouts(items)
          setLocalList(items)
          queryClient.setQueryData(['manager_payouts'], items)
        },
        (err) => console.warn('Manager payouts onSnapshot error:', err)
      )
    } catch (e) {
      console.warn('onSnapshot manager_payouts failed:', e)
    }

    return () => {
      window.removeEventListener('crm_payouts_changed', handleLocal)
      if (unsubscribe) unsubscribe()
    }
  }, [queryClient])

  const { data: payouts = localList, isLoading, refetch } = useQuery({
    queryKey: ['manager_payouts'],
    queryFn: async () => {
      try {
        const q = query(collection(db, 'manager_payouts'), orderBy('created_at', 'desc'))
        const snap = await getDocs(q)
        const items: ManagerPayout[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
        saveLocalPayouts(items)
        return items
      } catch (err) {
        console.warn('Loading payouts from local cache:', err)
        return getLocalPayouts()
      }
    },
    initialData: localList,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  // Create Payout Mutation (To'lov chiqarish / Avans)
  const createPayoutMutation = useMutation({
    mutationFn: async (data: Omit<ManagerPayout, 'id' | 'created_at' | 'receipt_number'> & { receipt_number?: string }) => {
      const nowIso = new Date().toISOString()
      const receiptNumber = data.receipt_number || `PO-${Date.now().toString().slice(-6)}`
      const payload: Omit<ManagerPayout, 'id'> = {
        ...data,
        receipt_number: receiptNumber,
        created_at: nowIso,
      }

      // Optimistic local add
      const tempId = `po_${Date.now()}`
      const optimisticItem: ManagerPayout = { id: tempId, ...payload }
      const current = getLocalPayouts()
      saveLocalPayouts([optimisticItem, ...current])

      try {
        const docRef = await addDoc(collection(db, 'manager_payouts'), payload)
        const savedItem: ManagerPayout = { id: docRef.id, ...payload }
        const updated = getLocalPayouts().map((p) => (p.id === tempId ? savedItem : p))
        saveLocalPayouts(updated)
        return savedItem
      } catch (err) {
        console.warn('Firestore addDoc payout kept locally:', err)
        return optimisticItem
      }
    },
    onSuccess: (payout) => {
      queryClient.invalidateQueries({ queryKey: ['manager_payouts'] })
      queryClient.invalidateQueries({ queryKey: ['daily_settlements'] })
      queryClient.invalidateQueries({ queryKey: ['cashier-clients'] })
      soundNotifier.playSuccessSound()
      toast.success(`${payout.manager_name}ga to'lov amalga oshirildi (${payout.receipt_number})`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'To\'lovni yozishda xatolik yuz berdi')
    },
  })

  // Delete Payout Mutation
  const deletePayoutMutation = useMutation({
    mutationFn: async (id: string) => {
      const updated = getLocalPayouts().filter((p) => p.id !== id)
      saveLocalPayouts(updated)
      try {
        await deleteDoc(doc(db, 'manager_payouts', id))
      } catch (err) {
        console.warn('Firestore deleteDoc note:', err)
      }
      return id
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['manager_payouts'] })
      toast.success('To\'lov akti bekor qilindi')
    },
  })

  // Helper to compute payout stats for a given manager
  const getManagerPayoutStats = (managerId: string, totalEarnedCommission: number = 0) => {
    const managerPayouts = payouts.filter((p) => p.manager_id === managerId)
    const totalPaid = managerPayouts.reduce((acc, p) => acc + Number(p.amount || 0), 0)
    const unpaidBalance = Math.max(0, totalEarnedCommission - totalPaid)
    return {
      managerPayouts,
      totalPaid,
      unpaidBalance,
      payoutCount: managerPayouts.length,
    }
  }

  return {
    payouts,
    isLoading,
    refetch,
    createPayout: createPayoutMutation.mutateAsync,
    isCreating: createPayoutMutation.isPending,
    deletePayout: deletePayoutMutation.mutateAsync,
    getManagerPayoutStats,
  }
}
