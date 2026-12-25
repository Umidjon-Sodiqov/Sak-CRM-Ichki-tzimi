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
import type { Expense, ExpenseCategory } from '../types'
import toast from 'react-hot-toast'
import { soundNotifier } from '../lib/sound'
import { assertSystemTimeValidForWrite } from '../lib/systemTimeValidation'

const LOCAL_STORAGE_KEY = 'crm_local_expenses'

export function getLocalExpenses(): Expense[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '[]')
  } catch {
    return []
  }
}

export function saveLocalExpenses(list: Expense[], dispatchEvent = true) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list))
    if (dispatchEvent) {
      window.dispatchEvent(new CustomEvent('crm_expenses_changed'))
    }
  } catch {}
}

export const EXPENSE_CATEGORIES: { id: ExpenseCategory; label: string; icon: string; color: string }[] = [
  { id: 'rent', label: 'Ofis ijarasi', icon: '🏢', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { id: 'marketing', label: 'Reklama & Marketing', icon: '📣', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { id: 'utilities', label: 'Kommunal & Internet', icon: '⚡', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'stationery', label: 'Kantselyariya & Jihozlar', icon: '📎', color: 'bg-slate-50 text-slate-700 border-slate-200' },
  { id: 'salary', label: 'Xodimlar maoshi', icon: '👥', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'food', label: 'Choy, kofe & Ofis ovqatlari', icon: '☕', color: 'bg-orange-50 text-orange-700 border-orange-200' },
  { id: 'tax', label: 'Soliq & Bank komissiyasi', icon: '🏛️', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  { id: 'other', label: 'Boshqa operatsion chiqimlar', icon: '📦', color: 'bg-neutral-50 text-neutral-700 border-neutral-200' },
]

export function getCategoryInfo(cat: ExpenseCategory) {
  return EXPENSE_CATEGORIES.find((c) => c.id === cat) || {
    id: 'other',
    label: 'Boshqa chiqim',
    icon: '📦',
    color: 'bg-neutral-50 text-neutral-700 border-neutral-200',
  }
}

import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin, isSuperAdminUser } from '../lib/authAccessControl'

let sharedExpensesUnsub: (() => void) | null = null
let sharedExpensesCount = 0

export function useExpenses() {
  const { user, profile } = useAuth()
  const queryClient = useQueryClient()
  const [localList, setLocalList] = useState<Expense[]>(getLocalExpenses)
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const canAccessExpenses = Boolean(
    user && profile && (isSuperAdminOrAdmin(profile, user?.email) || profile.role === 'cashier')
  )

  useEffect(() => {
    const handleLocal = () => setLocalList(getLocalExpenses())
    window.addEventListener('crm_expenses_changed', handleLocal)

    if (!canAccessExpenses) {
      return () => {
        window.removeEventListener('crm_expenses_changed', handleLocal)
      }
    }

    // Shared ref-counted realtime listener (privileged finance roles only)
    sharedExpensesCount += 1
    if (sharedExpensesCount === 1) {
      try {
        const q = query(collection(db, 'expenses'), orderBy('date', 'desc'))
        sharedExpensesUnsub = onSnapshot(
          q,
          (snap) => {
            const items: Expense[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
            saveLocalExpenses(items, false)
            queryClient.setQueryData(['expenses', true], items)
            queryClient.setQueryData(['expenses'], items)
          },
          (err) => console.warn('Expenses onSnapshot error, using local:', err)
        )
      } catch (e) {
        console.warn('onSnapshot expenses failed:', e)
      }
    }

    return () => {
      window.removeEventListener('crm_expenses_changed', handleLocal)
      sharedExpensesCount = Math.max(0, sharedExpensesCount - 1)
      if (sharedExpensesCount === 0 && sharedExpensesUnsub) {
        sharedExpensesUnsub()
        sharedExpensesUnsub = null
      }
    }
  }, [queryClient, canAccessExpenses])

  const { data: expenses = canAccessExpenses ? localList : [], isLoading, refetch } = useQuery({
    queryKey: ['expenses', canAccessExpenses],
    enabled: canAccessExpenses,
    queryFn: async () => {
      try {
        const q = query(collection(db, 'expenses'), orderBy('date', 'desc'))
        const snap = await getDocs(q)
        const items: Expense[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
        saveLocalExpenses(items)
        return items
      } catch (err) {
        console.warn('Loading expenses from local cache:', err)
        return getLocalExpenses()
      }
    },
    initialData: canAccessExpenses ? localList : [],
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  // Add Expense Mutation (Automatically locks in system when entered)
  const addExpenseMutation = useMutation({
    mutationFn: async (data: Omit<Expense, 'id' | 'created_at'>) => {
      const { serverIso: nowIso } = await assertSystemTimeValidForWrite('addExpense')
      const receiptNumber = data.receipt_number || `CKO-${Date.now().toString().slice(-6)}`
      
      // Auto-lock: any expense entered by super admin (or entered into system) is permanently frozen
      const isLocked = true
      const payload: Omit<Expense, 'id'> = {
        ...data,
        is_locked: isLocked,
        locked_by: profile?.id || (user as any)?.uid || 'super_admin',
        locked_by_name: profile?.full_name || 'Super Admin',
        locked_at: nowIso,
        receipt_number: receiptNumber,
        created_at: nowIso,
        updated_at: nowIso,
      }

      // Optimistic local add
      const tempId = `exp_${Date.now()}`
      const optimisticItem: Expense = { id: tempId, ...payload }
      const current = getLocalExpenses()
      saveLocalExpenses([optimisticItem, ...current])

      try {
        const docRef = await addDoc(collection(db, 'expenses'), payload)
        const savedItem: Expense = { id: docRef.id, ...payload }
        const updated = getLocalExpenses().map((e) => (e.id === tempId ? savedItem : e))
        saveLocalExpenses(updated)
        return savedItem
      } catch (err) {
        console.warn('Firestore addDoc error, kept locally:', err)
        return optimisticItem
      }
    },
    onSuccess: (item) => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] })
      queryClient.invalidateQueries({ queryKey: ['revenue-stats'] })
      soundNotifier.playSuccessSound()
      toast.success(`Chiqim tizimga qotirildi va saqlandi (${item.receipt_number})`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Chiqim saqlashda xatolik yuz berdi')
    },
  })

  // Delete Expense Mutation (Protected: only Super Admin can delete locked expenses)
  const deleteExpenseMutation = useMutation({
    mutationFn: async (id: string) => {
      await assertSystemTimeValidForWrite('deleteExpense')
      const target = getLocalExpenses().find((e) => e.id === id) || expenses.find((e) => e.id === id)
      if (target?.is_locked && !isSuperAdmin) {
        throw new Error("Ushbu chiqim Super Admin tomonidan tizimda qotirilgan (muhrlangan). Uni faqat Super Admin o'chira oladi!")
      }

      const updated = getLocalExpenses().filter((e) => e.id !== id)
      saveLocalExpenses(updated)

      try {
        await deleteDoc(doc(db, 'expenses', id))
      } catch (err) {
        console.warn('Firestore deleteDoc note:', err)
      }
      return id
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] })
      queryClient.invalidateQueries({ queryKey: ['revenue-stats'] })
      toast.success('Chiqim orderi muvaffaqiyatli o\'chirildi')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Chiqimni o\'chirish taqiqlandi')
    },
  })

  // Update Expense Mutation (Protected: only Super Admin can edit locked expenses)
  const updateExpenseMutation = useMutation({
    mutationFn: async (data: Expense) => {
      const target = getLocalExpenses().find((e) => e.id === data.id) || expenses.find((e) => e.id === data.id)
      if (target?.is_locked && !isSuperAdmin) {
        throw new Error("Ushbu chiqim Super Admin tomonidan tizimda qotirilgan. Uni faqat Super Admin o'zgartira oladi!")
      }

      const { serverIso: nowIso } = await assertSystemTimeValidForWrite('updateExpense')
      const payload: Expense = {
        ...data,
        updated_at: nowIso,
      }

      const updated = getLocalExpenses().map((e) => (e.id === data.id ? payload : e))
      saveLocalExpenses(updated)

      try {
        await updateDoc(doc(db, 'expenses', data.id), payload as any)
      } catch (err) {
        console.warn('Firestore updateDoc note:', err)
      }
      return payload
    },
    onSuccess: (item) => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] })
      queryClient.invalidateQueries({ queryKey: ['revenue-stats'] })
      toast.success(`Chiqim orderi (${item.receipt_number}) muvaffaqiyatli yangilandi`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Chiqimni yangilash taqiqlandi')
    },
  })

  return {
    expenses,
    isLoading,
    refetch,
    addExpense: addExpenseMutation.mutateAsync,
    isAdding: addExpenseMutation.isPending,
    deleteExpense: deleteExpenseMutation.mutateAsync,
    isDeleting: deleteExpenseMutation.isPending,
    updateExpense: updateExpenseMutation.mutateAsync,
    isUpdating: updateExpenseMutation.isPending,
    isSuperAdmin,
  }
}
