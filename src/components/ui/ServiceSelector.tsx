import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  Search, Plus, CheckCircle2, Smartphone, ShieldCheck,
  FileText, Car, Landmark, ChevronDown, ChevronUp,
  X, Layers, Sparkles
} from 'lucide-react'
import clsx from 'clsx'
import { ServiceDefinition, formatUzbekCurrency } from '../../lib/services'

interface ServiceSelectorProps {
  services: ServiceDefinition[]
  selectedServiceName: string
  onSelectService: (serviceName: string) => void
  onOpenAddModal?: () => void
  initialOpen?: boolean
  className?: string
}

export const ServiceSelector: React.FC<ServiceSelectorProps> = ({
  services,
  selectedServiceName,
  onSelectService,
  onOpenAddModal,
  initialOpen = true,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(initialOpen)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Keep catalog open if initialOpen is true
  useEffect(() => {
    if (initialOpen && !selectedServiceName) {
      setIsOpen(true)
    }
  }, [initialOpen, selectedServiceName])

  // Pure non-flight services for the general applications catalog
  const cleanServices = useMemo(() => {
    return services.filter(
      (s) => s.serviceKind !== 'flight' && s.id !== 'avia_bilet'
    )
  }, [services])

  // Current selected service object (null if no service has been selected yet)
  const currentService = useMemo(() => {
    if (!selectedServiceName) return null
    return (
      cleanServices.find(
        (s) => s.name.toLowerCase() === selectedServiceName.toLowerCase() || s.id === selectedServiceName
      ) || null
    )
  }, [cleanServices, selectedServiceName])

  // Extract unique categories (excluding flight)
  const categories = useMemo(() => {
    const cats = new Set<string>()
    cleanServices.forEach((s) => {
      if (s.category && !s.category.toLowerCase().includes('avia')) {
        cats.add(s.category)
      }
    })
    return ['all', ...Array.from(cats)]
  }, [cleanServices])

  // Filtered services based on search and category
  const filteredServices = useMemo(() => {
    return cleanServices.filter((srv) => {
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
  }, [cleanServices, searchQuery, selectedCategory])

  // Helper to get matching icon and accent color for service
  const getServiceStyle = (srv: ServiceDefinition) => {
    if (srv.serviceKind === 'sim' || srv.name.toLowerCase().includes('sim')) {
      return {
        icon: Smartphone,
        bg: 'bg-purple-50',
        border: 'border-purple-200',
        text: 'text-purple-700',
        badgeBg: 'bg-purple-100 text-purple-800',
        iconBg: 'bg-purple-500 text-white',
      }
    }
    if (
      srv.category?.toLowerCase().includes('avto') ||
      srv.name.toLowerCase().includes('tonirovka') ||
      srv.name.toLowerCase().includes('transport')
    ) {
      return {
        icon: Car,
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        text: 'text-amber-700',
        badgeBg: 'bg-amber-100 text-amber-800',
        iconBg: 'bg-amber-500 text-white',
      }
    }
    if (
      srv.category?.toLowerCase().includes("ma'lumotnoma") ||
      srv.name.toLowerCase().includes('sudlan') ||
      srv.name.toLowerCase().includes('narkologiya')
    ) {
      return {
        icon: ShieldCheck,
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        text: 'text-blue-700',
        badgeBg: 'bg-blue-100 text-blue-800',
        iconBg: 'bg-blue-600 text-white',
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
      }
    }
    return {
      icon: FileText,
      bg: 'bg-neutral-50',
      border: 'border-neutral-200',
      text: 'text-neutral-700',
      badgeBg: 'bg-neutral-100 text-neutral-800',
      iconBg: 'bg-neutral-600 text-white',
    }
  }

  // Quick pick popular services
  const quickPicks = useMemo(() => {
    const sud = cleanServices.find((s) => s.name.toLowerCase().includes('sudlanmagan'))
    const sim = cleanServices.find((s) => s.serviceKind === 'sim' || s.name.toLowerCase().includes('sim'))
    const nark = cleanServices.find((s) => s.name.toLowerCase().includes('narkologiya'))
    const tonirovka = cleanServices.find((s) => s.name.toLowerCase().includes('tonirovka'))
    const litsenziya = cleanServices.find((s) => s.name.toLowerCase().includes('litsenziya'))
    const bogcha = cleanServices.find((s) => s.name.toLowerCase().includes('bogcha') || s.name.toLowerCase().includes('maktabgacha'))

    const list = [sud, sim, tonirovka, nark, litsenziya, bogcha].filter(Boolean) as ServiceDefinition[]
    return list
  }, [cleanServices])

  // Focus search input when catalog opens
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus()
      }, 50)
    }
  }, [isOpen])

  // Close when clicking outside only if user already selected a service
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        if (selectedServiceName) {
          setIsOpen(false)
        }
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen, selectedServiceName])

  return (
    <div className={clsx('space-y-2.5', className)} ref={containerRef}>
      {/* Top Header Row */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-neutral-800 flex items-center gap-1.5">
          <Layers size={14} className="text-primary-600" />
          <span>Katalogdan xizmatni tanlang *</span>
        </label>

        {onOpenAddModal && (
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-700 hover:text-primary-800 bg-primary-50 hover:bg-primary-100 px-2.5 py-1 rounded-lg transition-all border border-primary-200 shadow-2xs hover:shadow-xs cursor-pointer"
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
          const isSel = qp.name.toLowerCase() === selectedServiceName?.toLowerCase()
          return (
            <button
              key={qp.id}
              type="button"
              onClick={() => {
                onSelectService(qp.name)
                setIsOpen(false)
              }}
              className={clsx(
                'text-xs font-semibold px-2.5 py-1 rounded-lg transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer',
                isSel
                  ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs scale-[1.02]'
                  : 'bg-white text-neutral-700 hover:bg-neutral-100 border-neutral-200'
              )}
            >
              {qp.serviceKind === 'sim' && <span>📱</span>}
              {qp.name.toLowerCase().includes('sudlan') && <span>🛡️</span>}
              {qp.name.toLowerCase().includes('narkologiya') && <span>🏥</span>}
              {qp.name.toLowerCase().includes('tonirovka') && <span>🚗</span>}
              {qp.name.toLowerCase().includes('litsenziya') && <span>📜</span>}
              {qp.name.toLowerCase().includes('bogcha') && <span>👶</span>}
              <span className="truncate max-w-[140px]">
                {qp.serviceKind === 'sim'
                  ? 'Sim karta'
                  : qp.name.length > 18
                  ? qp.name.substring(0, 18) + '...'
                  : qp.name}
              </span>
            </button>
          )
        })}
      </div>

      {/* Selected Service Card (Or Empty state prompt if none selected) */}
      {currentService ? (
        (() => {
          const style = getServiceStyle(currentService)
          const Icon = style.icon
          return (
            <div
              onClick={() => setIsOpen(!isOpen)}
              className={clsx(
                'relative p-3 rounded-2xl border transition-all cursor-pointer select-none bg-white shadow-2xs hover:shadow-xs flex items-center justify-between gap-3 group',
                isOpen
                  ? 'ring-2 ring-primary-500 border-primary-500 bg-primary-50/20'
                  : 'hover:border-primary-300 border-neutral-200'
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={clsx(
                    'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs transition-transform group-hover:scale-105',
                    style.iconBg
                  )}
                >
                  <Icon size={18} />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={clsx(
                        'text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider',
                        style.badgeBg
                      )}
                    >
                      {currentService.category || 'Xizmat'}
                    </span>
                    {currentService.isGov && (
                      <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded">
                        Davlat to'lovi
                      </span>
                    )}
                    {currentService.isDynamic && (
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                        Erkin narx
                      </span>
                    )}
                  </div>

                  <h4 className="text-sm font-bold text-neutral-900 truncate mt-0.5">
                    {currentService.name}
                  </h4>

                  {(currentService.chiqim > 0 || currentService.kirim > 0) && (
                    <p className="text-[11px] text-neutral-500 font-medium">
                      {currentService.chiqim > 0 && (
                        <span>
                          Boj (Chiqim):{' '}
                          <strong className="text-neutral-700">
                            {formatUzbekCurrency(currentService.chiqim)}
                          </strong>
                        </span>
                      )}
                      {currentService.chiqim > 0 && currentService.kirim > 0 && (
                        <span className="mx-1.5">•</span>
                      )}
                      {currentService.kirim > 0 && (
                        <span>
                          Mijoz to'lovi:{' '}
                          <strong className="text-emerald-700 font-bold">
                            {formatUzbekCurrency(currentService.kirim)}
                          </strong>
                        </span>
                      )}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-bold text-primary-600 bg-primary-50 px-2.5 py-1 rounded-lg group-hover:bg-primary-100 transition-colors hidden sm:inline-block">
                  {isOpen ? 'Katalogni yopish' : "Boshqa xizmat tanlash"}
                </span>
                <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-500 group-hover:text-neutral-800 transition-colors">
                  {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
              </div>
            </div>
          )
        })()
      ) : (
        <div
          onClick={() => setIsOpen(!isOpen)}
          className={clsx(
            'relative p-3.5 rounded-2xl border-2 border-dashed transition-all cursor-pointer select-none bg-neutral-50/70 hover:bg-neutral-50 flex items-center justify-between gap-3 group',
            isOpen
              ? 'ring-2 ring-primary-500 border-primary-500 bg-primary-50/20'
              : 'hover:border-primary-300 border-neutral-300'
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-neutral-200 text-neutral-600 flex items-center justify-center shrink-0">
              <Layers size={18} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-neutral-800">
                Xizmat hali tanlanmagan
              </h4>
              <p className="text-xs text-neutral-500 mt-0.5">
                Quyidagi katalogdan kerakli xizmat turini bosing
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-bold text-primary-600 bg-primary-50 px-2.5 py-1 rounded-lg group-hover:bg-primary-100 transition-colors">
              {isOpen ? 'Katalogni yopish' : 'Katalogdan tanlash'}
            </span>
            <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-500">
              {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </div>
          </div>
        </div>
      )}

      {/* Expanded Catalog & Search View */}
      {isOpen && (
        <div className="p-3.5 rounded-2xl bg-white border border-primary-200 shadow-xl space-y-3 animate-in fade-in zoom-in-95 duration-150">
          {/* Search Input */}
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              ref={searchInputRef}
              type="text"
              className="input pl-9 pr-8 text-xs bg-neutral-50 focus:bg-white transition-colors"
              placeholder="Xizmat nomini yoki kalit so'zni qidiring (masalan: sudlanmaganlik, tonirovka, sim, narkologiya)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 p-0.5 rounded cursor-pointer"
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
                'text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all shrink-0 cursor-pointer',
                selectedCategory === 'all'
                  ? 'bg-primary-600 text-white shadow-xs'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              )}
            >
              Barchasi ({cleanServices.length})
            </button>
            {categories
              .filter((c) => c !== 'all')
              .map((cat) => {
                const count = cleanServices.filter((s) => s.category === cat).length
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={clsx(
                      'text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all shrink-0 cursor-pointer',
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
          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1 -mr-1">
            {filteredServices.length === 0 ? (
              <div className="text-center py-6 text-neutral-400 text-xs">
                <p className="font-semibold text-neutral-600">
                  Qidiruv bo'yicha hech qanday xizmat topilmadi
                </p>
                <p className="text-[11px] mt-1">
                  Yangi maxsus xizmat qo'shish uchun yuqoridagi tugmadan foydalaning
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredServices.map((srv) => {
                  const isSelected =
                    srv.name.toLowerCase() === selectedServiceName?.toLowerCase()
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
                        'w-full text-left p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2 group cursor-pointer',
                        isSelected
                          ? 'bg-primary-50/70 border-primary-500 ring-1 ring-primary-500 shadow-xs'
                          : 'bg-white hover:bg-neutral-50/90 border-neutral-200/80 hover:border-neutral-300'
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={clsx(
                            'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 shadow-2xs',
                            isSelected
                              ? style.iconBg
                              : 'bg-neutral-100 text-neutral-600 group-hover:bg-primary-100 group-hover:text-primary-700 transition-colors'
                          )}
                        >
                          <Icon size={14} />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">
                              {srv.category || 'Xizmat'}
                            </span>
                            {srv.isCustom && (
                              <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1 py-0.2 rounded">
                                Yangi
                              </span>
                            )}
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
                              {srv.kirim > 0 && (
                                <span className="text-emerald-700 font-bold">
                                  {formatUzbekCurrency(srv.kirim)}
                                </span>
                              )}
                              {srv.chiqim > 0 && (
                                <span className="text-neutral-400 font-normal">
                                  {' '}
                                  (Boj: {formatUzbekCurrency(srv.chiqim)})
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <CheckCircle2
                          size={16}
                          className="text-primary-600 shrink-0 mt-0.5"
                        />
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
