import { useEffect, useRef, useState } from 'react'
import {
  Briefcase,
  Building2,
  Calendar,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit2,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  Lock,
  Plane,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import type { Client, Profile } from '../../types'
import { formatUzbekCurrency } from '../../lib/services'
import { calculateClientFinancials } from '../../lib/commission'
import { determineClientPartitionBlock } from '../../lib/partitionManager'
import { canUserManageClient } from '../../lib/authAccessControl'
import { toSafeDate } from '../../lib/dateUtils'
import type { ClientsScopeFilter, ClientsSortBy } from './ClientsFilterToolbar'

export type ApplicationDisplayStatusKey =
  | 'created'
  | 'review'
  | 'awaiting_payment'
  | 'completed'
  | 'cancelled'

export interface ApplicationStatusMeta {
  key: ApplicationDisplayStatusKey
  label: string
  badgeClass: string
  icon: 'sparkles' | 'refresh' | 'clock' | 'check' | 'x'
}

export interface ServiceCategoryMeta {
  label: string
  badgeClass: string
  icon: 'car' | 'plane' | 'hotel' | 'visa' | 'shield' | 'sim' | 'file'
}

/**
 * Maps an existing Firestore Client document onto one of the 5 visual CRM application statuses
 * without modifying any underlying status values, workflow transition rules, or permissions.
 */
export function resolveApplicationStatusMeta(client: Client): ApplicationStatusMeta {
  const status = (client.status || '').toLowerCase()
  const stage = (client.workflow_stage || '').toLowerCase()
  const pay = (client.payment_status || '').toLowerCase()

  if (status === 'blocked' || status === 'inactive' || status === 'expired') {
    return {
      key: 'cancelled',
      label: 'Bekor qilingan',
      badgeClass:
        'bg-[#441933]/90 border border-[#C63D72]/65 text-[#FF85B1]',
      icon: 'x',
    }
  }

  if (
    stage === 'completed' ||
    status === 'completed' ||
    pay === 'paid' ||
    pay === 'completed'
  ) {
    return {
      key: 'completed',
      label: 'Yakunlandi',
      badgeClass:
        'bg-[#0D3A37]/90 border border-[#1E8D74]/70 text-[#4AF0BA]',
      icon: 'check',
    }
  }

  if (stage === 'review' || status === 'active') {
    return {
      key: 'review',
      label: "Ko'rib chiqilmoqda",
      badgeClass:
        'bg-[#102E63]/90 border border-[#3378E8]/70 text-[#7EC7FF]',
      icon: 'refresh',
    }
  }

  if (stage === 'created') {
    return {
      key: 'created',
      label: 'Yaratildi',
      badgeClass:
        'bg-[#2C1F66]/90 border border-[#7761F0]/70 text-[#C8BCFF]',
      icon: 'sparkles',
    }
  }

  return {
    key: 'awaiting_payment',
    label: "To'lov kutilmoqda",
    badgeClass:
      'bg-[#3F2C19]/90 border border-[#C3842B]/70 text-[#FFC464]',
    icon: 'clock',
  }
}

/**
 * Resolves a compact service category badge & icon from an application's existing service_type.
 */
export function resolveServiceCategoryMeta(client: Client): ServiceCategoryMeta {
  const raw = (client.service_type || '').toLowerCase()

  if (raw.includes('avia') || raw.includes('chipta') || raw.includes('reys') || client.flight_details) {
    return {
      label: 'Aviabilet',
      badgeClass: 'bg-[#2C2468]/90 border border-[#6E5CEB]/65 text-[#C3B8FF]',
      icon: 'plane',
    }
  }
  if (raw.includes('viza') || raw.includes('visa') || raw.includes('elchixona')) {
    return {
      label: 'Viza xizmati',
      badgeClass: 'bg-[#0F3C3B]/90 border border-[#239382]/65 text-[#5CF0C8]',
      icon: 'visa',
    }
  }
  if (raw.includes('mehmonxona') || raw.includes('hotel') || raw.includes('turpaket') || raw.includes('sayohat paketi')) {
    return {
      label: 'Mehmonxona',
      badgeClass: 'bg-[#133168]/90 border border-[#3B7CEB]/65 text-[#8BCBFF]',
      icon: 'hotel',
    }
  }
  if (raw.includes("sug'urta") || raw.includes('sugurta') || raw.includes('osago') || raw.includes('kasko')) {
    return {
      label: "Sug'urta",
      badgeClass: 'bg-[#461E4A]/90 border border-[#B94EC2]/65 text-[#F4A0FF]',
      icon: 'shield',
    }
  }
  if (raw.includes('sim') || client.sim_details) {
    return {
      label: 'SIM karta',
      badgeClass: 'bg-[#2C205C]/90 border border-[#7E57EB]/65 text-[#D1B8FF]',
      icon: 'sim',
    }
  }
  const block = client.partition_block || determineClientPartitionBlock(client.service_type, undefined, false)
  if (
    block === 'transport_services' ||
    raw.includes('avto') ||
    raw.includes('transport') ||
    raw.includes('tonirovka') ||
    raw.includes("yo'l")
  ) {
    return {
      label: 'Avtotransport',
      badgeClass: 'bg-[#42321C]/90 border border-[#B88935]/65 text-[#FFD27D]',
      icon: 'car',
    }
  }

  return {
    label: 'Davlat xizmati',
    badgeClass: 'bg-[#172B5E]/90 border border-[#456CD1]/65 text-[#A7C4FF]',
    icon: 'file',
  }
}

const SHORT_MONTHS_UZ = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyn',
  'iyl',
  'avg',
  'sen',
  'okt',
  'noy',
  'dek',
]

