import React, { useMemo, useState, useRef, useEffect } from 'react'
import {
  Search,
  Plus,
  Edit3,
  Trash2,
  X,
  Lock,
  ArrowUpDown,
  RotateCcw,
  Layers,
  LayoutList,
  LayoutGrid,
  SlidersHorizontal,
} from 'lucide-react'
import clsx from 'clsx'
import { ServiceDefinition, formatUzbekCurrency } from '../../lib/services'

type SortOption = 'default' | 'name_asc' | 'price_desc' | 'price_asc' | 'profit_desc'
type ViewMode = 'list' | 'grid'

interface ServicesCatalogPanelProps {
  services: ServiceDefinition[]
  isLoading?: boolean
  isSuperAdmin: boolean
  canManage: boolean
  onOpenAddModal: (prefillName?: string) => void
  onEditService: (service: ServiceDefinition) => void
  onDeleteService: (service: ServiceDefinition) => void
}

export default function ServicesCatalogPanel({
  services,
  isLoading = false,
  isSuperAdmin,
  canManage,
  onOpenAddModal,
  onEditService,
  onDeleteService,
}: ServicesCatalogPanelProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<SortOption>('default')
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Keyboard "/" shortcut to focus search bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (e.key === '/' && !isEditable) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Aggregate summary metrics
  const stats = useMemo(() => {
    const total = services.length
    const customCount = services.filter((s) => s.isCustom).length
    const unpricedCount = services.filter((s) => !s.isDynamic && Number(s.kirim || 0) === 0).length
    const priced = services.filter((s) => Number(s.kirim || 0) > 0)
    const avgProfit =
      priced.length > 0
        ? Math.round(
            priced.reduce(
              (sum, s) => sum + Math.max(0, Number(s.kirim || 0) - Number(s.chiqim || 0)),
              0
            ) / priced.length
          )
        : 0

    return { total, customCount, unpricedCount, avgProfit }
  }, [services])

  // Categories with counts
  const categoryOptions = useMemo(() => {
    const map = new Map<string, number>()
    services.forEach((s) => {
      const cat = (s.category || 'Boshqa xizmatlar').trim()
      map.set(cat, (map.get(cat) || 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [services])

  // Filtered and sorted list
  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    const list = services.filter((srv) => {
      if (activeFilter === 'custom' && !srv.isCustom) return false
      if (activeFilter === 'unpriced' && (srv.isDynamic || Number(srv.kirim || 0) > 0)) return false
      if (
        activeFilter !== 'all' &&
        activeFilter !== 'custom' &&
        activeFilter !== 'unpriced' &&
        (srv.category || 'Boshqa xizmatlar').trim() !== activeFilter
      ) {
        return false
      }

      if (!q) return true
      return (
        srv.name.toLowerCase().includes(q) ||
        (srv.category || '').toLowerCase().includes(q) ||
        (srv.description || '').toLowerCase().includes(q)
      )
    })

    if (sortBy === 'default') return list

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name, 'uz')
      if (sortBy === 'price_desc') return Number(b.kirim || 0) - Number(a.kirim || 0)
      if (sortBy === 'price_asc') return Number(a.kirim || 0) - Number(b.kirim || 0)
      if (sortBy === 'profit_desc') {
        const pA = Number(a.kirim || 0) - Number(a.chiqim || 0)
        const pB = Number(b.kirim || 0) - Number(b.chiqim || 0)
        return pB - pA
      }
      return 0
    })
  }, [services, searchQuery, activeFilter, sortBy])

  const hasActiveFilters =
    searchQuery.trim() !== '' || activeFilter !== 'all' || sortBy !== 'default'

  const resetFilters = () => {
    setSearchQuery('')
    setActiveFilter('all')
    setSortBy('default')
  }

  const getTypeLabel = (srv: ServiceDefinition): string => {
    if (srv.serviceKind === 'flight') return 'Aviachipta · Erkin tarif'
    if (srv.serviceKind === 'sim') return 'SIM karta · Erkin tarif'
    if (srv.isDynamic) return 'Erkin tarif'
    if (srv.isGov) return "Davlat to'lovi"
    return 'Standart tarif'
  }

  return (
    <section
      className={clsx(
        'w-full min-w-0 rounded-2xl border overflow-hidden',
        isSuperAdmin
          ? 'bg-[#0D1527] border-slate-800 text-slate-100'
          : 'bg-white border-neutral-200 text-neutral-900 shadow-card'
      )}
    >
      {/* 1. Header */}
      <div
        className={clsx(
          'px-5 sm:px-6 py-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4',
          isSuperAdmin ? 'border-slate-800' : 'border-neutral-100'
        )}
      >
        <div className="min-w-0">
          <h2
            className={clsx(
              'font-display text-lg font-bold tracking-tight',
              isSuperAdmin ? 'text-slate-50' : 'text-neutral-900'
            )}
          >
            Xizmatlar va narxlar
          </h2>
          <p
            className={clsx(
              'text-xs mt-1',
              isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
            )}
          >
            Barcha xizmat tariflari, davlat bojlari va kutilayotgan sof foyda hisobi
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => onOpenAddModal()}
            className={clsx(
              'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]',
              isSuperAdmin
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                : 'bg-neutral-900 hover:bg-neutral-800 text-white'
            )}
          >
            <Plus size={15} />
            <span>Yangi xizmat qo'shish</span>
          </button>
        )}
      </div>

      {/* 2. Clean 4-Metric Summary Bar */}
      <div
        className={clsx(
          'px-5 sm:px-6 py-4 border-b grid grid-cols-2 xl:grid-cols-4 gap-3',
          isSuperAdmin ? 'border-slate-800 bg-[#09101F]/70' : 'border-neutral-100 bg-neutral-50/50'
        )}
      >
        <button
          type="button"
          onClick={() => setActiveFilter('all')}
          className={clsx(
            'text-left rounded-xl px-4 py-3 border transition-colors cursor-pointer min-w-0',
            activeFilter === 'all'
              ? isSuperAdmin
                ? 'bg-slate-800/70 border-indigo-500/60'
                : 'bg-white border-neutral-900/30 shadow-2xs'
              : isSuperAdmin
              ? 'bg-[#0D1527] border-slate-800 hover:border-slate-700'
              : 'bg-white border-neutral-200/80 hover:border-neutral-300'
          )}
        >
          <p className={clsx('text-[11px] font-medium truncate', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Jami xizmatlar
          </p>
          <p
            className={clsx(
              'mt-1 text-lg font-bold font-mono tabular-nums tracking-tight',
              isSuperAdmin ? 'text-white' : 'text-neutral-900'
            )}
          >
            {stats.total}{' '}
            <span className={clsx('text-xs font-sans font-normal', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
              ta
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter(activeFilter === 'custom' ? 'all' : 'custom')}
          className={clsx(
            'text-left rounded-xl px-4 py-3 border transition-colors cursor-pointer min-w-0',
            activeFilter === 'custom'
              ? isSuperAdmin
                ? 'bg-emerald-500/10 border-emerald-500/60'
                : 'bg-emerald-50/60 border-emerald-400'
              : isSuperAdmin
              ? 'bg-[#0D1527] border-slate-800 hover:border-slate-700'
              : 'bg-white border-neutral-200/80 hover:border-neutral-300'
          )}
        >
          <p className={clsx('text-[11px] font-medium truncate', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Yangi qo'shilgan
          </p>
          <p
            className={clsx(
              'mt-1 text-lg font-bold font-mono tabular-nums tracking-tight',
              isSuperAdmin ? 'text-emerald-400' : 'text-emerald-600'
            )}
          >
            {stats.customCount}{' '}
            <span className={clsx('text-xs font-sans font-normal', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
              ta
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter(activeFilter === 'unpriced' ? 'all' : 'unpriced')}
          className={clsx(
            'text-left rounded-xl px-4 py-3 border transition-colors cursor-pointer min-w-0',
            activeFilter === 'unpriced'
              ? isSuperAdmin
                ? 'bg-amber-500/10 border-amber-500/60'
                : 'bg-amber-50/70 border-amber-400'
              : isSuperAdmin
              ? 'bg-[#0D1527] border-slate-800 hover:border-slate-700'
              : 'bg-white border-neutral-200/80 hover:border-neutral-300'
          )}
        >
          <p className={clsx('text-[11px] font-medium truncate', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Narxsiz (0 so'm)
          </p>
          <p
            className={clsx(
              'mt-1 text-lg font-bold font-mono tabular-nums tracking-tight',
              stats.unpricedCount > 0
                ? isSuperAdmin
                  ? 'text-amber-400'
                  : 'text-amber-600'
                : isSuperAdmin
                ? 'text-slate-300'
                : 'text-neutral-700'
            )}
          >
            {stats.unpricedCount}{' '}
            <span className={clsx('text-xs font-sans font-normal', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
              ta
            </span>
          </p>
        </button>

        <div
          className={clsx(
            'rounded-xl px-4 py-3 border min-w-0',
            isSuperAdmin ? 'bg-[#0D1527] border-slate-800' : 'bg-white border-neutral-200/80'
          )}
        >
          <p className={clsx('text-[11px] font-medium truncate', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            O'rtacha sof foyda
          </p>
          <p
            className={clsx(
              'mt-1 text-lg font-bold font-mono tabular-nums tracking-tight truncate',
              isSuperAdmin ? 'text-teal-300' : 'text-teal-700'
            )}
          >
            +{formatUzbekCurrency(stats.avgProfit)}
          </p>
        </div>
      </div>

      {/* Read-only notice for non-admins */}
      {!canManage && (
        <div
          className={clsx(
            'px-5 sm:px-6 py-3 border-b text-xs flex items-center gap-2',
            isSuperAdmin
              ? 'bg-amber-500/10 border-slate-800 text-amber-300'
              : 'bg-amber-50/70 border-amber-100 text-amber-900'
          )}
        >
          <Lock size={14} className="shrink-0" />
          <span>Xizmatlar katalogi va tariflarini faqat administrator o'zgartira oladi.</span>
        </div>
      )}

      {/* 3. Unified Search & Controls Bar (Zero horizontal overflow) */}
      <div
        className={clsx(
          'px-5 sm:px-6 py-4 border-b space-y-3',
          isSuperAdmin ? 'border-slate-800' : 'border-neutral-100'
        )}
      >
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          {/* Primary Search Bar */}
          <div className="relative flex-1 min-w-0">
            <Search
              size={16}
              className={clsx(
                'absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none',
                isSuperAdmin ? 'text-slate-400' : 'text-neutral-400'
              )}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Xizmat nomi yoki kategoriya bo'yicha qidiring..."
              aria-label="Xizmatlarni qidirish"
              className={clsx(
                'w-full h-10 pl-10 pr-12 rounded-xl border text-sm transition-colors focus:outline-none',
                isSuperAdmin
                  ? 'bg-[#080E1E] border-slate-700 text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
                  : 'bg-neutral-50 border-neutral-200 text-neutral-900 placeholder-neutral-400 focus:bg-white focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15'
              )}
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    searchInputRef.current?.focus()
                  }}
                  aria-label="Qidiruvni tozalash"
                  className={clsx(
                    'p-1 rounded-md transition-colors cursor-pointer',
                    isSuperAdmin
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                      : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-200/70'
                  )}
                >
                  <X size={14} />
                </button>
              ) : (
                <kbd
                  className={clsx(
                    'hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono rounded border',
                    isSuperAdmin
                      ? 'border-slate-700 text-slate-500 bg-slate-900'
                      : 'border-neutral-200 text-neutral-400 bg-white'
                  )}
                >
                  /
                </kbd>
              )}
            </div>
          </div>

          {/* Compact Filter + Sort + View Controls */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            {/* Category Filter Select */}
            <div className="relative flex-1 sm:flex-initial min-w-[160px]">
              <SlidersHorizontal
                size={13}
                className={clsx(
                  'absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none',
                  isSuperAdmin ? 'text-slate-400' : 'text-neutral-400'
                )}
              />
              <select
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value)}
                aria-label="Kategoriya filtri"
                className={clsx(
                  'w-full h-10 pl-8 pr-7 rounded-xl border text-xs font-medium cursor-pointer focus:outline-none',
                  isSuperAdmin
                    ? 'bg-[#080E1E] border-slate-700 text-slate-200'
                    : 'bg-white border-neutral-200 text-neutral-700'
                )}
              >
                <option value="all">Barchasi ({stats.total})</option>
                {stats.customCount > 0 && (
                  <option value="custom">Yangi qo'shilgan ({stats.customCount})</option>
                )}
                {stats.unpricedCount > 0 && (
                  <option value="unpriced">Narxsiz — 0 so'm ({stats.unpricedCount})</option>
                )}
                {categoryOptions.map(([cat, count]) => (
                  <option key={cat} value={cat}>
                    {cat} ({count})
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Select */}
            <div className="relative flex-1 sm:flex-initial min-w-[155px]">
              <ArrowUpDown
                size={13}
                className={clsx(
                  'absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none',
                  isSuperAdmin ? 'text-slate-400' : 'text-neutral-400'
                )}
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Saralash"
                className={clsx(
                  'w-full h-10 pl-8 pr-7 rounded-xl border text-xs font-medium cursor-pointer focus:outline-none',
                  isSuperAdmin
                    ? 'bg-[#080E1E] border-slate-700 text-slate-200'
                    : 'bg-white border-neutral-200 text-neutral-700'
                )}
              >
                <option value="default">Yangilari yuqorida</option>
                <option value="name_asc">Nomi (A–Z)</option>
                <option value="price_desc">Narx: yuqoridan</option>
                <option value="price_asc">Narx: pastdan</option>
                <option value="profit_desc">Eng yuqori foyda</option>
              </select>
            </div>

            {/* View Toggle */}
            <div
              className={clsx(
                'inline-flex items-center p-1 rounded-xl border h-10 shrink-0',
                isSuperAdmin ? 'bg-[#080E1E] border-slate-700' : 'bg-neutral-100 border-neutral-200'
              )}
              role="group"
              aria-label="Ko'rinish rejimi"
            >
              <button
                type="button"
                onClick={() => setViewMode('list')}
                title="Ro'yxat ko'rinishi"
                aria-label="Ro'yxat ko'rinishi"
                className={clsx(
                  'h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                  viewMode === 'list'
                    ? isSuperAdmin
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-neutral-900 shadow-2xs'
                    : isSuperAdmin
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-neutral-500 hover:text-neutral-800'
                )}
              >
                <LayoutList size={15} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Kartalar ko'rinishi"
                aria-label="Kartalar ko'rinishi"
                className={clsx(
                  'h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                  viewMode === 'grid'
                    ? isSuperAdmin
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-neutral-900 shadow-2xs'
                    : isSuperAdmin
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-neutral-500 hover:text-neutral-800'
                )}
              >
                <LayoutGrid size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Active Filter Context Line */}
        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-3 text-xs pt-0.5">
            <span className={isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'}>
              Topildi:{' '}
              <strong
                className={clsx(
                  'font-mono tabular-nums',
                  isSuperAdmin ? 'text-slate-100' : 'text-neutral-900'
                )}
              >
                {filteredServices.length}
              </strong>{' '}
              / {services.length} ta xizmat
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className={clsx(
                'inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap',
                isSuperAdmin
                  ? 'text-indigo-400 hover:text-indigo-300'
                  : 'text-primary-600 hover:text-primary-700'
              )}
            >
              <RotateCcw size={12} />
              <span>Filtrlarni tozalash</span>
            </button>
          </div>
        )}
      </div>

      {/* 4. Body Content (Loading / Empty / List / Grid) */}
      {isLoading ? (
        <div className={clsx('divide-y', isSuperAdmin ? 'divide-slate-800' : 'divide-neutral-100')}>
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1 min-w-0">
                <div
                  className={clsx(
                    'h-4 w-2/3 max-w-xs rounded animate-pulse',
                    isSuperAdmin ? 'bg-slate-800' : 'bg-neutral-200'
                  )}
                />
                <div
                  className={clsx(
                    'h-3 w-44 rounded animate-pulse',
                    isSuperAdmin ? 'bg-slate-800/70' : 'bg-neutral-100'
                  )}
                />
              </div>
              <div
                className={clsx(
                  'h-4 w-24 rounded animate-pulse shrink-0',
                  isSuperAdmin ? 'bg-slate-800' : 'bg-neutral-200'
                )}
              />
            </div>
          ))}
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="px-6 py-14 text-center max-w-md mx-auto">
          <div
            className={clsx(
              'w-11 h-11 rounded-xl mx-auto flex items-center justify-center mb-3 border',
              isSuperAdmin
                ? 'bg-slate-900 border-slate-800 text-slate-400'
                : 'bg-neutral-50 border-neutral-200 text-neutral-400'
            )}
          >
            <Layers size={20} />
          </div>
          <h3 className={clsx('text-sm font-semibold', isSuperAdmin ? 'text-white' : 'text-neutral-900')}>
            {searchQuery.trim()
              ? `"${searchQuery.trim()}" bo'yicha xizmat topilmadi`
              : "Tanlangan filtr bo'yicha xizmatlar yo'q"}
          </h3>
          <p className={clsx('text-xs mt-1.5 leading-relaxed', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Qidiruv so'zini o'zgartirib ko'ring yoki yangi xizmat turini katalogga qo'shing.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className={clsx(
                  'h-9 px-3.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap',
                  isSuperAdmin
                    ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                    : 'border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                )}
              >
                Filtrni tozalash
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => onOpenAddModal(searchQuery.trim() || undefined)}
                className={clsx(
                  'h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                  isSuperAdmin
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    : 'bg-neutral-900 hover:bg-neutral-800 text-white'
                )}
              >
                <Plus size={14} />
                <span>
                  {searchQuery.trim() ? `"${searchQuery.trim()}" qo'shish` : "Yangi xizmat qo'shish"}
                </span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'list' ? (
        /* Clean Responsive Zero-Overflow List View */
        <div>
          {/* Desktop Column Labels */}
          <div
            className={clsx(
              'hidden md:grid md:grid-cols-[minmax(0,1fr)_104px_108px_118px_72px] items-center gap-3 px-6 py-2.5 border-b text-[11px] font-semibold',
              isSuperAdmin
                ? 'bg-[#09101F] border-slate-800 text-slate-400'
                : 'bg-neutral-50/90 border-neutral-200/80 text-neutral-500'
            )}
          >
            <span>Xizmat nomi va kategoriya</span>
            <span className="text-right">Chiqim</span>
            <span className="text-right">Kirim</span>
            <span className="text-right">Sof foyda</span>
            <span className="text-right">Amallar</span>
          </div>

          <div className={clsx('divide-y', isSuperAdmin ? 'divide-slate-800/80' : 'divide-neutral-100')}>
            {filteredServices.map((srv) => {
              const kirim = Number(srv.kirim || 0)
              const chiqim = Number(srv.chiqim || 0)
              const profit = Math.max(0, kirim - chiqim)
              const managerShare = Math.round(profit * 0.4)
              const isUnpriced = !srv.isDynamic && kirim === 0

              return (
                <div
                  key={srv.id}
                  className={clsx(
                    'px-5 sm:px-6 py-4 transition-colors duration-150 flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_104px_108px_118px_72px] md:items-center gap-3',
                    isSuperAdmin ? 'hover:bg-slate-800/35' : 'hover:bg-neutral-50/90'
                  )}
                >
                  {/* Service Title + Unboxed Metadata */}
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <h3
                        className={clsx(
                          'text-[13.5px] font-semibold leading-snug break-words',
                          isSuperAdmin ? 'text-slate-100' : 'text-neutral-900'
                        )}
                      >
                        {srv.name}
                      </h3>
                      {srv.isCustom && (
                        <span
                          className={clsx(
                            'text-[11px] font-semibold whitespace-nowrap',
                            isSuperAdmin ? 'text-emerald-400' : 'text-emerald-600'
                          )}
                        >
                          · Yangi
                        </span>
                      )}
                    </div>
                    <div
                      className={clsx(
                        'mt-1 flex items-center gap-1.5 text-xs flex-wrap',
                        isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                      )}
                    >
                      <span>{srv.category || 'Boshqa xizmatlar'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getTypeLabel(srv)}</span>
                      {isUnpriced && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              isSuperAdmin
                                ? 'text-amber-400 font-medium'
                                : 'text-amber-600 font-medium'
                            }
                          >
                            Narx kiritilmagan
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Mobile Compact Price Strip + Actions */}
                  <div className="flex md:hidden items-center justify-between gap-3 pt-2 border-t border-dashed border-slate-700/30">
                    <div className="grid grid-cols-3 gap-3 flex-1 min-w-0">
                      <div>
                        <span className={clsx('block text-[10px]', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>
                          Chiqim
                        </span>
                        <span className={clsx('font-mono tabular-nums text-xs', isSuperAdmin ? 'text-slate-300' : 'text-neutral-600')}>
                          {formatUzbekCurrency(chiqim)}
                        </span>
                      </div>
                      <div>
                        <span className={clsx('block text-[10px]', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>
                          Kirim
                        </span>
                        <span
                          className={clsx(
                            'font-mono tabular-nums text-xs font-semibold',
                            isUnpriced
                              ? isSuperAdmin
                                ? 'text-amber-400'
                                : 'text-amber-600'
                              : isSuperAdmin
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                          )}
                        >
                          {formatUzbekCurrency(kirim)}
                        </span>
                      </div>
                      <div>
                        <span className={clsx('block text-[10px]', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>
                          Foyda
                        </span>
                        <span
                          className={clsx(
                            'font-mono tabular-nums text-xs font-bold',
                            profit > 0
                              ? isSuperAdmin
                                ? 'text-teal-300'
                                : 'text-teal-700'
                              : isSuperAdmin
                              ? 'text-slate-500'
                              : 'text-neutral-400'
                          )}
                        >
                          +{formatUzbekCurrency(profit)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => onEditService(srv)}
                          className={clsx(
                            'h-9 w-9 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                            isSuperAdmin
                              ? 'text-amber-400 hover:bg-amber-500/15'
                              : 'text-amber-600 hover:bg-amber-50'
                          )}
                          title="Tahrirlash"
                        >
                          <Edit3 size={15} />
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onDeleteService(srv)}
                          className={clsx(
                            'h-9 w-9 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                            isSuperAdmin
                              ? 'text-rose-400 hover:bg-rose-500/15'
                              : 'text-rose-500 hover:bg-rose-50'
                          )}
                          title="O'chirish"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Desktop Columns: Chiqim / Kirim / Sof Foyda / Actions */}
                  <div
                    className={clsx(
                      'hidden md:block text-right font-mono tabular-nums text-xs whitespace-nowrap',
                      isSuperAdmin ? 'text-slate-300' : 'text-neutral-600'
                    )}
                  >
                    {formatUzbekCurrency(chiqim)}
                  </div>

                  <div className="hidden md:block text-right font-mono tabular-nums whitespace-nowrap">
                    <span
                      className={clsx(
                        'text-[13px] font-semibold',
                        isUnpriced
                          ? isSuperAdmin
                            ? 'text-amber-400'
                            : 'text-amber-600'
                          : isSuperAdmin
                          ? 'text-emerald-400'
                          : 'text-emerald-700'
                      )}
                    >
                      {formatUzbekCurrency(kirim)}
                    </span>
                  </div>

                  <div className="hidden md:block text-right whitespace-nowrap">
                    <div
                      className={clsx(
                        'font-mono tabular-nums text-[13px] font-bold',
                        profit > 0
                          ? isSuperAdmin
                            ? 'text-teal-300'
                            : 'text-teal-700'
                          : isSuperAdmin
                          ? 'text-slate-500'
                          : 'text-neutral-400'
                      )}
                    >
                      +{formatUzbekCurrency(profit)}
                    </div>
                    {profit > 0 && (
                      <div
                        className={clsx(
                          'text-[10.5px] font-mono tabular-nums mt-0.5',
                          isSuperAdmin ? 'text-slate-500' : 'text-neutral-400'
                        )}
                      >
                        40%: {formatUzbekCurrency(managerShare)}
                      </div>
                    )}
                  </div>

                  <div className="hidden md:flex items-center justify-end gap-1">
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => onEditService(srv)}
                        className={clsx(
                          'h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                          isSuperAdmin
                            ? 'text-amber-400 hover:bg-amber-500/15 hover:text-amber-300'
                            : 'text-amber-600 hover:bg-amber-50 hover:text-amber-800'
                        )}
                        title="Xizmat tarifini tahrirlash"
                        aria-label={`${srv.name} xizmatini tahrirlash`}
                      >
                        <Edit3 size={15} />
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => onDeleteService(srv)}
                        className={clsx(
                          'h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                          isSuperAdmin
                            ? 'text-rose-400 hover:bg-rose-500/15 hover:text-rose-300'
                            : 'text-rose-500 hover:bg-rose-50 hover:text-rose-700'
                        )}
                        title="Xizmatni o'chirish"
                        aria-label={`${srv.name} xizmatini o'chirish`}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                    {!canManage && !isSuperAdmin && (
                      <span className={clsx('text-xs font-mono', isSuperAdmin ? 'text-slate-600' : 'text-neutral-300')}>
                        —
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        /* Clean 2-Column Cards Grid View */
        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredServices.map((srv) => {
            const kirim = Number(srv.kirim || 0)
            const chiqim = Number(srv.chiqim || 0)
            const profit = Math.max(0, kirim - chiqim)
            const isUnpriced = !srv.isDynamic && kirim === 0

            return (
              <div
                key={srv.id}
                className={clsx(
                  'rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors',
                  isSuperAdmin
                    ? 'bg-[#09101F]/80 border-slate-800 hover:border-slate-700'
                    : 'bg-white border-neutral-200 hover:border-neutral-300'
                )}
              >
                <div className="min-w-0">
                  <div
                    className={clsx(
                      'flex items-center gap-1.5 text-[11px] flex-wrap',
                      isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
                    )}
                  >
                    <span>{srv.category || 'Boshqa xizmatlar'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getTypeLabel(srv)}</span>
                    {srv.isCustom && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className={isSuperAdmin ? 'text-emerald-400 font-semibold' : 'text-emerald-600 font-semibold'}>
                          Yangi
                        </span>
                      </>
                    )}
                  </div>
                  <h3
                    className={clsx(
                      'mt-1.5 text-sm font-semibold leading-snug',
                      isSuperAdmin ? 'text-slate-100' : 'text-neutral-900'
                    )}
                  >
                    {srv.name}
                  </h3>
                </div>

                <div className="space-y-3">
                  <div
                    className={clsx(
                      'grid grid-cols-3 gap-2 pt-3 border-t',
                      isSuperAdmin ? 'border-slate-800' : 'border-neutral-100'
                    )}
                  >
                    <div>
                      <span className={clsx('block text-[10px]', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>
                        Chiqim
                      </span>
                      <span className={clsx('font-mono tabular-nums text-xs', isSuperAdmin ? 'text-slate-300' : 'text-neutral-600')}>
                        {formatUzbekCurrency(chiqim)}
                      </span>
                    </div>
                    <div>
                      <span className={clsx('block text-[10px]', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>
                        Kirim
                      </span>
                      <span
                        className={clsx(
                          'font-mono tabular-nums text-xs font-semibold',
                          isUnpriced
                            ? isSuperAdmin
                              ? 'text-amber-400'
                              : 'text-amber-600'
                            : isSuperAdmin
                            ? 'text-emerald-400'
                            : 'text-emerald-700'
                        )}
                      >
                        {formatUzbekCurrency(kirim)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className={clsx('block text-[10px]', isSuperAdmin ? 'text-slate-500' : 'text-neutral-400')}>
                        Sof foyda
                      </span>
                      <span
                        className={clsx(
                          'font-mono tabular-nums text-xs font-bold',
                          profit > 0
                            ? isSuperAdmin
                              ? 'text-teal-300'
                              : 'text-teal-700'
                            : isSuperAdmin
                            ? 'text-slate-500'
                            : 'text-neutral-400'
                        )}
                      >
                        +{formatUzbekCurrency(profit)}
                      </span>
                    </div>
                  </div>

                  {(isSuperAdmin || canManage) && (
                    <div className="flex items-center justify-end gap-2">
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => onEditService(srv)}
                          className={clsx(
                            'h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                            isSuperAdmin
                              ? 'bg-slate-800 hover:bg-slate-700 text-amber-300'
                              : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800'
                          )}
                        >
                          <Edit3 size={13} />
                          <span>Tahrirlash</span>
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onDeleteService(srv)}
                          className={clsx(
                            'h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                            isSuperAdmin
                              ? 'text-rose-400 hover:bg-rose-500/15'
                              : 'text-rose-500 hover:bg-rose-50'
                          )}
                          title="O'chirish"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* 5. Quiet Footer Bar */}
      {!isLoading && filteredServices.length > 0 && (
        <div
          className={clsx(
            'px-5 sm:px-6 py-3 border-t flex items-center justify-between text-xs',
            isSuperAdmin
              ? 'border-slate-800 bg-[#09101F]/60 text-slate-400'
              : 'border-neutral-100 bg-neutral-50/50 text-neutral-500'
          )}
        >
          <span>
            Jami{' '}
            <strong className={clsx('font-mono tabular-nums', isSuperAdmin ? 'text-slate-200' : 'text-neutral-800')}>
              {filteredServices.length}
            </strong>{' '}
            ta xizmat ko'rsatilmoqda
          </span>
          <span className="hidden sm:inline">40% menejer ulushi sof foydadan avtomatik hisoblanadi</span>
        </div>
      )}
    </section>
  )
}
