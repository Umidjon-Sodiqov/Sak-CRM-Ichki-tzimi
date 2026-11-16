import {
  Users, CheckSquare, Clock, TrendingUp, AlertCircle, Calendar,
  DollarSign, BarChart2, CreditCard, Sparkles, ArrowDownRight, ArrowUpRight,
  Wallet, PieChart as PieChartIcon, Crown, ShieldCheck, UserCog, Shield
} from 'lucide-react'
import { useI18n } from '../i18n'
import { useAuth } from '../contexts/AuthContext'
import { useDashboardStats, useExpiringClients, useRecentActivity, useTodayTasks } from '../hooks/useDashboard'
import { useRevenueStats, useRevenueChart, useRecentPayments, usePayments } from '../hooks/usePayments'
import { useClients } from '../hooks/useClients'
import { CardSkeleton, TableSkeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/States'
import Badge from '../components/ui/Badge'
import { formatDistanceToNow, format, differenceInDays, isToday, startOfMonth, endOfMonth } from 'date-fns'
import { Link } from 'react-router-dom'
import { useMemo, useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import clsx from 'clsx'
import SuperAdminManagerCommissions from '../components/dashboard/SuperAdminManagerCommissions'
import { isSuperAdminUser } from '../lib/authAccessControl'
import { useMonthlyFinancials } from '../hooks/useMonthlyFinancials'
import MonthlyHistoryModal from '../components/modals/MonthlyHistoryModal'

function formatCurrency(amount: number): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)} mlrd so'm`
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} mln so'm`
  return new Intl.NumberFormat('uz-UZ').format(amount) + ' so\'m'
}

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  sublabel,
  to,
  isSuperAdmin,
}: {
  icon: React.ElementType
  label: string
  value: number | string
  color: string
  sublabel?: string
  to?: string
  isSuperAdmin?: boolean
}) {
  const inner = (
    <div
      className={clsx(
        'card p-5 transition-all',
        isSuperAdmin
          ? 'bg-[#0D1527] border-slate-800 hover:border-indigo-500/40 text-slate-100 hover:shadow-lg hover:shadow-black/40'
          : 'hover:shadow-card-hover'
      )}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1">
          <p className={clsx('text-sm font-medium truncate', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>{label}</p>
          <p className={clsx('text-2xl font-bold mt-1', isSuperAdmin ? 'text-white' : 'text-neutral-900')}>{value}</p>
          {sublabel && <p className={clsx('text-xs mt-1', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>{sublabel}</p>}
        </div>
        <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm', color)}>
          <Icon size={20} className="text-white" />
        </div>
      </div>
    </div>
  )
  return to ? <Link to={to}>{inner}</Link> : inner
}

function FinanceCard({
  label,
  amount,
  sublabel,
  color,
  badgeBg,
  icon: Icon,
  badgeText,
  isSuperAdmin,
  onClick,
  actionHint,
}: {
  label: string
  amount: number
  sublabel?: string
  color: string
  badgeBg?: string
  icon: React.ElementType
  badgeText?: string
  isSuperAdmin?: boolean
  onClick?: () => void
  actionHint?: string
}) {
  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onClick()
              }
            }
          : undefined
      }
      className={clsx(
        'card p-5 relative overflow-hidden group transition-all',
        onClick && 'cursor-pointer',
        isSuperAdmin
          ? 'bg-[#0D1527] border-slate-800 hover:border-indigo-500/40 text-slate-100 hover:shadow-lg hover:shadow-black/40'
          : 'hover:shadow-card-hover'
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className={clsx('text-xs font-bold uppercase tracking-wider', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>{label}</p>
          {badgeText && (
            <span
              className={clsx(
                'text-[10px] font-bold px-2 py-0.5 rounded-full mt-1 inline-block',
                isSuperAdmin
                  ? 'bg-slate-800/90 text-slate-200 border border-slate-700/60'
                  : badgeBg || 'bg-neutral-100 text-neutral-700'
              )}
            >
              {badgeText}
            </span>
          )}
        </div>
        <div className={clsx('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 shadow-xs', color)}>
          <Icon size={18} className="text-white" />
        </div>
      </div>
      <p className={clsx('text-2xl font-black leading-tight tabular-nums', isSuperAdmin ? 'text-white' : 'text-neutral-900')}>
        {formatCurrency(amount)}
      </p>
      {sublabel && <p className={clsx('text-xs mt-1.5 font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>{sublabel}</p>}
      {actionHint && (
        <p className={clsx('text-[11px] mt-1 font-semibold', isSuperAdmin ? 'text-emerald-400' : 'text-primary-600')}>
          {actionHint} →
        </p>
      )}
    </div>
  )
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload?.length) {
    return (
      <div className="bg-white border border-neutral-200 rounded-xl shadow-modal px-4 py-3 text-sm">
        <p className="text-neutral-500 text-xs mb-1">{label}</p>
        <p className="font-semibold text-neutral-900">{formatCurrency(payload[0].value)}</p>
      </div>
    )
  }
  return null
}

export default function Dashboard() {
  const { t, language } = useI18n()
  const { profile, user } = useAuth()
  const { data: stats, isLoading: statsLoading } = useDashboardStats()
  const { data: revenue, isLoading: revenueLoading } = useRevenueStats()
  const { data: chartData, isLoading: chartLoading } = useRevenueChart()
  const { data: expiring, isLoading: expiringLoading } = useExpiringClients()
  const { data: recentActivity, isLoading: activityLoading } = useRecentActivity()
  const { data: todayTasks, isLoading: tasksLoading } = useTodayTasks()
  const { data: recentPayments, isLoading: paymentsLoading } = useRecentPayments(15)
  const { data: allPayments } = usePayments()
  const { data: allClients, isLoading: clientsLoading } = useClients()
  const {
    currentMonth: monthlyCurrent,
    allTimeTotalRevenue: archiveAwareTotalRevenue,
    allTimeTotalNetProfit: archiveAwareTotalNetProfit,
    monthsHistory,
  } = useMonthlyFinancials()

  const [financePeriod, setFinancePeriod] = useState<'today' | 'month' | 'all'>('month')
  const [monthlyHistoryOpen, setMonthlyHistoryOpen] = useState(false)

  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isAdmin = isSuperAdmin || profile?.role === 'admin'
  const isCashier = profile?.role === 'cashier'
  const canAccessCashier = isCashier || isAdmin

  const pendingCashierCount = (allClients || []).filter(
    (c) => (c.status === 'pending' || c.payment_status === 'pending') && (c.created_at ? isToday(new Date(c.created_at)) : false)
  ).length

  // Financial calculations: Kirim, Chiqim, Sof Foyda
  const financialStats = useMemo(() => {
    const clientsList = allClients || []
    const paymentsList = allPayments || []

    const isClientPaid = (c: any) =>
      !c.deleted_at && (c.status === 'completed' || c.payment_status === 'completed' || c.status === 'active')

    const paidClients = clientsList.filter(isClientPaid)

    // Today calculations
    const todayClients = paidClients.filter(c => {
      const dateStr = c.cashier_confirmed_at || c.updated_at || c.created_at
      return dateStr ? isToday(new Date(dateStr)) : false
    })

    const todayIncomeFromClients = todayClients.reduce((sum, c) => sum + (Number(c.service_price || c.amount) || 0), 0)
    const todayIncome = Math.max(todayIncomeFromClients, revenue?.daily || 0)
    const todayExpense = todayClients.reduce((sum, c) => sum + (Number(c.service_cost) || 0), 0)
    const todayProfit = todayIncome - todayExpense
    const todayCount = Math.max(todayClients.length, revenue?.daily_count || 0)

    // Month calculations (includes both active and archived clients)
    const monthIncome = monthlyCurrent?.revenue || 0
    const monthExpense = monthlyCurrent?.serviceCost || 0
    const monthProfit = monthlyCurrent ? (monthlyCurrent.revenue - monthlyCurrent.serviceCost) : 0
    const monthCount = monthlyCurrent?.paidCount || 0

    // Total (Jami) calculations (includes both active and archived clients)
    const totalIncomeFromClients = paidClients.reduce((sum, c) => sum + (Number(c.service_price || c.amount) || 0), 0)
    const totalIncomeFromPayments = paymentsList.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const totalIncome = Math.max(archiveAwareTotalRevenue, totalIncomeFromClients, totalIncomeFromPayments)
    const totalExpense = monthsHistory.reduce((sum, m) => sum + m.serviceCost, 0) || paidClients.reduce((sum, c) => sum + (Number(c.service_cost) || 0), 0)
    const totalNetProfit = archiveAwareTotalNetProfit || (totalIncome - totalExpense)
    const totalCount = monthsHistory.reduce((sum, m) => sum + m.paidCount, 0) || paidClients.length

    return {
      todayIncome,
      todayExpense,
      todayProfit,
      todayCount,
      monthIncome,
      monthExpense,
      monthProfit,
      monthCount,
      totalIncome,
      totalExpense,
      totalNetProfit,
      totalCount,
    }
  }, [allClients, allPayments, revenue, monthlyCurrent, archiveAwareTotalRevenue, archiveAwareTotalNetProfit, monthsHistory])

  // Current manager's personal 40% commission & personal net profit
  const currentUserId = profile?.id || user?.id
  const myFinancialStats = useMemo(() => {
    const clientsList = allClients || []
    const myClients = clientsList.filter(c => c.assigned_to === currentUserId || c.created_by === currentUserId)
    const paidMyClients = myClients.filter(c => c.payment_status === 'paid' || c.status === 'completed' || c.cashier_confirmed_at)
    
    // Today
    const todayMy = paidMyClients.filter(c => {
      const dateStr = c.cashier_confirmed_at || c.updated_at || c.created_at
      return dateStr ? isToday(new Date(dateStr)) : false
    })
    const todayMyProfit = Math.max(0, todayMy.reduce((sum, c) => {
      const p = Number(c.service_price || c.amount) || 0
      const cost = Number(c.service_cost) || 0
      return sum + Math.max(0, p - cost)
    }, 0))
    const todayMyCommission = Math.round(todayMyProfit * 0.40)

    // Month
    const now = new Date()
    const mStart = startOfMonth(now)
    const mEnd = endOfMonth(now)
    const monthMy = paidMyClients.filter(c => {
      const dateStr = c.cashier_confirmed_at || c.updated_at || c.created_at
      if (!dateStr) return false
      const d = new Date(dateStr)
      return d >= mStart && d <= mEnd
    })
    const monthMyProfit = Math.max(0, monthMy.reduce((sum, c) => {
      const p = Number(c.service_price || c.amount) || 0
      const cost = Number(c.service_cost) || 0
      return sum + Math.max(0, p - cost)
    }, 0))
    const monthMyCommission = Math.round(monthMyProfit * 0.40)

    // Total
    const totalMyProfit = Math.max(0, paidMyClients.reduce((sum, c) => {
      const p = Number(c.service_price || c.amount) || 0
      const cost = Number(c.service_cost) || 0
      return sum + Math.max(0, p - cost)
    }, 0))
    const totalMyCommission = Math.round(totalMyProfit * 0.40)

    return {
      todayMyProfit,
      todayMyCommission,
      todayMyCount: todayMy.length,
      monthMyProfit,
      monthMyCommission,
      monthMyCount: monthMy.length,
      totalMyProfit,
      totalMyCommission,
      totalMyCount: paidMyClients.length,
    }
  }, [allClients, currentUserId])

  const chartRows = chartData ?? []
  const maxChartValue = Math.max(...(chartRows.map(d => d.amount) ?? [1]))

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className={clsx("text-2xl font-black tracking-tight", isSuperAdmin ? "text-white" : "text-neutral-900")}>
            {t('dashboard')}
          </h1>
          <p className={clsx("text-sm mt-0.5", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
            {format(new Date(), 'dd MMMM yyyy, EEEE')}
          </p>
        </div>

        {isSuperAdmin && (
          <div className="flex items-center flex-wrap gap-2">
            <Link
              to="/users"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700/80 hover:text-white transition-all shadow-xs"
            >
              <UserCog size={14} className="text-indigo-400" />
              <span>Xodimlar & Rollar</span>
            </Link>
            <Link
              to="/security"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700/80 hover:text-white transition-all shadow-xs"
            >
              <ShieldCheck size={14} className="text-emerald-400" />
              <span>Xavfsizlik markazi</span>
            </Link>
            <Link
              to="/audit-logs"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700/80 hover:text-white transition-all shadow-xs"
            >
              <Shield size={14} className="text-amber-400" />
              <span>Audit jurnali</span>
            </Link>
          </div>
        )}
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statsLoading ? (
          [1,2,3,4].map(i => <CardSkeleton key={i} />)
        ) : (
          <>
            <StatCard icon={Users} label="Jami mijozlar" value={stats?.total_clients ?? 0} color="bg-primary-600" sublabel={`${stats?.active_clients} faol`} to="/clients" isSuperAdmin={isSuperAdmin} />
            <StatCard icon={CreditCard} label="Kassada kutilmoqda" value={pendingCashierCount} color="bg-amber-500" sublabel="To'lov kutilmoqda" to={canAccessCashier ? "/cashier" : "/clients"} isSuperAdmin={isSuperAdmin} />
            <StatCard icon={CheckSquare} label="Kutilayotgan vazifalar" value={stats?.pending_tasks ?? 0} color="bg-secondary-600" sublabel={`${stats?.overdue_tasks} muddati o'tgan`} to="/tasks" isSuperAdmin={isSuperAdmin} />
            <StatCard icon={AlertCircle} label="Muddati yaqin" value={stats?.expiring_soon ?? 0} color="bg-warning-500" sublabel="7 kun ichida" to="/clients" isSuperAdmin={isSuperAdmin} />
          </>
        )}
      </div>

      {/* Main Financial Overview (Kirim, Chiqim, Sof Foyda) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className={clsx(
              "w-6 h-6 rounded-lg flex items-center justify-center",
              isSuperAdmin ? "bg-emerald-950/60 text-emerald-400 border border-emerald-500/30" : "bg-emerald-100 text-emerald-700"
            )}>
              <DollarSign size={15} />
            </div>
            <h2 className={clsx("text-base font-bold", isSuperAdmin ? "text-white" : "text-neutral-900")}>
              Moliyaviy ko'rsatkichlar & Foyda
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setMonthlyHistoryOpen(true)}
              className={clsx(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all whitespace-nowrap shrink-0 cursor-pointer',
                isSuperAdmin
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
              )}
              title="Shu oy tushumi va oldingi oylar tarixini ochish"
            >
              <Calendar size={13} className="text-emerald-500" />
              <span className="tabular-nums">
                {monthlyCurrent?.label || 'Bu oy'}: {formatCurrency(monthlyCurrent?.revenue || 0)}
              </span>
              <span className="opacity-70">· Oldingi oylar →</span>
            </button>

            <div className={clsx(
              "p-0.5 rounded-xl flex items-center text-xs font-semibold",
              isSuperAdmin ? "bg-slate-900/90 border border-slate-800" : "bg-neutral-100"
            )}>
              <button
                type="button"
                onClick={() => setFinancePeriod('today')}
                className={clsx(
                  "px-3 py-1.5 rounded-lg transition-all whitespace-nowrap shrink-0",
                  financePeriod === 'today'
                    ? isSuperAdmin ? "bg-indigo-600 text-white shadow-xs font-bold" : "bg-white text-neutral-900 shadow-xs font-bold"
                    : isSuperAdmin ? "text-slate-400 hover:text-slate-200" : "text-neutral-500 hover:text-neutral-900"
                )}
              >
                Bugun
              </button>
              <button
                type="button"
                onClick={() => setFinancePeriod('month')}
                className={clsx(
                  "px-3 py-1.5 rounded-lg transition-all whitespace-nowrap shrink-0",
                  financePeriod === 'month'
                    ? isSuperAdmin ? "bg-indigo-600 text-white shadow-xs font-bold" : "bg-white text-neutral-900 shadow-xs font-bold"
                    : isSuperAdmin ? "text-slate-400 hover:text-slate-200" : "text-neutral-500 hover:text-neutral-900"
                )}
              >
                Bu oy
              </button>
              <button
                type="button"
                onClick={() => setFinancePeriod('all')}
                className={clsx(
                  "px-3 py-1.5 rounded-lg transition-all whitespace-nowrap shrink-0",
                  financePeriod === 'all'
                    ? isSuperAdmin ? "bg-indigo-600 text-white shadow-xs font-bold" : "bg-white text-neutral-900 shadow-xs font-bold"
                    : isSuperAdmin ? "text-slate-400 hover:text-slate-200" : "text-neutral-500 hover:text-neutral-900"
                )}
              >
                Jami davr
              </button>
            </div>

            <Link to="/reports" className="text-xs text-primary-500 hover:text-primary-400 font-bold ml-1 whitespace-nowrap shrink-0">
              Barcha hisobotlar →
            </Link>
          </div>
        </div>

        {/* Financial Cards Grid (4 cards: Kirim, Chiqim, Sof Foyda, Menejer Ulushi 40%) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {revenueLoading || clientsLoading ? (
            [1, 2, 3, 4].map(i => <CardSkeleton key={i} />)
          ) : (
            <>
              {/* 1. Tushum (Kirim) - Yashil */}
              <FinanceCard
                label={financePeriod === 'today' ? "Bugungi Tushum (Kirim)" : financePeriod === 'month' ? "Oylik Tushum (Kirim)" : "Jami Tushum (Kirim)"}
                amount={financePeriod === 'today' ? financialStats.todayIncome : financePeriod === 'month' ? financialStats.monthIncome : financialStats.totalIncome}
                badgeText={financePeriod === 'today' ? `${financialStats.todayCount} ta to'lov` : financePeriod === 'month' ? `${financialStats.monthCount} ta to'lov` : `${financialStats.totalCount} ta mijoz`}
                badgeBg="bg-emerald-50 text-emerald-700"
                sublabel={
                  financePeriod === 'month'
                    ? `Bazaga kiritilgan: ${formatCurrency(monthlyCurrent?.totalEntered || 0)}`
                    : "Mijozlardan qabul qilingan summa"
                }
                actionHint="Oldingi oylar tarixini ko'rish"
                onClick={() => setMonthlyHistoryOpen(true)}
                color="bg-emerald-600"
                icon={TrendingUp}
                isSuperAdmin={isSuperAdmin}
              />

              {/* 2. Chiqim (Xarajatlar / Tannarx) - Qizil */}
              <FinanceCard
                label={financePeriod === 'today' ? "Bugungi Chiqim" : financePeriod === 'month' ? "Oylik Chiqim" : "Jami Chiqim"}
                amount={financePeriod === 'today' ? financialStats.todayExpense : financePeriod === 'month' ? financialStats.monthExpense : financialStats.totalExpense}
                badgeText="Xarajat & Tannarx"
                badgeBg="bg-rose-50 text-rose-700"
                sublabel="Bojlar va xizmat xarajatlari"
                color="bg-rose-600"
                icon={ArrowDownRight}
                isSuperAdmin={isSuperAdmin}
              />

              {/* 3. Sof Foyda - 1 ta yagona card */}
              <FinanceCard
                label={!isAdmin
                  ? (financePeriod === 'today' ? "Sizning Bugungi Sof Foydangiz" : financePeriod === 'month' ? "Sizning Oylik Sof Foydangiz" : "Sizning Jami Sof Foydangiz")
                  : (financePeriod === 'today' ? "Bugungi Sof Foyda" : financePeriod === 'month' ? "Oylik Sof Foyda" : "Jami Sof Foyda")}
                amount={!isAdmin
                  ? (financePeriod === 'today' ? myFinancialStats.todayMyProfit : financePeriod === 'month' ? myFinancialStats.monthMyProfit : myFinancialStats.totalMyProfit)
                  : (financePeriod === 'today' ? financialStats.todayProfit : financePeriod === 'month' ? financialStats.monthProfit : financialStats.totalNetProfit)}
                badgeText={!isAdmin ? "Shaxsiy foyda" : "Kirim - Chiqim"}
                badgeBg="bg-teal-50 text-teal-800"
                sublabel={!isAdmin ? "Sizning arizalaringizdan sof daromad" : "Chiqimlar ayirilgandan keyingi sof daromad"}
                color="bg-teal-600"
                icon={Sparkles}
                isSuperAdmin={isSuperAdmin}
              />

              {/* 4. Menejerlar Ulushi (40% Sof Foyda) */}
              <FinanceCard
                label={!isAdmin
                  ? (financePeriod === 'today' ? "Sizning Bugungi 40% Ulushingiz" : financePeriod === 'month' ? "Sizning Oylik 40% Ulushingiz" : "Sizning Jami 40% Ulushingiz")
                  : (financePeriod === 'today' ? "Bugungi Menejerlar Ulushi (40%)" : financePeriod === 'month' ? "Oylik Menejerlar Ulushi (40%)" : "Jami Menejerlar Ulushi (40%)")}
                amount={!isAdmin
                  ? (financePeriod === 'today' ? myFinancialStats.todayMyCommission : financePeriod === 'month' ? myFinancialStats.monthMyCommission : myFinancialStats.totalMyCommission)
                  : Math.round((financePeriod === 'today' ? financialStats.todayProfit : financePeriod === 'month' ? financialStats.monthProfit : financialStats.totalNetProfit) * 0.40)}
                badgeText="40% Ulush"
                badgeBg="bg-indigo-50 text-indigo-700"
                sublabel={!isAdmin ? "Faqat sizga tegishli 40% ulush" : "Barcha menejerlarga sof foydadan ajratilgan ulush"}
                color="bg-indigo-600"
                icon={DollarSign}
                isSuperAdmin={isSuperAdmin}
              />
            </>
          )}
        </div>
      </div>

      {/* Super Admin / Admin: Menejerlarning Kunlik 40% Ulushlari Nazorati */}
      {isAdmin && (
        <SuperAdminManagerCommissions currentUserId={profile?.id} />
      )}

      {/* Revenue chart — last 30 days */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-sm font-semibold text-neutral-800">So'nggi 30 kun tushumlari</h2>
            <p className="text-xs text-neutral-400 mt-0.5">Kunlik to'lovlar grafigi</p>
          </div>
          <Link to="/reports" className="btn-secondary btn-sm">
            <BarChart2 size={13} />To'liq hisobot
          </Link>
        </div>
        {chartLoading ? (
          <div className="h-48 flex items-center justify-center">
            <div className="skeleton h-40 w-full rounded-xl" />
          </div>
        ) : chartRows.every(d => d.amount === 0) ? (
          <div className="h-48 flex flex-col items-center justify-center text-sm text-neutral-400">
            <BarChart2 size={24} className="mb-2 opacity-30" />
            Hali bu bo'limda ma'lumot yo'q
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartRows} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barSize={6}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={false}
                interval={4}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => v >= 1_000_000 ? `${(v/1_000_000).toFixed(0)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : v}
                width={48}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f1f5f9', radius: 4 }} />
              <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                {chartRows.map((entry, idx) => (
                  <Cell
                    key={idx}
                    fill={entry.amount === maxChartValue ? '#2563eb' : entry.amount > 0 ? '#93c5fd' : '#e2e8f0'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Expiring clients */}
        <div className="lg:col-span-2 card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-neutral-800">{t('expiring_clients')}</h2>
            <Link to="/clients" className="text-xs text-primary-600 hover:text-primary-700 font-medium">{t('view')} →</Link>
          </div>
          {expiringLoading ? (
            <TableSkeleton rows={5} cols={4} />
          ) : !expiring?.length ? (
            <EmptyState icon={<Clock size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Muddati yaqin mijozlar mavjud emas" />
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-neutral-100">
                  <th className="table-header">Mijoz</th>
                  <th className="table-header">Telefon</th>
                  <th className="table-header">Tugash vaqti</th>
                  <th className="table-header">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {expiring.map((client: any) => {
                  const daysLeft = client.end_time ? differenceInDays(new Date(client.end_time), new Date()) : null
                  return (
                    <tr key={client.id} className="hover:bg-neutral-50 transition-colors">
                      <td className="table-cell">
                        <Link to={`/clients/${client.id}`} className="font-medium text-neutral-900 hover:text-primary-600">
                          {client.first_name} {client.last_name}
                        </Link>
                        {client.company && <p className="text-xs text-neutral-400">{client.company}</p>}
                      </td>
                      <td className="table-cell text-neutral-500 text-xs">{client.phone}</td>
                      <td className="table-cell text-xs">
                        {client.end_time ? format(new Date(client.end_time), 'dd.MM.yyyy') : '-'}
                      </td>
                      <td className="table-cell">
                        <span className={clsx('badge text-xs', daysLeft === 0 ? 'bg-danger-100 text-danger-700' : 'bg-warning-50 text-warning-700')}>
                          {daysLeft === 0 ? t('expires_today') : daysLeft !== null ? t('days_left', { days: daysLeft }) : '-'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Today's tasks */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-neutral-800">{t('todays_tasks')}</h2>
            <Link to="/tasks" className="text-xs text-primary-600 font-medium">{t('view')} →</Link>
          </div>
          <div className="divide-y divide-neutral-50">
            {tasksLoading ? (
              <div className="p-4 space-y-3">
                {[1,2,3].map(i => <div key={i} className="flex gap-3"><div className="skeleton h-4 w-4 rounded-full mt-0.5" /><div className="flex-1 space-y-1.5"><div className="skeleton h-3.5 w-full rounded" /><div className="skeleton h-3 w-20 rounded" /></div></div>)}
              </div>
            ) : !todayTasks?.length ? (
              <EmptyState icon={<CheckSquare size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="Bugungi vazifalar mavjud emas" />
            ) : todayTasks.map((task) => (
              <div key={task.id} className="flex items-start gap-3 px-5 py-3.5 hover:bg-neutral-50">
                <div className={clsx('w-2 h-2 rounded-full mt-1.5 flex-shrink-0', {
                  'bg-primary-500': task.status === 'new',
                  'bg-warning-500': task.status === 'in_progress',
                  'bg-danger-500': task.status === 'overdue',
                })} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-neutral-800 truncate">{task.title}</p>
                  {task.deadline && <p className="text-xs text-neutral-400 mt-0.5">{format(new Date(task.deadline), 'HH:mm')}</p>}
                </div>
                <Badge value={task.priority} type="task_priority" lang={language} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent payments feed */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-100">
          <div>
            <h2 className="text-sm font-semibold text-neutral-800">Kunlik tushumlar</h2>
            <p className="text-xs text-neutral-400 mt-0.5">To'langan to'lovlar ro'yxati</p>
          </div>
          <Link to="/reports" className="text-xs text-primary-600 hover:text-primary-700 font-medium">Barchasi →</Link>
        </div>
        {paymentsLoading ? (
          <TableSkeleton rows={5} cols={3} />
        ) : !recentPayments?.length ? (
          <EmptyState icon={<DollarSign size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="To'lovlar mavjud emas" />
        ) : (
          <div className="divide-y divide-neutral-50">
            {recentPayments.map((pay) => {
              const client = pay.client as { first_name: string; last_name: string; id: string } | null
              return (
                <div key={pay.id} className="flex items-center gap-4 px-5 py-3.5 hover:bg-neutral-50 transition-colors">
                  <div className="w-9 h-9 rounded-xl bg-success-50 flex items-center justify-center flex-shrink-0">
                    <DollarSign size={16} className="text-success-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    {client ? (
                      <Link to={`/clients/${client.id}`} className="text-sm font-semibold text-neutral-900 hover:text-primary-600 block truncate">
                        {client.first_name} {client.last_name}
                      </Link>
                    ) : (
                      <p className="text-sm font-semibold text-neutral-900 truncate">—</p>
                    )}
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {format(new Date(pay.payment_date), 'dd.MM.yyyy · HH:mm')}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-success-600">+{formatCurrency(pay.amount)}</p>
                    <p className="text-xs text-neutral-400 capitalize">{
                      pay.payment_type === 'cash' ? 'Naqd' :
                      pay.payment_type === 'card' ? 'Karta' :
                      pay.payment_type === 'transfer' ? "O'tkazma" : 'Boshqa'
                    }</p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Recent activity */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-100">
          <h2 className="text-sm font-semibold text-neutral-800">{t('recent_activity')}</h2>
        </div>
        <div className="divide-y divide-neutral-50">
          {activityLoading ? (
            <TableSkeleton rows={5} cols={3} />
          ) : !recentActivity?.length ? (
            <EmptyState icon={<Clock size={24} />} title="Hali bu bo'limda ma'lumot yo'q" description="So'nggi faoliyat mavjud emas" />
          ) : recentActivity.map((log) => (
            <div key={log.id} className="flex items-start gap-3 px-5 py-3.5">
              <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0 text-primary-600 text-xs font-bold">
                {(log.user as any)?.full_name?.charAt(0) ?? '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-neutral-700">{log.description || `${log.action} — ${log.entity_type}`}</p>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {(log.user as any)?.full_name} · {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* Monthly Revenue & History Modal */}
      <MonthlyHistoryModal
        open={monthlyHistoryOpen}
        onClose={() => setMonthlyHistoryOpen(false)}
      />
    </div>
  )
}