export function formatCompactUzDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—'
  const d = toSafeDate(dateStr)
  if (!d) return '—'
  const day = d.getDate()
  const month = SHORT_MONTHS_UZ[d.getMonth()]
  const year = d.getFullYear()
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${day}-${month}, ${year} · ${hours}:${minutes}`
}

/**
 * Generates compact pagination buttons with ellipses (e.g., [1, 2, 3, 4, 5, '...', 33]).
 */
export function getPaginationRange(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis', totalPages]
  }
  if (currentPage >= totalPages - 3) {
    return [1, 'ellipsis', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
  }
  return [1, 'ellipsis', currentPage - 1, currentPage, currentPage + 1, 'ellipsis', totalPages]
}

const AVATAR_GRADIENTS = [
  'from-[#8B6DFF] to-[#635BFF] shadow-[0_4px_12px_-2px_rgba(99,91,255,0.55)]',
  'from-[#4F8DFF] to-[#2B67F6] shadow-[0_4px_12px_-2px_rgba(43,103,246,0.55)]',
  'from-[#F59E0B] to-[#D97706] shadow-[0_4px_12px_-2px_rgba(245,158,11,0.5)]',
  'from-[#7C5CFF] to-[#5B3DF5] shadow-[0_4px_12px_-2px_rgba(124,92,255,0.55)]',
  'from-[#3B82F6] to-[#2563EB] shadow-[0_4px_12px_-2px_rgba(59,130,246,0.55)]',
  'from-[#10B981] to-[#059669] shadow-[0_4px_12px_-2px_rgba(16,185,129,0.5)]',
]

function getAvatarGradient(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length]
}

function StatusIcon({ type }: { type: ApplicationStatusMeta['icon'] }) {
  switch (type) {
    case 'sparkles':
      return <Sparkles size={11} className="shrink-0" />
    case 'refresh':
      return <RefreshCw size={10} className="shrink-0" />
    case 'clock':
      return <Clock size={11} className="shrink-0" />
    case 'check':
      return <Check size={11} className="shrink-0 stroke-[2.6]" />
    case 'x':
      return <X size={11} className="shrink-0 stroke-[2.5]" />
  }
}

function ServiceIcon({ type }: { type: ServiceCategoryMeta['icon'] }) {
  switch (type) {
    case 'car':
      return <Car size={10} className="shrink-0" />
    case 'plane':
      return <Plane size={10} className="shrink-0" />
    case 'hotel':
      return <Building2 size={10} className="shrink-0" />
    case 'visa':
      return <FileCheck2 size={10} className="shrink-0" />
    case 'shield':
      return <Shield size={10} className="shrink-0" />
    case 'sim':
      return <Smartphone size={10} className="shrink-0" />
    case 'file':
      return <FileText size={10} className="shrink-0" />
  }
}

export interface WinterApplicationsTableProps {
  clients: Client[]
  paginatedClients: Client[]
  isLoading: boolean
  isFetching: boolean
  error: unknown
  onRetry: () => void
  search: string
  onSearchChange: (val: string) => void
  scopeFilter: ClientsScopeFilter
  onScopeChange: (scope: ClientsScopeFilter) => void
  statusFilter: string
  onStatusFilterChange: (val: string) => void
  dateFilter: string
  onDateFilterChange: (val: string) => void
  sortBy: ClientsSortBy
  onSortByChange: (val: ClientsSortBy) => void
  onExportCsv: () => void
  userId: string
  userEmail?: string | null
  profile: Profile | null | undefined
  profiles?: Profile[]
  isSuperAdminOrAdmin: boolean
  onNavigateClient: (id: string) => void
  onNavigateArchive: () => void
  onOpenNewClient: () => void
  onOpenManagerProfile: (managerId?: string) => void
  onEditClient: (client: Client) => void
  onDeleteClient: (client: Client) => void
  currentPage: number
  totalPages: number
  pageSize: number
  totalItems: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
  /** Whether seasonal winter pine/snow accents are active */
  showWinterDecorations?: boolean
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

const STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Barcha statuslar' },
  { value: 'created', label: 'Yaratildi' },
  { value: 'review', label: "Ko'rib chiqilmoqda" },
  { value: 'awaiting_payment', label: "To'lov kutilmoqda" },
  { value: 'completed', label: 'Yakunlandi' },
  { value: 'cancelled', label: 'Bekor qilingan' },
]

export default function WinterApplicationsTable({
  clients,
  paginatedClients,
  isLoading,
  isFetching,
  error,
  onRetry,
  search,
  onSearchChange,
  scopeFilter,
  onScopeChange,
  statusFilter,
  onStatusFilterChange,
  dateFilter,
  onDateFilterChange,
  sortBy,
  onSortByChange,
  onExportCsv,
  userId,
  userEmail,
  profile,
  profiles,
  isSuperAdminOrAdmin,
  onNavigateClient,
  onNavigateArchive,
  onOpenNewClient,
  onOpenManagerProfile,
  onEditClient,
  onDeleteClient,
  currentPage,
  totalPages,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  showWinterDecorations = true,
}: WinterApplicationsTableProps) {
  const [filterOpen, setFilterOpen] = useState(false)
  const [dateOpen, setDateOpen] = useState(false)
  const filterPopoverRef = useRef<HTMLDivElement>(null)
  const datePopoverRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (filterOpen && filterPopoverRef.current && !filterPopoverRef.current.contains(target)) {
        setFilterOpen(false)
      }
      if (dateOpen && datePopoverRef.current && !datePopoverRef.current.contains(target)) {
        setDateOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [filterOpen, dateOpen])

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (scopeFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0)

  const resolveManagerName = (client: Client) =>
    client.manager_name ||
    client.creator_name ||
    client.creator_profile?.full_name ||
    client.assigned_profile?.full_name ||
    profiles?.find((p) => p.id === client.assigned_to || p.id === client.created_by)?.full_name ||
    'Menejer'

  const resolveServiceDetail = (client: Client) => {
    const parts: string[] = []
    if (client.service_type) parts.push(client.service_type)
    if (client.flight_details?.iata_route) parts.push(client.flight_details.iata_route)
    if (client.flight_details?.pnr) parts.push(`PNR: ${client.flight_details.pnr}`)
    if (client.sim_details?.operator) parts.push(client.sim_details.operator)
    if (client.notes && !parts.length) parts.push(client.notes)
    return parts.join(' · ') || 'Xizmat'
  }

  const pageRange = getPaginationRange(currentPage, totalPages)

  const handleSetTodayDate = () => {
    const now = new Date()
    const y = now.getFullYear()
    const m = String(now.getMonth() + 1).padStart(2, '0')
    const d = String(now.getDate()).padStart(2, '0')
    onDateFilterChange(`${y}-${m}-${d}`)
    setDateOpen(false)
  }

  const handleSetYesterdayDate = () => {
    const d = new Date()
    d.setDate(d.getDate() - 1)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    onDateFilterChange(`${y}-${m}-${day}`)
    setDateOpen(false)
  }

  return (
    <section
      data-testid="winter-applications-section"
      className="relative rounded-[22px] border border-[#2D4788]/75 bg-gradient-to-b from-[#07122D] via-[#0B193D] to-[#081331] shadow-[0_24px_60px_-20px_rgba(3,9,28,0.85)]"
    >
      {/* Subtle midnight-blue ambient top & bottom glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 rounded-[22px] overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse 65% 40% at 50% 0%, rgba(99, 91, 255, 0.16), transparent 70%), radial-gradient(ellipse 60% 35% at 50% 100%, rgba(56, 130, 246, 0.14), transparent 70%)',
        }}
      />

      {/* Subtle seasonal corner pine trees & bottom snow contour (strictly pointer-events-none) */}
      {showWinterDecorations && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 rounded-[22px] overflow-hidden z-0"
        >
          <img
            src="/assets/winter/trees/pine-left.png"
            alt=""
            referrerPolicy="no-referrer"
            className="hidden sm:block absolute -left-5 -bottom-4 w-[110px] lg:w-[138px] h-auto object-contain opacity-65"
          />
          <img
            src="/assets/winter/trees/pine-right.png"
            alt=""
            referrerPolicy="no-referrer"
            className="hidden sm:block absolute -right-5 -bottom-4 w-[110px] lg:w-[138px] h-auto object-contain opacity-65"
          />
          <img
            src="/assets/winter/decorations/snow-bottom.png"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-x-0 bottom-0 w-full h-[26px] object-cover object-top opacity-30 mix-blend-screen"
          />
        </div>
      )}

      {/* Main Content Container */}
      <div className="relative z-10 p-3.5 sm:p-5 space-y-4">
        {/* 1. Compact Winter Page Header */}
        <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Left: Document Icon + Title + Count Badge */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7E6DFF] to-[#5B48F5] flex items-center justify-center text-white shadow-[0_6px_18px_-4px_rgba(99,91,255,0.7)] shrink-0">
              <FileText size={18} />
            </div>
            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
              <h2 className="font-display text-lg sm:text-[19px] font-bold text-white tracking-tight whitespace-nowrap">
                Arizalar ro&apos;yxati
              </h2>
              <span
                data-testid="applications-total-badge"
                className="inline-flex items-center rounded-full bg-[#243978]/90 border border-[#5270C8]/50 px-3 py-0.5 text-xs font-semibold text-[#D9E6FF] tabular-nums whitespace-nowrap"
              >
                {totalItems} ta ariza
              </span>
            </div>
          </div>

          {/* Right: Search Input + Filter Button + Date Filter Button + Excel Button */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[210px] sm:w-[270px] lg:w-[285px]">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8EA6DB]"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Mijoz, xizmat yoki telefon bo'yicha qidirish..."
                aria-label="Mijoz, xizmat yoki telefon bo'yicha qidirish"
                className="w-full h-9 rounded-xl bg-[#0D1B42]/90 border border-[#324D94]/75 pl-9 pr-8 text-xs text-white placeholder:text-[#8CA3D6] focus:outline-none focus:border-[#7B6EFF] focus:ring-2 focus:ring-[#7B6EFF]/25 transition-all"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Qidiruvni tozalash"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8EA6DB] hover:text-white transition-colors cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Filter Popover Button */}
            <div className="relative" ref={filterPopoverRef}>
              <button
                type="button"
                onClick={() => {
                  setFilterOpen((v) => !v)
                  setDateOpen(false)
                }}
                className={clsx(
                  'h-9 inline-flex items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                  filterOpen || activeFilterCount > 0
                    ? 'bg-[#1D2F6E] border-[#6E6BFF]/80 text-white shadow-[0_4px_14px_-4px_rgba(99,91,255,0.5)]'
                    : 'bg-[#10204C]/90 hover:bg-[#162A61] border-[#35529C]/75 text-[#E4EDFF]'
                )}
              >
                <Filter size={13} className="text-[#A8BCFF]" />
                <span>Filtr</span>
                {activeFilterCount > 0 && (
                  <span className="ml-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#6E63FF] text-[10px] font-bold text-white tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {filterOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-[#0D1A3E]/95 backdrop-blur-xl border border-[#35529C]/80 p-3.5 shadow-[0_20px_50px_-10px_rgba(2,6,22,0.9)] z-30 space-y-3">
                  <div>
                    <p className="text-[11px] font-semibold text-[#95ACDF] mb-1.5">Ko&apos;lam</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'today', label: 'Bugun' },
                          { id: 'pending', label: 'Kutilmoqda' },
                          { id: 'all', label: 'Barchasi' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onScopeChange(opt.id)}
                          className={clsx(
                            'rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer',
                            scopeFilter === opt.id
                              ? 'bg-[#635BFF] text-white'
                              : 'bg-[#142557] text-[#C2D3F8] hover:bg-[#1B316E]'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#95ACDF] mb-1.5">
                      Ariza statusi
                    </label>
                    <select
                      value={statusFilter}
                      onChange={(e) => onStatusFilterChange(e.target.value)}
                      className="w-full rounded-xl bg-[#091433] border border-[#324D94] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#7B6EFF]"
                    >
                      {STATUS_FILTER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value} className="bg-[#0B1738] text-white">
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#95ACDF] mb-1.5">
                      Saralash
                    </label>
                    <select
                      value={sortBy}
                      onChange={(e) => onSortByChange(e.target.value as ClientsSortBy)}
                      className="w-full rounded-xl bg-[#091433] border border-[#324D94] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#7B6EFF]"
                    >
                      <option value="newest" className="bg-[#0B1738] text-white">
                        Eng yangi
                      </option>
                      <option value="oldest" className="bg-[#0B1738] text-white">
                        Eng eski
                      </option>
                      <option value="amount_desc" className="bg-[#0B1738] text-white">
                        Kirim: katta → kichik
                      </option>
                      <option value="amount_asc" className="bg-[#0B1738] text-white">
                        Kirim: kichik → katta
                      </option>
                    </select>
                  </div>

                  <div className="pt-2 border-t border-[#263D7A]/70 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        onScopeChange('all')
                        onStatusFilterChange('all')
                        onSortByChange('newest')
                        onDateFilterChange('')
                      }}
                      className="text-[11px] font-semibold text-[#9AB3EA] hover:text-white cursor-pointer"
                    >
                      Tozalash
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterOpen(false)}
                      className="rounded-lg bg-[#635BFF] hover:bg-[#544BF0] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Qo&apos;llash
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Date Filter Popover Button */}
            <div className="relative" ref={datePopoverRef}>
              <button
                type="button"
                onClick={() => {
                  setDateOpen((v) => !v)
                  setFilterOpen(false)
                }}
                className={clsx(
                  'h-9 inline-flex items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                  dateOpen || dateFilter
                    ? 'bg-[#1D2F6E] border-[#6E6BFF]/80 text-white shadow-[0_4px_14px_-4px_rgba(99,91,255,0.5)]'
                    : 'bg-[#10204C]/90 hover:bg-[#162A61] border-[#35529C]/75 text-[#E4EDFF]'
                )}
              >
                <Calendar size={13} className="text-[#A8BCFF]" />
                <span>{dateFilter || 'Sana'}</span>
                {dateFilter && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label="Sana filtrini tozalash"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDateFilterChange('')
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.stopPropagation()
                        onDateFilterChange('')
                      }
                    }}
                    className="ml-0.5 rounded-full hover:bg-white/15 p-0.5"
                  >
                    <X size={11} />
                  </span>
                )}
              </button>

              {dateOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-[#0D1A3E]/95 backdrop-blur-xl border border-[#35529C]/80 p-3.5 shadow-[0_20px_50px_-10px_rgba(2,6,22,0.9)] z-30 space-y-2.5">
                  <label className="block text-[11px] font-semibold text-[#95ACDF]">
                    Sana bo&apos;yicha tanlash
                  </label>
                  <input
                    type="date"
                    value={dateFilter}
                    onChange={(e) => {
                      onDateFilterChange(e.target.value)
                      setDateOpen(false)
                    }}
                    className="w-full rounded-xl bg-[#091433] border border-[#324D94] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#7B6EFF] [color-scheme:dark]"
                  />
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={handleSetTodayDate}
                      className="rounded-lg bg-[#142557] hover:bg-[#1B316E] px-2 py-1.5 text-[11px] font-semibold text-[#C8D7FB] cursor-pointer"
                    >
                      Bugun
                    </button>
                    <button
                      type="button"
                      onClick={handleSetYesterdayDate}
                      className="rounded-lg bg-[#142557] hover:bg-[#1B316E] px-2 py-1.5 text-[11px] font-semibold text-[#C8D7FB] cursor-pointer"
                    >
                      Kecha
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDateFilterChange('')
                        setDateOpen(false)
                      }}
                      className="rounded-lg bg-[#142557] hover:bg-[#1B316E] px-2 py-1.5 text-[11px] font-semibold text-[#C8D7FB] cursor-pointer"
                    >
                      Barchasi
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Excel Export Button */}
            <button
              type="button"
              onClick={onExportCsv}
              disabled={!clients.length}
              className="h-9 inline-flex items-center gap-1.5 rounded-xl bg-[#10204C]/90 hover:bg-[#162A61] border border-[#35529C]/75 px-3.5 text-xs font-semibold text-[#E4EDFF] transition-all cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
              title="Excel (CSV) formatida yuklab olish"
            >
              <Download size={13} className="text-[#A8BCFF]" />
              <span>Excel</span>
            </button>

            {isFetching && !isLoading && (
              <RefreshCw size={14} className="animate-spin text-[#8DA6E0] ml-0.5 shrink-0" />
            )}
          </div>
        </header>

        {/* 2. Loading / Error / Empty / Data Area */}
        {isLoading ? (
          <div className="rounded-2xl border border-[#2A4485]/75 bg-[#0C193E]/70 p-4 space-y-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-14 rounded-xl bg-[#132556]/60 animate-pulse border border-[#243B75]/40"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/35 bg-[#1B1330]/80 p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-rose-200">
              Mijozlar ma&apos;lumotlarini yuklashda xatolik yuz berdi
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#534AF0] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Qayta urinish</span>
            </button>
          </div>
        ) : !clients.length ? (
          <div className="rounded-2xl border border-[#2A4485]/75 bg-[#0C193E]/75 px-6 py-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#1A2D66] border border-[#3857A6]/60 flex items-center justify-center text-[#94A8FF] mx-auto">
              <Briefcase size={22} />
            </div>
            <h3 className="text-base font-bold text-white">
              {search
                ? 'Ariza topilmadi'
                : scopeFilter === 'today'
                ? 'Bugun hali yangi ariza kiritilmagan'
                : "Hali bu bo'limda ariza mavjud emas"}
            </h3>
            <p className="text-xs text-[#9BB2E2] max-w-md mx-auto">
              {search
                ? "Qidiruv so'zini yoki filtrlarni o'zgartirib ko'ring."
                : scopeFilter === 'today'
                ? "Barcha faol arizalarni ko'rish uchun Filtr orqali Barchasi rejimiga o'ting yoki yangi ariza qo'shing."
                : "Yangi mijoz arizasini qo'shing."}
            </p>
            <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
              {scopeFilter === 'today' && !search && (
                <button
                  type="button"
                  onClick={() => onScopeChange('all')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#15285D] hover:bg-[#1D3578] border border-[#3B5BB0]/70 px-4 py-2 text-xs font-semibold text-[#DBE7FF] transition-colors cursor-pointer"
                >
                  <span>Barcha arizalarni ko&apos;rish</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenNewClient}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#534AF0] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(99,91,255,0.7)] transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Yangi ariza qo&apos;shish</span>
              </button>
              <button
                type="button"
                onClick={onNavigateArchive}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#10204C] hover:bg-[#172C66] border border-[#35529C]/75 px-4 py-2 text-xs font-semibold text-[#D4E2FF] transition-colors cursor-pointer"
              >
                <span>Arxivni ko&apos;rish</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* DESKTOP & TABLET FULL-WIDTH TABLE (No checkbox column, zero horizontal scrolling at desktop) */}
            <div className="hidden md:block rounded-2xl border border-[#2D488A]/80 bg-[#0A1638]/85 backdrop-blur-md overflow-hidden shadow-[inset_0_1px_0_rgba(147,197,253,0.12)]">
              <table
                data-testid="winter-applications-table"
                className="w-full table-fixed border-collapse"
              >
                <thead>
                  <tr className="border-b border-[#284282]/80 bg-[#0E1E4A]/90 text-[11px] font-semibold text-[#A5B9E8]">
                    <th className="py-3 pl-3.5 pr-2 text-left w-[12%] xl:w-[10.5%]">Mijoz (F.I.O)</th>
                    <th className="py-3 px-2 text-left w-[12%] xl:w-[10%]">Telefon</th>
                    <th className="py-3 px-2 text-left w-[17%] xl:w-[14%]">Xizmat &amp; Detallar</th>
                    <th className="py-3 px-2 text-right w-[10%] xl:w-[8.5%]">Kirim (to&apos;lov)</th>
                    <th className="hidden xl:table-cell py-3 px-2 text-right w-[8%]">Chiqim</th>
                    <th className="py-3 px-2 text-right w-[9.5%] xl:w-[7.5%]">Sof foyda</th>
                    <th className="py-3 px-2 text-center w-[10%] xl:w-[8.5%]">Ulush (40%)</th>
                    <th className="py-3 px-2 text-center w-[11%] xl:w-[9.5%]">Status</th>
                    <th className="py-3 px-2 text-left w-[10%] xl:w-[8.5%]">Mas&apos;ul / Menejer</th>
                    <th className="hidden xl:table-cell py-3 px-2 text-left w-[8.5%]">Sana &amp; Vaqt</th>
                    <th className="py-3 pl-1.5 pr-3.5 text-right w-[8.5%] xl:w-[6.5%]">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#20366E]/75">
                  {paginatedClients.map((client) => {
                    const fin = calculateClientFinancials(client)
                    const statusMeta = resolveApplicationStatusMeta(client)
                    const categoryMeta = resolveServiceCategoryMeta(client)
                    const fullName = `${client.first_name || ''} ${client.last_name || ''}`.trim() || 'Mijoz'
                    const initial = fullName.charAt(0).toUpperCase()
                    const serviceDetail = resolveServiceDetail(client)
                    const managerName = resolveManagerName(client)
                    const isMyClient = client.assigned_to
                      ? client.assigned_to === userId
                      : client.created_by === userId
                    const canViewProfit = isSuperAdminOrAdmin || isMyClient
                    const canManage = canUserManageClient(profile ?? null, client, userEmail)
                    const dateText = formatCompactUzDateTime(client.created_at)

                    return (
                      <tr
                        key={client.id}
                        onClick={() => onNavigateClient(client.id)}
                        className="group bg-[#0B1739]/60 hover:bg-[#132559]/85 transition-colors duration-150 cursor-pointer"
                      >
                        {/* 1. Mijoz (F.I.O) */}
                        <td className="py-2.5 pl-3.5 pr-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={clsx(
                                'w-7 h-7 rounded-lg bg-gradient-to-br flex items-center justify-center text-white text-xs font-bold shrink-0',
                                getAvatarGradient(fullName)
                              )}
                            >
                              {initial}
                            </span>
                            <span
                              title={fullName}
                              className="text-[12px] font-bold text-white group-hover:text-[#B2C2FF] transition-colors truncate"
                            >
                              {fullName}
                            </span>
                          </div>
                        </td>

                        {/* 2. Telefon */}
                        <td className="py-2.5 px-2">
                          <span
                            title={client.phone || 'Kiritilmagan'}
                            className="block text-[11px] font-mono font-medium text-[#C8D7FA] tabular-nums truncate"
                          >
                            {client.phone || '—'}
                          </span>
                        </td>

                        {/* 3. Xizmat & Detallar */}
                        <td className="py-2.5 px-2">
                          <div className="min-w-0 space-y-0.5">
                            <span
                              className={clsx(
                                'inline-flex items-center gap-1 rounded-full px-2 py-[1px] text-[10px] font-bold leading-tight max-w-full',
                                categoryMeta.badgeClass
                              )}
                            >
                              <ServiceIcon type={categoryMeta.icon} />
                              <span className="truncate">{categoryMeta.label}</span>
                            </span>
                            <p
                              title={serviceDetail}
                              className="text-[11px] text-[#A2B6E4] truncate leading-snug"
                            >
                              {serviceDetail}
                            </p>
                          </div>
                        </td>

                        {/* 4. Kirim (To'lov) */}
                        <td className="py-2.5 px-2 text-right">
                          <span
                            title={formatUzbekCurrency(fin.revenue)}
                            className="block text-[11.5px] font-bold text-[#35E3A3] tabular-nums truncate"
                          >
                            {formatUzbekCurrency(fin.revenue)}
                          </span>
                        </td>

                        {/* 5. Chiqim */}
                        <td className="hidden xl:table-cell py-2.5 px-2 text-right">
                          <span
                            title={fin.cost > 0 ? `-${formatUzbekCurrency(fin.cost)}` : "0 so'm"}
                            className={clsx(
                              'block text-[11.5px] font-bold tabular-nums truncate',
                              fin.cost > 0 ? 'text-[#FF739B]' : 'text-[#7F95C8]'
                            )}
                          >
                            {fin.cost > 0 ? `-${formatUzbekCurrency(fin.cost)}` : "0 so'm"}
                          </span>
                        </td>

                        {/* 6. Sof foyda */}
                        <td className="py-2.5 px-2 text-right">
                          {canViewProfit ? (
                            <span
                              title={formatUzbekCurrency(fin.netProfit)}
                              className="block text-[11.5px] font-bold text-white tabular-nums truncate"
                            >
                              {formatUzbekCurrency(fin.netProfit)}
                            </span>
                          ) : (
                            <span
                              className="text-[11px] text-[#788EC0]"
                              title="Faqat mas'ul menejer uchun"
                            >
                              —
                            </span>
                          )}
                        </td>

                        {/* 7. Ulush (40%) */}
                        <td className="py-2.5 px-1.5 text-center">
                          {canViewProfit ? (
                            <span
                              title={`+${formatUzbekCurrency(fin.commission)}`}
                              className="inline-flex items-center justify-center max-w-full rounded-full bg-[#103840]/90 border border-[#1E7A6F]/70 px-2 py-0.5 text-[10.5px] font-bold text-[#49F2B9] tabular-nums truncate"
                            >
                              +{formatUzbekCurrency(fin.commission)}
                            </span>
                          ) : (
                            <span
                              className="text-[11px] text-[#788EC0]"
                              title="Faqat mas'ul menejer uchun"
                            >
                              —
                            </span>
                          )}
                        </td>

                        {/* 8. Status */}
                        <td className="py-2.5 px-1.5 text-center">
                          <span
                            title={statusMeta.label}
                            className={clsx(
                              'inline-flex items-center justify-center gap-1 max-w-full rounded-full px-2 py-0.5 text-[10.5px] font-bold truncate',
                              statusMeta.badgeClass
                            )}
                          >
                            <StatusIcon type={statusMeta.icon} />
                            <span className="truncate">{statusMeta.label}</span>
                          </span>
                        </td>

                        {/* 9. Mas'ul / Menejer */}
                        <td
                          className="py-2.5 px-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onOpenManagerProfile(client.assigned_to || client.created_by || undefined)
                            }
                            title={`${managerName} — profil va 40% ulush`}
                            className="inline-flex items-center gap-1.5 max-w-full text-[11px] font-medium text-[#DCE6FF] hover:text-[#98ACFF] transition-colors cursor-pointer"
                          >
                            <User size={11} className="text-[#8CA4DB] shrink-0" />
                            <span className="truncate">{managerName}</span>
                          </button>
                        </td>

                        {/* 10. Sana & Vaqt */}
                        <td className="hidden xl:table-cell py-2.5 px-2">
                          <span
                            title={dateText}
                            className="inline-flex items-center gap-1 max-w-full text-[10.5px] font-medium text-[#B8C9EE] tabular-nums"
                          >
                            <Calendar size={11} className="text-[#7E96CC] shrink-0" />
                            <span className="truncate">{dateText}</span>
                          </span>
                        </td>

                        {/* 11. Amallar */}
                        <td
                          className="py-2.5 pl-1 pr-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onNavigateClient(client.id)}
                              title="Batafsil ko'rish"
                              aria-label="Batafsil ko'rish"
                              className="w-6 h-6 rounded-lg bg-[#15285A]/90 border border-[#34519A]/70 text-[#B8CBFA] hover:text-white hover:bg-[#1E3778] hover:border-[#6A83F5] flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Eye size={12} />
                            </button>

                            {canManage ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEditClient(client)}
                                  title="Arizani tahrirlash"
                                  aria-label="Arizani tahrirlash"
                                  className="w-6 h-6 rounded-lg bg-[#15285A]/90 border border-[#34519A]/70 text-[#B8CBFA] hover:text-white hover:bg-[#1E3778] hover:border-[#6A83F5] flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Edit2 size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteClient(client)}
                                  title="O'chirish"
                                  aria-label="O'chirish"
                                  className="w-6 h-6 rounded-lg bg-[#15285A]/90 border border-[#34519A]/70 text-[#B8CBFA] hover:text-[#FF85AC] hover:bg-[#3A1735] hover:border-[#C23F6E] flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            ) : (
                              <span
                                title="Faqat mas'ul menejer yoki administrator o'zgartira oladi"
                                className="w-6 h-6 rounded-lg bg-[#101F47]/70 border border-[#263C74]/60 text-[#677CB0] flex items-center justify-center"
                              >
                                <Lock size={11} />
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

            {/* MOBILE STRUCTURED APPLICATION CARD LAYOUT (< md) */}
            <div className="md:hidden space-y-3" data-testid="winter-applications-mobile-cards">
              {paginatedClients.map((client) => {
                const fin = calculateClientFinancials(client)
                const statusMeta = resolveApplicationStatusMeta(client)
                const categoryMeta = resolveServiceCategoryMeta(client)
                const fullName = `${client.first_name || ''} ${client.last_name || ''}`.trim() || 'Mijoz'
                const initial = fullName.charAt(0).toUpperCase()
                const serviceDetail = resolveServiceDetail(client)
                const managerName = resolveManagerName(client)
                const isMyClient = client.assigned_to
                  ? client.assigned_to === userId
                  : client.created_by === userId
                const canViewProfit = isSuperAdminOrAdmin || isMyClient
                const canManage = canUserManageClient(profile ?? null, client, userEmail)
                const dateText = formatCompactUzDateTime(client.created_at)

                return (
                  <article
                    key={client.id}
                    onClick={() => onNavigateClient(client.id)}
                    className="rounded-2xl border border-[#2D488A]/80 bg-[#0B1739]/90 p-3.5 space-y-3 cursor-pointer active:scale-[0.995] transition-transform"
                  >
                    {/* Top: Avatar + Name + Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={clsx(
                            'w-9 h-9 rounded-xl bg-gradient-to-br flex items-center justify-center text-white text-sm font-bold shrink-0',
                            getAvatarGradient(fullName)
                          )}
                        >
                          {initial}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">{fullName}</p>
                          <p className="text-xs font-mono text-[#B7C9F2] tabular-nums truncate">
                            {client.phone || '—'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={clsx(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold shrink-0',
                          statusMeta.badgeClass
                        )}
                      >
                        <StatusIcon type={statusMeta.icon} />
                        <span>{statusMeta.label}</span>
                      </span>
                    </div>

                    {/* Service & details */}
                    <div className="space-y-1">
                      <span
                        className={clsx(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                          categoryMeta.badgeClass
                        )}
                      >
                        <ServiceIcon type={categoryMeta.icon} />
                        <span>{categoryMeta.label}</span>
                      </span>
                      <p className="text-xs text-[#A5B8E6] line-clamp-2">{serviceDetail}</p>
                    </div>

                    {/* Financials 2x2 Grid */}
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#08122E]/90 border border-[#223970]/75 p-2.5">
                      <div>
                        <p className="text-[10px] text-[#8399CC] font-semibold">Kirim (to&apos;lov)</p>
                        <p className="text-xs font-bold text-[#35E3A3] tabular-nums mt-0.5">
                          {formatUzbekCurrency(fin.revenue)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#8399CC] font-semibold">Chiqim</p>
                        <p className="text-xs font-bold text-[#FF739B] tabular-nums mt-0.5">
                          {fin.cost > 0 ? `-${formatUzbekCurrency(fin.cost)}` : "0 so'm"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#8399CC] font-semibold">Sof foyda</p>
                        <p className="text-xs font-bold text-white tabular-nums mt-0.5">
                          {canViewProfit ? formatUzbekCurrency(fin.netProfit) : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#8399CC] font-semibold">Ulush (40%)</p>
                        <p className="text-xs font-bold text-[#49F2B9] tabular-nums mt-0.5">
                          {canViewProfit ? `+${formatUzbekCurrency(fin.commission)}` : '—'}
                        </p>
                      </div>
                    </div>

                    {/* Bottom: Manager + Date + Action buttons */}
                    <div
                      className="flex items-center justify-between gap-2 pt-1 border-t border-[#1F346B]/80"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenManagerProfile(client.assigned_to || client.created_by || undefined)
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DCE6FF] hover:text-[#98ACFF] truncate max-w-full cursor-pointer"
                        >
                          <User size={11} className="text-[#8CA4DB] shrink-0" />
                          <span className="truncate">{managerName}</span>
                        </button>
                        <p className="flex items-center gap-1 text-[10.5px] text-[#9EB3E3] tabular-nums">
                          <Calendar size={10} className="shrink-0" />
                          <span>{dateText}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onNavigateClient(client.id)}
                          title="Batafsil ko'rish"
                          aria-label="Batafsil ko'rish"
                          className="w-8 h-8 rounded-lg bg-[#15285A] border border-[#34519A] text-[#C8D8FC] flex items-center justify-center"
                        >
                          <Eye size={14} />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditClient(client)}
                              title="Arizani tahrirlash"
                              aria-label="Arizani tahrirlash"
                              className="w-8 h-8 rounded-lg bg-[#15285A] border border-[#34519A] text-[#C8D8FC] flex items-center justify-center"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteClient(client)}
                              title="O'chirish"
                              aria-label="O'chirish"
                              className="w-8 h-8 rounded-lg bg-[#15285A] border border-[#34519A] text-[#FF85AC] flex items-center justify-center"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}

        {/* 3. Dark Rounded Pagination Panel */}
        <footer
          data-testid="winter-applications-pagination"
          className="rounded-2xl border border-[#2C4686]/80 bg-[#0D1A3F]/90 backdrop-blur-md px-4 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 flex-wrap text-xs text-[#A3B6E4]">
            <span>
              Jami: <strong className="text-white font-bold tabular-nums">{totalItems}</strong> ta ariza
            </span>
            <span aria-hidden="true" className="text-[#4F68A8]">
              ·
            </span>
            <div className="flex items-center gap-2">
              <label htmlFor="winter-page-size-select" className="text-[#A3B6E4]">
                Sahifada:
              </label>
              <select
                id="winter-page-size-select"
                value={pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
                className="h-8 rounded-xl bg-[#112250] border border-[#35529C]/80 px-2.5 text-xs font-bold text-white focus:outline-none focus:border-[#7B6EFF] cursor-pointer"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size} className="bg-[#0B1738] text-white">
                    {size} ta
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              aria-label="Oldingi sahifa"
              title="Oldingi sahifa"
              className="w-8 h-8 rounded-xl bg-[#132454] border border-[#324D94]/80 text-[#C6D6FB] hover:text-white hover:bg-[#1B316E] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft size={14} />
            </button>

            {pageRange.map((item, idx) =>
              item === 'ellipsis' ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="px-1.5 text-xs font-bold text-[#7C93C9] select-none"
                >
                  ...
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => onPageChange(item)}
                  aria-current={item === currentPage ? 'page' : undefined}
                  className={clsx(
                    'min-w-[32px] h-8 px-2 rounded-xl text-xs font-bold tabular-nums transition-all cursor-pointer',
                    item === currentPage
                      ? 'bg-gradient-to-b from-[#8575FF] to-[#635BFF] text-white shadow-[0_6px_16px_-4px_rgba(99,91,255,0.85)]'
                      : 'bg-[#132454]/85 border border-[#2C4686]/75 text-[#C3D4FA] hover:text-white hover:bg-[#1C3372]'
                  )}
                >
                  {item}
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage >= totalPages}
              aria-label="Keyingi sahifa"
              title="Keyingi sahifa"
              className="w-8 h-8 rounded-xl bg-[#132454] border border-[#324D94]/80 text-[#C6D6FB] hover:text-white hover:bg-[#1B316E] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </footer>
      </div>
    </section>
  )
}
