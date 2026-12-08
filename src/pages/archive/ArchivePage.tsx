import { useState, useMemo } from 'react'
import {
  Archive, Search, Calendar, Download, RefreshCw,
  TrendingUp, ArrowDownRight, ArrowUpRight, Folder, FolderOpen,
  Layers, ChevronRight,
  LayoutGrid, List, User, BarChart2
} from 'lucide-react'
import { useArchivedClients, useClients, useArchiveClient, usePartitionStats, useRunPartitionSweep } from '../../hooks/useClients'
import { useProfiles } from '../../hooks/useProfiles'
import { useServices } from '../../hooks/useServices'
import { formatUzbekCurrency } from '../../lib/services'
import { TableSkeleton } from '../../components/ui/Skeleton'
import ArchiveDayCard, { getDayTitleUz } from './ArchiveDayCard'
import ArchiveDayRow from './ArchiveDayRow'
import ArchiveDayDetail from './ArchiveDayDetail'
import ArchiveClientModal, { formatFullUzDateTime } from './ArchiveClientModal'
import ManagerProfileModal from '../../components/modals/ManagerProfileModal'
import { computeManagerCommissions } from '../../lib/commission'
import { toSafeDate, isSafeToday } from '../../lib/dateUtils'
import { isYesterday, subDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, isWithinInterval, format } from 'date-fns'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import type { Client } from '../../types'
import { useNavigate } from 'react-router-dom'

