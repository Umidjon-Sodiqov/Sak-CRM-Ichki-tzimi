import React, { useState, useMemo } from 'react'
import {
  X, User, DollarSign, Calendar, TrendingUp, Sparkles, CheckCircle2,
  Clock, Shield, Phone, Mail, FileText, Search, ArrowUpRight, Award,
  ChevronRight, ChevronDown, BarChart2, Layers, Download, Printer,
  ArrowDownRight, Check, AlertCircle, RefreshCw, Wallet, Plus, Eye
} from 'lucide-react'
import Modal from '../ui/Modal'
import { useAuth } from '../../contexts/AuthContext'
import { useClients } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import { useManagerPayouts } from '../../hooks/useManagerPayouts'
import NewPayoutModal from '../cashier/NewPayoutModal'
import PayoutReceiptModal from '../cashier/PayoutReceiptModal'
import {
  computeManagerCommissions,
  formatUzDateOnly,
  formatUzDateTime,
  formatUzMonth,
  DailyCommissionRecord,
  MonthlyCommissionRecord
} from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'
import toast from 'react-hot-toast'
import type { Profile, ManagerPayout } from '../../types'

interface ManagerProfileModalProps {
  open: boolean
  onClose: () => void
  targetProfileId?: string
  managerId?: string
  initialTab?: 'daily' | 'monthly' | 'clients' | 'payouts'
  highlightDay?: string
}

