import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  subDays,
  subWeeks,
  subMonths,
  subYears,
  isWithinInterval,
  format,
} from 'date-fns'
import toast from 'react-hot-toast'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { isSuperAdminUser } from '../lib/authAccessControl'
import { toSafeDate } from '../lib/dateUtils'
import { useClients } from '../hooks/useClients'
import { usePayments } from '../hooks/usePayments'
import { useExpenses } from '../hooks/useExpenses'
import { useManagerPayouts } from '../hooks/useManagerPayouts'
import { useProfiles } from '../hooks/useProfiles'
import { useDailySettlements } from '../hooks/useDailySettlements'
import { useRecentActivity } from '../hooks/useDashboard'
import { isClientPaidRecord, useMonthlyFinancials } from '../hooks/useMonthlyFinancials'
import { computeManagerCommissions } from '../lib/commission'
import DashboardHeader from '../components/dashboard/DashboardHeader'
import DashboardKpiCards, { type DashboardKpiData } from '../components/dashboard/DashboardKpiCards'
import FinancialAnalytics from '../components/dashboard/FinancialAnalytics'
import ApplicationStatistics from '../components/dashboard/ApplicationStatistics'
import CustomerAnalytics from '../components/dashboard/CustomerAnalytics'
import ServiceAnalytics from '../components/dashboard/ServiceAnalytics'
import ManagerPerformance from '../components/dashboard/ManagerPerformance'
import RecentActivities from '../components/dashboard/RecentActivities'
import QuickActions from '../components/dashboard/QuickActions'
import LatestTransactions from '../components/dashboard/LatestTransactions'
import MonthlyHistoryModal from '../components/modals/MonthlyHistoryModal'
import ManagerProfileModal from '../components/modals/ManagerProfileModal'
import { useWinterSeason } from '../components/winter/WinterSeasonController'
import WinterHomeDashboard from '../components/winter/WinterHomeDashboard'
import { sanitizeCsvCell, type DashboardPeriod } from '../components/dashboard/dashboardUtils'
import type { Client } from '../types'

function getPeriodIntervals(period: DashboardPeriod): {
  current: { start: Date; end: Date } | null
  previous: { start: Date; end: Date } | null
} {
  const now = new Date()
  if (period === 'today') {
    const yesterday = subDays(now, 1)
    return {
      current: { start: startOfDay(now), end: endOfDay(now) },
      previous: { start: startOfDay(yesterday), end: endOfDay(yesterday) },
    }
  }
  if (period === 'week') {
    const lastWeek = subWeeks(now, 1)
    return {
      current: {
        start: startOfWeek(now, { weekStartsOn: 1 }),
        end: endOfWeek(now, { weekStartsOn: 1 }),
      },
      previous: {
        start: startOfWeek(lastWeek, { weekStartsOn: 1 }),
        end: endOfWeek(lastWeek, { weekStartsOn: 1 }),
      },
    }
  }
  if (period === 'month') {
    const lastMonth = subMonths(now, 1)
    return {
      current: { start: startOfMonth(now), end: endOfMonth(now) },
      previous: { start: startOfMonth(lastMonth), end: endOfMonth(lastMonth) },
    }
  }
  if (period === 'year') {
    const lastYear = subYears(now, 1)
    return {
      current: { start: startOfYear(now), end: endOfYear(now) },
      previous: { start: startOfYear(lastYear), end: endOfYear(lastYear) },
    }
  }
  return { current: null, previous: null }
}

