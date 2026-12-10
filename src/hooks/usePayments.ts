import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  query,
  where,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { toSafeTimeMs, safeFormatDate } from '../lib/dateUtils'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminOrAdmin, isSuperAdminUser } from '../lib/authAccessControl'
import type { Payment, RevenueStats } from '../types'
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  subDays,
  format,
} from 'date-fns'

async function fetchScopedPayments(staffId: string, isPrivileged: boolean): Promise<Payment[]> {
  const paymentsRef = collection(db, 'payments')
  if (isPrivileged) {
    const snapshot = await getDocs(query(paymentsRef))
    return snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    } as Payment))
  }
  const [createdSnap, managerSnap] = await Promise.all([
    getDocs(query(paymentsRef, where('created_by', '==', staffId))),
    getDocs(query(paymentsRef, where('manager_id', '==', staffId))),
  ])
  const seen = new Set<string>()
  const list: Payment[] = []
  ;[...createdSnap.docs, ...managerSnap.docs].forEach((docSnap) => {
    if (!seen.has(docSnap.id)) {
      seen.add(docSnap.id)
      list.push({ id: docSnap.id, ...docSnap.data() } as Payment)
    }
  })
  return list
}

export function usePayments(clientId?: string) {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  return useQuery({
    queryKey: ['payments', clientId, staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      try {
        let list: Payment[] = []
        if (clientId && isPrivileged) {
          const snapshot = await getDocs(query(collection(db, 'payments'), where('client_id', '==', clientId)))
          list = snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() } as Payment))
        } else {
          list = await fetchScopedPayments(staffId, isPrivileged)
          if (clientId) {
            list = list.filter((p) => p.client_id === clientId)
          }
        }

        list = list.filter((p) => !p.deleted_at)
        list.sort((a, b) => toSafeTimeMs(b.payment_date || b.created_at) - toSafeTimeMs(a.payment_date || a.created_at))

        localStorage.setItem('crm_local_payments', JSON.stringify(list))
        return list
      } catch (err) {
        console.warn('Could not load payments from Firestore, using local storage:', err)
        const localPayments = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
        let list = localPayments.filter((p: any) => !p.deleted_at)
        if (clientId) {
          list = list.filter((p: any) => p.client_id === clientId)
        }
        return list as Payment[]
      }
    },
    staleTime: 45_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  })
}

export function useCreatePayment() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)

  return useMutation({
    mutationFn: async (data: Partial<Payment>) => {
      const now = new Date().toISOString()
      const paymentData = {
        client_id: data.client_id || null,
        created_by: data.created_by || staffId,
        manager_id: data.manager_id || staffId,
        amount: Number(data.amount) || 0,
        payment_date: data.payment_date || now,
        description: data.description || null,
        payment_type: data.payment_type || 'cash',
        payment_status: isSuperAdmin ? (data.payment_status || 'paid') : 'pending',
        deleted_at: null,
        created_at: now,
        updated_at: now,
      }

      let result: Payment

      try {
        const docRef = await addDoc(collection(db, 'payments'), paymentData)
        result = { id: docRef.id, ...paymentData } as Payment
      } catch (err) {
        console.warn('Firestore addDoc error for payment, saving locally:', err)
        result = { id: `pay_${Date.now()}`, ...paymentData } as Payment
      }

      const local = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      local.unshift(result)
      localStorage.setItem('crm_local_payments', JSON.stringify(local))

      return result
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] })
      qc.invalidateQueries({ queryKey: ['revenue-stats'] })
      qc.invalidateQueries({ queryKey: ['revenue-chart'] })
      qc.invalidateQueries({ queryKey: ['dashboard-stats'] })
      qc.invalidateQueries({ queryKey: ['recent-payments'] })
      qc.invalidateQueries({ queryKey: ['cashier-clients'] })
    },
  })
}

export function useDeletePayment() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()

  return useMutation({
    mutationFn: async (id: string) => {
      if (!isSuperAdminUser(profile, user?.email)) {
        throw new Error("To'lov yozuvini faqat Super Admin o'chira oladi")
      }
      const now = new Date().toISOString()
      try {
        await updateDoc(doc(db, 'payments', id), {
          deleted_at: now,
        })
      } catch (err) {
        console.warn('Firestore delete payment error:', err)
      }

      const local = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      const updated = local.filter((p: any) => p.id !== id)
      localStorage.setItem('crm_local_payments', JSON.stringify(updated))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] })
      qc.invalidateQueries({ queryKey: ['revenue-stats'] })
      qc.invalidateQueries({ queryKey: ['revenue-chart'] })
      qc.invalidateQueries({ queryKey: ['recent-payments'] })
    },
  })
}

