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

export function usePayments(clientId?: string) {
  return useQuery({
    queryKey: ['payments', clientId],
    queryFn: async () => {
      try {
        const paymentsRef = collection(db, 'payments')
        let q = query(paymentsRef)
        if (clientId) {
          q = query(paymentsRef, where('client_id', '==', clientId))
        }

        const snapshot = await getDocs(q)
        let list: Payment[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        } as Payment))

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
  return useMutation({
    mutationFn: async (data: Partial<Payment>) => {
      const now = new Date().toISOString()
      const paymentData = {
        client_id: data.client_id || null,
        created_by: data.created_by || '',
        amount: Number(data.amount) || 0,
        payment_date: data.payment_date || now,
        description: data.description || null,
        payment_type: data.payment_type || 'cash',
        payment_status: data.payment_status || 'paid',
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
  return useMutation({
    mutationFn: async (id: string) => {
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
  return useQuery({
    queryKey: ['revenue-stats'],
    queryFn: async (): Promise<RevenueStats> => {
      let payments: Payment[] = []
      try {
        const snap = await getDocs(collection(db, 'payments'))
        payments = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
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
  return useQuery({
    queryKey: ['revenue-chart'],
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        const snap = await getDocs(collection(db, 'payments'))
        payments = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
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
  return useQuery({
    queryKey: ['monthly-revenue'],
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        const snap = await getDocs(collection(db, 'payments'))
        payments = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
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
  return useQuery({
    queryKey: ['payments-by-type', period],
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        const snap = await getDocs(collection(db, 'payments'))
        payments = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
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
  return useQuery({
    queryKey: ['recent-payments', limitCount],
    queryFn: async () => {
      let payments: Payment[] = []
      try {
        const snap = await getDocs(collection(db, 'payments'))
        payments = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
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
