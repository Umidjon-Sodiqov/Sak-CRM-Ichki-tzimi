import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  Search, Plus, CheckCircle2, Plane, Smartphone, ShieldCheck,
  FileText, Car, Landmark, Sparkles, ChevronDown, ChevronUp,
  X, Layers, Tag
} from 'lucide-react'
import clsx from 'clsx'
import { ServiceDefinition, formatUzbekCurrency } from '../../lib/services'

interface ServiceSelectorProps {
  services: ServiceDefinition[]
  selectedServiceName: string
  onSelectService: (serviceName: string) => void
  onOpenAddModal?: () => void
  className?: string
}

export const ServiceSelector: React.FC<ServiceSelectorProps> = ({
  services,
  selectedServiceName,
  onSelectService,
  onOpenAddModal,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Current selected service object
  const currentService = useMemo(() => {
    return services.find(
      (s) => s.name.toLowerCase() === selectedServiceName.toLowerCase() || s.id === selectedServiceName
    ) || services[0]
  }, [services, selectedServiceName])

  // Extract unique categories
  const categories = useMemo(() => {
    const cats = new Set<string>()
    services.forEach((s) => {
      if (s.category) cats.add(s.category)
    })
    return ['all', ...Array.from(cats)]
  }, [services])

  // Filtered services based on search and category
  const filteredServices = useMemo(() => {
    return services.filter((srv) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        srv.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        srv.category?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (srv.description && srv.description.toLowerCase().includes(searchQuery.toLowerCase()))

      const matchesCat =
        selectedCategory === 'all' ||
        srv.category === selectedCategory ||
        (selectedCategory === 'gov' && srv.isGov)

      return matchesSearch && matchesCat
    })
  }, [services, searchQuery, selectedCategory])

  // Helper to get matching icon and accent color for service
  const getServiceStyle = (srv: ServiceDefinition) => {
    if (srv.serviceKind === 'flight' || srv.name.toLowerCase().includes('avia') || srv.category?.toLowerCase().includes('avia')) {
      return {
        icon: Plane,
        bg: 'bg-sky-50',
        border: 'border-sky-200',
        text: 'text-sky-700',
        badgeBg: 'bg-sky-100 text-sky-800',
        iconBg: 'bg-sky-500 text-white',
        activeRing: 'ring-sky-400 border-sky-400',
      }
    }
    if (srv.serviceKind === 'sim' || srv.name.toLowerCase().includes('sim')) {
      return {
        icon: Smartphone,
        bg: 'bg-purple-50',
        border: 'border-purple-200',
        text: 'text-purple-700',
        badgeBg: 'bg-purple-100 text-purple-800',
        iconBg: 'bg-purple-500 text-white',
        activeRing: 'ring-purple-400 border-purple-400',
      }
    }
    if (srv.category?.toLowerCase().includes('avto') || srv.name.toLowerCase().includes('tonirovka') || srv.name.toLowerCase().includes('transport')) {
      return {
        icon: Car,
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        text: 'text-amber-700',
        badgeBg: 'bg-amber-100 text-amber-800',
        iconBg: 'bg-amber-500 text-white',
        activeRing: 'ring-amber-400 border-amber-400',
      }
    }
    if (srv.category?.toLowerCase().includes('ma\'lumotnoma') || srv.name.toLowerCase().includes('sudlan')) {
      return {
        icon: ShieldCheck,
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        text: 'text-blue-700',
        badgeBg: 'bg-blue-100 text-blue-800',
        iconBg: 'bg-blue-600 text-white',
        activeRing: 'ring-blue-400 border-blue-400',
      }
    }
    if (srv.isGov) {
      return {
        icon: Landmark,
        bg: 'bg-emerald-50',
        border: 'border-emerald-200',
        text: 'text-emerald-700',
        badgeBg: 'bg-emerald-100 text-emerald-800',
        iconBg: 'bg-emerald-600 text-white',
        activeRing: 'ring-emerald-400 border-emerald-400',
      }
    }
    return {
      icon: FileText,
      bg: 'bg-neutral-50',
      border: 'border-neutral-200',
      text: 'text-neutral-700',
      badgeBg: 'bg-neutral-100 text-neutral-800',
      iconBg: 'bg-neutral-600 text-white',
      activeRing: 'ring-neutral-400 border-neutral-400',
    }
  }

  // Quick pick featured services for 1-click selection
  const quickPicks = useMemo(() => {
    const flight = services.find((s) => s.serviceKind === 'flight' || s.name.toLowerCase().includes('avia'))
    const sim = services.find((s) => s.serviceKind === 'sim' || s.name.toLowerCase().includes('sim'))
    const sud = services.find((s) => s.name.toLowerCase().includes('sudlanmagan'))
    const tonirovka = services.find((s) => s.name.toLowerCase().includes('tonirovka'))
    const litsenziya = services.find((s) => s.name.toLowerCase().includes('litsenziya'))

    const list = [flight, sim, sud, tonirovka, litsenziya].filter(Boolean) as ServiceDefinition[]
    return list
  }, [services])

  // Focus search when catalog opens
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus()
      }, 50)
    }
  }, [isOpen])

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  const curStyle = currentService ? getServiceStyle(currentService) : getServiceStyle(services[0])
  const CurIcon = curStyle.icon

  return (
    <div className={clsx('space-y-2.5', className)} ref={containerRef}>
      {/* Top Header Row */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-neutral-800 flex items-center gap-1.5">
          <Layers size={14} className="text-primary-600" />
          <span>Xizmat turini tanlang *</span>
        </label>

        {onOpenAddModal && (
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-700 hover:text-primary-800 bg-primary-50 hover:bg-primary-100 px-2.5 py-1 rounded-lg transition-all border border-primary-200 shadow-2xs hover:shadow-xs"
          >
            <Plus size={13} />
            <span>Yangi xizmat qo'shish</span>
          </button>
        )}
      </div>

      {/* Quick Picks Action Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider shrink-0 mr-0.5">
          Tezkor:
        </span>
        {quickPicks.map((qp) => {
          const isSel = qp.name.toLowerCase() === selectedServiceName.toLowerCase()
          return (
            <button
              key={qp.id}
              type="button"
              onClick={() => {
                onSelectService(qp.name)
                setIsOpen(false)
              }}
              className={clsx(
                'text-xs font-semibold px-2.5 py-1 rounded-lg transition-all flex items-center gap-1.5 shrink-0 border',
                isSel
                  ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs scale-[1.02]'
                  : 'bg-white text-neutral-700 hover:bg-neutral-100 border-neutral-200'
              )}
            >
              {qp.serviceKind === 'flight' && <span>✈️</span>}
              {qp.serviceKind === 'sim' && <span>📱</span>}
              {qp.name.toLowerCase().includes('sudlan') && <span>🛡️</span>}
              {qp.name.toLowerCase().includes('tonirovka') && <span>🚗</span>}
              {qp.name.toLowerCase().includes('litsenziya') && <span>📜</span>}
              <span className="truncate max-w-[140px]">
                {qp.serviceKind === 'flight'
                  ? 'Avia bilet'
                  : qp.serviceKind === 'sim'
                  ? 'Sim karta'
                  : qp.name.length > 18
                  ? qp.name.substring(0, 18) + '...'
                  : qp.name}
              </span>
            </button>
          )
        })}
      </div>

      {/* Active Selected Service Display Card (Clickable to expand / change) */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className={clsx(
          'relative p-3 rounded-xl border transition-all cursor-pointer select-none bg-white shadow-2xs hover:shadow-xs flex items-center justify-between gap-3 group',
          isOpen ? 'ring-2 ring-primary-500 border-primary-500 bg-primary-50/20' : 'hover:border-primary-300 border-neutral-200'
        )}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs transition-transform group-hover:scale-105', curStyle.iconBg)}>
            <CurIcon size={18} />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={clsx('text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider', curStyle.badgeBg)}>
                {currentService?.category || 'Xizmat'}
              </span>
              {currentService?.isGov && (
                <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded">
                  Davlat to'lovi
                </span>
              )}
              {currentService?.isDynamic && (
                <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                  Erkin narx
                </span>
              )}
            </div>

            <h4 className="text-sm font-bold text-neutral-900 truncate mt-0.5">
              {currentService?.name || selectedServiceName}
            </h4>

            {currentService && (currentService.chiqim > 0 || currentService.kirim > 0) && (
              <p className="text-[11px] text-neutral-500 font-medium">
                {currentService.chiqim > 0 && <span>Boj (Chiqim): <strong className="text-neutral-700">{formatUzbekCurrency(currentService.chiqim)}</strong></span>}
                {currentService.chiqim > 0 && currentService.kirim > 0 && <span className="mx-1.5">•</span>}
                {currentService.kirim > 0 && <span>Mijoz to'lovi: <strong className="text-emerald-700 font-bold">{formatUzbekCurrency(currentService.kirim)}</strong></span>}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold text-primary-600 bg-primary-50 px-2.5 py-1 rounded-lg group-hover:bg-primary-100 transition-colors hidden sm:inline-block">
            {isOpen ? 'Yopish' : 'Boshqasini tanlash'}
          </span>
          <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-500 group-hover:text-neutral-800 transition-colors">
            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </div>
        </div>
      </div>

      {/* Expanded Catalog & Search Dropdown */}
      {isOpen && (
        <div className="p-3.5 rounded-2xl bg-white border border-primary-200 shadow-xl space-y-3 animate-in fade-in zoom-in-95 duration-150">
          {/* Search Input */}
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              ref={searchInputRef}
              type="text"
              className="input pl-9 pr-8 text-xs bg-neutral-50 focus:bg-white transition-colors"
              placeholder="Xizmat nomini yoki kalit so'zni qidiring (masalan: tonirovka, sudlanmaganlik, avia)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 p-0.5 rounded"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Category Filter Badges */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={clsx(
                'text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all shrink-0',
                selectedCategory === 'all'
                  ? 'bg-primary-600 text-white shadow-xs'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              )}
            >
              Barchasi ({services.length})
            </button>
            {categories
              .filter((c) => c !== 'all')
              .map((cat) => {
                const count = services.filter((s) => s.category === cat).length
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={clsx(
                      'text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all shrink-0',
                      selectedCategory === cat
                        ? 'bg-primary-600 text-white shadow-xs'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                    )}
                  >
                    {cat} ({count})
                  </button>
                )
              })}
          </div>

          {/* Services List / Grid */}
          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 -mr-1">
            {filteredServices.length === 0 ? (
              <div className="text-center py-6 text-neutral-400 text-xs">
                <p className="font-semibold text-neutral-600">Qidiruv bo'yicha hech qanday xizmat topilmadi</p>
                <p className="text-[11px] mt-1">Yangi maxsus xizmat qo'shish uchun yuqoridagi tugmadan foydalaning</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredServices.map((srv) => {
                  const isSelected = srv.name.toLowerCase() === selectedServiceName.toLowerCase()
                  const style = getServiceStyle(srv)
                  const Icon = style.icon

                  return (
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() => {
                        onSelectService(srv.name)
                        setIsOpen(false)
                      }}
                      className={clsx(
                        'w-full text-left p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2 group',
                        isSelected
                          ? 'bg-primary-50/70 border-primary-500 ring-1 ring-primary-500 shadow-xs'
                          : 'bg-white hover:bg-neutral-50/90 border-neutral-200/80 hover:border-neutral-300'
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className={clsx('w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 shadow-2xs', isSelected ? style.iconBg : 'bg-neutral-100 text-neutral-600 group-hover:bg-primary-100 group-hover:text-primary-700 transition-colors')}>
                          <Icon size={14} />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">
                              {srv.category || 'Xizmat'}
                            </span>
                            {srv.isGov && (
                              <span className="text-[9px] font-bold bg-blue-100 text-blue-800 px-1 py-0.2 rounded">
                                Davlat
                              </span>
                            )}
                          </div>
                          <h5 className="text-xs font-bold text-neutral-900 leading-snug line-clamp-2 mt-0.5">
                            {srv.name}
                          </h5>
                          {(srv.chiqim > 0 || srv.kirim > 0) && (
                            <p className="text-[10px] font-medium text-neutral-500 mt-1">
                              {srv.kirim > 0 && <span className="text-emerald-700 font-bold">{formatUzbekCurrency(srv.kirim)}</span>}
                              {srv.chiqim > 0 && <span className="text-neutral-400 font-normal"> (Boj: {formatUzbekCurrency(srv.chiqim)})</span>}
                            </p>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <CheckCircle2 size={16} className="text-primary-600 shrink-0 mt-0.5" />
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
