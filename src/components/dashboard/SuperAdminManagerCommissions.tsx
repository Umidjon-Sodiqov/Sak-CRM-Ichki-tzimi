import { useState, useMemo } from 'react'
import {
  Crown, Sparkles, TrendingUp, DollarSign, Calendar, Users, Award,
  ChevronRight, Search, Clock, ArrowUpRight, BarChart2, CheckCircle2,
  Shield, Phone, Eye, Layers
} from 'lucide-react'
import { useProfiles } from '../../hooks/useProfiles'
import { useClients } from '../../hooks/useClients'
import { computeManagerCommissions } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import ManagerProfileModal from '../modals/ManagerProfileModal'
import { format, isToday, isYesterday, subDays } from 'date-fns'
import clsx from 'clsx'
import type { Profile, Client } from '../../types'
import { useAuth } from '../../contexts/AuthContext'

interface SuperAdminManagerCommissionsProps {
  currentUserId?: string
}

export default function SuperAdminManagerCommissions({ currentUserId }: SuperAdminManagerCommissionsProps) {
  const { profile } = useAuth()
  const isSuperAdminOrAdmin = profile?.role === 'super_admin' || profile?.role === 'admin'
  if (!isSuperAdminOrAdmin) return null

  const { data: profiles = [], isLoading: profilesLoading } = useProfiles()
  const { data: clients = [], isLoading: clientsLoading } = useClients()

  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const yesterdayStr = format(subDays(new Date(), 1), 'yyyy-MM-dd')

  const [dateFilterMode, setDateFilterMode] = useState<'today' | 'yesterday' | 'month' | 'custom' | 'all'>('today')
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
      // include all managers, admins, super_admins or users who have clients
      return p.role === 'manager' || p.role === 'admin' || p.role === 'super_admin' || p.role === 'cashier'
    })
  }, [profiles])

  // Compute commission metrics for all managers
  const managersData = useMemo(() => {
    return staffList.map((m) => {
      const stats = computeManagerCommissions(m.id, m.full_name, clients)
      
      // Calculate period-specific metrics
      let periodClientsCount = 0
      let periodRevenue = 0
      let periodCost = 0
      let periodNetProfit = 0
      let periodCommission = 0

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
        totalCommission: stats.totalCommission,
        totalClientsCount: stats.totalClientsCount,
      }
    })
  }, [staffList, clients, dateFilterMode, effectiveDayKey])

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
        // Primary sort: period commission descending
        if (b.periodCommission !== a.periodCommission) {
          return b.periodCommission - a.periodCommission
        }
        // Secondary sort: period clients count descending
        if (b.periodClientsCount !== a.periodClientsCount) {
          return b.periodClientsCount - a.periodClientsCount
        }
        // Tertiary sort: total commission descending
        return b.totalCommission - a.totalCommission
      })
  }, [managersData, searchQuery])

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
    <div className="card p-6 border-2 border-emerald-500/20 bg-gradient-to-b from-white via-emerald-50/20 to-white shadow-sm space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-neutral-100">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-700 flex items-center justify-center text-white shadow-md shadow-emerald-500/20 flex-shrink-0">
            <Crown size={24} className="text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-black text-neutral-900 tracking-tight">
                Menejerlarning Kunlik 40% Ulushlari Tahlili
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                <Sparkles size={11} className="text-amber-500" />
                Super Admin Nazorati
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-1">
              Har bir menejer qo'shgan mijozlar, yaratilgan sof foyda va ularga ajratilgan 40% kunlik daromad monitoringi.
            </p>
          </div>
        </div>

        {/* Date Filter Controls */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="bg-neutral-100 p-1 rounded-xl flex items-center gap-1 text-xs font-bold text-neutral-600">
            <button
              type="button"
              onClick={() => setDateFilterMode('today')}
              className={clsx(
                'px-3 py-1.5 rounded-lg transition-all',
                dateFilterMode === 'today'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'hover:text-neutral-900'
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
                  : 'hover:text-neutral-900'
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
                  : 'hover:text-neutral-900'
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
                  : 'hover:text-neutral-900'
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
        <div className="p-4 rounded-2xl bg-white border border-neutral-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
              Yaratilgan Sof Foyda
            </span>
            <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
              <TrendingUp size={16} />
            </div>
          </div>
          <p className="text-xl font-black text-neutral-900 mt-2">
            {formatUzbekCurrency(totals.netProfit)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            Kirim ({formatUzbekCurrency(totals.revenue)}) - Chiqim
          </p>
        </div>

        {/* 3. Faol Menejerlar */}
        <div className="p-4 rounded-2xl bg-white border border-neutral-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
              Faol Menejerlar
            </span>
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users size={16} />
            </div>
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-xl font-black text-neutral-900">
              {totals.activeManagers} nafar
            </p>
            <span className="text-xs font-semibold text-neutral-400">
              / {staffList.length} tadan
            </span>
          </div>
          <p className="text-[11px] text-neutral-500 mt-1">
            Shu kunda arizasi bo'lgan xodimlar
          </p>
        </div>

        {/* 4. Xizmat Ko'rsatilgan Mijozlar */}
        <div className="p-4 rounded-2xl bg-white border border-neutral-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
              Mijozlar Soni
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Award size={16} />
            </div>
          </div>
          <p className="text-xl font-black text-neutral-900 mt-2">
            {totals.clientsCount} ta ariza
          </p>
          <p className="text-[11px] text-neutral-500 mt-1">
            Menejerlar tomonidan qabul qilingan
          </p>
        </div>
      </div>

      {/* Search & Leaderboard Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <Award size={18} className="text-amber-500" />
          <h3 className="text-sm font-black text-neutral-900">
            Menejerlar Bo'yicha Batafsil Taqsimot & Reyting
          </h3>
          <span className="text-xs text-neutral-400 font-semibold">
            ({filteredManagers.length} nafar xodim)
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            className="input text-xs pl-8 py-1.5 w-full bg-white"
            placeholder="Menejer ismi yoki telefon..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Managers Breakdown Table */}
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
              <th className="py-3 px-3 text-center w-12">№</th>
              <th className="py-3 px-4">Menejer (F.I.O)</th>
              <th className="py-3 px-3 text-center">Lavozimi</th>
              <th className="py-3 px-3 text-center">Arizalar</th>
              <th className="py-3 px-4 text-right">Kirim (Tushum)</th>
              <th className="py-3 px-4 text-right">Tannarx (Chiqim)</th>
              <th className="py-3 px-4 text-right">Sof Foyda</th>
              <th className="py-3 px-4 text-right">
                <span className="text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md font-black">
                  40% Menejer Ulushi
                </span>
              </th>
              <th className="py-3 px-4 text-right">Jami To'plangan</th>
              <th className="py-3 px-3 text-center w-28">Profil</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 text-xs">
            {filteredManagers.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-neutral-400 font-medium">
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
                      'hover:bg-emerald-50/40 transition-colors cursor-pointer group',
                      m.periodCommission > 0 ? 'bg-white' : 'bg-neutral-50/20'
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
                            <span className="font-bold text-neutral-900 group-hover:text-emerald-700 transition-colors">
                              {m.profile.full_name || 'Noma\'lum xodim'}
                            </span>
                            {m.profile.id === currentUserId && (
                              <span className="text-[10px] font-bold bg-primary-100 text-primary-800 px-1.5 py-0.2 rounded">
                                Siz
                              </span>
                            )}
                          </div>
                          {m.profile.phone && (
                            <span className="text-[11px] text-neutral-400 font-mono">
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
                        m.profile.role === 'super_admin' ? 'bg-purple-100 text-purple-800' :
                        m.profile.role === 'admin' ? 'bg-blue-100 text-blue-800' :
                        'bg-emerald-100 text-emerald-800'
                      )}>
                        {m.profile.role === 'super_admin' ? 'Super Admin' :
                         m.profile.role === 'admin' ? 'Admin' :
                         m.profile.role === 'cashier' ? 'Kassir' : 'Menejer'}
                      </span>
                    </td>

                    {/* Clients count */}
                    <td className="py-3.5 px-3 text-center font-bold text-neutral-800">
                      <span className={clsx(
                        'inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-lg text-xs',
                        m.periodClientsCount > 0 ? 'bg-neutral-100 text-neutral-900 font-black' : 'text-neutral-400'
                      )}>
                        {m.periodClientsCount} ta
                      </span>
                    </td>

                    {/* Revenue (Kirim) */}
                    <td className="py-3.5 px-4 text-right font-semibold text-neutral-800">
                      {formatUzbekCurrency(m.periodRevenue)}
                    </td>

                    {/* Cost (Chiqim) */}
                    <td className="py-3.5 px-4 text-right text-neutral-500 font-medium">
                      {m.periodCost > 0 ? `-${formatUzbekCurrency(m.periodCost)}` : '0 so\'m'}
                    </td>

                    {/* Net profit (Sof foyda) */}
                    <td className="py-3.5 px-4 text-right font-bold text-neutral-900">
                      {formatUzbekCurrency(m.periodNetProfit)}
                    </td>

                    {/* 40% Manager Commission (highlighted) */}
                    <td className="py-3.5 px-4 text-right">
                      {m.periodCommission > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-2xs">
                          <Sparkles size={11} className="text-amber-500" />
                          +{formatUzbekCurrency(m.periodCommission)}
                        </span>
                      ) : (
                        <span className="text-neutral-400 font-medium text-[11px]">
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
