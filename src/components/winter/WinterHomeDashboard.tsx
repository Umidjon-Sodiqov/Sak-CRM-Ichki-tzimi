import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import {
  Layers,
  Coins,
  TrendingUp,
  ArrowUpRight,
  ArrowRight,
  Users,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  Snowflake,
  Calendar,
} from 'lucide-react'
import { format, subDays, isWithinInterval, startOfDay, endOfDay } from 'date-fns'
import clsx from 'clsx'
import type { Client, Expense, Payment, Profile } from '../../types'
import { computeManagerCommissions, type DailySettlement } from '../../lib/commission'
import { isClientPaidRecord } from '../../hooks/useMonthlyFinancials'
import { formatUzbekCurrency } from '../../lib/services'
import { isSafeToday, toSafeDate, toSafeTimeMs } from '../../lib/dateUtils'
import { UZ_MONTHS_SHORT } from '../dashboard/dashboardUtils'
import NewYearDashboardBanner from './NewYearDashboardBanner'

interface WinterHomeDashboardProps {
  clients: Client[]
  payments: Payment[]
  expenses: Expense[]
  profiles: Profile[]
  settlements: Record<string, DailySettlement>
  isLoading: boolean
  isProfilesLoading: boolean
  onOpenMonthlyHistory: () => void
  onSelectManager: (managerId: string) => void
  /** Optional timestamp override for deterministic tests */
  overrideNowMs?: number
}

interface SevenDayPoint {
  key: string
  label: string
  kirim: number
  chiqim: number
  sofFoyda: number
}

const AVATAR_TONES = [
  'bg-gradient-to-br from-[#F59E0B] to-[#D97706]',
  'bg-gradient-to-br from-[#635BFF] to-[#7C3AED]',
  'bg-gradient-to-br from-[#EA580C] to-[#C2410C]',
  'bg-gradient-to-br from-[#0EA5E9] to-[#2563EB]',
  'bg-gradient-to-br from-[#10B981] to-[#059669]',
]

