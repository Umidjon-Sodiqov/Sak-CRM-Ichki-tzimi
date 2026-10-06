import React, { useState, useMemo } from 'react'
import {
  Archive, Search, Calendar, Download, Printer, RefreshCw,
  TrendingUp, ArrowDownRight, ArrowUpRight, Folder, FolderOpen,
  Layers, CheckCircle2, ChevronRight, Sparkles, Filter,
  LayoutGrid, List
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
import { parseISO, isToday, isYesterday, subDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, isWithinInterval, format } from 'date-fns'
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
      const isPastDay = c.created_at ? !isToday(parseISO(c.created_at)) : false
      if ((c.is_archived || isPastDay) && !map.has(c.id)) {
        map.set(c.id, c)
      }
    })

    return Array.from(map.values())
  }, [archivedList, activeClients])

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
        const d = parseISO(dayKey)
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

    const rows = archivedClients.map((c, idx) => {
      const kirim = Number(c.service_price || c.amount || 0)
      const chiqim = Number(c.service_cost || 0)
      return [
        idx + 1,
        formatFullUzDateTime(c.created_at),
        `"${c.first_name} ${c.last_name || ''}"`,
        `"${c.phone || '-'}"`,
        `"${c.service_type || '-'}"`,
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
                      'text-xs font-bold px-3 py-1.5 rounded-xl transition-all shrink-0',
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
                      'p-1.5 rounded-lg transition-all',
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
                      'p-1.5 rounded-lg transition-all',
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
    </div>
  )
}