export default function Dashboard() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { profile, user } = useAuth()

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isAdmin = isSuperAdmin || profile?.role === 'admin'
  const isCashier = profile?.role === 'cashier'
  const canAccessCashier = isCashier || isAdmin
  const { isWinterActive } = useWinterSeason()

  const [period, setPeriod] = useState<DashboardPeriod>('month')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [monthlyHistoryOpen, setMonthlyHistoryOpen] = useState(false)
  const [selectedManagerId, setSelectedManagerId] = useState<string | null>(null)

  const {
    data: rawClients = [],
    isLoading: clientsLoading,
    error: clientsError,
    refetch: refetchClients,
  } = useClients({ status: 'all', includeArchived: true })
  const { data: payments = [], isLoading: paymentsLoading, refetch: refetchPayments } = usePayments()
  const { expenses = [], isLoading: expensesLoading, refetch: refetchExpenses } = useExpenses()
  const { payouts = [], isLoading: payoutsLoading, refetch: refetchPayouts } = useManagerPayouts()
  const { data: profiles = [], isLoading: profilesLoading, refetch: refetchProfiles } = useProfiles()
  const { settlements = {} } = useDailySettlements()
  const { data: recentActivity = [], isLoading: activityLoading } = useRecentActivity()
  const { refetchAll: refetchMonthly } = useMonthlyFinancials()

  // Deduplicate clients across active and archived blocks
  const clients = useMemo<Client[]>(() => {
    const map = new Map<string, Client>()
    rawClients.forEach((c) => {
      if (!c || c.deleted_at) return
      const existing = map.get(c.id)
      if (!existing) {
        map.set(c.id, c)
      } else {
        const prevTs = new Date(existing.updated_at || existing.created_at || 0).getTime()
        const nextTs = new Date(c.updated_at || c.created_at || 0).getTime()
        if (nextTs >= prevTs) map.set(c.id, c)
      }
    })
    return Array.from(map.values())
  }, [rawClients])

  // Single authoritative calculation of period & previous-period KPIs
  const kpiData = useMemo<DashboardKpiData>(() => {
    const { current, previous } = getPeriodIntervals(period)
    const paidClients = clients.filter((c) => isClientPaidRecord(c))
    const validPayments = payments.filter((p) => !p.deleted_at && p.payment_status === 'paid')

    const computeSlice = (interval: { start: Date; end: Date } | null) => {
      const slicePaidClients = interval
        ? paidClients.filter((c) => {
            const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
            return d ? isWithinInterval(d, interval) : false
          })
        : paidClients

      const slicePayments = interval
        ? validPayments.filter((p) => {
            const d = toSafeDate(p.payment_date || p.created_at)
            return d ? isWithinInterval(d, interval) : false
          })
        : validPayments

      const sliceExpenses = interval
        ? expenses.filter((e) => {
            const d = toSafeDate(e.date || e.created_at)
            return d ? isWithinInterval(d, interval) : false
          })
        : expenses

      const sliceCreatedClients = interval
        ? clients.filter((c) => {
            const d = toSafeDate(c.created_at)
            return d ? isWithinInterval(d, interval) : false
          })
        : clients

      const clientRev = slicePaidClients.reduce(
        (sum, c) => sum + (Number(c.service_price ?? c.amount ?? 0) || 0),
        0
      )
      const paymentRev = slicePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
      const revenue = Math.max(clientRev, paymentRev)

      const serviceCosts = slicePaidClients.reduce(
        (sum, c) => sum + (Number(c.service_cost ?? 0) || 0),
        0
      )
      const officeExpenses = sliceExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
      const totalExpenses = serviceCosts + officeExpenses

      return {
        revenue,
        expenses: totalExpenses,
        netProfit: revenue - totalExpenses,
        newCustomers: sliceCreatedClients.length,
        paidCount: Math.max(slicePaidClients.length, slicePayments.length),
      }
    }

    const curr = computeSlice(current)
    const prev = previous
      ? computeSlice(previous)
      : { revenue: 0, expenses: 0, netProfit: 0, newCustomers: 0, paidCount: 0 }

    const activeCustomers = clients.filter(
      (c) => c.status === 'active' || c.status === 'completed' || c.status === 'pending'
    ).length

    return {
      revenue: curr.revenue,
      prevRevenue: prev.revenue,
      expenses: curr.expenses,
      prevExpenses: prev.expenses,
      netProfit: curr.netProfit,
      prevNetProfit: prev.netProfit,
      totalCustomers: clients.length,
      newCustomers: curr.newCustomers,
      activeCustomers,
      prevNewCustomers: prev.newCustomers,
      paidCount: curr.paidCount,
    }
  }, [clients, payments, expenses, period])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      await Promise.allSettled([
        refetchClients(),
        refetchPayments(),
        refetchExpenses(),
        refetchPayouts(),
        refetchProfiles(),
        refetchMonthly(),
        qc.invalidateQueries({ queryKey: ['recent-activity'] }),
        qc.invalidateQueries({ queryKey: ['daily_settlements'] }),
      ])
      toast.success("Boshqaruv paneli ma'lumotlari yangilandi")
    } finally {
      setIsRefreshing(false)
    }
  }

  const handleExportReport = () => {
    try {
      const lines: string[] = []
      lines.push(['SAK PRIME TRAVEL — Moliyaviy va Biznes Hisobot', format(new Date(), 'dd.MM.yyyy HH:mm')].map(sanitizeCsvCell).join(','))
      lines.push('')
      lines.push(['Ko\'rsatkich', 'Qiymat'].map(sanitizeCsvCell).join(','))
      lines.push(['Jami daromad', kpiData.revenue].map(sanitizeCsvCell).join(','))
      lines.push(['Jami xarajatlar', kpiData.expenses].map(sanitizeCsvCell).join(','))
      lines.push(['Sof foyda', kpiData.netProfit].map(sanitizeCsvCell).join(','))
      lines.push(['Jami mijozlar', kpiData.totalCustomers].map(sanitizeCsvCell).join(','))
      lines.push(['Faol mijozlar', kpiData.activeCustomers].map(sanitizeCsvCell).join(','))
      lines.push('')
      lines.push(['Menejer', 'Arizalar', 'Jami tushum', 'Sof foyda', '40% ulush'].map(sanitizeCsvCell).join(','))

      profiles
        .filter((p) => p.is_active !== false && !p.deleted_at)
        .forEach((m) => {
          const stats = computeManagerCommissions(m.id, m.full_name, clients, settlements)
          lines.push(
            [
              m.full_name,
              stats.totalClientsCount,
              stats.totalRevenue,
              stats.totalNetProfit,
              stats.totalCommission,
            ]
              .map(sanitizeCsvCell)
              .join(',')
          )
        })

      const csvContent = '\uFEFF' + lines.join('\r\n')
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `sak-prime-hisobot-${format(new Date(), 'yyyy-MM-dd')}.csv`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      toast.success('Hisobot CSV fayl sifatida yuklab olindi')
    } catch (err) {
      toast.error('Hisobotni eksport qilishda xatolik yuz berdi')
    }
  }

  const isCoreLoading = clientsLoading || paymentsLoading || expensesLoading

  if (clientsError && clients.length === 0) {
    return (
      <div className="rounded-[18px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-[#EF4444] flex items-center justify-center mx-auto">
          <AlertTriangle size={22} />
        </div>
        <h2 className="text-base font-bold text-[#151A35] dark:text-white">
          Ma&apos;lumotlarni yuklashda xatolik yuz berdi
        </h2>
        <p className="text-xs text-[#78819B] dark:text-slate-400 max-w-md mx-auto">
          Tarmoq ulanishini tekshirib qayta urinib ko&apos;ring.
        </p>
        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#635BFF] text-white text-xs font-semibold hover:bg-[#5249F5] transition-colors cursor-pointer"
        >
          <RefreshCw size={14} />
          <span>Qayta yuklash</span>
        </button>
      </div>
    )
  }

  if (isWinterActive) {
    return (
      <>
        <WinterHomeDashboard
          clients={clients}
          payments={payments}
          expenses={expenses}
          profiles={profiles}
          settlements={settlements}
          isLoading={isCoreLoading}
          isProfilesLoading={profilesLoading}
          onOpenMonthlyHistory={() => setMonthlyHistoryOpen(true)}
          onSelectManager={(id) => setSelectedManagerId(id)}
        />

        {/* Preserved Modals */}
        <MonthlyHistoryModal
          open={monthlyHistoryOpen}
          onClose={() => setMonthlyHistoryOpen(false)}
        />

        <ManagerProfileModal
          open={Boolean(selectedManagerId)}
          onClose={() => setSelectedManagerId(null)}
          managerId={selectedManagerId || undefined}
        />
      </>
    )
  }

  return (
    <div className="space-y-6 pb-4">
      {/* 1. Dashboard Header */}
      <DashboardHeader
        userName={profile?.full_name}
        isSuperAdmin={isSuperAdmin}
        period={period}
        onPeriodChange={setPeriod}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        onExportReport={handleExportReport}
      />

      {/* 2. Main KPI Cards (4-in-a-row) */}
      <DashboardKpiCards
        data={kpiData}
        period={period}
        isLoading={isCoreLoading}
        onOpenMonthlyHistory={() => setMonthlyHistoryOpen(true)}
        onNavigate={(path) => navigate(path)}
      />

      {/* 3. Financial Analytics (Dynamics ComposedChart + Profit Distribution + 40% Pool) */}
      <FinancialAnalytics
        clients={clients}
        payments={payments}
        expenses={expenses}
        isLoading={isCoreLoading}
        periodRevenue={kpiData.revenue}
        periodExpenses={kpiData.expenses}
        periodNetProfit={kpiData.netProfit}
        isSuperAdminOrAdmin={isAdmin}
      />

      {/* 4. Business Performance Section (Application Stats + Customer Analytics + Service Analytics) */}
      <section aria-label="Biznes samaradorligi ko'rsatkichlari" className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        <ApplicationStatistics clients={clients} isLoading={clientsLoading} />
        <CustomerAnalytics clients={clients} isLoading={clientsLoading} />
        <ServiceAnalytics clients={clients} isLoading={clientsLoading} />
      </section>

      {/* 5. Quick Actions */}
      <QuickActions canAccessCashier={canAccessCashier} isCashier={isCashier} />

      {/* 6. Manager Performance Ranking + Recent Activities Timeline */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8">
          <ManagerPerformance
            profiles={profiles}
            clients={clients}
            settlements={settlements}
            period={period}
            isLoading={profilesLoading || clientsLoading}
            onSelectManager={(id) => setSelectedManagerId(id)}
          />
        </div>
        <div className="xl:col-span-4">
          <RecentActivities
            activityLogs={recentActivity}
            clients={clients}
            payments={payments}
            expenses={expenses}
            payouts={payouts}
            profiles={profiles}
            isLoading={activityLoading || clientsLoading || payoutsLoading}
            isAdmin={isAdmin}
          />
        </div>
      </section>

      {/* 7. Latest Transactions Table */}
      <LatestTransactions
        clients={clients}
        payments={payments}
        profiles={profiles}
        isLoading={clientsLoading || paymentsLoading}
      />

      {/* Preserved Modals */}
      <MonthlyHistoryModal
        open={monthlyHistoryOpen}
        onClose={() => setMonthlyHistoryOpen(false)}
      />

      <ManagerProfileModal
        open={Boolean(selectedManagerId)}
        onClose={() => setSelectedManagerId(null)}
        managerId={selectedManagerId || undefined}
      />
    </div>
  )
}