export function useRevenueStats() {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  return useQuery({
    queryKey: ['revenue-stats', staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async (): Promise<RevenueStats> => {
      let payments: Payment[] = []
      try {
        payments = await fetchScopedPayments(staffId, isPrivileged)
      } catch (e) {
        payments = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      }

      const now = new Date()
      const dayStart = startOfDay(now).toISOString()
      const dayEnd = endOfDay(now).toISOString()
      const weekStart = startOfWeek(now, { weekStartsOn: 1 }).toISOString()
      const weekEnd = endOfWeek(now, { weekStartsOn: 1 }).toISOString()
      const monthStart = startOfMonth(now).toISOString()
      const monthEnd = endOfMonth(now).toISOString()

      const validPaid = payments.filter((p) => !p.deleted_at && p.payment_status === 'paid')

      const daily = validPaid.filter((p) => {
        const d = p.payment_date || p.created_at
        return d && d >= dayStart && d <= dayEnd
      })

      const weekly = validPaid.filter((p) => {
        const d = p.payment_date || p.created_at
        return d && d >= weekStart && d <= weekEnd
      })

      const monthly = validPaid.filter((p) => {
        const d = p.payment_date || p.created_at
        return d && d >= monthStart && d <= monthEnd
      })

      const sum = (rows: Payment[]) => rows.reduce((acc, r) => acc + (Number(r.amount) || 0), 0)

      return {
        daily: sum(daily),
        weekly: sum(weekly),
        monthly: sum(monthly),
        daily_count: daily.length,
        weekly_count: weekly.length,
        monthly_count: monthly.length,
      }
    },
    staleTime: 45_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  })
}

export function useRevenueChart() {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  return useQuery({
    queryKey: ['revenue-chart', staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        payments = await fetchScopedPayments(staffId, isPrivileged)
      } catch (e) {
        payments = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      }

      const now = new Date()
      const byDay: Record<string, number> = {}
      for (let i = 0; i < 30; i++) {
        const d = subDays(now, 29 - i)
        byDay[format(d, 'yyyy-MM-dd')] = 0
      }

      payments
        .filter((p) => !p.deleted_at && p.payment_status === 'paid')
        .forEach((row) => {
          const dateStr = row.payment_date || row.created_at
          const key = safeFormatDate(dateStr, 'yyyy-MM-dd', '')
          if (key && key in byDay) {
            byDay[key] = (byDay[key] ?? 0) + (Number(row.amount) || 0)
          }
        })

      return Object.entries(byDay).map(([date, amount]) => ({
        date,
        label: safeFormatDate(date, 'dd/MM', date),
        amount,
      }))
    },
    staleTime: 45_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  })
}

export function useMonthlyRevenue() {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  return useQuery({
    queryKey: ['monthly-revenue', staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        payments = await fetchScopedPayments(staffId, isPrivileged)
      } catch (e) {
        payments = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      }

      const byMonth: Record<string, { amount: number; count: number }> = {}
      payments
        .filter((p) => !p.deleted_at && p.payment_status === 'paid')
        .forEach((row) => {
          const dateStr = row.payment_date || row.created_at
          const key = safeFormatDate(dateStr, 'yyyy-MM', '')
          if (key) {
            if (!byMonth[key]) byMonth[key] = { amount: 0, count: 0 }
            byMonth[key].amount += Number(row.amount) || 0
            byMonth[key].count += 1
          }
        })

      return Object.entries(byMonth)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, stats]) => ({
          month,
          label: safeFormatDate(month + '-01', 'MMM yyyy', month),
          amount: stats.amount,
          count: stats.count,
        }))
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

export function usePaymentsByType(period: 'month' | 'all' = 'month') {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  return useQuery({
    queryKey: ['payments-by-type', period, staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        payments = await fetchScopedPayments(staffId, isPrivileged)
      } catch (e) {
        payments = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      }

      const now = new Date()
      const mStart = startOfMonth(now).toISOString()
      const mEnd = endOfMonth(now).toISOString()

      const byType: Record<string, number> = { cash: 0, card: 0, transfer: 0, other: 0 }

      payments
        .filter((p) => !p.deleted_at && p.payment_status === 'paid')
        .filter((p) => {
          if (period === 'month') {
            const d = p.payment_date || p.created_at
            return d && d >= mStart && d <= mEnd
          }
          return true
        })
        .forEach((row) => {
          const type = row.payment_type || 'other'
          if (type in byType) {
            byType[type] += Number(row.amount) || 0
          } else {
            byType.other += Number(row.amount) || 0
          }
        })

      const labels: Record<string, string> = {
        cash: 'Naqd',
        card: 'Karta',
        transfer: "O'tkazma",
        other: 'Boshqa',
      }

      return Object.entries(byType)
        .filter(([, v]) => v > 0)
        .map(([type, amount]) => ({ type, label: labels[type] || type, amount }))
    },
  })
}

export function useRecentPayments(limitCount = 10) {
  const { user, profile } = useAuth()
  const staffId = profile?.id || (user as any)?.uid || ''
  const isPrivileged = isSuperAdminOrAdmin(profile, user?.email) || profile?.role === 'cashier'

  return useQuery({
    queryKey: ['recent-payments', limitCount, staffId, isPrivileged],
    enabled: Boolean(user && profile),
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        payments = await fetchScopedPayments(staffId, isPrivileged)
      } catch (e) {
        payments = JSON.parse(localStorage.getItem('crm_local_payments') || '[]')
      }

      return payments
        .filter((p) => !p.deleted_at && p.payment_status === 'paid')
        .sort((a, b) => toSafeTimeMs(b.payment_date || b.created_at) - toSafeTimeMs(a.payment_date || a.created_at))
        .slice(0, limitCount)
    },
    staleTime: 45_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  })
}
