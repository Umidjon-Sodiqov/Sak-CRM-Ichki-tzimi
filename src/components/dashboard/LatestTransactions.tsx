import { useMemo, useState } from 'react'
import {
  Search,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import type { Client, Payment, Profile } from '../../types'
import { toSafeTimeMs } from '../../lib/dateUtils'
import { formatUzbekCurrency } from '../../lib/services'
import { calculateClientFinancials } from '../../lib/commission'
import { isClientPaidRecord } from '../../hooks/useMonthlyFinancials'
import Modal from '../ui/Modal'
import { formatSafeDateTime } from './dashboardUtils'

interface LatestTransactionsProps {
  clients: Client[]
  payments: Payment[]
  profiles: Profile[]
  isLoading: boolean
}

type TxStatus = 'all' | 'paid' | 'pending' | 'cancelled'

interface UnifiedTransaction {
  id: string
  displayId: string
  clientId?: string | null
  clientName: string
  clientPhone?: string | null
  managerName: string
  serviceType: string
  amount: number
  cost: number
  netProfit: number
  commission40: number
  paymentMethod: string
  status: 'paid' | 'pending' | 'cancelled'
  dateStr: string
  timestamp: number
}

const STATUS_FILTERS: { id: TxStatus; label: string }[] = [
  { id: 'all', label: 'Barchasi' },
  { id: 'paid', label: "To'langan" },
  { id: 'pending', label: 'Kutilmoqda' },
  { id: 'cancelled', label: 'Bekor qilingan' },
]

export default function LatestTransactions({
  clients,
  payments,
  profiles,
  isLoading,
}: LatestTransactionsProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<TxStatus>('all')
  const [page, setPage] = useState(1)
  const [selectedTx, setSelectedTx] = useState<UnifiedTransaction | null>(null)
  const pageSize = 8

  const profileMap = useMemo(() => {
    const map = new Map<string, string>()
    profiles.forEach((p) => {
      if (p.id && p.full_name) map.set(p.id, p.full_name)
    })
    return map
  }, [profiles])

  const transactions = useMemo<UnifiedTransaction[]>(() => {
    const clientMap = new Map<string, Client>()
    clients.forEach((c) => {
      if (!c.deleted_at) clientMap.set(c.id, c)
    })

    const usedClientIds = new Set<string>()
    const rows: UnifiedTransaction[] = []

    // 1. Add real payment records first (linked to client metadata when present)
    payments
      .filter((p) => !p.deleted_at)
      .forEach((p) => {
        const linked = p.client_id ? clientMap.get(p.client_id) : undefined
        if (linked) usedClientIds.add(linked.id)

        const cName = linked
          ? `${linked.first_name || ''} ${linked.last_name || ''}`.trim()
          : p.client
          ? `${p.client.first_name || ''} ${p.client.last_name || ''}`.trim()
          : 'Mijoz'

        const managerName =
          linked?.manager_name ||
          linked?.creator_name ||
          (linked?.assigned_to ? profileMap.get(linked.assigned_to) : undefined) ||
          p.creator?.full_name ||
          (p.created_by ? profileMap.get(p.created_by) : undefined) ||
          'Menejer'

        const cost = Number(linked?.service_cost ?? 0) || 0
        const amount = Number(p.amount) || Number(linked?.service_price ?? linked?.amount ?? 0) || 0
        const netProfit = Math.max(0, amount - cost)
        const dateStr = p.payment_date || p.created_at

        rows.push({
          id: `pay_${p.id}`,
          displayId: `TRX-${p.id.slice(-6).toUpperCase()}`,
          clientId: p.client_id || linked?.id,
          clientName: cName || 'Mijoz',
          clientPhone: linked?.phone || null,
          managerName,
          serviceType: linked?.service_type || p.description || "Xizmat to'lovi",
          amount,
          cost,
          netProfit,
          commission40: Math.round(netProfit * 0.4),
          paymentMethod:
            p.payment_type === 'card'
              ? 'Plastik karta'
              : p.payment_type === 'transfer'
              ? "O'tkazma"
              : 'Naqd pul',
          status: p.payment_status === 'paid' ? 'paid' : 'pending',
          dateStr,
          timestamp: toSafeTimeMs(dateStr),
        })
      })

    // 2. Include clients that do not already have a separate payment record
    clientMap.forEach((c) => {
      if (usedClientIds.has(c.id)) return
      const fin = calculateClientFinancials(c)
      const isCancelled =
        c.status === 'inactive' || c.status === 'blocked' || c.status === 'expired'
      const isPaid = !isCancelled && isClientPaidRecord(c)
      const dateStr = c.cashier_confirmed_at || c.updated_at || c.created_at
      const managerName =
        c.manager_name ||
        c.creator_name ||
        (c.assigned_to ? profileMap.get(c.assigned_to) : undefined) ||
        (c.created_by ? profileMap.get(c.created_by) : undefined) ||
        'Menejer'

      rows.push({
        id: `cli_${c.id}`,
        displayId: `ORD-${c.id.slice(-6).toUpperCase()}`,
        clientId: c.id,
        clientName: `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Mijoz',
        clientPhone: c.phone || null,
        managerName,
        serviceType: c.service_type || 'Konsultatsiya',
        amount: fin.revenue,
        cost: fin.cost,
        netProfit: fin.netProfit,
        commission40: fin.commission,
        paymentMethod: isPaid ? 'Kassa orqali' : 'Kutilmoqda',
        status: isCancelled ? 'cancelled' : isPaid ? 'paid' : 'pending',
        dateStr,
        timestamp: toSafeTimeMs(dateStr),
      })
    })

    return rows.sort((a, b) => b.timestamp - a.timestamp)
  }, [clients, payments, profileMap])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false
      if (!q) return true
      return (
        tx.displayId.toLowerCase().includes(q) ||
        tx.clientName.toLowerCase().includes(q) ||
        tx.managerName.toLowerCase().includes(q) ||
        tx.serviceType.toLowerCase().includes(q)
      )
    })
  }, [transactions, search, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  const renderStatusBadge = (status: UnifiedTransaction['status']) => {
    if (status === 'paid') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 whitespace-nowrap">
          <CheckCircle2 size={12} />
          <span>To&apos;langan</span>
        </span>
      )
    }
    if (status === 'cancelled') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 whitespace-nowrap">
          <XCircle size={12} />
          <span>Bekor qilingan</span>
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 whitespace-nowrap">
        <Clock size={12} />
        <span>Kutilmoqda</span>
      </span>
    )
  }

  return (
    <section
      aria-label="So'nggi tranzaksiyalar"
      className="rounded-[16px] bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(21,26,53,0.06)] overflow-hidden"
    >
      {/* Header + Search + Status Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-5 py-4 border-b border-[#E7EAF3] dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-[#10B981] flex items-center justify-center shrink-0">
            <CreditCard size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#151A35] dark:text-white truncate">
              So&apos;nggi Tranzaksiyalar
            </h3>
            <p className="text-[11px] text-[#78819B] dark:text-slate-400">
              Jami {filtered.length} ta moliyaviy operatsiya
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Status segmented filter */}
          <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F6FC] dark:bg-slate-900 border border-[#E7EAF3] dark:border-slate-800">
            {STATUS_FILTERS.map((st) => {
              const active = statusFilter === st.id
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st.id)
                    setPage(1)
                  }}
                  className={clsx(
                    'px-2.5 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer',
                    active
                      ? 'bg-[#635BFF] text-white shadow-xs'
                      : 'text-[#5B647D] dark:text-slate-400 hover:text-[#151A35] dark:hover:text-white'
                  )}
                >
                  {st.label}
                </button>
              )
            })}
          </div>

          {/* Search */}
          <div className="relative w-full sm:w-64">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="ID, mijoz, menejer qidirish..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#E7EAF3] dark:border-slate-700 bg-[#F8F9FD] dark:bg-slate-900 text-xs text-[#151A35] dark:text-slate-100 placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/30"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="p-5 space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <div className="p-10 text-center text-xs text-[#78819B] dark:text-slate-400">
          Tanlangan mezonlar bo&apos;yicha tranzaksiya topilmadi
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7EAF3] dark:border-slate-800 bg-[#F8F9FD] dark:bg-slate-900/70 text-[11px] font-bold uppercase tracking-wider text-[#78819B] dark:text-slate-400">
                <th className="py-3 px-4">Tranzaksiya ID</th>
                <th className="py-3 px-4">Mijoz</th>
                <th className="py-3 px-4">Menejer</th>
                <th className="py-3 px-4">Xizmat turi</th>
                <th className="py-3 px-4 text-right">Summa</th>
                <th className="py-3 px-4 text-center">To&apos;lov holati</th>
                <th className="py-3 px-4 text-right">Sana</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F9] dark:divide-slate-800/80 text-xs">
              {paginated.map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() => setSelectedTx(tx)}
                  className="hover:bg-[#F8F9FD] dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <td className="py-3.5 px-4 font-mono font-semibold text-[#635BFF] whitespace-nowrap tabular-nums">
                    {tx.displayId}
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-bold text-[#151A35] dark:text-white truncate max-w-[180px]">
                      {tx.clientName}
                    </p>
                    {tx.clientPhone && (
                      <p className="text-[11px] text-[#78819B] dark:text-slate-400 font-mono">
                        {tx.clientPhone}
                      </p>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-[#5B647D] dark:text-slate-300 truncate max-w-[150px]">
                    {tx.managerName}
                  </td>
                  <td className="py-3.5 px-4 text-[#5B647D] dark:text-slate-300 truncate max-w-[210px]">
                    {tx.serviceType}
                  </td>
                  <td className="py-3.5 px-4 text-right font-extrabold text-[#151A35] dark:text-white tabular-nums whitespace-nowrap">
                    {formatUzbekCurrency(tx.amount)}
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    {renderStatusBadge(tx.status)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-[#78819B] dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {formatSafeDateTime(tx.dateStr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {filtered.length > pageSize && (
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-[#E7EAF3] dark:border-slate-800 text-xs text-[#78819B] dark:text-slate-400">
          <span className="tabular-nums">
            Sahifa {safePage} / {totalPages} · Jami {filtered.length} ta
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-[#E7EAF3] dark:border-slate-700 hover:bg-[#F4F6FC] dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              aria-label="Oldingi sahifa"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-[#E7EAF3] dark:border-slate-700 hover:bg-[#F4F6FC] dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              aria-label="Keyingi sahifa"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Transaction Details Modal */}
      <Modal
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title={`Tranzaksiya tafsilotlari · ${selectedTx?.displayId || ''}`}
      >
        {selectedTx && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E7EAF3] dark:border-slate-800">
              <div>
                <p className="text-xs text-[#78819B] dark:text-slate-400">Mijoz</p>
                <p className="font-bold text-[#151A35] dark:text-white">{selectedTx.clientName}</p>
              </div>
              {renderStatusBadge(selectedTx.status)}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[#78819B] dark:text-slate-400">Menejer</p>
                <p className="font-semibold text-[#151A35] dark:text-white mt-0.5">
                  {selectedTx.managerName}
                </p>
              </div>
              <div>
                <p className="text-[#78819B] dark:text-slate-400">To&apos;lov usuli</p>
                <p className="font-semibold text-[#151A35] dark:text-white mt-0.5">
                  {selectedTx.paymentMethod}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[#78819B] dark:text-slate-400">Xizmat turi</p>
                <p className="font-semibold text-[#151A35] dark:text-white mt-0.5">
                  {selectedTx.serviceType}
                </p>
              </div>
              <div>
                <p className="text-[#78819B] dark:text-slate-400">Summa (Kirim)</p>
                <p className="font-extrabold text-[#10B981] tabular-nums mt-0.5">
                  {formatUzbekCurrency(selectedTx.amount)}
                </p>
              </div>
              <div>
                <p className="text-[#78819B] dark:text-slate-400">Tannarx (Chiqim)</p>
                <p className="font-bold text-[#EF4444] tabular-nums mt-0.5">
                  {formatUzbekCurrency(selectedTx.cost)}
                </p>
              </div>
              <div>
                <p className="text-[#78819B] dark:text-slate-400">Sof foyda</p>
                <p className="font-extrabold text-[#635BFF] tabular-nums mt-0.5">
                  {formatUzbekCurrency(selectedTx.netProfit)}
                </p>
              </div>
              <div>
                <p className="text-[#78819B] dark:text-slate-400">Menejer ulushi (40%)</p>
                <p className="font-extrabold text-[#8B5CF6] tabular-nums mt-0.5">
                  {formatUzbekCurrency(selectedTx.commission40)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#E7EAF3] dark:border-slate-800 text-xs">
              <span className="text-[#78819B] dark:text-slate-400 tabular-nums">
                Sana: {formatSafeDateTime(selectedTx.dateStr)}
              </span>
              {selectedTx.clientId && (
                <Link
                  to={`/clients/${selectedTx.clientId}`}
                  onClick={() => setSelectedTx(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#635BFF] text-white font-semibold hover:bg-[#5249F5] transition-colors"
                >
                  <span>Mijoz kartasi</span>
                  <ExternalLink size={12} />
                </Link>
              )}
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
