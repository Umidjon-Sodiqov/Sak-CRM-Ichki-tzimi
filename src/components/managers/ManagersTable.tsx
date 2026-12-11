import { useState, useMemo, useEffect, useRef } from 'react'
import {
  Search, RefreshCw, LayoutGrid, List, MoreHorizontal, Eye, Edit2, Key,
  Copy, Check, Ban, CheckCircle2, Trash2, Shield, Phone, Calendar,
  ChevronLeft, ChevronRight, Sparkles, SlidersHorizontal, Clock, Users, Link2
} from 'lucide-react'
import { subDays } from 'date-fns'
import type { Profile, UserRole } from '../../types'
import { formatUzbekCurrency } from '../../lib/services'
import { ROLE_LABELS, toSafeDate, type ManagerRowData, type ManagerStatusCategory } from './managerTypes'
import { TableSkeleton } from '../ui/Skeleton'
import { EmptyState, ErrorState } from '../ui/States'
import clsx from 'clsx'

export type StatusFilterTab = 'all' | ManagerStatusCategory
export type DateRangeFilter = 'all' | '7d' | '30d' | '90d'
export type ViewMode = 'list' | 'grid'

interface ManagersTableProps {
  rows: ManagerRowData[]
  isLoading: boolean
  error: unknown
  isSuperAdmin: boolean
  currentUserId?: string
  selectedManagerId: string | null
  copiedKey: string | null
  onRefetch: () => void
  onSelectManager: (managerId: string) => void
  onOpenFinancialReport: (managerId: string) => void
  onEdit: (profile: Profile) => void
  onChangePassword: (profile: Profile) => void
  onLinkAuth: (profile: Profile) => void
  onToggleBlock: (profile: Profile) => void
  onDelete: (profile: Profile) => void
  onCopyLogin: (email: string, name: string, id: string) => void
}

