import { useState, useMemo } from 'react'
import {
  Crown, Sparkles, TrendingUp, DollarSign, Calendar, Users, Award,
  ChevronRight, Search, Clock, ArrowUpRight, BarChart2, CheckCircle2,
  Shield, Phone, Eye, Layers, List, FileSpreadsheet, Check
} from 'lucide-react'
import { useProfiles } from '../../hooks/useProfiles'
import { useClients } from '../../hooks/useClients'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import { computeManagerCommissions, formatUzDateTime } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import ManagerProfileModal from '../modals/ManagerProfileModal'
import { format, isToday, isYesterday, subDays } from 'date-fns'
import clsx from 'clsx'
import type { Profile, Client } from '../../types'
import { useAuth } from '../../contexts/AuthContext'
import { isSuperAdminUser } from '../../lib/authAccessControl'

interface SuperAdminManagerCommissionsProps {
  currentUserId?: string
}

export default function SuperAdminManagerCommissions({ currentUserId }: SuperAdminManagerCommissionsProps) {
  const { profile, user } = useAuth()
  const isSuperAdmin = isSuperAdminUser(profile, user?.email)
  const isSuperAdminOrAdmin = isSuperAdmin || profile?.role === 'admin'
  if (!isSuperAdminOrAdmin) return null

  const { data: profiles = [], isLoading: profilesLoading } = useProfiles()
  const { data: clients = [], isLoading: clientsLoading } = useClients()
  const { settlements, markSettlement, isMarking } = useDailySettlements()

  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const yesterdayStr = format(subDays(new Date(), 1), 'yyyy-MM-dd')

  const [mainView, setMainView] = useState<'daily_ledger' | 'leaderboard'>('daily_ledger')
  const [dateFilterMode, setDateFilterMode] = useState<'today' | 'yesterday' | 'month' | 'custom' | 'all'>('today')
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'settled'>('all')
  const [customDate, setCustomDate] = useState<string>(todayStr)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedManagerId, setSelectedManagerId] = useState<string | null>(null)
  const [profileModalOpen, setProfileModalOpen] = useState(false)

  // Determine active target date for day-specific calculations
  const effectiveDayKey = dateFilterMode === 'today'
    ? todayStr
    : dateFilterMode === 'yesterday'
    ? yesterdayStr
    : dateFilterMode === 'custom'
    ? customDate
    : null

  // Filter out relevant managers/staff (or everyone who has added or been assigned clients)
  const staffList = useMemo(() => {
    return profiles.filter((p) => {
      return p.role === 'manager' || p.role === 'admin' || p.role === 'super_admin' || p.role === 'cashier'
    })
  }, [profiles])

  // Compute commission metrics for all managers with real-time settlements
  const managersData = useMemo(() => {
    return staffList.map((m) => {
      const stats = computeManagerCommissions(m.id, m.full_name, clients, settlements)
      
      // Calculate period-specific metrics
      let periodClientsCount = 0
      let periodRevenue = 0
      let periodCost = 0
      let periodNetProfit = 0
      let periodCommission = 0
      let periodSettled = false
      let periodSettledAt: string | null = null

      if (dateFilterMode === 'all') {
        periodClientsCount = stats.totalClientsCount
        periodRevenue = stats.totalRevenue
        periodCost = stats.totalCost
        periodNetProfit = stats.totalNetProfit
        periodCommission = stats.totalCommission
      } else if (dateFilterMode === 'month') {
        const currentMonthPrefix = format(new Date(), 'yyyy-MM')
        const monthDays = stats.dailyBreakdown.filter(d => d.date.startsWith(currentMonthPrefix))
        periodClientsCount = monthDays.reduce((s, d) => s + d.clientCount, 0)
        periodRevenue = monthDays.reduce((s, d) => s + d.revenue, 0)
        periodCost = monthDays.reduce((s, d) => s + d.cost, 0)
        periodNetProfit = monthDays.reduce((s, d) => s + d.netProfit, 0)
        periodCommission = monthDays.reduce((s, d) => s + d.commission, 0)
      } else if (effectiveDayKey) {
        // Specific day (today, yesterday, or custom date)
        const dayRecord = stats.dailyBreakdown.find(d => d.date === effectiveDayKey)
        if (dayRecord) {
          periodClientsCount = dayRecord.clientCount
          periodRevenue = dayRecord.revenue
          periodCost = dayRecord.cost
          periodNetProfit = dayRecord.netProfit
          periodCommission = dayRecord.commission
          periodSettled = dayRecord.isSettled
          periodSettledAt = dayRecord.settledAt || null
        }
      }

      return {
        profile: m,
        stats,
        periodClientsCount,
        periodRevenue,
        periodCost,
        periodNetProfit,
        periodCommission,
        periodSettled,
        periodSettledAt,
        totalCommission: stats.totalCommission,
        totalClientsCount: stats.totalClientsCount,
      }
    })
  }, [staffList, clients, settlements, dateFilterMode, effectiveDayKey])

  // Filtered and sorted by commission (descending)
  const filteredManagers = useMemo(() => {
    return managersData
      .filter((m) => {
        if (!searchQuery) return true
        const q = searchQuery.toLowerCase()
        return (
          m.profile.full_name?.toLowerCase().includes(q) ||
          m.profile.phone?.toLowerCase().includes(q) ||
          m.profile.email?.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        if (b.periodCommission !== a.periodCommission) {
          return b.periodCommission - a.periodCommission
        }
        if (b.periodClientsCount !== a.periodClientsCount) {
          return b.periodClientsCount - a.periodClientsCount
        }
        return b.totalCommission - a.totalCommission
      })
  }, [managersData, searchQuery])

  // Flattened Daily Incomes Ledger for ALL managers (reuses single-pass managersData)
  const allDailyLedger = useMemo(() => {
    const list: Array<{
      id: string
      managerId: string
      managerName: string
      managerPhone?: string | null
      managerRole: string
      date: string
      dateFormatted: string
      timeFormatted: string
      dateTimeFormatted: string
      dayOfWeek: string
      clientCount: number
      revenue: number
      cost: number
      netProfit: number
      commission: number
      isToday: boolean
      isSettled: boolean
      settledAt?: string | null
      settledByName?: string | null
    }> = []

    managersData.forEach((item) => {
      const m = item.profile
      const stats = item.stats
      stats.dailyBreakdown.forEach((day) => {
        list.push({
          id: `${m.id}_${day.date}`,
          managerId: m.id,
          managerName: m.full_name || 'Menejer',
          managerPhone: m.phone,
          managerRole: m.role,
          date: day.date,
          dateFormatted: day.dateFormatted,
          timeFormatted: day.timeFormatted,
          dateTimeFormatted: day.dateTimeFormatted,
          dayOfWeek: day.dayOfWeek,
          clientCount: day.clientCount,
          revenue: day.revenue,
          cost: day.cost,
          netProfit: day.netProfit,
          commission: day.commission,
          isToday: day.isToday,
          isSettled: day.isSettled,
          settledAt: day.settledAt,
          settledByName: day.settledByName,
        })
      })
    })

    // Filter by date mode
    let filtered = list.filter((item) => {
      if (dateFilterMode === 'today') return item.date === todayStr
      if (dateFilterMode === 'yesterday') return item.date === yesterdayStr
      if (dateFilterMode === 'month') return item.date.startsWith(format(new Date(), 'yyyy-MM'))
      if (dateFilterMode === 'custom') return item.date === customDate
      return true
    })

    // Filter by settlement status
    if (statusFilter === 'pending') {
      filtered = filtered.filter(item => !item.isSettled)
    } else if (statusFilter === 'settled') {
      filtered = filtered.filter(item => item.isSettled)
    }

    // Filter by search query
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      filtered = filtered.filter(item =>
        item.managerName.toLowerCase().includes(q) ||
        item.date.includes(q) ||
        (item.managerPhone && item.managerPhone.includes(q))
      )
    }

    // Sort by date descending, then revenue descending
    return filtered.sort((a, b) => b.date.localeCompare(a.date) || b.revenue - a.revenue)
  }, [staffList, clients, settlements, dateFilterMode, todayStr, yesterdayStr, customDate, statusFilter, searchQuery])

  // Overall totals across all managers for the selected period
  const totals = useMemo(() => {
    return filteredManagers.reduce(
      (acc, m) => {
        acc.clientsCount += m.periodClientsCount
        acc.revenue += m.periodRevenue
        acc.cost += m.periodCost
        acc.netProfit += m.periodNetProfit
        acc.commission += m.periodCommission
        if (m.periodCommission > 0 || m.periodClientsCount > 0) {
          acc.activeManagers += 1
        }
        return acc
      },
      { clientsCount: 0, revenue: 0, cost: 0, netProfit: 0, commission: 0, activeManagers: 0 }
    )
  }, [filteredManagers])

  const handleToggleLedgerSettlement = async (item: {
    managerId: string
    managerName: string
    date: string
    isSettled: boolean
    revenue: number
    cost: number
    netProfit: number
    commission: number
    clientCount: number
  }) => {
    const nextStatus = item.isSettled ? 'pending' : 'received'
    await markSettlement({
      managerId: item.managerId,
      managerName: item.managerName,
      date: item.date,
      status: nextStatus,
      adminUser: {
        id: (user as any)?.uid || profile?.id,
        name: profile?.full_name || 'Super Admin',
      },
      summary: {
        revenue: item.revenue,
        cost: item.cost,
        netProfit: item.netProfit,
        commission: item.commission,
        clientCount: item.clientCount,
      },
    })
  }

  const openManagerModal = (managerId: string) => {
    setSelectedManagerId(managerId)
    setProfileModalOpen(true)
  }

  const periodTitle = dateFilterMode === 'today'
    ? "Bugungi Kunlik Ulushlar"
    : dateFilterMode === 'yesterday'
    ? "Kechagi Kunlik Ulushlar"
    : dateFilterMode === 'month'
    ? "Shu Oylik Ulushlar"
    : dateFilterMode === 'custom'
    ? `${customDate} Sanasidagi Ulushlar`
    : "Barcha Davr Ulushlari"

  return (
    <div
      className={clsx(
        'card p-6 border-2 shadow-sm space-y-6 transition-all',
        isSuperAdmin
          ? 'border-emerald-500/30 bg-gradient-to-b from-[#0D1527] via-[#0F1B33] to-[#0D1527] text-slate-100 shadow-xl'
          : 'border-emerald-500/20 bg-gradient-to-b from-white via-emerald-50/20 to-white'
      )}
    >
      {/* Header Banner */}
      <div className={clsx("flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b", isSuperAdmin ? "border-slate-800" : "border-neutral-100")}>
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-700 flex items-center justify-center text-white shadow-md shadow-emerald-500/20 flex-shrink-0">
            <Crown size={24} className="text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={clsx("text-lg font-black tracking-tight", isSuperAdmin ? "text-white" : "text-neutral-900")}>
                Menejerlarning Kunlik 40% Ulushlari Tahlili
              </h2>
              <span className={clsx(
                "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black border",
                isSuperAdmin ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/40" : "bg-emerald-100 text-emerald-800 border-emerald-300"
              )}>
                <Sparkles size={11} className="text-amber-400" />
                Super Admin Nazorati
              </span>
            </div>
            <p className={clsx("text-xs mt-1", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
              Har bir menejer qo'shgan mijozlar, yaratilgan sof foyda va ularga ajratilgan 40% kunlik daromad monitoringi.
            </p>
          </div>
        </div>

        {/* Date Filter Controls */}
        <div className="flex items-center flex-wrap gap-2">
          <div className={clsx("p-1 rounded-xl flex items-center gap-1 text-xs font-bold", isSuperAdmin ? "bg-slate-900 border border-slate-800 text-slate-300" : "bg-neutral-100 text-neutral-600")}>
            <button
              type="button"
              onClick={() => setDateFilterMode('today')}
              className={clsx(
                'px-3 py-1.5 rounded-lg transition-all',
                dateFilterMode === 'today'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isSuperAdmin ? 'hover:text-white' : 'hover:text-neutral-900'
              )}
            >
              Bugun
            </button>
            <button
              type="button"
              onClick={() => setDateFilterMode('yesterday')}
              className={clsx(
                'px-3 py-1.5 rounded-lg transition-all',
                dateFilterMode === 'yesterday'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isSuperAdmin ? 'hover:text-white' : 'hover:text-neutral-900'
              )}
            >
              Kecha
            </button>
            <button
              type="button"
              onClick={() => setDateFilterMode('month')}
              className={clsx(
                'px-3 py-1.5 rounded-lg transition-all',
                dateFilterMode === 'month'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isSuperAdmin ? 'hover:text-white' : 'hover:text-neutral-900'
              )}
            >
              Bu oy
            </button>
            <button
              type="button"
              onClick={() => setDateFilterMode('all')}
              className={clsx(
                'px-3 py-1.5 rounded-lg transition-all',
                dateFilterMode === 'all'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isSuperAdmin ? 'hover:text-white' : 'hover:text-neutral-900'
              )}
            >
              Jami
            </button>
          </div>

          {/* Custom Date Picker */}
          <div className="relative flex items-center">
            <input
              type="date"
              className={clsx(
                'input text-xs py-1.5 px-3 font-semibold rounded-xl border',
                dateFilterMode === 'custom'
                  ? 'border-emerald-500 bg-emerald-50/50 text-emerald-900 ring-2 ring-emerald-500/20'
                  : isSuperAdmin
                  ? 'border-slate-700 bg-slate-900 text-slate-200'
                  : 'border-neutral-200 text-neutral-600'
              )}
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value)
                setDateFilterMode('custom')
              }}
              title="Boshqa sanani tanlash"
            />
          </div>
        </div>
      </div>

      {/* Grand Metric Cards for the Selected Period */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Menejerlarga ajratilgan 40% Ulush */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-md shadow-emerald-500/15 relative overflow-hidden">
          <div className="absolute -right-4 -bottom-4 opacity-15">
            <DollarSign size={90} />
          </div>
          <div className="relative z-10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-100 uppercase tracking-wider">
                {periodTitle}
              </span>
              <span className="text-[10px] font-black bg-white/20 px-2 py-0.5 rounded-md text-white">
                40% Sof Foydadan
              </span>
            </div>
            <p className="text-2xl font-black mt-2 tracking-tight">
              {formatUzbekCurrency(totals.commission)}
            </p>
            <p className="text-[11px] text-emerald-100 mt-1 flex items-center gap-1">
              <Sparkles size={11} className="text-amber-300" />
              Menejerlar hisobiga yozilgan ulush
            </p>
          </div>
        </div>

        {/* 2. Jami Sof Foyda */}
        <div className={clsx("p-4 rounded-2xl border shadow-xs transition-all", isSuperAdmin ? "bg-slate-900/90 border-slate-800 text-slate-100" : "bg-white border-neutral-200")}>
          <div className="flex items-center justify-between">
            <span className={clsx("text-xs font-bold uppercase tracking-wider", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
              Yaratilgan Sof Foyda
            </span>
            <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
              <TrendingUp size={16} />
            </div>
          </div>
          <p className={clsx("text-xl font-black mt-2", isSuperAdmin ? "text-white" : "text-neutral-900")}>
            {formatUzbekCurrency(totals.netProfit)}
          </p>
          <p className={clsx("text-[11px] mt-1", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
            Kirim ({formatUzbekCurrency(totals.revenue)}) - Chiqim
          </p>
        </div>

        {/* 3. Faol Menejerlar */}
        <div className={clsx("p-4 rounded-2xl border shadow-xs transition-all", isSuperAdmin ? "bg-slate-900/90 border-slate-800 text-slate-100" : "bg-white border-neutral-200")}>
          <div className="flex items-center justify-between">
            <span className={clsx("text-xs font-bold uppercase tracking-wider", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
              Faol Menejerlar
            </span>
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users size={16} />
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className={clsx("text-xl font-black", isSuperAdmin ? "text-white" : "text-neutral-900")}>
              {totals.activeManagers} nafar
            </p>
            <span className={clsx("text-xs font-semibold", isSuperAdmin ? "text-slate-500" : "text-neutral-400")}>
              / {staffList.length} tadan
            </span>
          </div>
          <p className={clsx("text-[11px] mt-1", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
            Shu kunda arizasi bo'lgan xodimlar
          </p>
        </div>

        {/* 4. Xizmat Ko'rsatilgan Mijozlar */}
        <div className={clsx("p-4 rounded-2xl border shadow-xs transition-all", isSuperAdmin ? "bg-slate-900/90 border-slate-800 text-slate-100" : "bg-white border-neutral-200")}>
          <div className="flex items-center justify-between">
            <span className={clsx("text-xs font-bold uppercase tracking-wider", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
              Mijozlar Soni
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Award size={16} />
            </div>
          </div>
          <p className={clsx("text-xl font-black mt-2", isSuperAdmin ? "text-white" : "text-neutral-900")}>
            {totals.clientsCount} ta ariza
          </p>
          <p className={clsx("text-[11px] mt-1", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
            Menejerlar tomonidan qabul qilingan
          </p>
        </div>
      </div>

      {/* Search, Filter & View Controls */}
      <div className="flex flex-col gap-3 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Main View Mode Switcher */}
          <div className={clsx(
            "p-1 rounded-xl flex items-center gap-1 text-xs font-bold self-start border",
            isSuperAdmin ? "bg-slate-900 border-slate-800" : "bg-neutral-100 border-neutral-200"
          )}>
            <button
              type="button"
              onClick={() => setMainView('daily_ledger')}
              className={clsx(
                "px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all",
                mainView === 'daily_ledger'
                  ? "bg-emerald-600 text-white shadow-xs font-black"
                  : isSuperAdmin ? "text-slate-300 hover:text-white" : "text-neutral-600 hover:text-neutral-900"
              )}
            >
              <Calendar size={13} />
              <span>Kunlik Tushumlar Daftari ({allDailyLedger.length} ta)</span>
            </button>
            <button
              type="button"
              onClick={() => setMainView('leaderboard')}
              className={clsx(
                "px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all",
                mainView === 'leaderboard'
                  ? "bg-indigo-600 text-white shadow-xs font-black"
                  : isSuperAdmin ? "text-slate-300 hover:text-white" : "text-neutral-600 hover:text-neutral-900"
              )}
            >
              <Award size={13} />
              <span>Menejerlar Reytingi ({filteredManagers.length} nafar)</span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative w-full sm:w-72">
            <Search size={14} className={clsx("absolute left-3 top-1/2 -translate-y-1/2", isSuperAdmin ? "text-slate-400" : "text-neutral-400")} />
            <input
              type="text"
              className={clsx("input text-xs pl-8 py-1.5 w-full", isSuperAdmin ? "bg-slate-900 border-slate-700 text-slate-100 placeholder-slate-400" : "bg-white")}
              placeholder="Menejer ismi, telefon yoki sana..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Sub-filter by Status in Daily Ledger */}
        {mainView === 'daily_ledger' && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className={clsx("text-xs font-bold", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
              Tushum holati:
            </span>
            <div className={clsx(
              "p-0.5 rounded-lg flex items-center gap-1 text-[11px] font-bold border",
              isSuperAdmin ? "bg-slate-900 border-slate-800" : "bg-neutral-100 border-neutral-200"
            )}>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={clsx(
                  "px-2.5 py-1 rounded-md transition-all",
                  statusFilter === 'all'
                    ? "bg-emerald-600 text-white font-black shadow-2xs"
                    : isSuperAdmin ? "text-slate-300 hover:text-white" : "text-neutral-600 hover:text-neutral-900"
                )}
              >
                Barchasi
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('pending')}
                className={clsx(
                  "px-2.5 py-1 rounded-md transition-all flex items-center gap-1",
                  statusFilter === 'pending'
                    ? "bg-amber-600 text-white font-black shadow-2xs"
                    : isSuperAdmin ? "text-slate-300 hover:text-white" : "text-neutral-600 hover:text-neutral-900"
                )}
              >
                <Clock size={11} />
                <span>Kutilayotganlar</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('settled')}
                className={clsx(
                  "px-2.5 py-1 rounded-md transition-all flex items-center gap-1",
                  statusFilter === 'settled'
                    ? "bg-emerald-600 text-white font-black shadow-2xs"
                    : isSuperAdmin ? "text-slate-300 hover:text-white" : "text-neutral-600 hover:text-neutral-900"
                )}
              >
                <CheckCircle2 size={11} />
                <span>Olindi (Yopilganlar)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* VIEW 1: All Managers' Daily Incomes Ledger */}
      {mainView === 'daily_ledger' && (
        <div className={clsx(
          "overflow-x-auto rounded-xl border transition-colors",
          isSuperAdmin ? "border-slate-800 bg-[#0A1020]" : "border-neutral-200 bg-white"
        )}>
          <table className="w-full text-left">
            <thead>
              <tr className={clsx(
                "border-b text-[11px] font-bold uppercase tracking-wider",
                isSuperAdmin ? "border-slate-800 bg-slate-900/90 text-slate-300" : "border-neutral-100 bg-neutral-50/70 text-neutral-500"
              )}>
                <th className="py-3 px-3 text-center w-12">№</th>
                <th className="py-3 px-4">Sana & Vaqt</th>
                <th className="py-3 px-4">Menejer (F.I.O)</th>
                <th className="py-3 px-3 text-center">Arizalar</th>
                <th className="py-3 px-4 text-right">Kunlik Tushum (Kirim)</th>
                <th className="py-3 px-4 text-right">Tannarx (Chiqim)</th>
                <th className="py-3 px-4 text-right">Sof Foyda</th>
                <th className="py-3 px-4 text-right">Menejer Ulushi (40%)</th>
                <th className="py-3 px-4 text-center w-48">Tushum Statusi & Amal</th>
                <th className="py-3 px-3 text-center w-24">Profil</th>
              </tr>
            </thead>
            <tbody className={clsx("divide-y text-xs", isSuperAdmin ? "divide-slate-800/80" : "divide-neutral-100")}>
              {allDailyLedger.length === 0 ? (
                <tr>
                  <td colSpan={10} className={clsx("py-8 text-center font-medium", isSuperAdmin ? "text-slate-500" : "text-neutral-400")}>
                    Ushbu parametrlar bo'yicha menejerlar kunlik tushumi topilmadi
                  </td>
                </tr>
              ) : (
                allDailyLedger.map((item, idx) => (
                  <tr
                    key={item.id}
                    onClick={() => openManagerModal(item.managerId)}
                    className={clsx(
                      'transition-colors cursor-pointer group',
                      item.isSettled
                        ? isSuperAdmin ? 'bg-emerald-950/15 hover:bg-emerald-950/25' : 'bg-emerald-50/25 hover:bg-emerald-50/50'
                        : item.isToday
                        ? isSuperAdmin ? 'bg-[#0D1527] hover:bg-[#121E38]' : 'bg-white hover:bg-emerald-50/30'
                        : isSuperAdmin ? 'bg-[#0A1020] hover:bg-slate-800/60' : 'bg-white hover:bg-slate-50'
                    )}
                  >
                    {/* Index */}
                    <td className="py-3.5 px-3 text-center font-mono text-[11px] text-neutral-400">
                      #{idx + 1}
                    </td>

                    {/* Sana & Vaqt */}
                    <td className="py-3.5 px-4">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={clsx(
                            "font-bold",
                            item.isSettled
                              ? "line-through text-slate-500"
                              : isSuperAdmin ? "text-white" : "text-neutral-900"
                          )}>
                            {item.dateFormatted}
                          </span>
                          <span className="text-neutral-400 font-normal">({item.dayOfWeek})</span>
                          {item.isToday && (
                            <span className="px-2 py-0.2 rounded-full text-[10px] font-black bg-emerald-600 text-white">
                              Bugun
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] font-mono mt-0.5 text-neutral-400">
                          <Clock size={11} className="text-amber-500 shrink-0" />
                          <span>Vaqti: {item.timeFormatted}</span>
                        </div>
                      </div>
                    </td>

                    {/* Manager Name & Phone */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-primary-600 to-indigo-600 flex items-center justify-center text-white font-black text-xs shadow-xs shrink-0">
                          {item.managerName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className={clsx(
                              "font-bold transition-colors",
                              item.isSettled
                                ? "line-through text-slate-400"
                                : isSuperAdmin ? "text-slate-100 group-hover:text-emerald-400" : "text-neutral-900 group-hover:text-emerald-700"
                            )}>
                              {item.managerName}
                            </span>
                            <span className={clsx(
                              "text-[9px] font-bold px-1.5 py-0.2 rounded capitalize",
                              item.managerRole === 'super_admin' ? "bg-purple-950 text-purple-300 border border-purple-500/30" :
                              item.managerRole === 'admin' ? "bg-blue-950 text-blue-300 border border-blue-500/30" :
                              "bg-emerald-950 text-emerald-300 border border-emerald-500/30"
                            )}>
                              {item.managerRole}
                            </span>
                          </div>
                          {item.managerPhone && (
                            <span className="text-[11px] font-mono text-neutral-400">{item.managerPhone}</span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Clients count */}
                    <td className="py-3.5 px-3 text-center">
                      <span className={clsx(
                        "inline-flex items-center justify-center px-2 py-0.5 rounded-lg text-xs font-bold",
                        item.isSettled ? "bg-emerald-950/60 text-emerald-400 line-through" : isSuperAdmin ? "bg-slate-800 text-white" : "bg-neutral-100 text-neutral-800"
                      )}>
                        {item.clientCount} ta
                      </span>
                    </td>

                    {/* Revenue (Kirim) */}
                    <td className="py-3.5 px-4 text-right">
                      <span className={clsx(
                        "font-semibold text-xs",
                        item.isSettled
                          ? "line-through text-slate-500 decoration-emerald-500 decoration-2 font-bold"
                          : isSuperAdmin ? "text-slate-200" : "text-neutral-800 font-bold"
                      )}>
                        {formatUzbekCurrency(item.revenue)}
                      </span>
                    </td>

                    {/* Cost (Tannarx) */}
                    <td className="py-3.5 px-4 text-right">
                      <span className={clsx(
                        "text-xs font-medium",
                        item.isSettled
                          ? "line-through text-slate-500 decoration-emerald-500 decoration-2"
                          : "text-rose-500"
                      )}>
                        {item.cost > 0 ? `-${formatUzbekCurrency(item.cost)}` : '0 so\'m'}
                      </span>
                    </td>

                    {/* Net profit (Sof foyda) */}
                    <td className="py-3.5 px-4 text-right">
                      <span className={clsx(
                        "font-bold text-xs",
                        item.isSettled
                          ? "line-through text-slate-500 decoration-emerald-500 decoration-2"
                          : isSuperAdmin ? "text-white" : "text-neutral-900"
                      )}>
                        {formatUzbekCurrency(item.netProfit)}
                      </span>
                    </td>

                    {/* 40% Manager Commission */}
                    <td className="py-3.5 px-4 text-right">
                      <span className={clsx(
                        "inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-black border",
                        item.isSettled
                          ? "bg-slate-900/60 text-slate-400 border-slate-800 line-through decoration-emerald-500 decoration-2"
                          : isSuperAdmin
                          ? "bg-emerald-950 text-emerald-300 border-emerald-500/40"
                          : "bg-emerald-100 text-emerald-900 border-emerald-300"
                      )}>
                        +{formatUzbekCurrency(item.commission)}
                      </span>
                    </td>

                    {/* Status & Settlement Action */}
                    <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                      {item.isSettled ? (
                        <div className="flex flex-col items-center">
                          <span className={clsx(
                            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black border",
                            isSuperAdmin
                              ? "bg-emerald-950 text-emerald-300 border-emerald-500/40"
                              : "bg-emerald-100 text-emerald-800 border-emerald-300"
                          )}>
                            <CheckCircle2 size={12} className="text-emerald-400" />
                            <span>Olindi (Yopildi)</span>
                          </span>
                          {item.settledAt && (
                            <span className="text-[10px] text-emerald-400 font-mono mt-0.5">
                              {formatUzDateTime(item.settledAt)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleLedgerSettlement(item)}
                            className="text-[10px] text-slate-400 hover:text-rose-400 underline mt-0.5 transition-colors"
                            title="Tushum statusini qayta ochish"
                          >
                            Bekor qilish
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center">
                          <span className={clsx(
                            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border",
                            isSuperAdmin
                              ? "bg-amber-950/60 text-amber-300 border-amber-500/30"
                              : "bg-amber-50 text-amber-800 border-amber-300"
                          )}>
                            <Clock size={11} className="text-amber-400" />
                            <span>Kutilmoqda</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleLedgerSettlement(item)}
                            className="mt-1 px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-xs flex items-center gap-1 transition-all active:scale-95"
                            title="Menejer kunlik tushumini olindi deb belgilash va yopish"
                          >
                            <CheckCircle2 size={12} />
                            <span>Olindi deb belgilash</span>
                          </button>
                        </div>
                      )}
                    </td>

                    {/* View Profile Action */}
                    <td className="py-3.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openManagerModal(item.managerId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                      >
                        <Eye size={12} />
                        Ko'rish
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 2: Leaderboard & Aggregate Breakdown Table */}
      {mainView === 'leaderboard' && (
        <div className={clsx(
          "overflow-x-auto rounded-xl border transition-colors",
          isSuperAdmin ? "border-slate-800 bg-[#0A1020]" : "border-neutral-200 bg-white"
        )}>
          <table className="w-full text-left">
            <thead>
              <tr className={clsx(
                "border-b text-[11px] font-bold uppercase tracking-wider",
                isSuperAdmin ? "border-slate-800 bg-slate-900/90 text-slate-300" : "border-neutral-100 bg-neutral-50/70 text-neutral-500"
              )}>
                <th className="py-3 px-3 text-center w-12">№</th>
                <th className="py-3 px-4">Menejer (F.I.O)</th>
                <th className="py-3 px-3 text-center">Lavozimi</th>
                <th className="py-3 px-3 text-center">Arizalar</th>
                <th className="py-3 px-4 text-right">Kirim (Tushum)</th>
                <th className="py-3 px-4 text-right">Tannarx (Chiqim)</th>
                <th className="py-3 px-4 text-right">Sof Foyda</th>
                <th className="py-3 px-4 text-right">
                  <span className={clsx("px-2 py-0.5 rounded-md font-black", isSuperAdmin ? "bg-emerald-950 text-emerald-300 border border-emerald-500/40" : "text-emerald-700 bg-emerald-100")}>
                    40% Menejer Ulushi
                  </span>
                </th>
                <th className="py-3 px-4 text-right">Jami To'plangan</th>
                <th className="py-3 px-3 text-center w-28">Profil</th>
              </tr>
            </thead>
            <tbody className={clsx("divide-y text-xs", isSuperAdmin ? "divide-slate-800/80" : "divide-neutral-100")}>
              {filteredManagers.length === 0 ? (
                <tr>
                  <td colSpan={10} className={clsx("py-8 text-center font-medium", isSuperAdmin ? "text-slate-500" : "text-neutral-400")}>
                    Ushbu davr bo'yicha menejerlar arizasi topilmadi
                  </td>
                </tr>
              ) : (
                filteredManagers.map((m, idx) => {
                  const isTop1 = idx === 0 && m.periodCommission > 0
                  const isTop2 = idx === 1 && m.periodCommission > 0
                  const isTop3 = idx === 2 && m.periodCommission > 0

                  return (
                    <tr
                      key={m.profile.id}
                      onClick={() => openManagerModal(m.profile.id)}
                      className={clsx(
                        'transition-colors cursor-pointer group',
                        isSuperAdmin
                          ? 'hover:bg-slate-800/60'
                          : 'hover:bg-emerald-50/40',
                        m.periodSettled
                          ? (isSuperAdmin ? 'bg-emerald-950/20' : 'bg-emerald-50/30')
                          : m.periodCommission > 0
                          ? (isSuperAdmin ? 'bg-[#0D1527]' : 'bg-white')
                          : (isSuperAdmin ? 'bg-[#080D1A]' : 'bg-neutral-50/20')
                      )}
                    >
                      {/* Rank */}
                      <td className="py-3.5 px-3 text-center font-bold">
                        {isTop1 ? (
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 text-amber-800 text-xs shadow-xs font-black">
                            🥇
                          </span>
                        ) : isTop2 ? (
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 text-slate-800 text-xs shadow-xs font-black">
                            🥈
                          </span>
                        ) : isTop3 ? (
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-50 text-amber-700 text-xs shadow-xs font-black border border-amber-200">
                            🥉
                          </span>
                        ) : (
                          <span className="text-neutral-400 font-mono text-[11px]">
                            #{idx + 1}
                          </span>
                        )}
                      </td>

                      {/* Manager Name & Contacts */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-primary-600 to-indigo-600 flex items-center justify-center text-white font-black text-xs shadow-xs flex-shrink-0">
                            {m.profile.full_name?.charAt(0)?.toUpperCase() || 'M'}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className={clsx(
                                "font-bold transition-colors",
                                m.periodSettled
                                  ? "line-through text-slate-400"
                                  : isSuperAdmin ? "text-slate-100 group-hover:text-emerald-400" : "text-neutral-900 group-hover:text-emerald-700"
                              )}>
                                {m.profile.full_name || 'Noma\'lum xodim'}
                              </span>
                              {m.profile.id === currentUserId && (
                                <span className={clsx(
                                  "text-[10px] font-bold px-1.5 py-0.2 rounded",
                                  isSuperAdmin ? "bg-indigo-950 text-indigo-300 border border-indigo-500/30" : "bg-primary-100 text-primary-800"
                                )}>
                                  Siz
                                </span>
                              )}
                              {effectiveDayKey && m.periodSettled && (
                                <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  ✓ Yopilgan
                                </span>
                              )}
                            </div>
                            {m.profile.phone && (
                              <span className={clsx("text-[11px] font-mono", isSuperAdmin ? "text-slate-400" : "text-neutral-400")}>
                                {m.profile.phone}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="py-3.5 px-3 text-center">
                        <span className={clsx(
                          'text-[10px] font-black px-2 py-0.5 rounded-full capitalize',
                          m.profile.role === 'super_admin' ? (isSuperAdmin ? 'bg-purple-950 text-purple-300 border border-purple-500/30' : 'bg-purple-100 text-purple-800') :
                          m.profile.role === 'admin' ? (isSuperAdmin ? 'bg-blue-950 text-blue-300 border border-blue-500/30' : 'bg-blue-100 text-blue-800') :
                          (isSuperAdmin ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/30' : 'bg-emerald-100 text-emerald-800')
                        )}>
                          {m.profile.role === 'super_admin' ? 'Super Admin' :
                           m.profile.role === 'admin' ? 'Admin' :
                           m.profile.role === 'cashier' ? 'Kassir' : 'Menejer'}
                        </span>
                      </td>

                      {/* Clients count */}
                      <td className={clsx("py-3.5 px-3 text-center font-bold", isSuperAdmin ? "text-slate-200" : "text-neutral-800")}>
                        <span className={clsx(
                          'inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-lg text-xs',
                          m.periodClientsCount > 0
                            ? (isSuperAdmin ? 'bg-slate-800 text-white font-black' : 'bg-neutral-100 text-neutral-900 font-black')
                            : 'text-neutral-400'
                        )}>
                          {m.periodClientsCount} ta
                        </span>
                      </td>

                      {/* Revenue (Kirim) */}
                      <td className={clsx("py-3.5 px-4 text-right font-semibold", isSuperAdmin ? "text-slate-200" : "text-neutral-800")}>
                        <span className={clsx(effectiveDayKey && m.periodSettled && "line-through text-slate-500")}>
                          {formatUzbekCurrency(m.periodRevenue)}
                        </span>
                      </td>

                      {/* Cost (Chiqim) */}
                      <td className={clsx("py-3.5 px-4 text-right font-medium", isSuperAdmin ? "text-slate-400" : "text-neutral-500")}>
                        <span className={clsx(effectiveDayKey && m.periodSettled && "line-through text-slate-500")}>
                          {m.periodCost > 0 ? `-${formatUzbekCurrency(m.periodCost)}` : '0 so\'m'}
                        </span>
                      </td>

                      {/* Net profit (Sof foyda) */}
                      <td className={clsx("py-3.5 px-4 text-right font-bold", isSuperAdmin ? "text-slate-100" : "text-neutral-900")}>
                        <span className={clsx(effectiveDayKey && m.periodSettled && "line-through text-slate-500")}>
                          {formatUzbekCurrency(m.periodNetProfit)}
                        </span>
                      </td>

                      {/* 40% Manager Commission (highlighted) */}
                      <td className="py-3.5 px-4 text-right">
                        {m.periodCommission > 0 ? (
                          <span className={clsx(
                            "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black shadow-2xs border",
                            effectiveDayKey && m.periodSettled
                              ? "bg-slate-900/60 text-slate-400 border-slate-800 line-through decoration-emerald-500"
                              : isSuperAdmin
                              ? "bg-emerald-950 text-emerald-300 border-emerald-500/40"
                              : "bg-emerald-100 text-emerald-900 border-emerald-300"
                          )}>
                            <Sparkles size={11} className="text-amber-400" />
                            +{formatUzbekCurrency(m.periodCommission)}
                          </span>
                        ) : (
                          <span className={clsx("font-medium text-[11px]", isSuperAdmin ? "text-slate-500" : "text-neutral-400")}>
                            0 so'm
                          </span>
                        )}
                      </td>

                      {/* Total all-time commission */}
                      <td className="py-3.5 px-4 text-right font-black text-indigo-700">
                        {formatUzbekCurrency(m.totalCommission)}
                      </td>

                      {/* View Profile Action */}
                      <td className="py-3.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openManagerModal(m.profile.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                        >
                          <Eye size={12} />
                          Batafsil
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Bottom helper note for Super Admin */}
      <div className="flex items-center justify-between text-xs text-neutral-500 pt-1">
        <span className="flex items-center gap-1.5">
          <Sparkles size={13} className="text-amber-500" />
          Menejer ustiga bosib, uning barcha kunlik mijozlari, aviabilet, viza va boshqa xizmatlari tahlilini ochishingiz mumkin.
        </span>
        <span className="font-semibold text-neutral-600">
          Avtomatik 40% sof foyda qoidasi bilan hisoblanadi
        </span>
      </div>

      {/* Detailed Manager Profile Modal */}
      {selectedManagerId && (
        <ManagerProfileModal
          open={profileModalOpen}
          onClose={() => {
            setProfileModalOpen(false)
            setSelectedManagerId(null)
          }}
          managerId={selectedManagerId}
        />
      )}
    </div>
  )
}
