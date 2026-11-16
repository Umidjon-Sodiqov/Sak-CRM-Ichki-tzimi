import { useMemo } from 'react'
import { format } from 'date-fns'
import { useClients } from './useClients'
import { usePayments } from './usePayments'
import { useExpenses } from './useExpenses'
import type { Client, Payment, Expense } from '../types'

const UZ_MONTHS = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
]

const UZ_MONTHS_SHORT = [
  'Yan',
  'Fev',
  'Mar',
  'Apr',
  'May',
  'Iyn',
  'Iyl',
  'Avg',
  'Sen',
  'Okt',
  'Noy',
  'Dek',
]

export interface MonthlyBreakdownItem {
  name: string
  amount: number
  count: number
}

export interface MonthlyFinancialSummary {
  monthKey: string // YYYY-MM
  label: string // e.g. "Noyabr 2026"
  shortLabel: string // e.g. "Noy 26"
  isCurrentMonth: boolean
  revenue: number // Tasdiqlangan tushum (kirim)
  totalEntered: number // Bazaga kiritilgan jami summa (paid + pending)
  pendingAmount: number // Kutilayotgan to'lovlar summasi
  serviceCost: number // Davlat boji va xizmat tannarxi
  officeExpenses: number // Ofis operatsion xarajatlari
  netProfit: number // revenue - serviceCost - officeExpenses
  managerShare: number // 40% of (revenue - serviceCost)
  enteredCount: number // Bazaga kiritilgan arizalar soni
  paidCount: number // To'langan arizalar / to'lovlar soni
  pendingCount: number // Kutilayotgan arizalar soni
  collectionRate: number // 0 - 100%
  prevMonthDeltaPct: number | null // O'tgan oyga nisbatan % o'zgarish
  topServices: MonthlyBreakdownItem[]
  topManagers: MonthlyBreakdownItem[]
}

function getSafeMonthKey(dateStr?: string | null): string | null {
  if (!dateStr) return null
  // Check fast YYYY-MM prefix
  if (/^\d{4}-\d{2}/.test(dateStr)) {
    const candidate = dateStr.slice(0, 7)
    const [y, m] = candidate.split('-').map(Number)
    if (y >= 2020 && y <= 2099 && m >= 1 && m <= 12) return candidate
  }
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return null
  return format(d, 'yyyy-MM')
}

function formatUzMonthLabel(monthKey: string): { label: string; shortLabel: string } {
  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const monthIdx = Number(monthStr) - 1
  if (isNaN(year) || monthIdx < 0 || monthIdx > 11) {
    return { label: monthKey, shortLabel: monthKey }
  }
  return {
    label: `${UZ_MONTHS[monthIdx]} ${year}`,
    shortLabel: `${UZ_MONTHS_SHORT[monthIdx]} ${String(year).slice(-2)}`,
  }
}

export function isClientPaidRecord(c: Partial<Client>): boolean {
  return Boolean(
    !c.deleted_at &&
      (c.status === 'completed' ||
        c.status === 'active' ||
        c.payment_status === 'completed' ||
        c.payment_status === 'paid' ||
        c.cashier_confirmed_at)
  )
}