export default function ManagersTable({
  rows,
  isLoading,
  error,
  isSuperAdmin,
  currentUserId,
  selectedManagerId,
  copiedKey,
  onRefetch,
  onSelectManager,
  onOpenFinancialReport,
  onEdit,
  onChangePassword,
  onLinkAuth,
  onToggleBlock,
  onDelete,
  onCopyLogin,
}: ManagersTableProps) {
  const [statusTab, setStatusTab] = useState<StatusFilterTab>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all')
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all')
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [showFiltersBar, setShowFiltersBar] = useState(false)
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)
  const [openMenu, setOpenMenu] = useState<{
    id: string
    top: number
    left: number
  } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!openMenu) return
    const handleClose = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return
      }
      setOpenMenu(null)
    }
    document.addEventListener('mousedown', handleClose)
    window.addEventListener('scroll', handleClose, true)
    return () => {
      document.removeEventListener('mousedown', handleClose)
      window.removeEventListener('scroll', handleClose, true)
    }
  }, [openMenu])

  const counts = useMemo(() => {
    const active = rows.filter((r) => r.statusCategory === 'active').length
    const pending = rows.filter((r) => r.statusCategory === 'pending').length
    const blocked = rows.filter((r) => r.statusCategory === 'blocked').length
    return {
      all: rows.length,
      active,
      pending,
      blocked,
    }
  }, [rows])

  const filteredRows = useMemo(() => {
    const now = new Date()
    const cutoff =
      dateRange === '7d'
        ? subDays(now, 7)
        : dateRange === '30d'
        ? subDays(now, 30)
        : dateRange === '90d'
        ? subDays(now, 90)
        : null

    const q = searchQuery.trim().toLowerCase()

    return rows.filter((row) => {
      if (statusTab !== 'all' && row.statusCategory !== statusTab) return false
      if (roleFilter !== 'all' && row.profile.role !== roleFilter) return false
      if (cutoff && row.profile.created_at) {
        const created = toSafeDate(row.profile.created_at)
        if (created && created < cutoff) return false
      }
      if (q) {
        const matchName = row.profile.full_name?.toLowerCase().includes(q)
        const matchPhone = row.profile.phone?.toLowerCase().includes(q)
        const matchEmail = row.displayEmail.toLowerCase().includes(q)
        if (!matchName && !matchPhone && !matchEmail) return false
      }
      return true
    })
  }, [rows, statusTab, roleFilter, dateRange, searchQuery])

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))

  useEffect(() => {
    setPage(1)
  }, [statusTab, searchQuery, roleFilter, dateRange, pageSize])

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize
    return filteredRows.slice(start, start + pageSize)
  }, [filteredRows, page, pageSize])

  const statusTabs: { key: StatusFilterTab; label: string; count: number }[] = [
    { key: 'all', label: 'Barcha menejerlar', count: counts.all },
    { key: 'active', label: 'Faol', count: counts.active },
    { key: 'pending', label: 'Kutilayotgan', count: counts.pending },
    { key: 'blocked', label: 'Bloklangan', count: counts.blocked },
  ]

  const openActionMenu = (e: React.MouseEvent<HTMLButtonElement>, managerId: string) => {
    e.stopPropagation()
    if (openMenu?.id === managerId) {
      setOpenMenu(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    const menuWidth = 224
    const approxHeight = isSuperAdmin ? 290 : 120
    const openUp = rect.bottom + approxHeight > window.innerHeight - 16
    const top = openUp ? Math.max(12, rect.top - approxHeight + 24) : rect.bottom + 6
    const left = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth))
    setOpenMenu({ id: managerId, top, left })
  }

  const activeMenuRow = useMemo(
    () => (openMenu ? rows.find((r) => r.profile.id === openMenu.id) || null : null),
    [openMenu, rows]
  )

  const renderRoleBadge = (role: UserRole) => {
    if (role === 'super_admin') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[#EEF0FF] dark:bg-[#635BFF]/20 text-[#635BFF] dark:text-indigo-300">
          Super
        </span>
      )
    }
    return (
      <span
        className={clsx(
          'inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold',
          role === 'admin' && 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300',
          role === 'manager' && 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300',
          role === 'cashier' && 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
          role === 'employee' && 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
        )}
      >
        {ROLE_LABELS[role] || role}
      </span>
    )
  }

  const renderStatusBadge = (status: ManagerStatusCategory) => {
    if (status === 'active') {
      return (
        <span className="inline-flex items-center justify-center px-3 py-1 rounded-full text-[11.5px] font-semibold bg-emerald-100/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
          Faol
        </span>
      )
    }
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11.5px] font-semibold bg-amber-100/80 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
          <Clock size={11} />
          <span>Kutilayotgan</span>
        </span>
      )
    }
    return (
      <span className="inline-flex items-center justify-center px-3 py-1 rounded-full text-[11.5px] font-semibold bg-rose-100/80 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">
        Bloklangan
      </span>
    )
  }

  return (
    <div className="space-y-3">
      {/* Status Pills & Toolbar directly above card (matching reference layout) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        {/* Status Filter Pills */}
        <div className="flex items-center gap-2 flex-wrap">
          {statusTabs.map((tab) => {
            const active = statusTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusTab(tab.key)}
                className={clsx(
                  'inline-flex items-center gap-2 h-9 px-3.5 rounded-xl text-xs font-semibold transition-all border',
                  active
                    ? 'bg-gradient-to-r from-[#635BFF] to-[#7C69EF] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(99,91,255,0.45)]'
                    : 'bg-white dark:bg-[#0D1527] text-[#151A35] dark:text-slate-200 border-[#E7EAF3] dark:border-slate-800 hover:border-[#635BFF]/40'
                )}
              >
                {tab.key === 'all' && <Users size={13} />}
                {tab.key === 'active' && <span className="w-2 h-2 rounded-full bg-[#10B981]" />}
                {tab.key === 'pending' && <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />}
                {tab.key === 'blocked' && (
                  <span className="w-2.5 h-2.5 rounded-full border-2 border-[#F43F5E]" />
                )}
                <span>
                  {tab.label} ({tab.count})
                </span>
              </button>
            )
          })}
        </div>

        {/* Right Controls: Date Range, Search, Role, View Toggle, Refresh */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Date Range Select Chip */}
          <div className="relative flex items-center">
            <Calendar size={13} className="absolute left-3 text-[#635BFF] pointer-events-none" />
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
              className="h-9 pl-8 pr-6 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-white dark:bg-[#0D1527] text-xs font-semibold text-[#151A35] dark:text-slate-200 focus:outline-none focus:border-[#635BFF] shadow-2xs"
              aria-label="Sana oralig'i"
            >
              <option value="all">Barcha sanalar</option>
              <option value="7d">Oxirgi 7 kun</option>
              <option value="30d">Oxirgi 30 kun</option>
              <option value="90d">Oxirgi 90 kun</option>
            </select>
          </div>

          {/* Search Input */}
          <div className="relative w-44 sm:w-52">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#78819B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ism yoki telefon..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-white dark:bg-[#0D1527] text-xs text-[#151A35] dark:text-white placeholder-[#78819B] focus:outline-none focus:border-[#635BFF] shadow-2xs"
            />
          </div>

          {/* Extra Filters Toggle (Role & View Mode) */}
          <button
            type="button"
            onClick={() => setShowFiltersBar((v) => !v)}
            className={clsx(
              'h-9 w-9 rounded-xl border flex items-center justify-center transition-colors shadow-2xs',
              showFiltersBar || roleFilter !== 'all'
                ? 'bg-[#EEF0FF] border-[#635BFF]/40 text-[#635BFF]'
                : 'bg-white dark:bg-[#0D1527] border-[#E7EAF3] dark:border-slate-800 text-[#151A35] dark:text-slate-200 hover:border-[#635BFF]/40'
            )}
            title="Qo'shimcha filtrlar (Rol va Ko'rinish)"
            aria-label="Qo'shimcha filtrlar"
          >
            <SlidersHorizontal size={14} />
          </button>

          {/* View Toggle */}
          <div className="inline-flex items-center p-0.5 h-9 rounded-xl bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={clsx(
                'p-1.5 rounded-lg transition-all',
                viewMode === 'list'
                  ? 'bg-[#EEF0FF] dark:bg-[#635BFF]/20 text-[#635BFF]'
                  : 'text-[#78819B] hover:text-[#151A35] dark:hover:text-white'
              )}
              title="Jadval ko'rinishi"
              aria-label="Jadval ko'rinishi"
            >
              <List size={14} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={clsx(
                'p-1.5 rounded-lg transition-all',
                viewMode === 'grid'
                  ? 'bg-[#EEF0FF] dark:bg-[#635BFF]/20 text-[#635BFF]'
                  : 'text-[#78819B] hover:text-[#151A35] dark:hover:text-white'
              )}
              title="Kartalar ko'rinishi"
              aria-label="Kartalar ko'rinishi"
            >
              <LayoutGrid size={14} />
            </button>
          </div>

          {/* Refresh */}
          <button
            type="button"
            onClick={onRefetch}
            className="h-9 w-9 rounded-xl border border-[#E7EAF3] dark:border-slate-800 bg-white dark:bg-[#0D1527] hover:border-[#635BFF]/40 text-[#78819B] hover:text-[#635BFF] flex items-center justify-center transition-colors shadow-2xs"
            title="Yangilash"
            aria-label="Yangilash"
          >
            <RefreshCw size={14} className={clsx(isLoading && 'animate-spin text-[#635BFF]')} />
          </button>
        </div>
      </div>

      {/* Expandable Role Filter Strip */}
      {(showFiltersBar || roleFilter !== 'all') && (
        <div className="flex items-center gap-2 flex-wrap px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 text-xs">
          <span className="font-semibold text-[#78819B]">Rol bo'yicha:</span>
          {(
            [
              { value: 'all', label: 'Barchasi' },
              { value: 'manager', label: 'Menejer' },
              { value: 'super_admin', label: 'Super Admin' },
              { value: 'admin', label: 'Admin' },
              { value: 'cashier', label: 'Kassir' },
              { value: 'employee', label: 'Xodim' },
            ] as { value: 'all' | UserRole; label: string }[]
          ).map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setRoleFilter(r.value)}
              className={clsx(
                'px-2.5 py-1 rounded-lg font-semibold transition-colors',
                roleFilter === r.value
                  ? 'bg-[#635BFF] text-white'
                  : 'bg-[#F4F6FC] dark:bg-slate-800 text-[#151A35] dark:text-slate-300 hover:bg-[#EEF0FF]'
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}

      {/* White Table Card */}
      <div className="bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_14px_-4px_rgba(21,26,53,0.06)] overflow-hidden">
        {error ? (
          <div className="p-6">
            <ErrorState message="Menejerlar ma'lumotlarini yuklashda xatolik yuz berdi" onRetry={onRefetch} />
          </div>
        ) : isLoading ? (
          <div className="p-4">
            <TableSkeleton rows={5} cols={9} />
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10">
            <EmptyState
              icon={<Shield size={24} className="text-[#635BFF]" />}
              title="Menejerlar topilmadi"
              description="Tanlangan filtrlar yoki qidiruv so'rovi bo'yicha mos yozuvlar mavjud emas"
            />
            {(statusTab !== 'all' || roleFilter !== 'all' || dateRange !== 'all' || searchQuery) && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab('all')
                    setRoleFilter('all')
                    setDateRange('all')
                    setSearchQuery('')
                  }}
                  className="px-4 py-2 rounded-xl bg-[#EEF0FF] text-[#635BFF] text-xs font-semibold hover:bg-[#E0E3FF] transition-colors"
                >
                  Filtrlarni tozalash
                </button>
              </div>
            )}
          </div>
        ) : viewMode === 'list' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7EAF3] dark:border-slate-800 text-[11.5px] font-semibold text-[#78819B] dark:text-slate-400">
                  <th className="py-3.5 pl-5 pr-2 w-10">#</th>
                  <th className="py-3.5 px-3">Menejer (F.I.O)</th>
                  <th className="py-3.5 px-3">Telefon</th>
                  <th className="py-3.5 px-2 text-center">Ulush</th>
                  <th className="py-3.5 px-3 text-right">Bugungi tushum</th>
                  <th className="py-3.5 px-3 text-right">Oylik tushum</th>
                  <th className="py-3.5 px-2 text-center">Arizalar</th>
                  <th className="py-3.5 px-3 text-center">Status</th>
                  <th className="py-3.5 pl-2 pr-5 text-center">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F9] dark:divide-slate-800/80 text-[13px]">
                {paginatedRows.map((row, idx) => {
                  const { profile, stats, statusCategory, commissionRate, displayEmail, authLinked } = row
                  const rowNumber = (page - 1) * pageSize + idx + 1
                  const isCurrent = profile.id === currentUserId
                  const isSelected = selectedManagerId === profile.id

                  return (
                    <tr
                      key={profile.id}
                      onClick={() => onSelectManager(profile.id)}
                      className={clsx(
                        'cursor-pointer transition-colors group',
                        isSelected
                          ? 'bg-[#EEF1FF]/80 dark:bg-[#635BFF]/15'
                          : statusCategory === 'blocked'
                          ? 'bg-rose-50/35 dark:bg-rose-950/10 hover:bg-rose-50/60'
                          : 'hover:bg-[#F8F9FD] dark:hover:bg-slate-800/40'
                      )}
                    >
                      {/* 1. # */}
                      <td className="py-3.5 pl-5 pr-2 text-xs font-medium text-[#78819B] tabular-nums">
                        {rowNumber}
                      </td>

                      {/* 2. Menejer (F.I.O) */}
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={clsx(
                              'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                              statusCategory === 'blocked'
                                ? 'bg-rose-100 text-[#F43F5E]'
                                : profile.role === 'super_admin'
                                ? 'bg-gradient-to-tr from-[#635BFF] to-[#8B5CF6] text-white'
                                : 'bg-[#EEF0FF] dark:bg-[#635BFF]/20 text-[#635BFF] dark:text-indigo-300'
                            )}
                          >
                            {profile.full_name?.charAt(0)?.toUpperCase() || '?'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={clsx(
                                  'font-semibold text-[13px] text-[#151A35] dark:text-white group-hover:text-[#635BFF] transition-colors truncate',
                                  statusCategory === 'blocked' && 'line-through decoration-rose-400/70'
                                )}
                              >
                                {profile.full_name}
                              </span>
                              {renderRoleBadge(profile.role)}
                              {isCurrent && (
                                <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-[#10152D] text-white">
                                  Siz
                                </span>
                              )}
                              {isSuperAdmin && statusCategory !== 'blocked' && (
                                <span
                                  className={clsx(
                                    'px-1.5 py-0.5 rounded text-[9.5px] font-semibold',
                                    authLinked
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  )}
                                >
                                  {authLinked ? 'Auth ulangan' : 'Auth ulanmagan'}
                                </span>
                              )}
                            </div>
                            <p className="text-[10.5px] text-[#78819B] truncate max-w-[180px] mt-0.5">
                              {displayEmail || 'Email kiritilmagan'}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* 3. Telefon */}
                      <td className="py-3.5 px-3 text-xs font-medium text-[#151A35] dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {profile.phone || '—'}
                      </td>

                      {/* 4. Ulush */}
                      <td className="py-3.5 px-2 text-center whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#EEF0FF] dark:bg-[#635BFF]/20 text-[#635BFF] dark:text-indigo-300 text-[11.5px] font-bold tabular-nums">
                          {commissionRate}%
                        </span>
                      </td>

                      {/* 5. Bugungi tushum */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-semibold text-[#151A35] dark:text-white tabular-nums text-xs">
                        {formatUzbekCurrency(stats.todayRevenue)}
                      </td>

                      {/* 6. Oylik tushum */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-semibold text-[#151A35] dark:text-white tabular-nums text-xs">
                        {formatUzbekCurrency(stats.currentMonthRevenue)}
                      </td>

                      {/* 7. Arizalar */}
                      <td className="py-3.5 px-2 text-center whitespace-nowrap font-bold text-[#151A35] dark:text-slate-200 tabular-nums text-xs">
                        {stats.totalClientsCount}
                      </td>

                      {/* 8. Status */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {renderStatusBadge(statusCategory)}
                      </td>

                      {/* 9. Amallar */}
                      <td
                        className="py-3.5 pl-2 pr-5 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => openActionMenu(e, profile.id)}
                          className={clsx(
                            'p-1.5 rounded-lg transition-colors inline-flex items-center justify-center',
                            openMenu?.id === profile.id
                              ? 'bg-[#EEF0FF] text-[#635BFF]'
                              : 'text-[#78819B] hover:text-[#151A35] dark:hover:text-white hover:bg-[#F4F6FC] dark:hover:bg-slate-800'
                          )}
                          title="Amallar"
                          aria-label="Amallar menyusi"
                        >
                          <MoreHorizontal size={16} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Grid View */
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {paginatedRows.map((row) => {
              const { profile, stats, statusCategory, commissionRate, displayEmail } = row
              const isSelected = selectedManagerId === profile.id

              return (
                <div
                  key={profile.id}
                  onClick={() => onSelectManager(profile.id)}
                  className={clsx(
                    'rounded-2xl border p-4 cursor-pointer transition-all duration-200 flex flex-col justify-between gap-3 hover:-translate-y-0.5 hover:shadow-md',
                    isSelected
                      ? 'border-[#635BFF] bg-[#EEF1FF]/70 dark:bg-[#635BFF]/15'
                      : 'border-[#E7EAF3] dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-[#635BFF]/40'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={clsx(
                          'w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0',
                          statusCategory === 'blocked'
                            ? 'bg-rose-100 text-[#F43F5E]'
                            : 'bg-gradient-to-tr from-[#635BFF] to-[#8B5CF6] text-white'
                        )}
                      >
                        {profile.full_name?.charAt(0)?.toUpperCase() || '?'}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#151A35] dark:text-white truncate">
                          {profile.full_name}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          {renderRoleBadge(profile.role)}
                          <span className="px-2 py-0.5 rounded-full bg-[#EEF0FF] text-[#635BFF] text-[10.5px] font-bold">
                            {commissionRate}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => openActionMenu(e, profile.id)}
                      className="p-1.5 rounded-lg text-[#78819B] hover:bg-[#F4F6FC] dark:hover:bg-slate-800"
                      aria-label="Amallar"
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#F4F6FC] dark:bg-slate-900 text-xs">
                    <div>
                      <span className="text-[10.5px] text-[#78819B] block">Bugungi tushum</span>
                      <span className="font-bold text-[#151A35] dark:text-white tabular-nums">
                        {formatUzbekCurrency(stats.todayRevenue)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-[#78819B] block">Oylik tushum</span>
                      <span className="font-bold text-[#151A35] dark:text-white tabular-nums">
                        {formatUzbekCurrency(stats.currentMonthRevenue)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#F0F2F8] dark:border-slate-800">
                    <div className="text-[11px] text-[#78819B] flex items-center gap-1 truncate">
                      <Phone size={11} />
                      <span className="truncate">{profile.phone || displayEmail || 'Email kiritilmagan'}</span>
                    </div>
                    {renderStatusBadge(statusCategory)}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Pagination Footer matching reference */}
        {!isLoading && !error && filteredRows.length > 0 && (
          <div className="px-5 py-3.5 border-t border-[#E7EAF3] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs font-medium text-[#78819B] dark:text-slate-400 tabular-nums">
              Jami: <strong className="text-[#151A35] dark:text-white">{filteredRows.length}</strong> ta menejer
            </p>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-lg border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#78819B] hover:text-[#151A35] disabled:opacity-40 flex items-center justify-center transition-colors"
                aria-label="Oldingi"
              >
                <ChevronLeft size={14} />
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                .map((p, i, arr) => {
                  const prev = arr[i - 1]
                  const showGap = prev && p - prev > 1
                  return (
                    <span key={p} className="inline-flex items-center gap-1.5">
                      {showGap && <span className="text-xs text-[#78819B] px-1">...</span>}
                      <button
                        type="button"
                        onClick={() => setPage(p)}
                        className={clsx(
                          'w-8 h-8 rounded-lg text-xs font-bold tabular-nums transition-all',
                          p === page
                            ? 'bg-gradient-to-r from-[#635BFF] to-[#7C69EF] text-white shadow-sm'
                            : 'border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#151A35] dark:text-slate-300 hover:bg-[#F4F6FC]'
                        )}
                      >
                        {p}
                      </button>
                    </span>
                  )
                })}

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-8 h-8 rounded-lg border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#78819B] hover:text-[#151A35] disabled:opacity-40 flex items-center justify-center transition-colors"
                aria-label="Keyingi"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#78819B]">
              <span>Har sahifada:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-8 px-2 rounded-lg border border-[#E7EAF3] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#151A35] dark:text-slate-200 focus:outline-none focus:border-[#635BFF]"
                aria-label="Har sahifada"
              >
                <option value={5}>5</option>
                <option value={8}>8</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Floating Fixed Three-Dot Action Menu */}
      {openMenu && activeMenuRow && (
        <div
          ref={menuRef}
          style={{ top: openMenu.top, left: openMenu.left }}
          className="fixed z-50 w-56 rounded-2xl bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-2xl py-1.5 text-xs animate-enter"
        >
          <button
            type="button"
            onClick={() => {
              onSelectManager(activeMenuRow.profile.id)
              setOpenMenu(null)
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-medium text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 transition-colors"
          >
            <Eye size={14} className="text-[#635BFF]" />
            <span>Menejer profilini ko'rish</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenFinancialReport(activeMenuRow.profile.id)
              setOpenMenu(null)
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-medium text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 transition-colors"
          >
            <Sparkles size={14} className="text-[#10B981]" />
            <span>40% Ulush & Kassa hisoboti</span>
          </button>

          {isSuperAdmin && (
            <>
              <div className="my-1 border-t border-[#E7EAF3] dark:border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  onEdit(activeMenuRow.profile)
                  setOpenMenu(null)
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-medium text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 transition-colors"
              >
                <Edit2 size={14} className="text-[#635BFF]" />
                <span>Tahrirlash (Rol & Profil)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onCopyLogin(
                    activeMenuRow.displayEmail,
                    activeMenuRow.profile.full_name,
                    activeMenuRow.profile.id
                  )
                  setOpenMenu(null)
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-medium text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 transition-colors"
              >
                {copiedKey === activeMenuRow.profile.id ? (
                  <Check size={14} className="text-[#10B981]" />
                ) : (
                  <Copy size={14} className="text-[#78819B]" />
                )}
                <span>Loginni nusxalash</span>
              </button>

              {!activeMenuRow.authLinked && activeMenuRow.statusCategory !== 'blocked' && (
                <button
                  type="button"
                  onClick={() => {
                    onLinkAuth(activeMenuRow.profile)
                    setOpenMenu(null)
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-semibold text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors"
                >
                  <Link2 size={14} />
                  <span>Firebase Auth ga ulash</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onChangePassword(activeMenuRow.profile)
                  setOpenMenu(null)
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-medium text-[#151A35] dark:text-slate-200 hover:bg-[#F4F6FC] dark:hover:bg-slate-800/70 transition-colors"
              >
                <Key size={14} className="text-[#F59E0B]" />
                <span>Parolni tiklash</span>
              </button>

              {activeMenuRow.profile.id !== currentUserId && (
                <>
                  <div className="my-1 border-t border-[#E7EAF3] dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      onToggleBlock(activeMenuRow.profile)
                      setOpenMenu(null)
                    }}
                    className={clsx(
                      'w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-semibold transition-colors',
                      activeMenuRow.profile.is_active !== false
                        ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/10'
                        : 'text-[#10B981] hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                    )}
                  >
                    {activeMenuRow.profile.is_active !== false ? (
                      <>
                        <Ban size={14} />
                        <span>Hisobni bloklash</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={14} />
                        <span>Qayta faollashtirish</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onDelete(activeMenuRow.profile)
                      setOpenMenu(null)
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left font-semibold text-[#F43F5E] hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 size={14} />
                    <span>Butunlay o'chirish</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
