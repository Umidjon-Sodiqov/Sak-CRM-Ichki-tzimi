import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  deleteDoc,
  query,
  orderBy,
  where,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin, isSuperAdminUser } from '../lib/authAccessControl'
import { toSafeTimeMs } from '../lib/dateUtils'
import type { ManagerPayout } from '../types'
import toast from 'react-hot-toast'
import { soundNotifier } from '../lib/sound'
import { assertSystemTimeValidForWrite } from '../lib/systemTimeValidation'

const LOCAL_STORAGE_KEY = 'crm_local_manager_payouts'

export function getLocalPayouts(): ManagerPayout[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '[]')
  } catch {
    return []
  }
}

export function saveLocalPayouts(list: ManagerPayout[], dispatchEvent = true) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list))
    if (dispatchEvent) {
      window.dispatchEvent(new CustomEvent('crm_payouts_changed'))
    }
  } catch {}
}

let sharedPayoutsUnsub: (() => void) | null = null
let sharedPayoutsCount = 0
let sharedPayoutsKey = ''

export function useManagerPayouts() {
  const { user, profile } = useAuth()
  const queryClient = useQueryClient()
  const [localList, setLocalList] = useState<ManagerPayout[]>(getLocalPayouts)
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const hasSession = Boolean(user && profile)

  useEffect(() => {
    const handleLocal = () => setLocalList(getLocalPayouts())
    window.addEventListener('crm_payouts_changed', handleLocal)

    if (!hasSession) {
      return () => {
        window.removeEventListener('crm_payouts_changed', handleLocal)
      }
    }

    const listenerKey = isPrivileged ? 'priv' : staffId
    if (sharedPayoutsUnsub && sharedPayoutsKey !== listenerKey) {
      sharedPayoutsUnsub()
      sharedPayoutsUnsub = null
      sharedPayoutsCount = 0
    }

    sharedPayoutsCount += 1
    if (sharedPayoutsCount === 1) {
      sharedPayoutsKey = listenerKey
      try {
        const q = isPrivileged
          ? query(collection(db, 'manager_payouts'), orderBy('created_at', 'desc'))
          : query(collection(db, 'manager_payouts'), where('manager_id', '==', staffId))
        sharedPayoutsUnsub = onSnapshot(
          q,
          (snap) => {
            const items: ManagerPayout[] = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as any) }))
              .sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
            saveLocalPayouts(items, false)
            queryClient.setQueryData(['manager_payouts', staffId, isPrivileged], items)
          },
          (err) => console.warn('Manager payouts onSnapshot error:', err)
        )
      } catch (e) {
        console.warn('onSnapshot manager_payouts failed:', e)
      }
    }

    return () => {
      window.removeEventListener('crm_payouts_changed', handleLocal)
      sharedPayoutsCount = Math.max(0, sharedPayoutsCount - 1)
      if (sharedPayoutsCount === 0 && sharedPayoutsUnsub) {
        sharedPayoutsUnsub()
        sharedPayoutsUnsub = null
        sharedPayoutsKey = ''
      }
    }
  }, [queryClient, hasSession, staffId, isPrivileged])

  const { data: payouts = localList, isLoading, refetch } = useQuery({
    queryKey: ['manager_payouts', staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      try {
        const q = isPrivileged
          ? query(collection(db, 'manager_payouts'), orderBy('created_at', 'desc'))
          : query(collection(db, 'manager_payouts'), where('manager_id', '==', staffId))
        const snap = await getDocs(q)
        const items: ManagerPayout[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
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
      if (!isPrivileged) {
        throw new Error("Ulush to'lovini faqat Super Admin, Admin yoki Kassir yarata oladi")
      }
      const cleanAmount = Math.round(Number(data.amount))
      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        throw new Error("To'lov summasi musbat son bo'lishi shart")
      }
      if (!data.manager_id) {
        throw new Error("Menejer identifikatori topilmadi")
      }

      const { serverIso: nowIso } = await assertSystemTimeValidForWrite('createManagerPayout')
      const uniqueSuffix = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 6).toUpperCase()
        : `${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 90)}`
      const receiptNumber = data.receipt_number || `PO-${uniqueSuffix}`

      const prevBalance = Number.isFinite(Number(data.previous_balance))
        ? Math.max(0, Math.round(Number(data.previous_balance)))
        : undefined
      const remBalance = Number.isFinite(Number(data.remaining_balance))
        ? Math.max(0, Math.round(Number(data.remaining_balance)))
        : prevBalance !== undefined
          ? Math.max(0, prevBalance - cleanAmount)
          : undefined

      const payload: Omit<ManagerPayout, 'id'> = {
        ...data,
        amount: cleanAmount,
        ...(prevBalance !== undefined ? { previous_balance: prevBalance } : {}),
        ...(remBalance !== undefined ? { remaining_balance: remBalance } : {}),
        receipt_number: receiptNumber,
        created_at: nowIso,
      }

      // Optimistic local add
      const optimisticItem: ManagerPayout = { id: receiptNumber, ...payload }
      const current = getLocalPayouts()
      if (current.some((p) => p.receipt_number === receiptNumber || p.id === receiptNumber)) {
        throw new Error("Ushbu to'lov akti allaqachon yuborilgan")
      }
      saveLocalPayouts([optimisticItem, ...current])

      try {
        const payoutDocRef = doc(db, 'manager_payouts', receiptNumber)
        await runTransaction(db, async (tx) => {
          const existing = await tx.get(payoutDocRef)
          if (existing.exists()) {
            throw new Error("Takroriy to'lov urinishi aniqlandi")
          }
          tx.set(payoutDocRef, payload)
        })
        return optimisticItem
      } catch (err: any) {
        if (err?.message?.includes('Takroriy')) {
          saveLocalPayouts(current)
          throw err
        }
        console.warn('Firestore payout transaction kept locally:', err)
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
      if (!isSuperAdmin) {
        throw new Error("To'lov aktini faqat Super Admin bekor qila oladi")
      }
      await assertSystemTimeValidForWrite('deleteManagerPayout')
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