export function useMonthlyFinancials() {
  const { data: rawClients = [], isLoading: clientsLoading, refetch: refetchClients } = useClients({
    status: 'all',
    includeArchived: true,
  })
  const { data: rawPayments = [], isLoading: paymentsLoading, refetch: refetchPayments } = usePayments()
  const { expenses: rawExpenses = [], isLoading: expensesLoading } = useExpenses()

  const summary = useMemo(() => {
    const now = new Date()
    const currentMonthKey = format(now, 'yyyy-MM')

    // Deduplicate clients across active & archived collections by id
    const clientMap = new Map<string, Client>()
    rawClients.forEach((c) => {
      if (!c || c.deleted_at) return
      const existing = clientMap.get(c.id)
      if (!existing) {
        clientMap.set(c.id, c)
      } else {
        const existingTs = new Date(existing.updated_at || existing.created_at || 0).getTime()
        const nextTs = new Date(c.updated_at || c.created_at || 0).getTime()
        if (nextTs >= existingTs) clientMap.set(c.id, c)
      }
    })
    const clients = Array.from(clientMap.values())

    interface MutableBucket {
      monthKey: string
      totalEntered: number
      enteredCount: number
      pendingAmount: number
      pendingCount: number
      paidClientsSum: number
      paidClientsCount: number
      paidPaymentsSum: number
      paidPaymentsCount: number
      serviceCost: number
      officeExpenses: number
      servicesMap: Map<string, { amount: number; count: number }>
      managersMap: Map<string, { amount: number; count: number }>
    }

    const buckets = new Map<string, MutableBucket>()

    const getBucket = (monthKey: string): MutableBucket => {
      let b = buckets.get(monthKey)
      if (!b) {
        b = {
          monthKey,
          totalEntered: 0,
          enteredCount: 0,
          pendingAmount: 0,
          pendingCount: 0,
          paidClientsSum: 0,
          paidClientsCount: 0,
          paidPaymentsSum: 0,
          paidPaymentsCount: 0,
          serviceCost: 0,
          officeExpenses: 0,
          servicesMap: new Map(),
          managersMap: new Map(),
        }
        buckets.set(monthKey, b)
      }
      return b
    }

    // Always ensure current month exists even if empty
    getBucket(currentMonthKey)

    // 1. Aggregate clients (entered + paid + costs + pending + breakdowns)
    clients.forEach((c) => {
      const price = Number(c.service_price ?? c.amount ?? 0) || 0
      const cost = Number(c.service_cost ?? 0) || 0
      const enteredKey = getSafeMonthKey(c.created_at) || currentMonthKey
      const enteredBucket = getBucket(enteredKey)

      enteredBucket.totalEntered += price
      enteredBucket.enteredCount += 1

      const isPaid = isClientPaidRecord(c)

      if (isPaid) {
        const paidKey = getSafeMonthKey(c.cashier_confirmed_at || c.updated_at || c.created_at) || enteredKey
        const paidBucket = getBucket(paidKey)

        paidBucket.paidClientsSum += price
        paidBucket.paidClientsCount += 1
        paidBucket.serviceCost += cost

        const srvName = (c.service_type || 'Boshqa xizmat').trim()
        const prevSrv = paidBucket.servicesMap.get(srvName) || { amount: 0, count: 0 }
        paidBucket.servicesMap.set(srvName, {
          amount: prevSrv.amount + price,
          count: prevSrv.count + 1,
        })

        const mgrName = (
          c.manager_name ||
          c.assigned_profile?.full_name ||
          c.creator_name ||
          c.creator_profile?.full_name ||
          'Belgilanmagan'
        ).trim()
        const prevMgr = paidBucket.managersMap.get(mgrName) || { amount: 0, count: 0 }
        paidBucket.managersMap.set(mgrName, {
          amount: prevMgr.amount + price,
          count: prevMgr.count + 1,
        })
      } else {
        enteredBucket.pendingAmount += price
        enteredBucket.pendingCount += 1
      }
    })

    // 2. Aggregate payments
    rawPayments
      .filter((p: Payment) => !p.deleted_at && p.payment_status === 'paid')
      .forEach((p: Payment) => {
        const pKey = getSafeMonthKey(p.payment_date || p.created_at) || currentMonthKey
        const b = getBucket(pKey)
        b.paidPaymentsSum += Number(p.amount) || 0
        b.paidPaymentsCount += 1
      })

    // 3. Aggregate office expenses
    rawExpenses.forEach((e: Expense) => {
      const eKey = getSafeMonthKey(e.date || e.created_at) || currentMonthKey
      const b = getBucket(eKey)
      b.officeExpenses += Number(e.amount) || 0
    })

    // 4. Build chronological list (oldest -> newest) to calculate MoM % deltas cleanly
    const sortedAsc = Array.from(buckets.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey))

    const chronological: MonthlyFinancialSummary[] = sortedAsc.map((b, idx) => {
      const { label, shortLabel } = formatUzMonthLabel(b.monthKey)
      const revenue = Math.max(b.paidClientsSum, b.paidPaymentsSum)
      const paidCount = Math.max(b.paidClientsCount, b.paidPaymentsCount)
      const grossProfit = revenue - b.serviceCost
      const netProfit = grossProfit - b.officeExpenses
      const managerShare = Math.round(Math.max(0, grossProfit) * 0.4)
      const collectionRate =
        b.totalEntered > 0 ? Math.min(100, Math.round((revenue / b.totalEntered) * 100)) : revenue > 0 ? 100 : 0

      let prevMonthDeltaPct: number | null = null
      if (idx > 0) {
        const prev = sortedAsc[idx - 1]
        const prevRevenue = Math.max(prev.paidClientsSum, prev.paidPaymentsSum)
        if (prevRevenue > 0) {
          prevMonthDeltaPct = Math.round(((revenue - prevRevenue) / prevRevenue) * 100)
        }
      }

      const topServices: MonthlyBreakdownItem[] = Array.from(b.servicesMap.entries())
        .map(([name, stats]) => ({ name, amount: stats.amount, count: stats.count }))
        .sort((x, y) => y.amount - x.amount)
        .slice(0, 6)

      const topManagers: MonthlyBreakdownItem[] = Array.from(b.managersMap.entries())
        .map(([name, stats]) => ({ name, amount: stats.amount, count: stats.count }))
        .sort((x, y) => y.amount - x.amount)
        .slice(0, 6)

      return {
        monthKey: b.monthKey,
        label,
        shortLabel,
        isCurrentMonth: b.monthKey === currentMonthKey,
        revenue,
        totalEntered: b.totalEntered,
        pendingAmount: b.pendingAmount,
        serviceCost: b.serviceCost,
        officeExpenses: b.officeExpenses,
        netProfit,
        managerShare,
        enteredCount: b.enteredCount,
        paidCount,
        pendingCount: b.pendingCount,
        collectionRate,
        prevMonthDeltaPct,
        topServices,
        topManagers,
      }
    })

    const monthsHistory = [...chronological].sort((a, b) => b.monthKey.localeCompare(a.monthKey))
    const currentMonth =
      monthsHistory.find((m) => m.monthKey === currentMonthKey) ||
      monthsHistory[0]

    const allTimeTotalRevenue = monthsHistory.reduce((s, m) => s + m.revenue, 0)
    const allTimeTotalEntered = monthsHistory.reduce((s, m) => s + m.totalEntered, 0)
    const allTimeTotalNetProfit = monthsHistory.reduce((s, m) => s + m.netProfit, 0)

    return {
      currentMonthKey,
      currentMonth,
      monthsHistory,
      monthsChronological: chronological,
      allTimeTotalRevenue,
      allTimeTotalEntered,
      allTimeTotalNetProfit,
    }
  }, [rawClients, rawPayments, rawExpenses])

  const refetchAll = async () => {
    await Promise.allSettled([refetchClients(), refetchPayments()])
  }

  return {
    ...summary,
    isLoading: clientsLoading || paymentsLoading || expensesLoading,
    refetchAll,
  }
}