function formatCompactAxisM(value: number): string {
  if (value === 0) return '0'
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000
    return `${sign}${Number.isInteger(m) ? m : m.toFixed(1)}M`
  }
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}K`
  return `${sign}${Math.round(abs)}`
}

function formatTrendPercent(current: number, previous: number): string {
  if (previous === 0 && current === 0) return '0.0%'
  if (previous === 0) return current > 0 ? '+100%' : '-100%'
  const pct = ((current - previous) / Math.abs(previous)) * 100
  const capped = Math.max(-999, Math.min(999, pct))
  return `${capped >= 0 ? '+' : ''}${capped.toFixed(1)}%`
}

const WinterLineTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl bg-[#10193A] text-white px-3.5 py-2.5 shadow-xl border border-blue-300/20 text-xs space-y-1.5 min-w-[185px]">
      <p className="font-bold text-blue-100 border-b border-white/10 pb-1">{label}</p>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-200">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color }}
            />
            <span>{entry.name}</span>
          </span>
          <span className="font-bold tabular-nums">
            {formatUzbekCurrency(Number(entry.value || 0))}
          </span>
        </div>
      ))}
    </div>
  )
}

export default function WinterHomeDashboard({
  clients,
  payments,
  expenses,
  profiles,
  settlements,
  isLoading,
  isProfilesLoading,
  onOpenMonthlyHistory,
  onSelectManager,
  overrideNowMs,
}: WinterHomeDashboardProps) {
  const navigate = useNavigate()

  // 1. Live KPI metrics matching CRM's exact financial & archive formulas
  const kpiStats = useMemo(() => {
    const now = new Date()
    const validClients = clients.filter((c) => !c.deleted_at)
    const paidClients = validClients.filter((c) => isClientPaidRecord(c))
    const validPayments = payments.filter((p) => !p.deleted_at && p.payment_status === 'paid')

    // Archived days (unique past/archived YYYY-MM-DD days)
    const archivedDaySet = new Set<string>()
    const recentArchivedDaySet = new Set<string>()
    const sevenDaysAgo = startOfDay(subDays(now, 7))

    validClients.forEach((c) => {
      const created = toSafeDate(c.created_at)
      const isPastDay = created ? !isSafeToday(created) : false
      if (c.is_archived || isPastDay) {
        const dayKey = created
          ? format(created, 'yyyy-MM-dd')
          : c.created_at
          ? c.created_at.slice(0, 10)
          : null
        if (dayKey) {
          archivedDaySet.add(dayKey)
          if (created && created >= sevenDaysAgo) {
            recentArchivedDaySet.add(dayKey)
          }
        }
      }
    })

    // All-time totals (Jami kirim, Bojlar & chiqim, Sof foyda)
    const clientRevAll = paidClients.reduce(
      (sum, c) => sum + (Number(c.service_price ?? c.amount ?? 0) || 0),
      0
    )
    const paymentRevAll = validPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const totalRevenue = Math.max(clientRevAll, paymentRevAll)

    const totalServiceCosts = paidClients.reduce(
      (sum, c) => sum + (Number(c.service_cost ?? 0) || 0),
      0
    )
    const totalOfficeExpenses = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    const totalExpenses = totalServiceCosts + totalOfficeExpenses
    const netProfit = totalRevenue - totalExpenses

    // Real 30-day vs previous 30-day comparison for accurate trend pills
    const currWindow = { start: startOfDay(subDays(now, 29)), end: endOfDay(now) }
    const prevWindow = { start: startOfDay(subDays(now, 59)), end: endOfDay(subDays(now, 30)) }

    const computeWindow = (interval: { start: Date; end: Date }) => {
      const wPaidClients = paidClients.filter((c) => {
        const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
        return d ? isWithinInterval(d, interval) : false
      })
      const wPayments = validPayments.filter((p) => {
        const d = toSafeDate(p.payment_date || p.created_at)
        return d ? isWithinInterval(d, interval) : false
      })
      const wExpenses = expenses.filter((e) => {
        const d = toSafeDate(e.date || e.created_at)
        return d ? isWithinInterval(d, interval) : false
      })

      const cRev = wPaidClients.reduce(
        (s, c) => s + (Number(c.service_price ?? c.amount ?? 0) || 0),
        0
      )
      const pRev = wPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
      const rev = Math.max(cRev, pRev)
      const cost =
        wPaidClients.reduce((s, c) => s + (Number(c.service_cost ?? 0) || 0), 0) +
        wExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0)
      return { rev, cost, profit: rev - cost }
    }

    const curr = computeWindow(currWindow)
    const prev = computeWindow(prevWindow)

    return {
      archivedDaysCount: archivedDaySet.size,
      recentArchivedDaysCount: recentArchivedDaySet.size,
      totalRevenue,
      totalExpenses,
      netProfit,
      revenueTrend: formatTrendPercent(curr.rev, prev.rev),
      expenseTrend: formatTrendPercent(curr.cost, prev.cost),
      profitTrend: formatTrendPercent(curr.profit, prev.profit),
    }
  }, [clients, payments, expenses])

  // 2. Last 7 days smooth line chart ("So'nggi 7 kunlik ko'rsatkichlar")
  const last7DaysSeries = useMemo<SevenDayPoint[]>(() => {
    const now = new Date()
    const paidClients = clients.filter((c) => !c.deleted_at && isClientPaidRecord(c))
    const validPayments = payments.filter((p) => !p.deleted_at && p.payment_status === 'paid')

    const bucketMap = new Map<
      string,
      { label: string; clientRev: number; paymentRev: number; cost: number; office: number }
    >()

    const keys: string[] = []
    for (let i = 6; i >= 0; i--) {
      const d = subDays(now, i)
      const key = format(d, 'yyyy-MM-dd')
      keys.push(key)
      bucketMap.set(key, {
        label: `${d.getDate()}-${UZ_MONTHS_SHORT[d.getMonth()]}`,
        clientRev: 0,
        paymentRev: 0,
        cost: 0,
        office: 0,
      })
    }

    paidClients.forEach((c) => {
      const d = toSafeDate(c.cashier_confirmed_at || c.updated_at || c.created_at)
      if (!d) return
      const b = bucketMap.get(format(d, 'yyyy-MM-dd'))
      if (!b) return
      b.clientRev += Number(c.service_price ?? c.amount ?? 0) || 0
      b.cost += Number(c.service_cost ?? 0) || 0
    })

    validPayments.forEach((p) => {
      const d = toSafeDate(p.payment_date || p.created_at)
      if (!d) return
      const b = bucketMap.get(format(d, 'yyyy-MM-dd'))
      if (!b) return
      b.paymentRev += Number(p.amount) || 0
    })

    expenses.forEach((e) => {
      const d = toSafeDate(e.date || e.created_at)
      if (!d) return
      const b = bucketMap.get(format(d, 'yyyy-MM-dd'))
      if (!b) return
      b.office += Number(e.amount) || 0
    })

    return keys.map((key) => {
      const b = bucketMap.get(key)!
      const kirim = Math.max(b.clientRev, b.paymentRev)
      const chiqim = b.cost + b.office
      return {
        key,
        label: b.label,
        kirim,
        chiqim,
        sofFoyda: Math.max(0, kirim - chiqim),
      }
    })
  }, [clients, payments, expenses])

  // 3. Application Status Donut ("Arizalar holati") — real mutually exclusive Firestore status buckets
  const applicationStatusData = useMemo(() => {
    const activeList = clients.filter((c) => !c.deleted_at)
    const total = activeList.length

    let yangi = 0
    let jarayonda = 0
    let tolovKutilmoqda = 0
    let yakunlangan = 0
    let bekorQilingan = 0

    activeList.forEach((c) => {
      if (c.status === 'inactive' || c.status === 'blocked' || c.status === 'expired') {
        bekorQilingan += 1
        return
      }
      if (
        c.workflow_stage === 'completed' ||
        c.status === 'completed' ||
        c.payment_status === 'paid' ||
        c.payment_status === 'completed'
      ) {
        yakunlangan += 1
        return
      }
      if (c.workflow_stage === 'awaiting_payment' || c.payment_status === 'pending') {
        tolovKutilmoqda += 1
        return
      }
      if (c.workflow_stage === 'review' || c.status === 'active') {
        jarayonda += 1
        return
      }
      yangi += 1
    })

    const rows = [
      { key: 'new', label: 'Yangi ariza', value: yangi, color: '#7C3AED' },
      { key: 'in_progress', label: 'Jarayonda', value: jarayonda, color: '#3B82F6' },
      { key: 'awaiting_payment', label: "To'lov kutilmoqda", value: tolovKutilmoqda, color: '#F59E0B' },
      { key: 'completed', label: 'Yakunlangan', value: yakunlangan, color: '#10B981' },
      { key: 'cancelled', label: 'Bekor qilingan', value: bekorQilingan, color: '#EF4444' },
    ]

    const chartSlices = rows.filter((r) => r.value > 0)

    return {
      total,
      rows: rows.map((r) => ({
        ...r,
        pct: total > 0 ? Math.round((r.value / total) * 100) : 0,
      })),
      chartSlices:
        chartSlices.length > 0
          ? chartSlices
          : [{ key: 'empty', label: "Ma'lumot yo'q", value: 1, color: '#E2E8F0' }],
    }
  }, [clients])

  // 4. Today's Active Managers ("Bugungi faol menejerlar") — live Firestore + exact 40% commission formula
  const activeManagersInfo = useMemo(() => {
    const activeStaff = profiles.filter(
      (p) =>
        p.is_active !== false &&
        !p.deleted_at &&
        !p.is_deleted &&
        (p.role === 'manager' || p.role === 'admin' || p.role === 'super_admin' || p.role === 'cashier')
    )

    const enriched = activeStaff.map((m) => {
      const stats = computeManagerCommissions(m.id, m.full_name, clients, settlements)
      return {
        id: m.id,
        fullName: m.full_name || 'Menejer',
        avatarUrl: m.avatar_url || null,
        todayCount: stats.todayClientsCount,
        todayCommission: stats.todayCommission,
        monthCount: stats.currentMonthClientsCount,
        monthCommission: stats.currentMonthCommission,
        totalCount: stats.totalClientsCount,
        totalCommission: stats.totalCommission,
      }
    })

    const todayActive = enriched
      .filter((m) => m.todayCount > 0 || m.todayCommission > 0)
      .sort((a, b) => b.todayCommission - a.todayCommission || b.todayCount - a.todayCount)

    if (todayActive.length > 0) {
      return {
        showingToday: true,
        list: todayActive.slice(0, 4).map((m) => ({
          id: m.id,
          fullName: m.fullName,
          avatarUrl: m.avatarUrl,
          count: m.todayCount,
          commission: m.todayCommission,
        })),
      }
    }

    // Honest fallback when today's shift hasn't recorded applications yet: show active managers sorted by current month
    const fallback = enriched
      .filter((m) => m.totalCount > 0 || m.monthCount > 0)
      .sort(
        (a, b) =>
          b.monthCommission - a.monthCommission ||
          b.totalCommission - a.totalCommission ||
          b.totalCount - a.totalCount
      )
      .slice(0, 4)

    return {
      showingToday: false,
      list: fallback.map((m) => ({
        id: m.id,
        fullName: m.fullName,
        avatarUrl: m.avatarUrl,
        count: m.monthCount > 0 ? m.monthCount : m.totalCount,
        commission: m.monthCount > 0 ? m.monthCommission : m.totalCommission,
      })),
    }
  }, [profiles, clients, settlements])

  // 5. Recent Applications ("So'nggi arizalar") — live Firestore clients sorted newest-first
  const recentApplications = useMemo(() => {
    return clients
      .filter((c) => !c.deleted_at)
      .sort((a, b) => toSafeTimeMs(b.created_at) - toSafeTimeMs(a.created_at))
      .slice(0, 5)
      .map((c) => {
        const d = toSafeDate(c.created_at)
        const timeText = d ? format(d, 'HH:mm') : '--:--'
        const clientName = `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Mijoz'
        const amount = Number(c.service_price ?? c.amount ?? 0) || 0
        const isCancelled =
          c.status === 'inactive' || c.status === 'blocked' || c.status === 'expired'
        const isPaid =
          !isCancelled &&
          (c.payment_status === 'paid' ||
            c.payment_status === 'completed' ||
            c.status === 'completed' ||
            c.workflow_stage === 'completed')

        return {
          id: c.id,
          timeText,
          clientName,
          serviceType: c.service_type || 'Turizm xizmati',
          amount,
          statusType: isCancelled ? 'cancelled' : isPaid ? 'paid' : 'pending',
        }
      })
  }, [clients])

  const has7DayData = last7DaysSeries.some(
    (pt) => pt.kirim > 0 || pt.chiqim > 0 || pt.sofFoyda > 0
  )

  return (
    <div data-testid="winter-home-dashboard" className="relative space-y-5 pb-16">
      {/* 1. Main Winter Hero Banner with Live Countdown */}
      <NewYearDashboardBanner overrideNowMs={overrideNowMs} />

      {/* 2. Four Winter KPI Cards */}
      <section
        aria-label="Asosiy moliyaviy ko'rsatkichlar"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {isLoading ? (
          [1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-[104px] rounded-[18px] bg-white/90 dark:bg-[#0D1527] border border-[#DCE7F8] dark:border-slate-800 p-4 animate-pulse"
            />
          ))
        ) : (
          <>
            {/* KPI 1: Arxivlangan kunlar */}
            <button
              type="button"
              onClick={() => navigate('/archive')}
              className="group relative text-left rounded-[18px] bg-white/95 dark:bg-[#0D1527] border border-[#DCE7F8] dark:border-slate-800 px-4 py-4 shadow-[0_6px_20px_-8px_rgba(24,42,96,0.12)] hover:shadow-[0_12px_26px_-10px_rgba(99,91,255,0.25)] hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-3.5 cursor-pointer"
            >
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#7C5CFF] to-[#5B4DF5] text-white flex items-center justify-center shrink-0 shadow-[0_8px_16px_-6px_rgba(99,91,255,0.65)]">
                <Layers size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold text-[#5E6A88] dark:text-slate-400 truncate">
                  Arxivlangan kunlar
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="text-[20px] sm:text-[22px] font-extrabold text-[#151A35] dark:text-white tabular-nums leading-tight truncate">
                    {kpiStats.archivedDaysCount}{' '}
                    <span className="text-[14px] font-bold">kun</span>
                  </p>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#E6F7F1] dark:bg-emerald-500/15 text-[#0F9D6E] dark:text-emerald-300 text-[11px] font-bold tabular-nums shrink-0">
                    <Calendar size={11} />
                    <span>+{kpiStats.recentArchivedDaysCount} kun</span>
                  </span>
                </div>
              </div>
            </button>

            {/* KPI 2: Jami kirim (tushum) */}
            <button
              type="button"
              onClick={onOpenMonthlyHistory}
              className="group relative text-left rounded-[18px] bg-gradient-to-br from-white via-[#FAFDFC] to-[#F2F7FF] dark:from-[#0D1527] dark:to-[#0D1527] border border-[#D4E3FA] dark:border-slate-800 px-4 py-4 shadow-[0_6px_20px_-8px_rgba(24,42,96,0.12)] hover:shadow-[0_12px_26px_-10px_rgba(37,99,235,0.22)] hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-3.5 cursor-pointer"
            >
              <span className="absolute top-3 right-3.5 text-[#3B82F6] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform">
                <ArrowUpRight size={15} />
              </span>
              <div className="w-11 h-11 rounded-2xl bg-[#E7F0FF] dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
                <Layers size={20} />
              </div>
              <div className="min-w-0 flex-1 pr-4">
                <p className="text-[12px] font-semibold text-[#3B5998] dark:text-blue-300 truncate">
                  Jami kirim (tushum)
                </p>
                <div className="mt-1 flex items-baseline justify-between gap-2 flex-wrap">
                  <p
                    className="text-[18px] sm:text-[20px] font-extrabold text-[#112456] dark:text-white tabular-nums leading-tight truncate"
                    title={formatUzbekCurrency(kpiStats.totalRevenue)}
                  >
                    {formatUzbekCurrency(kpiStats.totalRevenue)}
                  </p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#E6F8F0] dark:bg-emerald-500/15 text-[#0F9D6E] dark:text-emerald-300 text-[11px] font-bold tabular-nums shrink-0">
                    {kpiStats.revenueTrend}
                  </span>
                </div>
              </div>
            </button>

            {/* KPI 3: Bojlar & chiqim */}
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="group relative text-left rounded-[18px] bg-gradient-to-br from-white via-[#FFF9FA] to-[#FFF0F3] dark:from-[#0D1527] dark:to-[#181224] border border-[#F8D6DF] dark:border-rose-900/50 px-4 py-4 shadow-[0_6px_20px_-8px_rgba(225,29,72,0.12)] hover:shadow-[0_12px_26px_-10px_rgba(225,29,72,0.22)] hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-3.5 cursor-pointer"
            >
              <span className="absolute top-3 right-3.5 text-[#EF4444] opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform">
                <ArrowUpRight size={15} />
              </span>
              <div className="w-11 h-11 rounded-2xl bg-[#FFE7EC] dark:bg-rose-500/15 text-[#E11D48] dark:text-rose-400 flex items-center justify-center shrink-0">
                <Coins size={20} />
              </div>
              <div className="min-w-0 flex-1 pr-4">
                <p className="text-[12px] font-semibold text-[#B42341] dark:text-rose-300 truncate">
                  Bojlar &amp; chiqim
                </p>
                <div className="mt-1 flex items-baseline justify-between gap-2 flex-wrap">
                  <p
                    className="text-[18px] sm:text-[20px] font-extrabold text-[#5A1222] dark:text-white tabular-nums leading-tight truncate"
                    title={formatUzbekCurrency(kpiStats.totalExpenses)}
                  >
                    {formatUzbekCurrency(kpiStats.totalExpenses)}
                  </p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#FFE4E9] dark:bg-rose-500/15 text-[#D62849] dark:text-rose-300 text-[11px] font-bold tabular-nums shrink-0">
                    {kpiStats.expenseTrend}
                  </span>
                </div>
              </div>
            </button>

            {/* KPI 4: Sof foyda */}
            <button
              type="button"
              onClick={onOpenMonthlyHistory}
              className="group relative text-left rounded-[18px] bg-gradient-to-br from-white via-[#F6FEFA] to-[#EBFDF4] dark:from-[#0D1527] dark:to-[#0C1F1C] border border-[#C6F0DC] dark:border-emerald-900/50 px-4 py-4 shadow-[0_6px_20px_-8px_rgba(16,185,129,0.14)] hover:shadow-[0_12px_26px_-10px_rgba(16,185,129,0.24)] hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-3.5 cursor-pointer"
            >
              <span className="absolute top-3 right-3.5 text-[#10B981] opacity-85 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform">
                <ArrowUpRight size={15} />
              </span>
              <div className="w-11 h-11 rounded-2xl bg-[#DCFCEB] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <TrendingUp size={20} />
              </div>
              <div className="min-w-0 flex-1 pr-4">
                <p className="text-[12px] font-semibold text-[#0F7B55] dark:text-emerald-300 truncate">
                  Sof foyda
                </p>
                <div className="mt-1 flex items-baseline justify-between gap-2 flex-wrap">
                  <p
                    className={clsx(
                      'text-[18px] sm:text-[20px] font-extrabold tabular-nums leading-tight truncate',
                      kpiStats.netProfit >= 0
                        ? 'text-[#0B4F37] dark:text-white'
                        : 'text-[#B91C1C] dark:text-rose-400'
                    )}
                    title={formatUzbekCurrency(kpiStats.netProfit)}
                  >
                    {kpiStats.netProfit > 0 ? '+' : ''}
                    {formatUzbekCurrency(kpiStats.netProfit)}
                  </p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#DCFCEB] dark:bg-emerald-500/15 text-[#059669] dark:text-emerald-300 text-[11px] font-bold tabular-nums shrink-0">
                    {kpiStats.profitTrend}
                  </span>
                </div>
              </div>
            </button>
          </>
        )}
      </section>

      {/* 3. Side-by-Side Charts Row: Last 7 Days Smooth Line Chart + Application Status Donut */}
      <section
        aria-label="Grafiklar va arizalar statistikasi"
        className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch"
      >
        {/* LEFT: So'nggi 7 kunlik ko'rsatkichlar */}
        <div className="xl:col-span-7 rounded-[20px] bg-white/95 dark:bg-[#0D1527] border border-[#DCE7F8] dark:border-slate-800 p-5 shadow-[0_8px_24px_-10px_rgba(24,42,96,0.12)] flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#EEF1FF] dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <Users size={16} />
              </div>
              <h2 className="text-[15px] font-bold text-[#151A35] dark:text-white tracking-tight truncate">
                So&apos;nggi 7 kunlik ko&apos;rsatkichlar
              </h2>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFDF5] dark:bg-emerald-500/10 text-[11.5px] font-semibold text-[#0F7653] dark:text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                <span>Kirim</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FEF2F2] dark:bg-rose-500/10 text-[11.5px] font-semibold text-[#B91C1C] dark:text-rose-300">
                <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                <span>Chiqim</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F0FF] dark:bg-violet-500/10 text-[#5B21B6] dark:text-violet-300">
                <span className="w-2 h-2 rounded-full bg-[#7C3AED]" />
                <span>Sof foyda</span>
              </span>
            </div>
          </div>

          {isLoading ? (
            <div className="h-[225px] rounded-xl bg-slate-100/80 dark:bg-slate-800/60 animate-pulse" />
          ) : !has7DayData ? (
            <div className="h-[225px] flex flex-col items-center justify-center text-center rounded-xl bg-[#F6F9FE] dark:bg-slate-900/50 border border-dashed border-[#D6E2F5] dark:border-slate-800 px-4">
              <TrendingUp size={26} className="text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-xs font-semibold text-[#151A35] dark:text-slate-200">
                So&apos;nggi 7 kun ichida tasdiqlangan moliyaviy operatsiyalar yo&apos;q
              </p>
              <p className="text-[11px] text-[#78819B] dark:text-slate-400 mt-1">
                Kassa orqali to&apos;lovlar tasdiqlanganda kunlik dinamika bu yerda ko&apos;rinadi.
              </p>
            </div>
          ) : (
            <div className="w-full h-[225px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={last7DaysSeries}
                  margin={{ top: 10, right: 12, left: -12, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id="winterKirimFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="winterProfitFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7C3AED" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#7C3AED" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="winterChiqimFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#EF4444" stopOpacity={0.18} />
                      <stop offset="100%" stopColor="#EF4444" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E7EEF9"
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 11, fontWeight: 600 }}
                    dy={6}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 11, fontWeight: 500 }}
                    tickFormatter={formatCompactAxisM}
                    width={50}
                  />
                  <Tooltip content={<WinterLineTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="kirim"
                    name="Kirim"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    fill="url(#winterKirimFill)"
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#10B981', strokeWidth: 2 }}
                    activeDot={{ r: 5.5, fill: '#10B981', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sofFoyda"
                    name="Sof foyda"
                    stroke="#7C3AED"
                    strokeWidth={2.4}
                    fill="url(#winterProfitFill)"
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#7C3AED', strokeWidth: 2 }}
                    activeDot={{ r: 5.5, fill: '#7C3AED', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="chiqim"
                    name="Chiqim"
                    stroke="#EF4444"
                    strokeWidth={2.2}
                    fill="url(#winterChiqimFill)"
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#EF4444', strokeWidth: 2 }}
                    activeDot={{ r: 5.5, fill: '#EF4444', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* RIGHT: Arizalar holati */}
        <div className="xl:col-span-5 relative rounded-[20px] bg-white/95 dark:bg-[#0D1527] border border-[#DCE7F8] dark:border-slate-800 p-5 shadow-[0_8px_24px_-10px_rgba(24,42,96,0.12)] flex flex-col justify-between overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#EEF1FF] dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <FileText size={16} />
              </div>
              <h2 className="text-[15px] font-bold text-[#151A35] dark:text-white tracking-tight truncate">
                Arizalar holati
              </h2>
            </div>
            <Snowflake
              size={22}
              aria-hidden="true"
              className="text-[#C8DBF8] dark:text-slate-700 shrink-0"
            />
          </div>

          {isLoading ? (
            <div className="h-[220px] rounded-xl bg-slate-100/80 dark:bg-slate-800/60 animate-pulse" />
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5 my-auto py-1">
              <div className="relative w-[162px] h-[162px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={applicationStatusData.chartSlices}
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={74}
                      paddingAngle={applicationStatusData.chartSlices.length > 1 ? 2 : 0}
                      dataKey="value"
                      nameKey="label"
                      stroke="none"
                      startAngle={90}
                      endAngle={-270}
                    >
                      {applicationStatusData.chartSlices.map((slice) => (
                        <Cell key={slice.key} fill={slice.color} />
                      ))}
                    </Pie>
                    {applicationStatusData.total > 0 && (
                      <Tooltip
                        formatter={(val: any, name: any) => [`${val} ta`, name]}
                        contentStyle={{
                          borderRadius: '10px',
                          border: 'none',
                          backgroundColor: '#10193A',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                    )}
                  </PieChart>
                </ResponsiveContainer>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[28px] font-extrabold text-[#151A35] dark:text-white tabular-nums leading-none">
                    {applicationStatusData.total}
                  </span>
                  <span className="text-[12px] font-semibold text-[#64748B] dark:text-slate-400 mt-1">
                    ariza
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {applicationStatusData.rows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-3 text-[13px]"
                  >
                    <span className="flex items-center gap-2 min-w-0 text-[#334155] dark:text-slate-200 font-medium">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="truncate">{row.label}</span>
                    </span>
                    <div className="flex items-center gap-4 shrink-0 tabular-nums">
                      <span className="font-extrabold text-[#151A35] dark:text-white min-w-[24px] text-right">
                        {row.value}
                      </span>
                      <span className="text-[12px] font-semibold text-[#64748B] dark:text-slate-400 min-w-[34px] text-right">
                        {row.pct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Bottom Row: Today's Active Managers + Recent Applications (right clearance on lg+ keeps lower-right snowman completely non-overlapping) */}
      <section
        aria-label="Faol menejerlar va so'nggi arizalar"
        className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch lg:pr-[112px] xl:pr-[138px] 2xl:pr-[164px]"
      >
        {/* LEFT: Bugungi faol menejerlar */}
        <div className="xl:col-span-5 rounded-[20px] bg-white/95 dark:bg-[#0D1527] border border-[#DCE7F8] dark:border-slate-800 p-5 shadow-[0_8px_24px_-10px_rgba(24,42,96,0.12)] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#EEF1FF] dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <Users size={16} />
              </div>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold text-[#151A35] dark:text-white tracking-tight truncate">
                  Bugungi faol menejerlar
                </h2>
                {!activeManagersInfo.showingToday && activeManagersInfo.list.length > 0 && (
                  <p className="text-[10.5px] text-[#78819B] dark:text-slate-400 truncate">
                    Bugungi natijalar hali yo&apos;q · joriy oy faolligi
                  </p>
                )}
              </div>
            </div>

            <Link
              to="/managers"
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#635BFF] hover:text-[#4F46E5] whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Barchasini ko&apos;rish</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          {isProfilesLoading || isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-14 rounded-2xl bg-slate-100/80 dark:bg-slate-800/60 animate-pulse"
                />
              ))}
            </div>
          ) : activeManagersInfo.list.length === 0 ? (
            <div className="my-auto py-8 text-center text-xs text-[#78819B] dark:text-slate-400">
              Hozircha faol menejerlar ro&apos;yxati bo&apos;sh
            </div>
          ) : (
            <div className="space-y-2.5 my-auto">
              {activeManagersInfo.list.map((m, idx) => {
                const initial = m.fullName.charAt(0).toUpperCase() || 'M'
                const avatarTone = AVATAR_TONES[idx % AVATAR_TONES.length]
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectManager(m.id)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-[#F4F7FE] hover:bg-[#EAF1FD] dark:bg-slate-900/70 dark:hover:bg-slate-800/80 border border-transparent hover:border-[#D4E2FA] dark:hover:border-slate-700 transition-all text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {m.avatarUrl ? (
                        <img
                          src={m.avatarUrl}
                          alt={m.fullName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-xl object-cover shrink-0 shadow-xs"
                        />
                      ) : (
                        <div
                          className={clsx(
                            'w-10 h-10 rounded-xl text-white text-sm font-extrabold flex items-center justify-center shrink-0 shadow-xs',
                            avatarTone
                          )}
                        >
                          {initial}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-bold text-[#151A35] dark:text-white truncate">
                          {m.fullName}
                        </p>
                        <p className="text-[11.5px] font-medium text-[#64748B] dark:text-slate-400 tabular-nums">
                          {m.count} ta ariza
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E4F9EF] dark:bg-emerald-500/15 text-[#0F8A5F] dark:text-emerald-300 text-[12.5px] font-extrabold tabular-nums whitespace-nowrap shrink-0">
                      <span>+{formatUzbekCurrency(m.commission)}</span>
                      <ArrowRight
                        size={13}
                        className="group-hover:translate-x-0.5 transition-transform"
                      />
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* RIGHT: So'nggi arizalar */}
        <div className="xl:col-span-7 rounded-[20px] bg-white/95 dark:bg-[#0D1527] border border-[#DCE7F8] dark:border-slate-800 p-5 shadow-[0_8px_24px_-10px_rgba(24,42,96,0.12)] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#EEF1FF] dark:bg-indigo-500/15 text-[#635BFF] flex items-center justify-center shrink-0">
                <FileText size={16} />
              </div>
              <h2 className="text-[15px] font-bold text-[#151A35] dark:text-white tracking-tight truncate">
                So&apos;nggi arizalar
              </h2>
            </div>

            <Link
              to="/clients"
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#635BFF] hover:text-[#4F46E5] whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Barchasini ko&apos;rish</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-12 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 animate-pulse"
                />
              ))}
            </div>
          ) : recentApplications.length === 0 ? (
            <div className="my-auto py-8 text-center text-xs text-[#78819B] dark:text-slate-400">
              Hozircha arizalar mavjud emas
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2FA] dark:divide-slate-800/80 my-auto">
              {recentApplications.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => navigate(`/clients/${app.id}`)}
                  className="w-full py-2.5 px-2 -mx-2 rounded-xl hover:bg-[#F4F7FE] dark:hover:bg-slate-800/50 transition-colors grid grid-cols-12 items-center gap-2 text-left cursor-pointer"
                >
                  {/* Time */}
                  <div className="col-span-3 sm:col-span-2 flex items-center gap-1.5 text-[12px] font-semibold text-[#64748B] dark:text-slate-400 tabular-nums whitespace-nowrap">
                    <Clock size={13} className="text-[#F59E0B] shrink-0" />
                    <span>{app.timeText}</span>
                  </div>

                  {/* Client Name */}
                  <div className="col-span-5 sm:col-span-3 text-[13px] font-bold text-[#151A35] dark:text-white truncate">
                    {app.clientName}
                  </div>

                  {/* Service Type */}
                  <div className="hidden sm:block sm:col-span-3 text-[12.5px] font-medium text-[#55607A] dark:text-slate-300 truncate">
                    {app.serviceType}
                  </div>

                  {/* Amount */}
                  <div className="col-span-4 sm:col-span-2 text-right text-[13px] font-extrabold text-[#0F9D6E] dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {formatUzbekCurrency(app.amount)}
                  </div>

                  {/* Status Pill */}
                  <div className="hidden sm:flex sm:col-span-2 justify-end">
                    {app.statusType === 'paid' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E4F9EF] dark:bg-emerald-500/15 text-[#0F8A5F] dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap">
                        <CheckCircle2 size={12} />
                        <span>To&apos;langan</span>
                      </span>
                    ) : app.statusType === 'cancelled' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFE8ED] dark:bg-rose-500/15 text-[#D62849] dark:text-rose-300 text-[11px] font-bold whitespace-nowrap">
                        <XCircle size={12} />
                        <span>Bekor</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] dark:bg-amber-500/15 text-[#B45309] dark:text-amber-300 text-[11px] font-bold whitespace-nowrap">
                        <Clock size={12} />
                        <span>Kutilmoqda</span>
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