export default function ManagerProfileModal({
  open,
  onClose,
  targetProfileId,
  managerId,
  initialTab = 'daily',
  highlightDay,
}: ManagerProfileModalProps) {
  const { profile: currentProfile, user } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { data: rawClients = [] } = useClients({ status: 'all', includeArchived: true })
  const { settlements, markSettlement } = useDailySettlements()
  const { payouts = [], getManagerPayoutStats } = useManagerPayouts()

  const [activeTab, setActiveTab] = useState<'daily' | 'monthly' | 'clients' | 'payouts'>(initialTab)
  const [clientSearch, setClientSearch] = useState('')
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>('all')
  const [expandedDay, setExpandedDay] = useState<string | null>(highlightDay || null)
  const [showPayoutModal, setShowPayoutModal] = useState(false)
  const [selectedReceiptPayout, setSelectedReceiptPayout] = useState<ManagerPayout | null>(null)

  // Determine active profile to show (only super admin or admin can inspect other managers)
  const isSuperAdminOrAdmin = currentProfile?.role === 'super_admin' || currentProfile?.role === 'admin'
  const activeManagerId = isSuperAdminOrAdmin
    ? (managerId || targetProfileId || currentProfile?.id || (user as any)?.uid || '')
    : (currentProfile?.id || (user as any)?.uid || '')
  const activeProfile = profiles.find((p) => p.id === activeManagerId) || currentProfile

  const managerName = activeProfile?.full_name || 'Menejer'

  // Compute all commission statistics dynamically with settlements map
  const stats = useMemo(() => {
    return computeManagerCommissions(activeManagerId, managerName, rawClients, settlements)
  }, [activeManagerId, managerName, rawClients, settlements])

  // Manager-specific payouts and balance
  const managerPayouts = useMemo(() => {
    return payouts.filter((p) => p.manager_id === activeManagerId)
  }, [payouts, activeManagerId])

  const payoutStats = useMemo(() => {
    return getManagerPayoutStats(activeManagerId, stats.totalCommission)
  }, [getManagerPayoutStats, activeManagerId, stats.totalCommission])

  // Filter daily breakdown by selected month if requested
  const filteredDailyBreakdown = useMemo(() => {
    if (selectedMonthFilter === 'all') return stats.dailyBreakdown
    return stats.dailyBreakdown.filter((d) => d.date.startsWith(selectedMonthFilter))
  }, [stats.dailyBreakdown, selectedMonthFilter])

  const handleToggleSettlement = async (day: DailyCommissionRecord) => {
    if (!isSuperAdminOrAdmin) return
    const nextStatus = day.isSettled ? 'pending' : 'received'
    await markSettlement({
      managerId: activeManagerId,
      managerName,
      date: day.date,
      status: nextStatus,
      adminUser: {
        id: (user as any)?.uid || currentProfile?.id,
        name: currentProfile?.full_name || 'Super Admin',
      },
      summary: {
        revenue: day.revenue,
        cost: day.cost,
        netProfit: day.netProfit,
        commission: day.commission,
        clientCount: day.clientCount,
      },
    })
  }

  const filteredClients = useMemo(() => {
    if (!clientSearch.trim()) return stats.clients
    const q = clientSearch.toLowerCase()
    return stats.clients.filter(
      (c) =>
        c.first_name?.toLowerCase().includes(q) ||
        c.last_name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.service_type?.toLowerCase().includes(q)
    )
  }, [stats.clients, clientSearch])

  const averagePerClient = stats.totalClientsCount > 0
    ? Math.round(stats.totalCommission / stats.totalClientsCount)
    : 0

  // Export Manager's Data to CSV
  const handleExportCSV = () => {
    if (stats.dailyBreakdown.length === 0) {
      toast.error('Eksport qilish uchun ma\'lumot yo\'q')
      return
    }

    const headers = [
      'Sana',
      'Hafta kuni',
      'Mijozlar soni',
      'Kirim (so\'m)',
      'Chiqim/Boj (so\'m)',
      'Sof Foyda (so\'m)',
      'Menejer Ulushi 40% (so\'m)',
      'Tushum holati',
    ]

    const rows = stats.dailyBreakdown.map((d) => [
      d.date,
      `"${d.dayOfWeek}"`,
      d.clientCount,
      d.revenue,
      d.cost,
      d.netProfit,
      d.commission,
      d.isSettled ? 'Olindi (Yopildi)' : 'Kutilmoqda',
    ])

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `${managerName.replace(/\s+/g, '_')}_Ulush_Hisoboti.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast.success('Hisobot CSV faylga muvaffaqiyatli yuklandi!')
  }

  // Print view
  const handlePrint = () => {
    window.print()
  }

  return (
    <Modal open={open} onClose={onClose} title="Menejer Kunlik va Oylik Ulush Hisob-Kitobi" size="3xl">
      <div className="space-y-6">
        {/* Profile Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-100">
          <div className="flex items-center gap-3.5">
            <div className="w-13 h-13 rounded-2xl bg-gradient-to-tr from-amber-500 via-amber-600 to-indigo-700 flex items-center justify-center text-white text-xl font-black shadow-md shadow-amber-500/20 shrink-0">
              {activeProfile?.full_name?.charAt(0)?.toUpperCase() || 'M'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-black text-neutral-900 tracking-tight">
                  {activeProfile?.full_name || 'Menejer'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-neutral-100 text-neutral-800 border border-neutral-200">
                  {activeProfile?.role === 'super_admin' ? 'Super Admin' : activeProfile?.role === 'admin' ? 'Administrator' : 'Menejer'}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                  40% Sof Foyda Ulushi
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs text-neutral-500 mt-1 flex-wrap">
                {activeProfile?.phone && (
                  <span className="flex items-center gap-1 font-mono">
                    <Phone size={12} className="text-neutral-400" />
                    <span>{activeProfile.phone}</span>
                  </span>
                )}
                {activeProfile?.email && (
                  <span className="flex items-center gap-1 font-mono">
                    <Mail size={12} className="text-neutral-400" />
                    <span>{activeProfile.email}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleExportCSV}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 transition-all shadow-2xs"
              title="Hisobotni yuklab olish"
            >
              <Download size={13} />
              <span>Excel (CSV)</span>
            </button>
            <button
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200 flex items-center gap-1.5 transition-all shadow-2xs"
              title="Chop etish"
            >
              <Printer size={13} />
              <span>Chop etish</span>
            </button>
          </div>
        </div>

        {/* 4 Grand Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Bu oylik ulush (Current Month) */}
          <div className="card p-3.5 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-white border-emerald-200">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider">
                Joriy Oy Ulushi
              </span>
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
                <Calendar size={14} />
              </div>
            </div>
            <div className="mt-2">
              <span className="text-lg sm:text-xl font-black text-emerald-800">
                +{formatUzbekCurrency(stats.currentMonthCommission)}
              </span>
            </div>
            <p className="text-[11px] text-emerald-700 mt-0.5 font-medium flex items-center justify-between">
              <span>Arizalar:</span>
              <strong className="font-bold">{stats.currentMonthClientsCount} ta</strong>
            </p>
          </div>

          {/* 2. Bugungi ulush (Today) */}
          <div className="card p-3.5 bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-white border-amber-200">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider">
                Bugungi Ulush
              </span>
              <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-2xs">
                <Sparkles size={14} />
              </div>
            </div>
            <div className="mt-2">
              <span className="text-lg sm:text-xl font-black text-amber-900">
                +{formatUzbekCurrency(stats.todayCommission)}
              </span>
            </div>
            <p className="text-[11px] text-amber-700 mt-0.5 font-medium flex items-center justify-between">
              <span>Bugungi arizalar:</span>
              <strong className="font-bold">{stats.todayClientsCount} ta</strong>
            </p>
          </div>

          {/* 3. Jami umumiy ulush (All-time) */}
          <div className="card p-3.5 bg-gradient-to-br from-blue-500/10 via-blue-500/5 to-white border-blue-200">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-blue-900 uppercase tracking-wider">
                Jami Ishlagan Ulushi
              </span>
              <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs">
                <DollarSign size={14} />
              </div>
            </div>
            <div className="mt-2">
              <span className="text-lg sm:text-xl font-black text-blue-950">
                +{formatUzbekCurrency(stats.totalCommission)}
              </span>
            </div>
            <p className="text-[11px] text-blue-700 mt-0.5 font-medium flex items-center justify-between">
              <span>Barcha arizalar:</span>
              <strong className="font-bold">{stats.totalClientsCount} ta</strong>
            </p>
          </div>

          {/* 4. O'rtacha oylik daromad (Monthly Average) */}
          <div className="card p-3.5 bg-gradient-to-br from-purple-500/10 via-purple-500/5 to-white border-purple-200">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-900 uppercase tracking-wider">
                O'rtacha Oylik Ulush
              </span>
              <div className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-2xs">
                <TrendingUp size={14} />
              </div>
            </div>
            <div className="mt-2">
              <span className="text-lg sm:text-xl font-black text-purple-950">
                +{formatUzbekCurrency(stats.averageMonthlyCommission)}
              </span>
            </div>
            <p className="text-[11px] text-purple-700 mt-0.5 font-medium truncate">
              {stats.bestMonth ? `Eng yaxshi oy: ${stats.bestMonth.monthName}` : '1 oy hisobida'}
            </p>
          </div>
        </div>

        {/* Menejer Balansi & Kassadan To'lov Chiqarish Banner */}
        <div className="card p-4 bg-gradient-to-r from-neutral-900 via-neutral-900 to-indigo-950 text-white border-neutral-800 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/30">
                <Wallet size={20} />
              </div>
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <span>Menejer Hisob-Kitobi va Balansi</span>
                  <span className="text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full">
                    Kassa Bilan Real-Time
                  </span>
                </h3>
                <p className="text-xs text-neutral-400">
                  Jami ishlangan ulushdan kassadan berilgan avans va to'lovlar chegirilib, qoldiq avtomatik hisoblanadi
                </p>
              </div>
            </div>

            {isSuperAdminOrAdmin && (
              <button
                type="button"
                onClick={() => setShowPayoutModal(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs shadow-md shadow-amber-500/25 flex items-center justify-center gap-1.5 transition-all shrink-0 active:scale-95"
              >
                <Plus size={14} />
                <span>Kassadan To'lov Chiqarish (Akt)</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-3.5 border-t border-neutral-800/80">
            <div className="bg-neutral-800/60 rounded-xl p-3 border border-neutral-700/50">
              <span className="text-[11px] text-neutral-400 block font-medium">Jami Ishlangan Ulush (40%):</span>
              <span className="text-base sm:text-lg font-black text-white block mt-0.5">
                +{formatUzbekCurrency(stats.totalCommission)}
              </span>
            </div>

            <div className="bg-neutral-800/60 rounded-xl p-3 border border-neutral-700/50">
              <span className="text-[11px] text-neutral-400 block font-medium">Kassadan To'lab Berilgan:</span>
              <span className="text-base sm:text-lg font-black text-emerald-400 block mt-0.5">
                {formatUzbekCurrency(payoutStats.totalPaid)}
              </span>
              <span className="text-[10px] text-neutral-400 mt-0.5 block">
                {payoutStats.payoutCount} ta to'lov / avans
              </span>
            </div>

            <div className={clsx(
              "rounded-xl p-3 border",
              payoutStats.unpaidBalance > 0
                ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                : "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
            )}>
              <span className="text-[11px] block font-medium">
                {payoutStats.unpaidBalance > 0 ? "To'lanishi Kerak Bo'lgan Qoldiq:" : "Hisob To'liq Yopilgan:"}
              </span>
              <span className={clsx(
                "text-base sm:text-lg font-black block mt-0.5",
                payoutStats.unpaidBalance > 0 ? "text-amber-400" : "text-emerald-400"
              )}>
                {formatUzbekCurrency(payoutStats.unpaidBalance)}
              </span>
              <span className="text-[10px] opacity-80 mt-0.5 block font-mono">
                {payoutStats.unpaidBalance > 0 ? "Kutilayotgan to'lov" : "Barcha ulush to'langan ✓"}
              </span>
            </div>
          </div>
        </div>

        {/* Calculation Rule Formula Banner */}
        <div className="p-3 bg-neutral-900 text-neutral-100 rounded-xl text-xs flex flex-col md:flex-row md:items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="font-bold text-white">40% Ulush hisob-kitob formulasi:</span>
            <span className="text-neutral-300 font-mono text-[11px]">
              (Mijoz to'lovi - Davlat boji/chiqim) = Sof Foyda × 40% = Menejer Ulushi
            </span>
          </div>
          <div className="text-[11px] text-emerald-400 font-mono font-bold shrink-0">
            Kafolatlangan shaffof hisobot
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center justify-between border-b border-neutral-200 gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              onClick={() => setActiveTab('daily')}
              className={clsx(
                'px-3.5 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
                activeTab === 'daily'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <Calendar size={14} />
              <span>Kunlik hisob-kitob ({stats.dailyBreakdown.length} kun)</span>
            </button>

            <button
              onClick={() => setActiveTab('monthly')}
              className={clsx(
                'px-3.5 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
                activeTab === 'monthly'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <BarChart2 size={14} />
              <span>Har oylik daromad ({stats.monthlyBreakdown.length} oy)</span>
            </button>

            <button
              onClick={() => setActiveTab('clients')}
              className={clsx(
                'px-3.5 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
                activeTab === 'clients'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <User size={14} />
              <span>Mijozlar ro'yxati ({stats.clients.length} ta)</span>
            </button>

            <button
              onClick={() => setActiveTab('payouts')}
              className={clsx(
                'px-3.5 py-2 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5',
                activeTab === 'payouts'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <Wallet size={14} />
              <span>To'lovlar & Avanslar ({managerPayouts.length} ta)</span>
            </button>
          </div>

          {activeTab === 'daily' && stats.monthlyBreakdown.length > 0 && (
            <div className="pb-1">
              <select
                value={selectedMonthFilter}
                onChange={(e) => setSelectedMonthFilter(e.target.value)}
                className="input text-xs py-1 h-8 bg-neutral-50 focus:bg-white"
              >
                <option value="all">Barcha oylar kunlari</option>
                {stats.monthlyBreakdown.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.monthName} ({m.workingDaysCount} kun)
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === 'clients' && (
            <div className="pb-1 w-full sm:w-60">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Mijozni qidirish..."
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  className="input pl-8 text-xs py-1 h-8"
                />
              </div>
            </div>
          )}
        </div>

        {/* TAB 1: KUNLIK HISOB-KITOB (Daily Breakdown with expandable client deals) */}
        {activeTab === 'daily' && (
          <div className="space-y-3">
            {filteredDailyBreakdown.length === 0 ? (
              <div className="p-8 text-center text-neutral-400 card border-dashed">
                <Calendar size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-600">Kunlik ulushlar yozuvi mavjud emas</p>
                <p className="text-xs text-neutral-400 mt-1">
                  Menejerga mijoz biriktirilganda kunlik ulushlar avtomatik shakllanadi
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-[11px] text-neutral-500 font-medium px-1 flex items-center justify-between">
                  <span>Kerakli kun ustiga bossangiz, shu kungi mijozlar va aniq 40% hisob-kitoblar ko'rinadi</span>
                  <span>Jami: {filteredDailyBreakdown.length} ta ish kuni</span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-neutral-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                        <th className="py-2.5 px-3">Sana & Vaqt</th>
                        <th className="py-2.5 px-3 text-center">Arizalar</th>
                        <th className="py-2.5 px-3 text-right">Kirim</th>
                        <th className="py-2.5 px-3 text-right">Chiqim</th>
                        <th className="py-2.5 px-3 text-right">Sof Foyda</th>
                        <th className="py-2.5 px-3 text-right">Menejer Ulushi (40%)</th>
                        <th className="py-2.5 px-3 text-center">Holat</th>
                        <th className="py-2.5 px-2 text-center w-10">Tafsilot</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 text-xs font-medium">
                      {filteredDailyBreakdown.map((day) => {
                        const isExpanded = expandedDay === day.date
                        const dayClients = day.clients || []

                        return (
                          <React.Fragment key={day.date}>
                            <tr
                              onClick={() => setExpandedDay(isExpanded ? null : day.date)}
                              className={clsx(
                                'hover:bg-amber-50/50 transition-colors cursor-pointer select-none',
                                day.isSettled
                                  ? 'bg-neutral-50/40 text-neutral-600'
                                  : day.isToday
                                  ? 'bg-amber-50/30'
                                  : 'bg-white'
                              )}
                            >
                              {/* Sana & Vaqt */}
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={clsx("font-bold", day.isSettled ? "text-neutral-600" : "text-neutral-900")}>
                                    {day.dateFormatted}
                                  </span>
                                  <span className="text-neutral-400 text-[11px]">({day.dayOfWeek})</span>
                                  {day.isToday && (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-black bg-amber-500 text-white">
                                      Bugun
                                    </span>
                                  )}
                                  {day.isYesterday && (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-neutral-200 text-neutral-700">
                                      Kecha
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-neutral-400 font-mono mt-0.5">
                                  Vaqt: {day.timeFormatted}
                                </div>
                              </td>

                              {/* Arizalar */}
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md bg-neutral-100 font-bold text-neutral-800 text-[11px]">
                                  {day.clientCount} ta
                                </span>
                              </td>

                              {/* Kirim */}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap font-medium text-neutral-800">
                                {formatUzbekCurrency(day.revenue)}
                              </td>

                              {/* Chiqim */}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap font-medium text-rose-600">
                                {day.cost > 0 ? `-${formatUzbekCurrency(day.cost)}` : '-'}
                              </td>

                              {/* Sof Foyda */}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap font-bold text-neutral-900">
                                {formatUzbekCurrency(day.netProfit)}
                              </td>

                              {/* Menejer Ulushi */}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <span className={clsx(
                                  'inline-flex items-center px-2 py-0.5 rounded-md text-xs font-black',
                                  day.isSettled
                                    ? 'bg-neutral-100 text-neutral-500 line-through decoration-emerald-600'
                                    : 'bg-emerald-100 text-emerald-800'
                                )}>
                                  +{formatUzbekCurrency(day.commission)}
                                </span>
                              </td>

                              {/* Tushum holati */}
                              <td
                                className="py-2.5 px-3 text-center whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {day.isSettled ? (
                                  <div className="flex items-center justify-center gap-1">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                      <CheckCircle2 size={11} className="text-emerald-700" />
                                      <span>Olindi</span>
                                    </span>
                                    {isSuperAdminOrAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleSettlement(day)}
                                        className="text-[10px] text-neutral-400 hover:text-rose-600 underline ml-1"
                                        title="Qayta kutilmoqda qilish"
                                      >
                                        Bekor
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-center gap-1">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                                      <Clock size={10} className="text-amber-600" />
                                      <span>Kutilmoqda</span>
                                    </span>
                                    {isSuperAdminOrAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleSettlement(day)}
                                        className="ml-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold shadow-2xs"
                                        title="Tushumni tasdiqlash"
                                      >
                                        Yopish
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>

                              {/* Chevron Expand Indicator */}
                              <td className="py-2.5 px-2 text-center text-neutral-400">
                                {isExpanded ? <ChevronDown size={14} className="text-amber-600" /> : <ChevronRight size={14} />}
                              </td>
                            </tr>

                            {/* EXPANDED CLIENT DETAILS FOR THIS DAY */}
                            {isExpanded && (
                              <tr className="bg-amber-50/20 border-b border-amber-200">
                                <td colSpan={8} className="p-3">
                                  <div className="bg-white rounded-xl border border-amber-200 p-3 shadow-2xs space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                                        <Sparkles size={13} className="text-amber-600" />
                                        <span>{day.dateFormatted} kungi arizalar va ulush hisobi:</span>
                                      </span>
                                      <span className="text-[11px] font-mono text-emerald-700 font-bold">
                                        Jami kunlik ulush: +{formatUzbekCurrency(day.commission)}
                                      </span>
                                    </div>

                                    {dayClients.length === 0 ? (
                                      <p className="text-xs text-neutral-400 italic">Mijozlar topilmadi</p>
                                    ) : (
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs border-collapse">
                                          <thead>
                                            <tr className="bg-neutral-50 text-[10px] font-bold text-neutral-500 uppercase border-b border-neutral-200">
                                              <th className="py-1.5 px-2">Vaqt</th>
                                              <th className="py-1.5 px-2">Mijoz FISH & Tel</th>
                                              <th className="py-1.5 px-2">Xizmat turi</th>
                                              <th className="py-1.5 px-2 text-right">Kirim</th>
                                              <th className="py-1.5 px-2 text-right">Chiqim</th>
                                              <th className="py-1.5 px-2 text-right">Sof Foyda</th>
                                              <th className="py-1.5 px-2 text-right">40% Ulush</th>
                                              <th className="py-1.5 px-2 text-center">To'lov</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-neutral-100">
                                            {dayClients.map((c) => {
                                              const clientTime = c.created_at
                                                ? new Date(c.created_at).toTimeString().slice(0, 5)
                                                : '-'
                                              return (
                                                <tr key={c.id} className="hover:bg-neutral-50">
                                                  <td className="py-1.5 px-2 font-mono text-neutral-500">{clientTime}</td>
                                                  <td className="py-1.5 px-2 font-bold text-neutral-900">
                                                    <div>{c.first_name} {c.last_name || ''}</div>
                                                    {c.phone && <div className="text-[10px] text-neutral-400 font-normal">{c.phone}</div>}
                                                  </td>
                                                  <td className="py-1.5 px-2 text-neutral-700">
                                                    {c.service_type || 'Xizmat'}
                                                  </td>
                                                  <td className="py-1.5 px-2 text-right font-medium">
                                                    {formatUzbekCurrency(Number(c.service_price || c.amount || 0))}
                                                  </td>
                                                  <td className="py-1.5 px-2 text-right text-rose-600 font-medium">
                                                    {Number(c.service_cost || 0) > 0 ? `-${formatUzbekCurrency(Number(c.service_cost))}` : '-'}
                                                  </td>
                                                  <td className="py-1.5 px-2 text-right font-bold text-neutral-900">
                                                    {formatUzbekCurrency(c.calculatedProfit)}
                                                  </td>
                                                  <td className="py-1.5 px-2 text-right font-black text-emerald-700">
                                                    +{formatUzbekCurrency(c.calculatedCommission)}
                                                  </td>
                                                  <td className="py-1.5 px-2 text-center">
                                                    {c.payment_status === 'paid' || c.status === 'completed' ? (
                                                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                                        To'langan
                                                      </span>
                                                    ) : (
                                                      <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                                        Kutilmoqda
                                                      </span>
                                                    )}
                                                  </td>
                                                </tr>
                                              )
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        )
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-neutral-100 font-black text-xs text-neutral-900 border-t-2 border-neutral-300">
                        <td className="py-2.5 px-3">JAMI:</td>
                        <td className="py-2.5 px-3 text-center">{stats.totalClientsCount} ta</td>
                        <td className="py-2.5 px-3 text-right">{formatUzbekCurrency(stats.totalRevenue)}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">-{formatUzbekCurrency(stats.totalCost)}</td>
                        <td className="py-2.5 px-3 text-right">{formatUzbekCurrency(stats.totalNetProfit)}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-800">+{formatUzbekCurrency(stats.totalCommission)}</td>
                        <td colSpan={2} className="py-2.5 px-3 text-center text-neutral-500 font-semibold text-[11px]">
                          40% muhrlangan
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: HAR OYLIK DAROMAD (Monthly Breakdown - exact user requirement) */}
        {activeTab === 'monthly' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div>
                <h3 className="text-sm font-black text-neutral-900 tracking-tight flex items-center gap-2">
                  <span>Menejerning har oylik daromadi va hisob-kitobi</span>
                  <span className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                    {stats.monthlyBreakdown.length} ta faol oy
                  </span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Har oyda qilingan savdolar, arizalar soni va menejerga tegishli 40% sof ulush xulosasi
                </p>
              </div>
            </div>

            {stats.monthlyBreakdown.length === 0 ? (
              <div className="p-8 text-center text-neutral-400 card border-dashed">
                <BarChart2 size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-600">Oylik ma'lumotlar mavjud emas</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Monthly Cards List */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {stats.monthlyBreakdown.map((m) => {
                    const isBest = stats.bestMonth?.monthName === m.monthName
                    const ratio = stats.bestMonth && stats.bestMonth.commission > 0
                      ? Math.min(100, Math.round((m.commission / stats.bestMonth.commission) * 100))
                      : 100

                    return (
                      <div
                        key={m.monthKey}
                        className={clsx(
                          'card p-4 rounded-2xl border transition-all relative overflow-hidden',
                          isBest
                            ? 'bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-white border-amber-300 shadow-xs'
                            : 'bg-white border-neutral-200/90 hover:border-amber-300'
                        )}
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center font-bold shrink-0">
                              <Calendar size={15} />
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <h4 className="text-sm font-black text-neutral-900">{m.monthName}</h4>
                                {isBest && (
                                  <span className="text-[10px] font-black bg-amber-500 text-white px-2 py-0.2 rounded-full">
                                    Eng daromadli oy
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-neutral-500">
                                {m.workingDaysCount} ish kuni • {m.clientCount} ta mijoz
                              </span>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                              Menejer oylik ulushi:
                            </span>
                            <span className="text-lg font-black text-emerald-700 block">
                              +{formatUzbekCurrency(m.commission)}
                            </span>
                          </div>
                        </div>

                        {/* Financial stats row */}
                        <div className="grid grid-cols-3 gap-2 p-2.5 bg-neutral-50/80 rounded-xl text-center text-xs">
                          <div>
                            <span className="text-[10px] text-neutral-400 block font-semibold">Jami Kirim:</span>
                            <span className="font-bold text-neutral-800 text-[11px]">
                              {formatUzbekCurrency(m.revenue)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-neutral-400 block font-semibold">Chiqim / Boj:</span>
                            <span className="font-bold text-rose-600 text-[11px]">
                              {m.cost > 0 ? `-${formatUzbekCurrency(m.cost)}` : '0'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-neutral-400 block font-semibold">Sof Foyda:</span>
                            <span className="font-bold text-emerald-800 text-[11px]">
                              +{formatUzbekCurrency(m.netProfit)}
                            </span>
                          </div>
                        </div>

                        {/* Progress ratio */}
                        <div className="mt-3">
                          <div className="flex items-center justify-between text-[10px] text-neutral-500 font-medium mb-1">
                            <span>Samaradorlik ko'rsatkichi:</span>
                            <span className="font-bold">{ratio}%</span>
                          </div>
                          <div className="w-full bg-neutral-100 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500"
                              style={{ width: `${ratio}%` }}
                            />
                          </div>
                        </div>

                        {/* Switch to daily view for this month */}
                        <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center justify-between">
                          <span className="text-[11px] text-neutral-500">
                            To'langan: <strong className="text-emerald-700 font-bold">{formatUzbekCurrency(m.settledCommission)}</strong>
                          </span>
                          <button
                            onClick={() => {
                              setSelectedMonthFilter(m.monthKey)
                              setActiveTab('daily')
                            }}
                            className="text-xs font-bold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1 transition-colors"
                          >
                            <span>Kunlik tafsilotlarni ochish</span>
                            <ChevronRight size={13} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Monthly Full Summary Table */}
                <div className="overflow-x-auto rounded-xl border border-neutral-200 mt-4">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                        <th className="py-2.5 px-3">Oy nomi</th>
                        <th className="py-2.5 px-3 text-center">Ish kunlari</th>
                        <th className="py-2.5 px-3 text-center">Arizalar</th>
                        <th className="py-2.5 px-3 text-right">Jami Tushum</th>
                        <th className="py-2.5 px-3 text-right">Bojlar (Chiqim)</th>
                        <th className="py-2.5 px-3 text-right">Sof Foyda</th>
                        <th className="py-2.5 px-3 text-right">Oylik Ulush (40%)</th>
                        <th className="py-2.5 px-3 text-center">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 font-medium">
                      {stats.monthlyBreakdown.map((m) => (
                        <tr key={m.monthKey} className="hover:bg-neutral-50">
                          <td className="py-2.5 px-3 font-bold text-neutral-900">
                            {m.monthName}
                          </td>
                          <td className="py-2.5 px-3 text-center">{m.workingDaysCount} kun</td>
                          <td className="py-2.5 px-3 text-center font-bold">{m.clientCount} ta</td>
                          <td className="py-2.5 px-3 text-right font-medium">{formatUzbekCurrency(m.revenue)}</td>
                          <td className="py-2.5 px-3 text-right text-rose-600 font-medium">
                            {m.cost > 0 ? `-${formatUzbekCurrency(m.cost)}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-neutral-900">
                            {formatUzbekCurrency(m.netProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-emerald-800">
                            +{formatUzbekCurrency(m.commission)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              onClick={() => {
                                setSelectedMonthFilter(m.monthKey)
                                setActiveTab('daily')
                              }}
                              className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-[11px] transition-colors"
                            >
                              Kunlar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-neutral-100 font-black text-xs text-neutral-900 border-t-2 border-neutral-300">
                        <td className="py-2.5 px-3">BARCHA OYLAR JAMI:</td>
                        <td className="py-2.5 px-3 text-center">{stats.dailyBreakdown.length} kun</td>
                        <td className="py-2.5 px-3 text-center">{stats.totalClientsCount} ta</td>
                        <td className="py-2.5 px-3 text-right">{formatUzbekCurrency(stats.totalRevenue)}</td>
                        <td className="py-2.5 px-3 text-right text-rose-600">-{formatUzbekCurrency(stats.totalCost)}</td>
                        <td className="py-2.5 px-3 text-right">{formatUzbekCurrency(stats.totalNetProfit)}</td>
                        <td className="py-2.5 px-3 text-right text-emerald-800">+{formatUzbekCurrency(stats.totalCommission)}</td>
                        <td className="py-2.5 px-3 text-center text-[11px] text-neutral-500 font-bold">40%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: XIZMAT KO'RSATILGAN MIJOZLAR (Clients List) */}
        {activeTab === 'clients' && (
          <div className="space-y-3">
            {filteredClients.length === 0 ? (
              <div className="p-8 text-center text-neutral-400 card border-dashed">
                <User size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-600">Mijozlar topilmadi</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-neutral-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                      <th className="py-2.5 px-3">Sana & Vaqt</th>
                      <th className="py-2.5 px-3">Mijoz FISH & Tel</th>
                      <th className="py-2.5 px-3">Xizmat turi</th>
                      <th className="py-2.5 px-3 text-right">Kirim</th>
                      <th className="py-2.5 px-3 text-right">Chiqim</th>
                      <th className="py-2.5 px-3 text-right">Sof Foyda</th>
                      <th className="py-2.5 px-3 text-right">Ulush (40%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 font-medium">
                    {filteredClients.map((c) => {
                      const clientDate = c.created_at ? new Date(c.created_at) : null
                      const dateStr = clientDate
                        ? `${clientDate.getDate()}-${clientDate.getMonth() + 1}-${clientDate.getFullYear()} • ${String(clientDate.getHours()).padStart(2, '0')}:${String(clientDate.getMinutes()).padStart(2, '0')}`
                        : '-'

                      return (
                        <tr key={c.id} className="hover:bg-neutral-50">
                          <td className="py-2.5 px-3 text-neutral-500 whitespace-nowrap font-mono text-[11px]">
                            {dateStr}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-neutral-900">
                            <div>{c.first_name} {c.last_name || ''}</div>
                            {c.phone && <div className="text-[11px] font-normal text-neutral-400 font-mono">{c.phone}</div>}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-700">
                            <span className="font-semibold">{c.service_type || 'Xizmat'}</span>
                            {c.flight_details?.iata_route && (
                              <span className="block text-[10px] text-sky-700 font-mono font-bold">
                                ✈️ {c.flight_details.iata_route}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium text-neutral-700">
                            {formatUzbekCurrency(Number(c.service_price || c.amount || 0))}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium text-rose-600">
                            {Number(c.service_cost || 0) > 0 ? `-${formatUzbekCurrency(Number(c.service_cost))}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-neutral-900">
                            {formatUzbekCurrency(c.calculatedProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-black bg-emerald-100 text-emerald-800">
                              +{formatUzbekCurrency(c.calculatedCommission)}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: MENEJER TO'LOVLARI VA AVANSLARI (Payouts Ledger) */}
        {activeTab === 'payouts' && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
              <div>
                <h3 className="text-sm font-black text-neutral-900 tracking-tight flex items-center gap-2">
                  <span>Menejerga To'lab Berilgan Ulushlar va Avanslar</span>
                  <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                    {managerPayouts.length} ta kassa yozuvi
                  </span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Kassadan rasmiylashtirilgan to'lov aktlari, sanasi, summasi va kvitansiyalari
                </p>
              </div>

              {isSuperAdminOrAdmin && (
                <button
                  type="button"
                  onClick={() => setShowPayoutModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs self-start sm:self-auto"
                >
                  <Plus size={13} />
                  <span>Yangi To'lov Berish</span>
                </button>
              )}
            </div>

            {managerPayouts.length === 0 ? (
              <div className="p-8 text-center text-neutral-400 card border-dashed">
                <Wallet size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-600">Hozircha kassa to'lovlari yo'q</p>
                <p className="text-xs text-neutral-400 mt-1">
                  Menejerga kassadan avans yoki hisoblangan 40% ulush berilganda bu yerda to'lov akti bilan saqlanadi
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-neutral-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                      <th className="py-2.5 px-3">Kvitansiya №</th>
                      <th className="py-2.5 px-3">Sana & Vaqt</th>
                      <th className="py-2.5 px-3">To'lov Turi</th>
                      <th className="py-2.5 px-3 text-center">Usul</th>
                      <th className="py-2.5 px-3 text-right">Berilgan Summa</th>
                      <th className="py-2.5 px-3 text-right">Qolgan Qoldiq</th>
                      <th className="py-2.5 px-3">Kassir / Mas'ul</th>
                      <th className="py-2.5 px-3 text-center">Akt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 font-medium">
                    {managerPayouts.map((p) => {
                      const typeLabel =
                        p.payout_type === 'advance' ? 'Avans' :
                        p.payout_type === 'monthly' ? 'Oylik' : 'Ulush (40%)'

                      const typeColor =
                        p.payout_type === 'advance' ? 'bg-amber-100 text-amber-800' :
                        p.payout_type === 'monthly' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'

                      return (
                        <tr key={p.id} className="hover:bg-neutral-50 transition-colors">
                          <td className="py-2.5 px-3 font-mono font-bold text-amber-900 whitespace-nowrap">
                            #{p.receipt_number || p.id.slice(0, 8)}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-600 whitespace-nowrap font-mono text-[11px]">
                            {formatUzDateTime(p.created_at)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={clsx("px-2 py-0.5 rounded text-[11px] font-bold", typeColor)}>
                              {typeLabel}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <span className="text-[11px] text-neutral-600 font-medium capitalize">
                              {p.payment_method === 'cash' ? '💵 Naqd' : p.payment_method === 'card' ? '💳 Karta' : '🏦 Bank'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap font-black text-neutral-900 text-sm">
                            {formatUzbekCurrency(p.amount)}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap font-bold text-neutral-600 text-xs">
                            {formatUzbekCurrency(p.remaining_balance || 0)}
                          </td>
                          <td className="py-2.5 px-3 text-neutral-700 whitespace-nowrap text-[11px]">
                            {p.created_by_name || 'Kassir'}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedReceiptPayout(p)}
                              className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                              title="Aktni ko'rish va chop etish"
                            >
                              <FileText size={12} className="text-neutral-500" />
                              <span>Akt</span>
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-neutral-100 font-black text-xs text-neutral-900 border-t-2 border-neutral-300">
                      <td colSpan={4} className="py-2.5 px-3">JAMI BERILGAN SUMMA:</td>
                      <td className="py-2.5 px-3 text-right text-emerald-800 font-black text-sm">
                        {formatUzbekCurrency(payoutStats.totalPaid)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-amber-800">
                        Qoldiq: {formatUzbekCurrency(payoutStats.unpaidBalance)}
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Modal Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-neutral-100">
          <p className="text-xs text-neutral-400">
            Ulushlar har bir tasdiqlangan va xizmat ko'rsatilgan mijoz arizasidan avtomatik ravishda 40% sof foyda qilib yoziladi.
          </p>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold transition-all shadow-xs"
          >
            Yopish
          </button>
        </div>
      </div>

      {/* Payout Modal & Receipt Modal */}
      {showPayoutModal && (
        <NewPayoutModal
          open={showPayoutModal}
          onClose={() => setShowPayoutModal(false)}
          preselectedManagerId={activeManagerId}
        />
      )}

      {selectedReceiptPayout && (
        <PayoutReceiptModal
          open={!!selectedReceiptPayout}
          onClose={() => setSelectedReceiptPayout(null)}
          payout={selectedReceiptPayout}
        />
      )}
    </Modal>
  )
}
