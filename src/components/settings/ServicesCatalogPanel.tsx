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
} from 'lucide-react'
import clsx from 'clsx'
import { ServiceDefinition, formatUzbekCurrency } from '../../lib/services'

type SortOption = 'default' | 'name_asc' | 'price_desc' | 'price_asc' | 'profit_desc'
type SpecialFilter = 'all' | 'custom' | 'unpriced' | string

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
  const [activeFilter, setActiveFilter] = useState<SpecialFilter>('all')
  const [sortBy, setSortBy] = useState<SortOption>('default')
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Quick "/" shortcut to focus search when not typing in an input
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
    const pricedServices = services.filter((s) => Number(s.kirim || 0) > 0)
    const avgProfit =
      pricedServices.length > 0
        ? Math.round(
            pricedServices.reduce(
              (sum, s) => sum + Math.max(0, Number(s.kirim || 0) - Number(s.chiqim || 0)),
              0
            ) / pricedServices.length
          )
        : 0

    return { total, customCount, unpricedCount, avgProfit }
  }, [services])

  // Categories present in current catalog with counts
  const categoryOptions = useMemo(() => {
    const map = new Map<string, number>()
    services.forEach((s) => {
      const cat = (s.category || 'Boshqa xizmatlar').trim()
      map.set(cat, (map.get(cat) || 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [services])

  // Filtered and sorted services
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

  const hasActiveFilters = searchQuery.trim() !== '' || activeFilter !== 'all' || sortBy !== 'default'

  const resetFilters = () => {
    setSearchQuery('')
    setActiveFilter('all')
    setSortBy('default')
  }

  const getServiceTypeLabel = (srv: ServiceDefinition): string => {
    if (srv.serviceKind === 'flight') return 'Aviachipta · Erkin narx'
    if (srv.serviceKind === 'sim') return 'SIM karta · Erkin narx'
    if (srv.isDynamic) return 'Erkin tarif'
    if (srv.isGov) return "Davlat to'lovi"
    return 'Standart tarif'
  }

  return (
    <div
      className={clsx(
        'rounded-2xl border overflow-hidden transition-colors',
        isSuperAdmin
          ? 'bg-[#0D1527] border-slate-800 text-slate-100'
          : 'bg-white border-neutral-200 text-neutral-900 shadow-card'
      )}
    >
      {/* Top Header Zone */}
      <div
        className={clsx(
          'px-6 py-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4',
          isSuperAdmin ? 'border-slate-800/90' : 'border-neutral-100'
        )}
      >
        <div className="min-w-0">
          <h2
            className={clsx(
              'font-display text-lg font-bold tracking-tight',
              isSuperAdmin ? 'text-white' : 'text-neutral-900'
            )}
          >
            Xizmatlar katalogi va tariflar
          </h2>
          <p
            className={clsx(
              'text-xs mt-1 leading-relaxed',
              isSuperAdmin ? 'text-slate-400' : 'text-neutral-500'
            )}
          >
            Davlat xizmatlari, maxsus arizalar va tariflarni markazlashtirilgan boshqarish
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => onOpenAddModal()}
            className={clsx(
              'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]',
              isSuperAdmin
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm shadow-indigo-950/50'
                : 'bg-neutral-900 hover:bg-neutral-800 text-white shadow-xs'
            )}
          >
            <Plus size={15} />
            <span>Yangi xizmat qo'shish</span>
          </button>
        )}
      </div>

      {/* Hairline-divided KPI Summary Strip (Single Elevation, No Nested Cards) */}
      <div
        className={clsx(
          'grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x border-b',
          isSuperAdmin
            ? 'divide-slate-800/90 border-slate-800/90 bg-slate-900/40'
            : 'divide-neutral-100 border-neutral-100 bg-neutral-50/50'
        )}
      >
        <div className="px-6 py-4">
          <p className={clsx('text-xs font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Jami xizmatlar
          </p>
          <p
            className={clsx(
              'mt-1 text-xl font-bold font-mono tabular-nums tracking-tight',
              isSuperAdmin ? 'text-white' : 'text-neutral-900'
            )}
          >
            {stats.total}
            <span className={clsx('ml-1 text-xs font-sans font-normal', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
              ta
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveFilter(activeFilter === 'custom' ? 'all' : 'custom')}
          className={clsx(
            'px-6 py-4 text-left transition-colors cursor-pointer',
            activeFilter === 'custom'
              ? isSuperAdmin
                ? 'bg-indigo-500/10'
                : 'bg-primary-50/60'
              : isSuperAdmin
              ? 'hover:bg-slate-800/40'
              : 'hover:bg-neutral-100/60'
          )}
        >
          <p className={clsx('text-xs font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Qo'shilgan maxsus
          </p>
          <p
            className={clsx(
              'mt-1 text-xl font-bold font-mono tabular-nums tracking-tight',
              isSuperAdmin ? 'text-emerald-400' : 'text-emerald-600'
            )}
          >
            {stats.customCount}
            <span className={clsx('ml-1 text-xs font-sans font-normal', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
              ta
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter(activeFilter === 'unpriced' ? 'all' : 'unpriced')}
          className={clsx(
            'px-6 py-4 text-left transition-colors cursor-pointer',
            activeFilter === 'unpriced'
              ? isSuperAdmin
                ? 'bg-amber-500/10'
                : 'bg-amber-50/70'
              : isSuperAdmin
              ? 'hover:bg-slate-800/40'
              : 'hover:bg-neutral-100/60'
          )}
        >
          <p className={clsx('text-xs font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Narxsiz (0 so'm)
          </p>
          <p
            className={clsx(
              'mt-1 text-xl font-bold font-mono tabular-nums tracking-tight',
              stats.unpricedCount > 0
                ? isSuperAdmin
                  ? 'text-amber-400'
                  : 'text-amber-600'
                : isSuperAdmin
                ? 'text-slate-300'
                : 'text-neutral-700'
            )}
          >
            {stats.unpricedCount}
            <span className={clsx('ml-1 text-xs font-sans font-normal', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
              ta
            </span>
          </p>
        </button>

        <div className="px-6 py-4">
          <p className={clsx('text-xs font-medium', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            O'rtacha sof foyda
          </p>
          <p
            className={clsx(
              'mt-1 text-xl font-bold font-mono tabular-nums tracking-tight',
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
            'px-6 py-3 border-b text-xs flex items-center gap-2',
            isSuperAdmin
              ? 'bg-amber-500/10 border-slate-800 text-amber-300'
              : 'bg-amber-50/70 border-amber-100 text-amber-900'
          )}
        >
          <Lock size={14} className="shrink-0" />
          <span>Xizmatlar katalogi va narxlarini faqat administrator tahrirlashi mumkin.</span>
        </div>
      )}

      {/* Search Bar & Toolbar */}
      <div
        className={clsx(
          'px-6 py-4 space-y-3 border-b',
          isSuperAdmin ? 'border-slate-800/90' : 'border-neutral-100'
        )}
      >
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Primary Search Bar */}
          <div className="relative flex-1">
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
              placeholder="Xizmat nomi, kategoriya yoki izoh bo'yicha qidirish..."
              aria-label="Xizmatlarni qidirish"
              className={clsx(
                'w-full h-10 pl-10 pr-20 rounded-xl border text-sm transition-colors focus:outline-none',
                isSuperAdmin
                  ? 'bg-[#080E1E] border-slate-700/80 text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
                  : 'bg-neutral-50/70 border-neutral-200 text-neutral-900 placeholder-neutral-400 focus:bg-white focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15'
              )}
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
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

          {/* Sort Dropdown */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <ArrowUpDown
                size={14}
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
                  'h-10 pl-8 pr-8 rounded-xl border text-xs font-medium cursor-pointer focus:outline-none',
                  isSuperAdmin
                    ? 'bg-[#080E1E] border-slate-700/80 text-slate-200 focus:border-indigo-500'
                    : 'bg-white border-neutral-200 text-neutral-700 focus:border-primary-500'
                )}
              >
                <option value="default">Yangilari yuqorida</option>
                <option value="name_asc">Nomi bo'yicha (A–Z)</option>
                <option value="price_desc">Narxi: yuqoridan pastga</option>
                <option value="price_asc">Narxi: pastdan yuqoriga</option>
                <option value="profit_desc">Sof foyda: eng yuqori</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className={clsx(
                  'h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                  isSuperAdmin
                    ? 'border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white'
                    : 'border-neutral-200 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                )}
              >
                <RotateCcw size={13} />
                <span>Tozalash</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Category Segmented Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={clsx(
              'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
              activeFilter === 'all'
                ? isSuperAdmin
                  ? 'bg-indigo-600 text-white'
                  : 'bg-neutral-900 text-white'
                : isSuperAdmin
                ? 'bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
                : 'bg-neutral-100/80 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
            )}
          >
            Barchasi ({stats.total})
          </button>

          {stats.customCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter('custom')}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                activeFilter === 'custom'
                  ? isSuperAdmin
                    ? 'bg-indigo-600 text-white'
                    : 'bg-neutral-900 text-white'
                  : isSuperAdmin
                  ? 'bg-slate-900/70 text-emerald-400 hover:bg-slate-800/80'
                  : 'bg-neutral-100/80 text-emerald-700 hover:bg-neutral-200/70'
              )}
            >
              Yangi qo'shilganlar ({stats.customCount})
            </button>
          )}

          {stats.unpricedCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilter('unpriced')}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                activeFilter === 'unpriced'
                  ? isSuperAdmin
                    ? 'bg-indigo-600 text-white'
                    : 'bg-neutral-900 text-white'
                  : isSuperAdmin
                  ? 'bg-slate-900/70 text-amber-400 hover:bg-slate-800/80'
                  : 'bg-neutral-100/80 text-amber-700 hover:bg-neutral-200/70'
              )}
            >
              Narxsiz ({stats.unpricedCount})
            </button>
          )}

          {categoryOptions.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveFilter(cat)}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                activeFilter === cat
                  ? isSuperAdmin
                    ? 'bg-indigo-600 text-white'
                    : 'bg-neutral-900 text-white'
                  : isSuperAdmin
                  ? 'bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
                  : 'bg-neutral-100/80 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
              )}
            >
              {cat} ({count})
            </button>
          ))}
        </div>

        {/* Live Match Meta Line */}
        {hasActiveFilters && (
          <div className={clsx('text-xs flex items-center gap-2', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            <span>
              Ko'rsatilmoqda: <strong className={clsx('font-mono tabular-nums', isSuperAdmin ? 'text-slate-200' : 'text-neutral-900')}>{filteredServices.length}</strong> / {services.length} ta xizmat
            </span>
          </div>
        )}
      </div>

      {/* Loading Skeleton State */}
      {isLoading ? (
        <div className="divide-y divide-neutral-100 dark:divide-slate-800">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="px-6 py-4 flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className={clsx('h-4 w-64 rounded animate-pulse', isSuperAdmin ? 'bg-slate-800' : 'bg-neutral-200')} />
                <div className={clsx('h-3 w-40 rounded animate-pulse', isSuperAdmin ? 'bg-slate-800/70' : 'bg-neutral-100')} />
              </div>
              <div className={clsx('h-4 w-24 rounded animate-pulse', isSuperAdmin ? 'bg-slate-800' : 'bg-neutral-200')} />
            </div>
          ))}
        </div>
      ) : filteredServices.length === 0 ? (
        /* Clean Empty State */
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
              : "Ushbu filtr bo'yicha xizmatlar mavjud emas"}
          </h3>
          <p className={clsx('text-xs mt-1.5 leading-relaxed', isSuperAdmin ? 'text-slate-400' : 'text-neutral-500')}>
            Qidiruv so'zini o'zgartiring yoki yangi xizmat turini katalogga qo'shing.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className={clsx(
                  'px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap',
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
                  'px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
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
      ) : (
        /* Clean High-Density Data Table */
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr
                className={clsx(
                  'border-b text-[11px] font-semibold tracking-wide',
                  isSuperAdmin
                    ? 'bg-[#09101F] border-slate-800 text-slate-400'
                    : 'bg-neutral-50/80 border-neutral-200/80 text-neutral-500'
                )}
              >
                <th className="py-3 pl-6 pr-3 text-left">Xizmat nomi va toifa</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Chiqim (Tannarx)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Kirim (Mijoz)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Sof foyda</th>
                <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">Amallar</th>
              </tr>
            </thead>
            <tbody
              className={clsx(
                'divide-y',
                isSuperAdmin ? 'divide-slate-800/75' : 'divide-neutral-100'
              )}
            >
              {filteredServices.map((srv) => {
                const kirim = Number(srv.kirim || 0)
                const chiqim = Number(srv.chiqim || 0)
                const profit = Math.max(0, kirim - chiqim)
                const managerShare = Math.round(profit * 0.4)
                const isUnpriced = !srv.isDynamic && kirim === 0

                return (
                  <tr
                    key={srv.id}
                    className={clsx(
                      'group transition-colors duration-150',
                      isSuperAdmin ? 'hover:bg-slate-800/35' : 'hover:bg-neutral-50/90'
                    )}
                  >
                    {/* Service Name + Unboxed Metadata (Zero-Pill) */}
                    <td className="py-3.5 pl-6 pr-4 align-middle">
                      <div className="min-w-[220px] max-w-xl">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span
                            className={clsx(
                              'text-[13px] font-semibold leading-snug',
                              isSuperAdmin ? 'text-slate-100' : 'text-neutral-900'
                            )}
                          >
                            {srv.name}
                          </span>
                          {srv.isCustom && (
                            <span
                              className={clsx(
                                'text-[11px] font-medium whitespace-nowrap',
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
                          <span>{getServiceTypeLabel(srv)}</span>
                          {isUnpriced && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className={isSuperAdmin ? 'text-amber-400 font-medium' : 'text-amber-600 font-medium'}>
                                Narx belgilanmagan
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Chiqim */}
                    <td
                      className={clsx(
                        'py-3.5 px-4 text-right align-middle font-mono tabular-nums text-xs whitespace-nowrap',
                        isSuperAdmin ? 'text-slate-300' : 'text-neutral-600'
                      )}
                    >
                      {formatUzbekCurrency(chiqim)}
                    </td>

                    {/* Kirim */}
                    <td className="py-3.5 px-4 text-right align-middle font-mono tabular-nums whitespace-nowrap">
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
                    </td>

                    {/* Sof Foyda + 40% Manager share */}
                    <td className="py-3.5 px-4 text-right align-middle whitespace-nowrap">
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
                            'text-[11px] font-mono tabular-nums mt-0.5',
                            isSuperAdmin ? 'text-slate-500' : 'text-neutral-400'
                          )}
                        >
                          40%: {formatUzbekCurrency(managerShare)}
                        </div>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 pl-3 pr-6 text-right align-middle whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => onEditService(srv)}
                            className={clsx(
                              'h-9 w-9 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
                              isSuperAdmin
                                ? 'text-amber-400 hover:bg-amber-500/15 hover:text-amber-300'
                                : 'text-amber-600 hover:bg-amber-50 hover:text-amber-800'
                            )}
                            title="Xizmat tarifini tahrirlash (Faqat Super Admin)"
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
                              'h-9 w-9 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer',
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
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