export default function ArchivePage() {
  const navigate = useNavigate()
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [daySearch, setDaySearch] = useState('')
  const [presetFilter, setPresetFilter] = useState<'all' | 'yesterday' | 'week' | 'month' | 'prev_month'>('all')
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')
  const [archiveTab, setArchiveTab] = useState<'days' | 'managers'>('days')
  const [selectedManagerId, setSelectedManagerId] = useState<string | null>(null)

  // Load from isolated Archive Block (archived_clients collection)
  const { data: archivedList = [], isLoading, refetch } = useArchivedClients()
  const { data: activeClients = [] } = useClients({ includeArchived: false })
  const { data: partitionStats } = usePartitionStats()
  const runSweepMutation = useRunPartitionSweep()

  const { data: profiles = [] } = useProfiles()
  const { data: dynamicServices = [] } = useServices()
  const archiveClientMutation = useArchiveClient()

  // Archived clients: from dedicated archive block + any un-swept past-day clients
  const archivedClients = useMemo(() => {
    const map = new Map<string, Client>()
    archivedList.forEach((c) => map.set(c.id, c))

    // Fallback: merge any past-day or explicitly archived client from active block if not partitioned yet
    activeClients.forEach((c) => {
      const isPastDay = c.created_at ? !isSafeToday(c.created_at) : false
      if ((c.is_archived || isPastDay) && !map.has(c.id)) {
        map.set(c.id, c)
      }
    })

    return Array.from(map.values())
  }, [archivedList, activeClients])

  // Active managers & computed dynamic commission statistics
  const activeManagers = useMemo(() => {
    return profiles.filter((p) => p.is_active !== false && !p.is_deleted && !p.deleted_at)
  }, [profiles])

  const managerSummaries = useMemo(() => {
    // Combine archived + active clients to give managers comprehensive historical data
    const allClientsMap = new Map<string, Client>()
    archivedClients.forEach((c) => allClientsMap.set(c.id, c))
    activeClients.forEach((c) => allClientsMap.set(c.id, c))
    const allClientsList = Array.from(allClientsMap.values())

    return activeManagers.map((m) => {
      const stats = computeManagerCommissions(m.id, m.full_name, allClientsList)
      return {
        profile: m,
        stats,
      }
    }).sort((a, b) => b.stats.currentMonthCommission - a.stats.currentMonthCommission)
  }, [activeManagers, archivedClients, activeClients])

  // Group archived clients by Day (YYYY-MM-DD)
  const groupedDaysMap = useMemo(() => {
    const groups: { [key: string]: Client[] } = {}
    archivedClients.forEach((c) => {
      const dateKey = c.created_at ? c.created_at.slice(0, 10) : 'Noma\'lum sana'
      if (!groups[dateKey]) groups[dateKey] = []
      groups[dateKey].push(c)
    })
    return groups
  }, [archivedClients])

  // Sorted day keys
  const sortedDayKeys = useMemo(() => {
    return Object.keys(groupedDaysMap).sort((a, b) => b.localeCompare(a))
  }, [groupedDaysMap])

  // Filter day keys by Search & Date presets
  const filteredDayKeys = useMemo(() => {
    const now = new Date()
    return sortedDayKeys.filter((dayKey) => {
      if (dayKey === 'Noma\'lum sana') return true

      try {
        const d = toSafeDate(dayKey)
        if (!d) return true
        const dayInfo = getDayTitleUz(dayKey)

        // Preset filter
        if (presetFilter === 'yesterday') {
          if (!isYesterday(d)) return false
        } else if (presetFilter === 'week') {
          const start = startOfWeek(now, { weekStartsOn: 1 })
          const end = endOfWeek(now, { weekStartsOn: 1 })
          if (!isWithinInterval(d, { start, end })) return false
        } else if (presetFilter === 'month') {
          const start = startOfMonth(now)
          const end = endOfMonth(now)
          if (!isWithinInterval(d, { start, end })) return false
        } else if (presetFilter === 'prev_month') {
          const prevMonthDate = subDays(startOfMonth(now), 1)
          const start = startOfMonth(prevMonthDate)
          const end = endOfMonth(prevMonthDate)
          if (!isWithinInterval(d, { start, end })) return false
        }

        // Text search
        if (daySearch.trim()) {
          const q = daySearch.toLowerCase()
          const matches =
            dayKey.includes(q) ||
            dayInfo.formatted.toLowerCase().includes(q) ||
            dayInfo.weekDay.toLowerCase().includes(q) ||
            dayInfo.monthName.toLowerCase().includes(q)
          if (!matches) return false
        }

        return true
      } catch {
        return true
      }
    })
  }, [sortedDayKeys, presetFilter, daySearch])

  // Total summary across all archived records
  const overallStats = useMemo(() => {
    let totalKirim = 0
    let totalChiqim = 0
    let paidCount = 0

    archivedClients.forEach((c) => {
      const price = Number(c.service_price || c.amount || 0)
      const cost = Number(c.service_cost || 0)
      totalKirim += price
      totalChiqim += cost
      if (c.payment_status === 'paid' || c.status === 'completed') {
        paidCount++
      }
    })

    return {
      daysCount: sortedDayKeys.length,
      clientsCount: archivedClients.length,
      paidCount,
      totalKirim,
      totalChiqim,
      totalProfit: totalKirim - totalChiqim,
    }
  }, [archivedClients, sortedDayKeys])

  // Restore client handler
  const handleRestoreClient = async (client: Client) => {
    if (confirm(`"${client.first_name} ${client.last_name || ''}" arizasini arxivdan joriy arizalar ro'yxatiga qaytarmoqchimisiz?`)) {
      await archiveClientMutation.mutateAsync({ id: client.id, is_archived: false })
      setSelectedClient(null)
    }
  }

  // Export ALL archive to CSV
  const handleExportAllCSV = () => {
    if (archivedClients.length === 0) {
      toast.error('Arxivda ma\'lumot mavjud emas')
      return
    }

    const headers = [
      'ID',
      'Sana va Vaqt',
      'Mijoz FISH',
      'Telefon',
      'Xizmat turi',
      'Kirim (so\'m)',
      'Chiqim (so\'m)',
      'Foyda (so\'m)',
      'To\'lov holati',
    ]

    const sanitizeCsvCell = (v: string | number | null | undefined) => {
      const s = String(v ?? '-')
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
      return `"${safe.replace(/"/g, '""')}"`
    }

    const rows = archivedClients.map((c, idx) => {
      const kirim = Number(c.service_price || c.amount || 0)
      const chiqim = Number(c.service_cost || 0)
      return [
        idx + 1,
        sanitizeCsvCell(formatFullUzDateTime(c.created_at)),
        sanitizeCsvCell(`${c.first_name} ${c.last_name || ''}`.trim()),
        sanitizeCsvCell(c.phone || '-'),
        sanitizeCsvCell(c.service_type || '-'),
        kirim,
        chiqim,
        kirim - chiqim,
        c.payment_status === 'paid' ? 'To\'langan' : 'Kutilmoqda',
      ]
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `Umumiy_Arxiv_${format(new Date(), 'yyyy-MM-dd')}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast.success('Barcha arxiv ma\'lumotlari Excel (CSV) fayliga yuklandi!')
  }

  // Active selected day's clients
  const activeDayClients = selectedDay ? groupedDaysMap[selectedDay] || [] : []

  return (
    <div className="space-y-6">
      {/* If a specific day is selected, render the Single Day Detail view */}
      {selectedDay ? (
        <ArchiveDayDetail
          dayKey={selectedDay}
          clients={activeDayClients}
          profiles={profiles}
          dynamicServices={dynamicServices}
          onBack={() => setSelectedDay(null)}
          onSelectClient={(c) => setSelectedClient(c)}
          onRestoreClient={handleRestoreClient}
        />
      ) : (
        /* Otherwise, render the Overview of Daily Archive Folders */
        <div className="space-y-6">
          {/* Top Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-2xs">
                  <Archive size={22} />
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-neutral-900 tracking-tight flex items-center gap-2">
                    <span>Mijozlar & Arizalar Arxivi</span>
                    <span className="text-xs font-bold bg-amber-100 text-amber-900 px-2.5 py-0.5 rounded-full border border-amber-200">
                      {overallStats.daysCount} ta kunlik bo'lim
                    </span>
                  </h1>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Har bir kun alohida bo'lim qilib saqlangan. Kerakli kun ustiga bosib barcha arizalar va to'liq hisobotlarni ko'rishingiz mumkin.
                  </p>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={handleExportAllCSV}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1.5 transition-all shadow-2xs hover:shadow-xs"
              >
                <Download size={14} />
                <span>Barcha arxivni yuklash (CSV)</span>
              </button>

              <button
                onClick={() => refetch()}
                className="p-2 rounded-xl bg-white hover:bg-neutral-50 text-neutral-600 border border-neutral-200 transition-all shadow-2xs"
                title="Yangilash"
              >
                <RefreshCw size={15} />
              </button>
            </div>
          </div>

          {/* Smart Database Partition Status Card */}
          <div className="p-3.5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-2xl shadow-sm border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center shrink-0">
                <Layers size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xs font-bold text-white tracking-tight">Aqlli Baza Bloklari (Database Partitioning)</h3>
                  <span className="text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                    Faol & Barqaror
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Yuklamalarni kamaytirish uchun arizalar alohida bloklarga taqsimlangan. Tizim qotmasdan, 10x tez ishlaydi.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs bg-slate-800/80 px-2.5 py-1.5 rounded-lg border border-slate-700/60">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-slate-300">Faol blok:</span>
                <strong className="text-white font-mono">{partitionStats?.activeCount ?? 0} ta</strong>
              </div>

              <div className="flex items-center gap-1.5 text-xs bg-slate-800/80 px-2.5 py-1.5 rounded-lg border border-slate-700/60">
                <span className="w-2 h-2 rounded-full bg-purple-400" />
                <span className="text-slate-300">SIM bloki:</span>
                <strong className="text-white font-mono">{partitionStats?.simCount ?? 0} ta</strong>
              </div>

              <div className="flex items-center gap-1.5 text-xs bg-slate-800/80 px-2.5 py-1.5 rounded-lg border border-slate-700/60">
                <span className="w-2 h-2 rounded-full bg-sky-400" />
                <span className="text-slate-300">Aviabiletlar:</span>
                <strong className="text-white font-mono">{partitionStats?.flightsCount ?? 0} ta</strong>
              </div>

              <div className="flex items-center gap-1.5 text-xs bg-slate-800/80 px-2.5 py-1.5 rounded-lg border border-slate-700/60">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span className="text-slate-300">Arxiv bloki:</span>
                <strong className="text-white font-mono">{partitionStats?.archivedCount ?? 0} ta</strong>
              </div>

              <button
                onClick={() => runSweepMutation.mutate()}
                disabled={runSweepMutation.isPending}
                className="btn-primary btn-sm text-xs flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 cursor-pointer shadow-xs disabled:opacity-50"
              >
                <RefreshCw size={13} className={runSweepMutation.isPending ? 'animate-spin' : ''} />
                <span>{runSweepMutation.isPending ? 'Bloklanmoqda...' : 'Bloklarni optimallash'}</span>
              </button>
            </div>
          </div>

          {/* Menejerlar Kunlik & Oylik Ulushlari Banneri - Ustiga bossa to'liq hisob-kitob ochiladi */}
          {managerSummaries.length > 0 && (
            <div className="card p-4 bg-white border border-amber-200/90 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
                    <User size={16} />
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-neutral-900 uppercase tracking-wider flex items-center gap-2">
                      <span>Menejerlar Kunlik & Oylik Ulushlari</span>
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.2 rounded-full">
                        40% Sof Foyda
                      </span>
                    </h3>
                    <p className="text-[11px] text-neutral-500">
                      Menejer ustiga bossangiz, o'sha kunlik ulushi to'liq hisob-kitobi va har oylik daromadlari ochiladi
                    </p>
                  </div>
                </div>
                <span className="text-xs text-amber-800 font-bold hidden sm:inline">
                  Hisob-kitobni ko'rish uchun tanlang ↗
                </span>
              </div>

              {/* Manager Quick Cards Carousel */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {managerSummaries.map(({ profile, stats }) => (
                  <div
                    key={profile.id}
                    onClick={() => setSelectedManagerId(profile.id)}
                    className="group p-3 rounded-2xl border border-neutral-200/90 hover:border-amber-400 bg-neutral-50/50 hover:bg-amber-50/40 transition-all duration-200 cursor-pointer shadow-2xs hover:shadow-xs flex flex-col justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-indigo-700 text-white font-black text-sm flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                        {profile.full_name?.charAt(0)?.toUpperCase() || 'M'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-black text-neutral-900 truncate group-hover:text-amber-950">
                            {profile.full_name}
                          </h4>
                          <span className="text-[10px] font-mono text-neutral-400">
                            {stats.totalClientsCount} ta
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-500 block">
                          {profile.role === 'super_admin' ? 'Super Admin' : profile.role === 'admin' ? 'Admin' : 'Menejer'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-neutral-100 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-neutral-500">Bugungi ulush:</span>
                        <strong className="text-amber-900 font-mono font-bold">
                          +{formatUzbekCurrency(stats.todayCommission)}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-neutral-500">Bu oylik ulush:</span>
                        <strong className="text-emerald-700 font-mono font-bold">
                          +{formatUzbekCurrency(stats.currentMonthCommission)}
                        </strong>
                      </div>
                    </div>

                    <div className="mt-2 pt-1.5 border-t border-neutral-100/60 flex items-center justify-between text-[10px] text-amber-800 font-bold group-hover:text-amber-900">
                      <span>Hisob-kitobni ko'rish</span>
                      <ChevronRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Navigation Tabs for Archive: Kunlik Arxiv vs Menejerlar Oylik Tahlili */}
          <div className="flex items-center border-b border-neutral-200 gap-1">
            <button
              onClick={() => setArchiveTab('days')}
              className={clsx(
                'px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer',
                archiveTab === 'days'
                  ? 'border-amber-600 text-amber-900 font-black'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <Folder size={15} />
              <span>Kunlik Arxiv Arizalari ({overallStats.daysCount} kun)</span>
            </button>

            <button
              onClick={() => setArchiveTab('managers')}
              className={clsx(
                'px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer',
                archiveTab === 'managers'
                  ? 'border-amber-600 text-amber-900 font-black'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800'
              )}
            >
              <BarChart2 size={15} />
              <span>Menejerlar Arxivi & Oylik Tahlili ({activeManagers.length} nafar)</span>
            </button>
          </div>

          {/* Overall Archive KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="card p-3.5 bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-white border-amber-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-800">Arxivlangan kunlar</span>
                <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-2xs">
                  <Folder size={16} />
                </div>
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-2xl font-black text-neutral-900">{overallStats.daysCount}</span>
                <span className="text-xs font-semibold text-neutral-500">kun</span>
              </div>
              <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
                Jami: <strong className="font-bold">{overallStats.clientsCount} ta ariza</strong>
              </p>
            </div>

            <div className="card p-3.5 bg-gradient-to-br from-blue-500/10 via-blue-500/5 to-white border-blue-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-800">Jami Kirim (Tushum)</span>
                <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs">
                  <ArrowUpRight size={16} />
                </div>
              </div>
              <div className="mt-2">
                <span className="text-xl sm:text-2xl font-black text-blue-950">
                  {formatUzbekCurrency(overallStats.totalKirim)}
                </span>
              </div>
              <p className="text-[11px] text-blue-600 mt-0.5 font-medium">Barcha o'tgan kunlar tushumi</p>
            </div>

            <div className="card p-3.5 bg-gradient-to-br from-rose-500/10 via-rose-500/5 to-white border-rose-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-800">Bojlar & Chiqim</span>
                <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-2xs">
                  <ArrowDownRight size={16} />
                </div>
              </div>
              <div className="mt-2">
                <span className="text-xl sm:text-2xl font-black text-rose-950">
                  {formatUzbekCurrency(overallStats.totalChiqim)}
                </span>
              </div>
              <p className="text-[11px] text-rose-600 mt-0.5 font-medium">Barcha kunlik xarajatlar</p>
            </div>

            <div className="card p-3.5 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-white border-emerald-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-800">Jami Sof Foyda</span>
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
                  <TrendingUp size={16} />
                </div>
              </div>
              <div className="mt-2">
                <span className="text-xl sm:text-2xl font-black text-emerald-700">
                  +{formatUzbekCurrency(overallStats.totalProfit)}
                </span>
              </div>
              <p className="text-[11px] text-emerald-600 mt-0.5 font-medium">Muhrlangan sof daromad</p>
            </div>
          </div>

          {/* View Tab 1: KUNLIK ARXIV BO'LIMLARI */}
          {archiveTab === 'days' && (
            <div className="space-y-4">
              {/* Filter, View Switcher and Date Search Bar */}
              <div className="card p-3.5 bg-white shadow-xs space-y-3">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                  {/* Presets */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar w-full md:w-auto">
                    <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
                      <Calendar size={13} />
                      Davr:
                    </span>
                    {[
                      { key: 'all', label: 'Barcha kunlar' },
                      { key: 'yesterday', label: 'Kecha' },
                      { key: 'week', label: 'Oxirgi 7 kun' },
                      { key: 'month', label: 'Bu oy' },
                      { key: 'prev_month', label: 'O\'tgan oy' },
                    ].map((preset) => (
                      <button
                        key={preset.key}
                        onClick={() => setPresetFilter(preset.key as any)}
                        className={clsx(
                          'text-xs font-bold px-3 py-1.5 rounded-xl transition-all shrink-0 cursor-pointer',
                          presetFilter === preset.key
                            ? 'bg-neutral-900 text-white shadow-xs'
                            : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
                        )}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {/* Search & View Mode Switcher */}
                  <div className="flex items-center gap-2 w-full md:w-auto">
                    {/* Search */}
                    <div className="relative flex-1 md:w-64">
                      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                      <input
                        type="text"
                        placeholder="Sanani qidiring (masalan: 25, avgust)..."
                        value={daySearch}
                        onChange={(e) => setDaySearch(e.target.value)}
                        className="input pl-9 text-xs bg-neutral-50 focus:bg-white"
                      />
                    </div>

                    {/* View Mode Toggle: List vs Grid */}
                    <div className="flex items-center p-1 bg-neutral-100 rounded-xl border border-neutral-200 shrink-0">
                      <button
                        onClick={() => setViewMode('list')}
                        className={clsx(
                          'p-1.5 rounded-lg transition-all cursor-pointer',
                          viewMode === 'list'
                            ? 'bg-white text-neutral-900 shadow-2xs'
                            : 'text-neutral-500 hover:text-neutral-900'
                        )}
                        title="Keng Ro'yxat ko'rinishi"
                      >
                        <List size={16} />
                      </button>
                      <button
                        onClick={() => setViewMode('grid')}
                        className={clsx(
                          'p-1.5 rounded-lg transition-all cursor-pointer',
                          viewMode === 'grid'
                            ? 'bg-white text-neutral-900 shadow-2xs'
                            : 'text-neutral-500 hover:text-neutral-900'
                        )}
                        title="Karta ko'rinishi"
                      >
                        <LayoutGrid size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* List or Grid of Daily Archive Sections */}
              {isLoading ? (
                <TableSkeleton rows={6} />
              ) : filteredDayKeys.length === 0 ? (
                <div className="card p-12 text-center bg-white shadow-xs">
                  <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
                    <FolderOpen size={32} />
                  </div>
                  <h3 className="text-base font-bold text-neutral-800">
                    Arxivlangan kunlik bo'limlar topilmadi
                  </h3>
                  <p className="text-xs text-neutral-500 mt-1 max-w-md mx-auto">
                    Tanlangan qidiruv yoki davr filtri bo'yicha hech qanday kun mavjud emas. Yangi kun boshlanganda yoki arizalar arxivlanganda bu yerda yangi kunlik bo'lim avtomatik paydo bo'ladi.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-black uppercase tracking-wider text-neutral-600">
                      Kunlik Arxiv Bo'limlari ({filteredDayKeys.length} ta kun)
                    </span>
                    <span className="text-xs text-neutral-500 font-medium">
                      {viewMode === 'list' ? 'Keng qulay ro\'yxat' : 'Karta ko\'rinishi'} • Kerakli kun ustiga bosing
                    </span>
                  </div>

                  {/* Render either Spacious List or Spacious Grid */}
                  {viewMode === 'list' ? (
                    <div className="space-y-2.5">
                      {filteredDayKeys.map((dayKey) => (
                        <ArchiveDayRow
                          key={dayKey}
                          dayKey={dayKey}
                          clients={groupedDaysMap[dayKey] || []}
                          onOpen={(dk) => setSelectedDay(dk)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredDayKeys.map((dayKey) => (
                        <ArchiveDayCard
                          key={dayKey}
                          dayKey={dayKey}
                          clients={groupedDaysMap[dayKey] || []}
                          onOpen={(dk) => setSelectedDay(dk)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* View Tab 2: MENAJERLAR ARXIVI & OYLIK TAHLIL */}
          {archiveTab === 'managers' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
                <div>
                  <h3 className="text-sm font-black text-neutral-900 tracking-tight flex items-center gap-2">
                    <span>Menejerlar Arxivi & Oylik Daromadlar Xulosasi</span>
                    <span className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                      {activeManagers.length} nafar xodim
                    </span>
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Har bir menejerning kunlik va oylik ishlagan 40% ulushini to'liq ko'rish uchun uning qatoriga bosing
                  </p>
                </div>
              </div>

              {/* Full Managers Breakdown Table */}
              <div className="card overflow-hidden bg-white border border-neutral-200 shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                        <th className="py-3 px-3.5">Menejer</th>
                        <th className="py-3 px-3.5 text-center">Arizalar soni</th>
                        <th className="py-3 px-3.5 text-right">Bugungi Ulush</th>
                        <th className="py-3 px-3.5 text-right">Joriy Oy Ulushi</th>
                        <th className="py-3 px-3.5 text-right">Jami Ishlagan Ulush</th>
                        <th className="py-3 px-3.5 text-right">O'rtacha Oylik</th>
                        <th className="py-3 px-3.5 text-center">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 font-medium">
                      {managerSummaries.map(({ profile, stats }) => (
                        <tr
                          key={profile.id}
                          onClick={() => setSelectedManagerId(profile.id)}
                          className="hover:bg-amber-50/50 transition-colors cursor-pointer group"
                        >
                          {/* Menejer */}
                          <td className="py-3 px-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-indigo-700 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                                {profile.full_name?.charAt(0)?.toUpperCase() || 'M'}
                              </div>
                              <div>
                                <div className="font-bold text-neutral-900 group-hover:text-amber-950 flex items-center gap-1.5">
                                  <span>{profile.full_name}</span>
                                  <span className="text-[10px] font-semibold text-neutral-400">
                                    ({profile.role === 'super_admin' ? 'Super Admin' : profile.role === 'admin' ? 'Admin' : 'Menejer'})
                                  </span>
                                </div>
                                <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                                  {profile.phone || profile.email || 'Aloqa yo\'q'}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Arizalar */}
                          <td className="py-3 px-3.5 text-center">
                            <span className="px-2 py-0.5 rounded-md bg-neutral-100 font-bold text-neutral-800 text-xs">
                              {stats.totalClientsCount} ta
                            </span>
                          </td>

                          {/* Bugungi Ulush */}
                          <td className="py-3 px-3.5 text-right font-mono font-bold text-amber-900">
                            +{formatUzbekCurrency(stats.todayCommission)}
                          </td>

                          {/* Joriy Oy Ulushi */}
                          <td className="py-3 px-3.5 text-right font-mono font-black text-emerald-700">
                            +{formatUzbekCurrency(stats.currentMonthCommission)}
                          </td>

                          {/* Jami Ishlagan Ulush */}
                          <td className="py-3 px-3.5 text-right font-mono font-black text-neutral-900">
                            +{formatUzbekCurrency(stats.totalCommission)}
                          </td>

                          {/* O'rtacha Oylik */}
                          <td className="py-3 px-3.5 text-right font-mono text-purple-900 font-semibold">
                            {formatUzbekCurrency(stats.averageMonthlyCommission)}
                          </td>

                          {/* Amal */}
                          <td className="py-3 px-3.5 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedManagerId(profile.id)
                              }}
                              className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs inline-flex items-center gap-1 transition-all shadow-2xs group-hover:bg-amber-500 group-hover:text-white"
                            >
                              <span>Hisob-kitob</span>
                              <ChevronRight size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal for single client view */}
      {selectedClient && (
        <ArchiveClientModal
          client={selectedClient}
          profiles={profiles}
          onClose={() => setSelectedClient(null)}
          onRestore={handleRestoreClient}
          onNavigateProfile={(clientId) => {
            setSelectedClient(null)
            navigate(`/clients/${clientId}`)
          }}
        />
      )}

      {/* Manager Daily & Monthly Commission Modal */}
      {selectedManagerId && (
        <ManagerProfileModal
          open={!!selectedManagerId}
          onClose={() => setSelectedManagerId(null)}
          managerId={selectedManagerId}
        />
      )}
    </div>
  )
}
