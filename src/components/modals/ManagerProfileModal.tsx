import { useState, useMemo } from 'react'
import {
  X, User, DollarSign, Calendar, TrendingUp, Sparkles, CheckCircle2,
  Clock, Shield, Phone, Mail, FileText, Search, ArrowUpRight, Award,
  ChevronRight, BarChart2, Layers
} from 'lucide-react'
import Modal from '../ui/Modal'
import Badge from '../ui/Badge'
import { useAuth } from '../../contexts/AuthContext'
import { useClients } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { useDailySettlements } from '../../hooks/useDailySettlements'
import { computeManagerCommissions, formatUzDateOnly, formatUzDateTime, DailyCommissionRecord } from '../../lib/commission'
import { formatUzbekCurrency } from '../../lib/services'
import clsx from 'clsx'
import type { Profile } from '../../types'

interface ManagerProfileModalProps {
  open: boolean
  onClose: () => void
  targetProfileId?: string
  managerId?: string
}

export default function ManagerProfileModal({
  open,
  onClose,
  targetProfileId,
  managerId,
}: ManagerProfileModalProps) {
  const { profile: currentProfile, user } = useAuth()
  const { data: profiles = [] } = useProfiles()
  const { data: rawClients = [] } = useClients({ status: 'all' })
  const { settlements, markSettlement } = useDailySettlements()

  const [activeTab, setActiveTab] = useState<'daily' | 'clients'>('daily')
  const [clientSearch, setClientSearch] = useState('')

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

  return (
    <Modal open={open} onClose={onClose} title="Menejer Profili & 40% Ulush Hisoboti" size="3xl">
      <div className="space-y-6">
        {/* Profile Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-neutral-100">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-primary-600 via-primary-700 to-indigo-700 flex items-center justify-center text-white text-xl font-black shadow-md shadow-primary-500/20 flex-shrink-0">
              {activeProfile?.full_name?.charAt(0)?.toUpperCase() || 'M'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-black text-neutral-900 tracking-tight">
                  {activeProfile?.full_name || 'Menejer'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary-50 text-primary-700 border border-primary-200">
                  {activeProfile?.role === 'super_admin' ? 'Super Admin' : activeProfile?.role === 'admin' ? 'Administrator' : 'Menejer'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800">
                  40% Ulush tizimi
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs text-neutral-500 mt-1 flex-wrap">
                {activeProfile?.phone && (
                  <span className="flex items-center gap-1">
                    <Phone size={12} className="text-neutral-400" />
                    <span>{activeProfile.phone}</span>
                  </span>
                )}
                {activeProfile?.email && (
                  <span className="flex items-center gap-1">
                    <Mail size={12} className="text-neutral-400" />
                    <span>{activeProfile.email}</span>
                  </span>
                )}
                <span className="text-neutral-400">
                  ID: <code className="text-[11px]">{activeManagerId.slice(0, 8)}...</code>
                </span>
              </div>
            </div>
          </div>

          <div className="text-right sm:text-right">
            <span className="text-xs text-neutral-400 font-medium">Ulush stavkasi:</span>
            <p className="text-lg font-black text-emerald-600 flex items-center justify-end gap-1">
              <Sparkles size={16} />
              <span>40% Sof Foyda</span>
            </p>
          </div>
        </div>

        {/* 4 Grand Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Today's Commission */}
          <div className="card p-4 bg-gradient-to-br from-emerald-500/10 via-emerald-50/50 to-teal-50 border border-emerald-200/80 rounded-2xl relative overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                Bugungi 40% Ulush
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <Sparkles size={16} />
              </div>
            </div>
            <p className="text-2xl font-black text-emerald-800 tracking-tight">
              +{formatUzbekCurrency(stats.todayCommission)}
            </p>
            <div className="mt-2 text-xs text-emerald-700/90 font-medium flex items-center justify-between">
              <span>Bugungi arizalar:</span>
              <span className="font-bold">{stats.todayClientsCount} ta</span>
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5 flex items-center justify-between">
              <span>Bugungi sof foyda:</span>
              <span className="font-semibold text-neutral-700">{formatUzbekCurrency(stats.todayNetProfit)}</span>
            </div>
          </div>

          {/* All-time Total Commission */}
          <div className="card p-4 bg-gradient-to-br from-primary-500/10 via-indigo-50/50 to-blue-50 border border-primary-200/80 rounded-2xl relative overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-primary-900">
                Umumiy Ulush Summasi
              </span>
              <div className="w-8 h-8 rounded-xl bg-primary-600 text-white flex items-center justify-center shadow-xs">
                <DollarSign size={16} />
              </div>
            </div>
            <p className="text-2xl font-black text-primary-900 tracking-tight">
              {formatUzbekCurrency(stats.totalCommission)}
            </p>
            <div className="mt-2 text-xs text-primary-800/90 font-medium flex items-center justify-between">
              <span>Jami mijozlar:</span>
              <span className="font-bold">{stats.totalClientsCount} ta</span>
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5 flex items-center justify-between">
              <span>Jami sof foyda:</span>
              <span className="font-semibold text-neutral-700">{formatUzbekCurrency(stats.totalNetProfit)}</span>
            </div>
          </div>

          {/* Average per client */}
          <div className="card p-4 bg-white border border-neutral-200/80 rounded-2xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                O'rtacha Bitta Mijozdan
              </span>
              <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
                <Award size={16} />
              </div>
            </div>
            <p className="text-xl font-black text-neutral-900 tracking-tight">
              {formatUzbekCurrency(averagePerClient)}
            </p>
            <p className="text-xs text-neutral-500 mt-2 font-medium">
              Har bitta arizadan tushgan sof ulush
            </p>
            <p className="text-[11px] text-amber-700 mt-0.5 font-bold">
              Kafolatlangan hisob-kitob
            </p>
          </div>

          {/* Total Turnover / Revenue */}
          <div className="card p-4 bg-white border border-neutral-200/80 rounded-2xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Jami Savdo Aylanmasi
              </span>
              <div className="w-8 h-8 rounded-xl bg-neutral-800 text-white flex items-center justify-center shadow-xs">
                <TrendingUp size={16} />
              </div>
            </div>
            <p className="text-xl font-black text-neutral-900 tracking-tight">
              {formatUzbekCurrency(stats.totalRevenue)}
            </p>
            <div className="mt-2 text-xs text-neutral-500 flex items-center justify-between">
              <span>Xarajat / Boj:</span>
              <span className="font-semibold text-rose-600">-{formatUzbekCurrency(stats.totalCost)}</span>
            </div>
            <div className="text-[11px] text-neutral-500 mt-0.5 flex items-center justify-between">
              <span>Sof foyda:</span>
              <span className="font-bold text-emerald-600">{formatUzbekCurrency(stats.totalNetProfit)}</span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center justify-between border-b border-neutral-200 gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('daily')}
              className={clsx(
                'px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2',
                activeTab === 'daily'
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <Calendar size={14} />
              <span>Kunlik ulushlar tarixi ({stats.dailyBreakdown.length} kun)</span>
            </button>
            <button
              onClick={() => setActiveTab('clients')}
              className={clsx(
                'px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2',
                activeTab === 'clients'
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <User size={14} />
              <span>Xizmat ko'rsatilgan mijozlar ({stats.clients.length} ta)</span>
            </button>
          </div>

          {activeTab === 'clients' && (
            <div className="pb-2 w-full sm:w-64">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Mijozni qidirish..."
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  className="input pl-8 py-1.5 text-xs h-8"
                />
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: Daily Breakdown Table */}
        {activeTab === 'daily' && (
          <div className="space-y-3">
            {stats.dailyBreakdown.length === 0 ? (
              <div className="p-8 text-center text-neutral-400 card border-dashed">
                <Calendar size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-600">Kunlik ulushlar yozuvi mavjud emas</p>
                <p className="text-xs text-neutral-400 mt-1">
                  Mijoz qo'shganingizda ushbu sana bo'yicha ulushlar avtomatik shakllanadi
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-neutral-200">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Sana & Vaqt</th>
                      <th className="py-3 px-3 text-center">Mijozlar</th>
                      <th className="py-3 px-4 text-right">Kirim (Tushum)</th>
                      <th className="py-3 px-4 text-right">Chiqim (Boj)</th>
                      <th className="py-3 px-4 text-right">Sof Foyda</th>
                      <th className="py-3 px-4 text-right">Menejer Ulushi (40%)</th>
                      <th className="py-3 px-4 text-center">Tushum Holati</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-xs">
                    {stats.dailyBreakdown.map((day) => (
                      <tr
                        key={day.date}
                        className={clsx(
                          'hover:bg-neutral-50/80 transition-colors',
                          day.isSettled
                            ? 'bg-emerald-50/25'
                            : day.isToday
                            ? 'bg-emerald-50/40'
                            : 'bg-white'
                        )}
                      >
                        <td className="py-3 px-4 font-semibold text-neutral-900">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={clsx(day.isSettled && "line-through text-slate-500")}>
                                {day.dateFormatted}
                              </span>
                              <span className="text-neutral-400 font-normal">({day.dayOfWeek})</span>
                              {day.isToday && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white">
                                  Bugun
                                </span>
                              )}
                              {day.isYesterday && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-200 text-neutral-700">
                                  Kecha
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-neutral-500 font-mono mt-0.5">
                              <Clock size={11} className="text-amber-500 shrink-0" />
                              <span>Vaqti: {day.timeFormatted}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-neutral-800">
                          <span className={clsx(
                            "px-2 py-1 rounded-lg text-xs font-bold",
                            day.isSettled ? "bg-emerald-100/70 text-emerald-900 line-through" : "bg-neutral-100 text-neutral-900"
                          )}>
                            {day.clientCount} ta
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-medium">
                          <span className={clsx(
                            day.isSettled
                              ? "line-through text-slate-400 decoration-emerald-500 decoration-2"
                              : "text-neutral-800 font-bold"
                          )}>
                            {formatUzbekCurrency(day.revenue)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-medium">
                          <span className={clsx(
                            day.isSettled
                              ? "line-through text-slate-400 decoration-emerald-500 decoration-2"
                              : "text-rose-600"
                          )}>
                            {day.cost > 0 ? `-${formatUzbekCurrency(day.cost)}` : '-'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold">
                          <span className={clsx(
                            day.isSettled
                              ? "line-through text-slate-400 decoration-emerald-500 decoration-2"
                              : "text-neutral-900"
                          )}>
                            {formatUzbekCurrency(day.netProfit)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className={clsx(
                            "inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black",
                            day.isSettled
                              ? "bg-slate-100 text-slate-400 line-through decoration-emerald-600 decoration-2"
                              : "bg-emerald-100 text-emerald-800"
                          )}>
                            +{formatUzbekCurrency(day.commission)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          {day.isSettled ? (
                            <div className="flex flex-col items-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                <CheckCircle2 size={12} className="text-emerald-700" />
                                <span>Olindi (Yopildi)</span>
                              </span>
                              {day.settledAt && (
                                <span className="text-[10px] text-emerald-700 font-medium mt-0.5">
                                  {formatUzDateTime(day.settledAt)}
                                </span>
                              )}
                              {isSuperAdminOrAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleSettlement(day)}
                                  className="text-[10px] text-neutral-400 hover:text-rose-600 underline mt-0.5 transition-colors"
                                  title="Tushum statusini qayta ochish"
                                >
                                  Bekor qilish
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col items-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                                <Clock size={11} className="text-amber-600" />
                                <span>Kutilmoqda</span>
                              </span>
                              {isSuperAdminOrAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleSettlement(day)}
                                  className="mt-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1 transition-all"
                                  title="Kunlik tushumni qabul qilib, yopish"
                                >
                                  <CheckCircle2 size={12} />
                                  <span>Olindi (Yopish)</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-neutral-100/80 border-t-2 border-neutral-300 font-black text-xs text-neutral-900">
                      <td className="py-3 px-4">JAMI YAKUNIY HISOBLAR:</td>
                      <td className="py-3 px-3 text-center">{stats.totalClientsCount} ta</td>
                      <td className="py-3 px-4 text-right">{formatUzbekCurrency(stats.totalRevenue)}</td>
                      <td className="py-3 px-4 text-right text-rose-600">-{formatUzbekCurrency(stats.totalCost)}</td>
                      <td className="py-3 px-4 text-right">{formatUzbekCurrency(stats.totalNetProfit)}</td>
                      <td className="py-3 px-4 text-right text-emerald-700">
                        +{formatUzbekCurrency(stats.totalCommission)}
                      </td>
                      <td className="py-3 px-4 text-center text-xs text-neutral-500 font-semibold">
                        40% ulush
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Individual Clients List */}
        {activeTab === 'clients' && (
          <div className="space-y-3">
            {filteredClients.length === 0 ? (
              <div className="p-8 text-center text-neutral-400 card border-dashed">
                <User size={32} className="mx-auto text-neutral-300 mb-2" />
                <p className="text-sm font-bold text-neutral-600">Mijozlar topilmadi</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-neutral-200">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                      <th className="py-3 px-4">Sana & Vaqt</th>
                      <th className="py-3 px-4">Mijoz F.I.O & Tel</th>
                      <th className="py-3 px-4">Xizmat turi</th>
                      <th className="py-3 px-4 text-right">Kirim</th>
                      <th className="py-3 px-4 text-right">Chiqim</th>
                      <th className="py-3 px-4 text-right">Sof Foyda</th>
                      <th className="py-3 px-4 text-right">Ulush (40%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 text-xs">
                    {filteredClients.map((c) => {
                      const clientDate = c.created_at ? new Date(c.created_at) : null
                      const dateStr = clientDate
                        ? `${clientDate.getDate()}-${uzbekMonths[clientDate.getMonth()]} • ${String(clientDate.getHours()).padStart(2, '0')}:${String(clientDate.getMinutes()).padStart(2, '0')}`
                        : '-'

                      return (
                        <tr key={c.id} className="hover:bg-neutral-50/80 transition-colors">
                          <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                            {dateStr}
                          </td>
                          <td className="py-3 px-4 font-bold text-neutral-900">
                            <div>{c.first_name} {c.last_name}</div>
                            {c.phone && <div className="text-[11px] font-normal text-neutral-400">{c.phone}</div>}
                          </td>
                          <td className="py-3 px-4 text-neutral-700">
                            <span className="font-medium">{c.service_type || 'Xizmat'}</span>
                            {c.flight_details?.iata_route && (
                              <span className="block text-[10px] text-primary-600">
                                {c.flight_details.iata_route}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-neutral-700">
                            {formatUzbekCurrency(Number(c.service_price || c.amount || 0))}
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-rose-600">
                            {Number(c.service_cost || 0) > 0 ? `-${formatUzbekCurrency(Number(c.service_cost))}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-neutral-900">
                            {formatUzbekCurrency(c.calculatedProfit)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-black bg-emerald-100 text-emerald-800">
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

        {/* Modal Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-neutral-100">
          <p className="text-xs text-neutral-400">
            Ulushlar har bir qo'shilgan va xizmat ko'rsatilgan arizaning sof foydasidan avtomatik hisoblanadi.
          </p>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold transition-all shadow-xs"
          >
            Yopish
          </button>
        </div>
      </div>
    </Modal>
  )
}

const uzbekMonths = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
]
