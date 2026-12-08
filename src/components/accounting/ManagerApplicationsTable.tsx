import { useMemo, useState, useEffect } from 'react'
import { Search, User, ChevronLeft, ChevronRight, Plane } from 'lucide-react'
import { format } from 'date-fns'
import type { Client } from '../../types'
import { formatUzbekCurrency } from '../../lib/services'
import { toSafeDate } from '../managers/managerTypes'
import clsx from 'clsx'

type EnrichedClient = Client & {
  calculatedCommission: number
  calculatedProfit: number
}

interface ManagerApplicationsTableProps {
  clients: EnrichedClient[]
  isLoading?: boolean
}

const PAGE_SIZE = 12

export default function ManagerApplicationsTable({
  clients,
  isLoading = false,
}: ManagerApplicationsTableProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'pending' | 'active'>('all')
  const [page, setPage] = useState(1)

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase()
    return clients.filter((c) => {
      if (statusFilter !== 'all') {
        const isPaid = c.payment_status === 'paid' || c.status === 'completed'
        if (statusFilter === 'completed' && !isPaid) return false
        if (statusFilter === 'pending' && isPaid) return false
        if (statusFilter === 'active' && c.status !== 'active') return false
      }
      if (!q) return true
      return (
        c.first_name?.toLowerCase().includes(q) ||
        c.last_name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.service_type?.toLowerCase().includes(q)
      )
    })
  }, [clients, search, statusFilter])

  useEffect(() => {
    setPage(1)
  }, [search, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredClients.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE
    return filteredClients.slice(start, start + PAGE_SIZE)
  }, [filteredClients, safePage])

  if (isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-[#E7EAF3] p-5 space-y-3">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-11 rounded-xl bg-[#F4F6FC] animate-pulse" />
        ))}
      </div>
    )
  }

  return (
    <div className="bg-white rounded-[16px] border border-[#E7EAF3] shadow-[0_2px_10px_-3px_rgba(21,26,53,0.05)] overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#E7EAF3] bg-[#FAFBFD] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#78819B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Mijoz ismi, telefon yoki xizmat..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E7EAF3] bg-white text-xs text-[#151A35] placeholder:text-[#78819B] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            aria-label="Holat bo'yicha filtr"
            className="h-9 px-3 rounded-xl border border-[#E7EAF3] bg-white text-xs font-bold text-[#151A35] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/25"
          >
            <option value="all">Barcha arizalar ({clients.length})</option>
            <option value="completed">Tasdiqlangan / To&apos;langan</option>
            <option value="pending">To&apos;lov kutilmoqda</option>
            <option value="active">Faol jarayonda</option>
          </select>
        </div>
      </div>

      {filteredClients.length === 0 ? (
        <div className="p-10 text-center">
          <User size={34} className="mx-auto text-[#CBD5E1] mb-2.5" />
          <p className="text-sm font-bold text-[#151A35]">Mijoz arizalari topilmadi</p>
          <p className="text-xs text-[#78819B] mt-1">
            Qidiruv so&apos;zini yoki holat filtrini o&apos;zgartirib ko&apos;ring.
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto max-h-[440px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_#E7EAF3]">
                <tr className="text-[11px] font-bold text-[#78819B] uppercase tracking-wider">
                  <th className="py-3 px-4">Ariza sanasi</th>
                  <th className="py-3 px-3">Mijoz</th>
                  <th className="py-3 px-3">Xizmat turi</th>
                  <th className="py-3 px-3 text-right">Kirim</th>
                  <th className="py-3 px-3 text-right">Chiqim</th>
                  <th className="py-3 px-3 text-right">Sof foyda</th>
                  <th className="py-3 px-3 text-right">Ulush (40%)</th>
                  <th className="py-3 px-4 text-center">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] font-medium">
                {paginated.map((c) => {
                  const dt = toSafeDate(c.created_at)
                  const dateStr = dt ? format(dt, 'dd.MM.yyyy • HH:mm') : '—'
                  const isPaid = c.payment_status === 'paid' || c.status === 'completed'

                  return (
                    <tr key={c.id} className="hover:bg-[#FAFBFD] transition-colors">
                      <td className="py-3 px-4 text-[#78819B] whitespace-nowrap font-mono text-[11px] tabular-nums">
                        {dateStr}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#151A35]">
                          {c.first_name} {c.last_name || ''}
                        </div>
                        {c.phone && (
                          <div className="text-[11px] text-[#78819B] tabular-nums">{c.phone}</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-[#151A35]">
                          {c.service_type || 'Xizmat'}
                        </span>
                        {c.flight_details?.iata_route && (
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-[#635BFF] font-mono font-bold block">
                            <Plane size={10} />
                            {c.flight_details.iata_route}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-[#151A35] tabular-nums">
                        {formatUzbekCurrency(Number(c.service_price || c.amount || 0))}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-[#EF4444] tabular-nums">
                        {Number(c.service_cost || 0) > 0
                          ? `-${formatUzbekCurrency(Number(c.service_cost))}`
                          : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-[#151A35] tabular-nums">
                        {formatUzbekCurrency(c.calculatedProfit)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-black bg-[#10B981]/[0.12] text-[#047857] tabular-nums">
                          +{formatUzbekCurrency(c.calculatedCommission)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={clsx(
                            'px-2.5 py-0.5 rounded-full text-[10px] font-bold',
                            isPaid
                              ? 'bg-[#10B981]/[0.12] text-[#047857] border border-[#10B981]/25'
                              : 'bg-[#F59E0B]/[0.12] text-[#B45309] border border-[#F59E0B]/30'
                          )}
                        >
                          {isPaid ? 'Tasdiqlangan' : 'Kutilmoqda'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-4 sm:px-5 py-3 border-t border-[#E7EAF3] flex items-center justify-between text-xs bg-white">
              <span className="text-[#78819B] tabular-nums">
                Sahifa <strong className="text-[#151A35]">{safePage}</strong> / {totalPages} • Jami{' '}
                {filteredClients.length} ta ariza
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-[#E7EAF3] text-[#151A35] disabled:opacity-40 hover:bg-[#F4F6FC]"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-[#E7EAF3] text-[#151A35] disabled:opacity-40 hover:bg-[#F4F6FC]"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
