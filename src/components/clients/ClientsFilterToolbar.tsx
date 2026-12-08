import {
  ArrowUpDown,
  Calendar,
  Clock,
  Download,
  Layers,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import clsx from 'clsx'

export type ClientsScopeFilter = 'today' | 'pending' | 'all'
export type ClientsSortBy = 'newest' | 'oldest' | 'amount_desc' | 'amount_asc'

interface ClientsFilterToolbarProps {
  scopeFilter: ClientsScopeFilter
  onScopeChange: (scope: ClientsScopeFilter) => void
  search: string
  onSearchChange: (val: string) => void
  statusFilter: string
  onStatusFilterChange: (val: string) => void
  dateFilter: string
  onDateFilterChange: (val: string) => void
  sortBy: ClientsSortBy
  onSortByChange: (val: ClientsSortBy) => void
  viewMode: 'table' | 'cards'
  onViewModeChange: (mode: 'table' | 'cards') => void
  isFetching: boolean
  onRefresh: () => void
  onExportCsv: () => void
  canExport: boolean
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'Barchasi' },
  { value: 'pending', label: 'Kutilmoqda' },
  { value: 'completed', label: 'Bajarildi' },
  { value: 'active', label: 'Faol' },
]

export default function ClientsFilterToolbar({
  scopeFilter,
  onScopeChange,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  dateFilter,
  onDateFilterChange,
  sortBy,
  onSortByChange,
  viewMode,
  onViewModeChange,
  isFetching,
  onRefresh,
  onExportCsv,
  canExport,
}: ClientsFilterToolbarProps) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-3 sm:p-3.5 shadow-[0_4px_18px_-10px_rgba(21,26,53,0.08)] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
      {/* Left: Scope Tabs */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={() => onScopeChange('today')}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap',
            scopeFilter === 'today'
              ? 'bg-[#635BFF] text-white shadow-xs'
              : 'bg-[#F4F6FC] hover:bg-slate-200/70 text-[#4B5572] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300'
          )}
        >
          <Calendar size={13} />
          <span>Bugungi arizalar (Joriy kun)</span>
        </button>

        <button
          type="button"
          onClick={() => onScopeChange('pending')}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap',
            scopeFilter === 'pending'
              ? 'bg-amber-500 text-white shadow-xs'
              : 'bg-[#F4F6FC] hover:bg-slate-200/70 text-[#4B5572] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300'
          )}
        >
          <Clock size={13} />
          <span>Barcha kutilayotganlar</span>
        </button>

        <button
          type="button"
          onClick={() => onScopeChange('all')}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap',
            scopeFilter === 'all'
              ? 'bg-[#151A35] text-white dark:bg-indigo-600 shadow-xs'
              : 'bg-[#F4F6FC] hover:bg-slate-200/70 text-[#4B5572] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300'
          )}
        >
          <Layers size={13} />
          <span>Barcha faol arizalar</span>
        </button>
      </div>

      {/* Right: Search, Filters, Export, View Mode & Refresh */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] sm:w-56">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA3BC]" />
          <input
            type="text"
            className="input pl-9 pr-7 py-2 text-xs w-full"
            placeholder="Ism, telefon yoki xizmat..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Qidiruvni tozalash"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Status filter */}
        <select
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="input py-2 text-xs w-auto font-semibold"
          title="Status bo'yicha filtrlash"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Date filter */}
        <div className="relative flex items-center">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => onDateFilterChange(e.target.value)}
            className="input py-2 text-xs w-auto font-medium"
            title="Sana bo'yicha filtrlash"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => onDateFilterChange('')}
              className="ml-1 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              title="Sana filtrini bekor qilish"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Sort selector */}
        <div className="relative flex items-center">
          <ArrowUpDown size={13} className="absolute left-2.5 text-[#78819B] pointer-events-none" />
          <select
            value={sortBy}
            onChange={(e) => onSortByChange(e.target.value as ClientsSortBy)}
            className="input py-2 pl-7 pr-7 text-xs w-auto font-semibold"
            title="Saralash"
          >
            <option value="newest">Eng yangi</option>
            <option value="oldest">Eng eski</option>
            <option value="amount_desc">Kirim: katta → kichik</option>
            <option value="amount_asc">Kirim: kichik → katta</option>
          </select>
        </div>

        {/* Excel (CSV) Export */}
        <button
          type="button"
          onClick={onExportCsv}
          disabled={!canExport}
          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#4B5572] dark:text-slate-200 hover:text-[#635BFF] hover:border-[#635BFF]/40 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          title="Excel (CSV) yuklab olish"
        >
          <Download size={15} />
        </button>

        {/* View Mode Switch */}
        <div className="flex items-center p-0.5 rounded-xl bg-[#F4F6FC] dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
          <button
            type="button"
            onClick={() => onViewModeChange('table')}
            className={clsx(
              'p-1.5 rounded-lg transition-all cursor-pointer',
              viewMode === 'table'
                ? 'bg-[#635BFF] text-white shadow-xs'
                : 'text-[#616A85] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-white'
            )}
            title="Jadval ko'rinishi"
          >
            <List size={15} />
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('cards')}
            className={clsx(
              'p-1.5 rounded-lg transition-all cursor-pointer',
              viewMode === 'cards'
                ? 'bg-[#635BFF] text-white shadow-xs'
                : 'text-[#616A85] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-white'
            )}
            title="Kartalar ko'rinishi"
          >
            <LayoutGrid size={15} />
          </button>
        </div>

        {/* Refresh */}
        <button
          type="button"
          onClick={onRefresh}
          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#4B5572] dark:text-slate-200 hover:text-[#635BFF] hover:border-[#635BFF]/40 transition-all cursor-pointer"
          title="Ma'lumotlarni yangilash"
        >
          <RefreshCw size={15} className={isFetching ? 'animate-spin text-[#635BFF]' : ''} />
        </button>
      </div>
    </div>
  )
}
