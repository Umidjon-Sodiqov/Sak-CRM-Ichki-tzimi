import {
  Archive,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Download,
  Edit2,
  Eye,
  Lock,
  Phone,
  Plane,
  Plus,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import type { Client, Profile } from '../../types'
import { formatUzbekCurrency } from '../../lib/services'
import { calculateClientFinancials } from '../../lib/commission'
import { determineClientPartitionBlock, PARTITION_BLOCKS_META } from '../../lib/partitionManager'
import { canUserManageClient } from '../../lib/authAccessControl'
import { toSafeDate } from '../../lib/dateUtils'
import { TableSkeleton } from '../ui/Skeleton'
import { EmptyState, ErrorState } from '../ui/States'

interface ClientsDataViewProps {
  clients: Client[]
  paginatedClients: Client[]
  isLoading: boolean
  error: unknown
  onRetry: () => void
  viewMode: 'table' | 'cards'
  search: string
  scopeFilter: 'today' | 'pending' | 'all'
  userId: string
  userEmail?: string | null
  profile: Profile | null | undefined
  profiles?: Profile[]
  isSuperAdminOrAdmin: boolean
  selectedIds: string[]
  onToggleSelect: (id: string) => void
  onToggleSelectAll: () => void
  onClearSelection: () => void
  onBulkExportCsv: () => void
  onBulkArchive: () => void
  onBulkDelete: () => void
  onNavigateClient: (id: string) => void
  onNavigateArchive: () => void
  onOpenNewClient: () => void
  onOpenManagerProfile: (managerId?: string) => void
  onEditClient: (client: Client) => void
  onArchiveClient: (client: Client) => void
  onDeleteClient: (client: Client) => void
  currentPage: number
  totalPages: number
  pageSize: number
  totalItems: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}

function formatUzDateTime(dateStr?: string | null) {
  if (!dateStr) return '—'
  const d = toSafeDate(dateStr)
  if (!d) return '—'
  const monthsUz = [
    'yanvar',
    'fevral',
    'mart',
    'aprel',
    'may',
    'iyun',
    'iyul',
    'avgust',
    'sentabr',
    'oktabr',
    'noyabr',
    'dekabr',
  ]
  const day = d.getDate()
  const month = monthsUz[d.getMonth()]
  const year = d.getFullYear()
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${day}-${month}, ${year} · ${hours}:${minutes}`
}

export default function ClientsDataView({
  clients,
  paginatedClients,
  isLoading,
  error,
  onRetry,
  viewMode,
  search,
  scopeFilter,
  userId,
  userEmail,
  profile,
  profiles,
  isSuperAdminOrAdmin,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onClearSelection,
  onBulkExportCsv,
  onBulkArchive,
  onBulkDelete,
  onNavigateClient,
  onNavigateArchive,
  onOpenNewClient,
  onOpenManagerProfile,
  onEditClient,
  onArchiveClient,
  onDeleteClient,
  currentPage,
  totalPages,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: ClientsDataViewProps) {
  if (isLoading) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
        <TableSkeleton rows={8} cols={9} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs">
        <ErrorState message="Mijozlar ma'lumotlarini yuklashda xatolik yuz berdi" onRetry={onRetry} />
      </div>
    )
  }

  if (!clients.length) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-8 shadow-xs">
        <EmptyState
          icon={<Briefcase size={28} className="text-[#635BFF]" />}
          title={
            search
              ? 'Mijoz topilmadi'
              : scopeFilter === 'today'
              ? 'Bugun hali yangi ariza kiritilmagan'
              : "Hali bu bo'limda ariza mavjud emas"
          }
          description={
            search
              ? "Qidiruv so'zini yoki filtrlarni o'zgartirib ko'ring"
              : scopeFilter === 'today'
              ? "Kechagi arizalar Arxiv bo'limiga o'tkazilgan. Yangi ariza qo'shing!"
              : "Birinchi arizani qo'shing"
          }
          action={
            !search ? (
              <div className="flex items-center gap-2.5 justify-center flex-wrap">
                <button
                  type="button"
                  onClick={onOpenNewClient}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#635BFF] hover:bg-[#5249F5] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition-all cursor-pointer"
                >
                  <Plus size={15} />
                  <span>Yangi ariza qo'shish</span>
                </button>
                <button
                  type="button"
                  onClick={onNavigateArchive}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs sm:text-sm font-semibold text-[#151A35] dark:text-slate-200 hover:bg-slate-50 transition-all cursor-pointer"
                >
                  <Archive size={15} />
                  <span>Arxivni ko'rish</span>
                </button>
              </div>
            ) : undefined
          }
        />
      </div>
    )
  }

  const allOnPageSelected =
    paginatedClients.length > 0 && paginatedClients.every((c) => selectedIds.includes(c.id))

  return (
    <div className="space-y-3.5">
      {/* Bulk Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-2xl bg-[#151A35] dark:bg-indigo-950 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
            <span className="inline-flex items-center justify-center rounded-lg bg-[#635BFF] px-2.5 py-0.5 text-xs font-bold tabular-nums">
              {selectedIds.length}
            </span>
            <span>ta ariza tanlandi</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBulkExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Download size={13} />
              <span>Excel (CSV)</span>
            </button>
            <button
              type="button"
              onClick={onBulkArchive}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Archive size={13} />
              <span>Arxivga o'tkazish</span>
            </button>
            <button
              type="button"
              onClick={onBulkDelete}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Trash2 size={13} />
              <span>O'chirish</span>
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
              title="Tanlovni bekor qilish"
            >
              <X size={13} />
              <span>Bekor qilish</span>
            </button>
          </div>
        </div>
      )}

      {viewMode === 'cards' ? (
        /* Grid Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedClients.map((client) => {
            const isPending = client.status === 'pending' || client.payment_status === 'pending'
            const fin = calculateClientFinancials(client)
            const isFlight = client.service_type?.toLowerCase().includes('avia') || !!client.flight_details
            const isSim = client.service_type?.toLowerCase().includes('sim') || !!client.sim_details
            const isMyClient = client.assigned_to
              ? client.assigned_to === userId
              : client.created_by === userId
            const canManage = canUserManageClient(profile ?? null, client, userEmail)
            const blockKey = determineClientPartitionBlock(client.service_type, undefined, client.is_archived || false)
            const blockMeta = PARTITION_BLOCKS_META[blockKey]
            const isChecked = selectedIds.includes(client.id)
            const managerName =
              client.manager_name ||
              client.creator_name ||
              client.creator_profile?.full_name ||
              client.assigned_profile?.full_name ||
              profiles?.find((p) => p.id === client.assigned_to || p.id === client.created_by)?.full_name ||
              'Menejer'

            return (
              <div
                key={client.id}
                onClick={() => onNavigateClient(client.id)}
                className={clsx(
                  'rounded-2xl border p-4 cursor-pointer transition-all duration-200 space-y-3.5 group bg-white dark:bg-[#111827] hover:shadow-md',
                  isChecked
                    ? 'border-[#635BFF] ring-2 ring-[#635BFF]/20'
                    : isPending
                    ? 'border-amber-200/80 dark:border-amber-500/30 hover:border-amber-300'
                    : 'border-slate-200/80 dark:border-slate-800 hover:border-[#635BFF]/40'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleSelect(client.id)}
                      className="h-4 w-4 rounded border-slate-300 text-[#635BFF] focus:ring-[#635BFF] cursor-pointer flex-shrink-0"
                    />
                    <div
                      className={clsx(
                        'w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0',
                        isFlight
                          ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300'
                          : isSim
                          ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300'
                          : 'bg-indigo-100 text-[#5848F4] dark:bg-indigo-900/50 dark:text-indigo-300'
                      )}
                    >
                      {isFlight ? (
                        <Plane size={15} />
                      ) : isSim ? (
                        <Smartphone size={15} />
                      ) : (
                        (client.first_name || 'M').charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#151A35] dark:text-white group-hover:text-[#635BFF] truncate transition-colors">
                        {client.first_name} {client.last_name || ''}
                      </p>
                      <p className="text-xs font-mono text-[#78819B] dark:text-slate-400 flex items-center gap-1 mt-0.5">
                        <Phone size={11} />
                        <span>{client.phone || '—'}</span>
                      </p>
                    </div>
                  </div>

                  {isPending ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700/50 px-2.5 py-0.5 text-[11px] font-bold flex-shrink-0">
                      <Clock size={10} />
                      <span>Kutilmoqda</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/50 px-2.5 py-0.5 text-[11px] font-bold flex-shrink-0">
                      <CheckCircle2 size={10} />
                      <span>Bajarildi</span>
                    </span>
                  )}
                </div>

                {/* Service & Details */}
                <div className="space-y-1.5">
                  <span
                    className={clsx(
                      'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold',
                      blockMeta.bg,
                      blockMeta.color,
                      blockMeta.border
                    )}
                  >
                    {blockMeta.shortName}
                  </span>
                  <p className="text-xs font-semibold text-[#151A35] dark:text-slate-200 line-clamp-1">
                    {client.service_type || 'Xizmat'}
                  </p>
                </div>

                {/* Financial Row */}
                <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-[#F8F9FD] dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-3 text-xs">
                  <div>
                    <p className="text-[10px] text-[#78819B] dark:text-slate-400 font-semibold">KIRIM</p>
                    <p className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                      {formatUzbekCurrency(fin.revenue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#78819B] dark:text-slate-400 font-semibold">CHIQIM</p>
                    <p className="text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
                      {fin.cost > 0 ? `-${formatUzbekCurrency(fin.cost)}` : "0 so'm"}
                    </p>
                  </div>
                  <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700">
                    <p className="text-[10px] text-[#78819B] dark:text-slate-400 font-semibold">SOF FOYDA</p>
                    <p className="text-xs font-bold text-[#151A35] dark:text-white tabular-nums mt-0.5">
                      {isSuperAdminOrAdmin || isMyClient ? formatUzbekCurrency(fin.netProfit) : '—'}
                    </p>
                  </div>
                  <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700">
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">ULUSH (40%)</p>
                    <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                      {isSuperAdminOrAdmin || isMyClient ? `+${formatUzbekCurrency(fin.commission)}` : '—'}
                    </p>
                  </div>
                </div>

                {/* Footer Row */}
                <div
                  className="flex items-center justify-between gap-2 pt-1 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onOpenManagerProfile(client.assigned_to || client.created_by || undefined)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#4B5572] dark:text-slate-300 hover:text-[#635BFF] truncate cursor-pointer"
                  >
                    <User size={12} className="text-[#635BFF] shrink-0" />
                    <span className="truncate">{managerName}</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onNavigateClient(client.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#635BFF] hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer"
                      title="Ko'rish"
                    >
                      <Eye size={14} />
                    </button>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditClient(client)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#635BFF] hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer"
                          title="Tahrirlash (Kirim & Chiqim)"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onArchiveClient(client)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-slate-800 cursor-pointer"
                          title="Arxivga o'tkazish"
                        >
                          <Archive size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteClient(client)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 cursor-pointer"
                          title="O'chirish"
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* Data Table View */
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_24px_-12px_rgba(21,26,53,0.08)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1140px]">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-[#F8F9FD] dark:bg-slate-900/70 text-[11px] font-bold uppercase tracking-wider text-[#616A85] dark:text-slate-400">
                  <th className="py-3.5 pl-4 pr-2 w-10 text-left">
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      onChange={onToggleSelectAll}
                      className="h-4 w-4 rounded border-slate-300 text-[#635BFF] focus:ring-[#635BFF] cursor-pointer"
                      aria-label="Sahifadagi barchasini tanlash"
                    />
                  </th>
                  <th className="py-3.5 px-3 text-left">Mijoz (F.I.O)</th>
                  <th className="py-3.5 px-3 text-left">Telefon</th>
                  <th className="py-3.5 px-3 text-left">Xizmat & Detallar</th>
                  <th className="py-3.5 px-3 text-right">Kirim (To'lov)</th>
                  <th className="py-3.5 px-3 text-right">Chiqim</th>
                  <th className="py-3.5 px-3 text-right">Sof Foyda</th>
                  <th className="py-3.5 px-3 text-right">Ulush (40%)</th>
                  <th className="py-3.5 px-3 text-center">Status</th>
                  <th className="py-3.5 px-3 text-left">Mas'ul / Menejer</th>
                  <th className="py-3.5 px-3 text-left">Sana & Vaqt</th>
                  <th className="py-3.5 pl-3 pr-4 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedClients.map((client, idx) => {
                  const isPending = client.status === 'pending' || client.payment_status === 'pending'
                  const fin = calculateClientFinancials(client)
                  const isFlight = client.service_type?.toLowerCase().includes('avia') || !!client.flight_details
                  const isSim = client.service_type?.toLowerCase().includes('sim') || !!client.sim_details
                  const isMyClient = client.assigned_to
                    ? client.assigned_to === userId
                    : client.created_by === userId
                  const canManage = canUserManageClient(profile ?? null, client, userEmail)
                  const blockKey = determineClientPartitionBlock(client.service_type, undefined, client.is_archived || false)
                  const blockMeta = PARTITION_BLOCKS_META[blockKey]
                  const isChecked = selectedIds.includes(client.id)
                  const managerName =
                    client.manager_name ||
                    client.creator_name ||
                    client.creator_profile?.full_name ||
                    client.assigned_profile?.full_name ||
                    profiles?.find((p) => p.id === client.assigned_to || p.id === client.created_by)?.full_name ||
                    'Menejer'

                  return (
                    <tr
                      key={client.id}
                      onClick={() => onNavigateClient(client.id)}
                      className={clsx(
                        'transition-colors duration-150 cursor-pointer group',
                        isChecked
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/35'
                          : idx % 2 === 1
                          ? 'bg-[#FAFBFF] dark:bg-slate-900/30 hover:bg-indigo-50/40 dark:hover:bg-slate-800/60'
                          : 'bg-white dark:bg-[#111827] hover:bg-indigo-50/40 dark:hover:bg-slate-800/60'
                      )}
                    >
                      {/* Checkbox */}
                      <td className="py-3.5 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleSelect(client.id)}
                          className="h-4 w-4 rounded border-slate-300 text-[#635BFF] focus:ring-[#635BFF] cursor-pointer"
                        />
                      </td>

                      {/* Mijoz (F.I.O) */}
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5 min-w-[140px]">
                          <div
                            className={clsx(
                              'w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0',
                              isFlight
                                ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300'
                                : isSim
                                ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-300'
                                : 'bg-indigo-100 text-[#5848F4] dark:bg-indigo-900/60 dark:text-indigo-300'
                            )}
                          >
                            {isFlight ? (
                              <Plane size={13} />
                            ) : isSim ? (
                              <Smartphone size={13} />
                            ) : (
                              (client.first_name || 'M').charAt(0).toUpperCase()
                            )}
                          </div>
                          <span className="font-bold text-xs sm:text-sm text-[#151A35] dark:text-white group-hover:text-[#635BFF] transition-colors truncate max-w-[160px]">
                            {client.first_name} {client.last_name || ''}
                          </span>
                        </div>
                      </td>

                      {/* Telefon */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {client.phone ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[#4B5572] dark:text-slate-300">
                            <Phone size={11} className="text-[#9AA3BC]" />
                            {client.phone}
                          </span>
                        ) : (
                          <span className="text-xs text-[#9AA3BC]">—</span>
                        )}
                      </td>

                      {/* Xizmat & Detallar */}
                      <td className="py-3.5 px-3 max-w-[260px]">
                        <div className="space-y-1">
                          <span
                            className={clsx(
                              'inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold',
                              blockMeta.bg,
                              blockMeta.color,
                              blockMeta.border
                            )}
                          >
                            {blockMeta.shortName}
                          </span>
                          <p className="text-xs font-semibold text-[#151A35] dark:text-slate-200 truncate">
                            {client.service_type || 'Xizmat'}
                          </p>
                          {(client.flight_details?.iata_route || client.flight_details?.pnr) && (
                            <div className="flex flex-wrap items-center gap-1">
                              {client.flight_details.iata_route && (
                                <span className="inline-flex items-center gap-1 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 px-1.5 py-0.5 text-[10px] font-bold">
                                  <Plane size={10} />
                                  {client.flight_details.iata_route}
                                </span>
                              )}
                              {client.flight_details.pnr && (
                                <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                                  PNR: {client.flight_details.pnr}
                                </span>
                              )}
                            </div>
                          )}
                          {client.sim_details?.operator && (
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="inline-flex items-center gap-1 rounded bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 px-1.5 py-0.5 text-[10px] font-bold">
                                <Smartphone size={10} />
                                {client.sim_details.operator}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Kirim */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <span className="text-xs sm:text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {formatUzbekCurrency(fin.revenue)}
                        </span>
                      </td>

                      {/* Chiqim */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <span
                          className={clsx(
                            'text-xs font-bold tabular-nums',
                            fin.cost > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#78819B] dark:text-slate-400'
                          )}
                        >
                          {fin.cost > 0 ? `-${formatUzbekCurrency(fin.cost)}` : "0 so'm"}
                        </span>
                      </td>

                      {/* Sof Foyda */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        {isSuperAdminOrAdmin || isMyClient ? (
                          <span className="text-xs sm:text-sm font-bold text-[#151A35] dark:text-white tabular-nums">
                            {formatUzbekCurrency(fin.netProfit)}
                          </span>
                        ) : (
                          <span className="text-xs text-[#9AA3BC]" title="Faqat mas'ul menejer uchun">
                            —
                          </span>
                        )}
                      </td>

                      {/* Ulush (40%) */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        {isSuperAdminOrAdmin || isMyClient ? (
                          <span className="inline-flex items-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-700/40 px-2 py-0.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                            +{formatUzbekCurrency(fin.commission)}
                          </span>
                        ) : (
                          <span className="text-xs text-[#9AA3BC]" title="Faqat mas'ul menejer uchun">
                            —
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/90 dark:border-amber-700/50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            <Clock size={11} />
                            <span>Kutilmoqda</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/90 dark:border-emerald-700/50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 size={11} />
                            <span>Bajarildi</span>
                          </span>
                        )}
                      </td>

                      {/* Mas'ul / Menejer */}
                      <td className="py-3.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onOpenManagerProfile(client.assigned_to || client.created_by || undefined)}
                          className="text-xs font-semibold text-[#151A35] dark:text-slate-200 hover:text-[#635BFF] hover:underline truncate max-w-[140px] cursor-pointer"
                          title="Menejer profili va 40% ulushini ko'rish"
                        >
                          {managerName}
                        </button>
                      </td>

                      {/* Sana & Vaqt */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5572] dark:text-slate-300 tabular-nums">
                          <Calendar size={12} className="text-[#9AA3BC] shrink-0" />
                          <span>{formatUzDateTime(client.created_at)}</span>
                        </span>
                      </td>

                      {/* Amallar */}
                      <td className="py-3.5 pl-3 pr-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onNavigateClient(client.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#635BFF] hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Batafsil ko'rish"
                          >
                            <Eye size={14} />
                          </button>

                          {canManage ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditClient(client)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#635BFF] hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Arizani tahrirlash (Kirim & Chiqim)"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onArchiveClient(client)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Arxivga o'tkazish"
                              >
                                <Archive size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteClient(client)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="O'chirish"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          ) : (
                            <span
                              className="p-1.5 rounded-lg text-slate-300 dark:text-slate-600 cursor-default"
                              title="Faqat mas'ul menejer yoki administrator o'zgartira oladi"
                            >
                              <Lock size={13} />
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
        </div>
      )}

      {/* Pagination & Page Size Footer */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 flex-wrap text-xs text-[#616A85] dark:text-slate-400">
          <span>
            Jami: <strong className="text-[#151A35] dark:text-white tabular-nums">{totalItems}</strong> ta ariza
          </span>
          <span aria-hidden="true">·</span>
          <div className="flex items-center gap-1.5">
            <span>Sahifada:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FD] dark:bg-slate-800 px-2 py-1 text-xs font-bold text-[#151A35] dark:text-white"
            >
              <option value={10}>10 ta</option>
              <option value={20}>20 ta</option>
              <option value={50}>50 ta</option>
            </select>
          </div>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => onPageChange(1)}
              disabled={currentPage === 1}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              title="Birinchi sahifa"
            >
              <ChevronsLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              title="Oldingi sahifa"
            >
              <ChevronLeft size={14} />
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
              const isNear = Math.abs(page - currentPage) <= 1 || page === 1 || page === totalPages
              if (!isNear && totalPages > 6) {
                if (page === 2 || page === totalPages - 1) {
                  return (
                    <span key={page} className="px-1 text-xs text-slate-400 select-none">
                      …
                    </span>
                  )
                }
                return null
              }

              return (
                <button
                  key={page}
                  type="button"
                  onClick={() => onPageChange(page)}
                  className={clsx(
                    'min-w-[32px] h-8 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums',
                    page === currentPage
                      ? 'bg-[#635BFF] text-white shadow-xs'
                      : 'border border-slate-200 dark:border-slate-700 text-[#4B5572] dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  )}
                >
                  {page}
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage === totalPages}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              title="Keyingi sahifa"
            >
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(totalPages)}
              disabled={currentPage === totalPages}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              title="Oxirgi sahifa"
            >
              <ChevronsRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
